import axios from 'axios';
import { PushNotifications } from '@capacitor/push-notifications';
import { isNativeApp } from './apiConfig';
import { appAlert } from './appAlert';
import { playSoundAlert } from './soundAlert';

export const ALERT_CHANNEL_ID = 'service_hunt_alerts_v2';
export const GENERAL_CHANNEL_ID = 'service_hunt_general_v2';

let listenersInitialized = false;

async function createAndroidChannels() {
  try {
    // Delete legacy v1 channel if present so devices cleanly switch to v2 alarm channel
    try {
      await PushNotifications.deleteChannel({ id: 'service_hunt_alerts' });
    } catch (e) {
      // Ignore if v1 channel doesn't exist
    }

    await PushNotifications.createChannel({
      id: ALERT_CHANNEL_ID,
      name: 'Booking & Work Alarms',
      description: 'Loud high-priority alarms for new bookings and assigned helper jobs',
      importance: 5,
      visibility: 1,
      sound: 'booking',
      vibration: true,
      lights: true,
      lightColor: '#1976d2'
    });

    await PushNotifications.createChannel({
      id: GENERAL_CHANNEL_ID,
      name: 'General Updates',
      description: 'General Service Hunt notifications',
      importance: 3,
      visibility: 1,
      sound: 'default',
      vibration: false
    });
  } catch (err) {
    // Channels are Android-only; ignore errors on unsupported platforms
  }
}

async function postTokenWithBearer(token, bearerToken, userType, extra = {}) {
  if (!token || !bearerToken) return;
  try {
    await axios.post(
      '/api/users/save-fcm-token',
      {
        token,
        userType,
        deviceInfo: `Capacitor Android (${navigator.userAgent})`,
        ...extra
      },
      {
        headers: {
          Authorization: `Bearer ${bearerToken}`
        }
      }
    );
  } catch (err) {
    console.warn(`Could not save native FCM token for ${userType}:`, err.message);
  }
}

/**
 * Syncs the saved native FCM token to BOTH User (vendor/admin/customer)
 * and Helper accounts whenever their respective tokens exist in localStorage.
 */
export async function syncNativeFcmToken(explicitToken) {
  if (!isNativeApp()) return null;

  const token = explicitToken || localStorage.getItem('fcmToken');
  if (!token) return null;

  localStorage.setItem('fcmToken', token);

  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (e) {
    user = null;
  }

  const authToken = localStorage.getItem('authToken');
  const helperToken = localStorage.getItem('helperToken');

  const tasks = [];

  if (authToken) {
    const roleType = user?.isAdmin || user?.role === 'admin' || user?.role === 'vendor' ? 'admin' : 'user';
    tasks.push(postTokenWithBearer(token, authToken, roleType));
  }

  if (helperToken) {
    tasks.push(
      postTokenWithBearer(token, helperToken, 'helper', {
        helperId: user?.helperId || undefined
      })
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return token;
}

/**
 * Initializes native push notifications on Android/iOS via @capacitor/push-notifications.
 * Note: Requires google-services.json in client/android/app/ to receive real FCM tokens.
 */
export async function initNativePushNotifications(onNavigate) {
  if (!isNativeApp()) return null;

  try {
    await createAndroidChannels();

    if (!listenersInitialized) {
      listenersInitialized = true;

      await PushNotifications.addListener('registration', async (token) => {
        await syncNativeFcmToken(token?.value);
      });

      await PushNotifications.addListener('registrationError', (error) => {
        console.warn('Native push registration error (add google-services.json if missing):', error);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        const title = notification?.title || 'Service Alert!';
        const body = notification?.body || 'You have a new update';

        playSoundAlert({ loop: true, maxDurationMs: 30000 });

        appAlert.info(body, { title, duration: 8000 });
        window.dispatchEvent(new CustomEvent('fcmBookingReceived', { detail: notification }));
        window.dispatchEvent(new CustomEvent('fcmWorkAssigned', { detail: notification }));
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = action?.notification?.data || {};
        const isWork = data.type === 'new_work_assigned' || data.type === 'work';
        const target = isWork ? '/helperlogin' : '/admin';
        if (typeof onNavigate === 'function') {
          onNavigate(target);
        } else {
          window.location.href = target;
        }
      });
    }

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }

    if (permStatus.receive !== 'granted') {
      return null;
    }

    await PushNotifications.register();

    // Sync any already-cached FCM token with whichever auth tokens are currently logged in
    return await syncNativeFcmToken();
  } catch (err) {
    console.warn('Native push setup skipped:', err.message);
    return null;
  }
}
