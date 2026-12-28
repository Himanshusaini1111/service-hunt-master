import axios from 'axios';
import { PushNotifications } from '@capacitor/push-notifications';
import { isNativeApp } from './apiConfig';
import { appAlert } from './appAlert';
import { playSoundAlert } from './soundAlert';

let listenersInitialized = false;

async function createAndroidChannels() {
  try {
    await PushNotifications.createChannel({
      id: 'service_hunt_alerts',
      name: 'Booking & Work Alerts',
      description: 'High priority alerts for new bookings and assigned jobs',
      importance: 5,
      visibility: 1,
      sound: 'booking',
      vibration: true
    });

    await PushNotifications.createChannel({
      id: 'service_hunt_general',
      name: 'General Updates',
      description: 'Automatic booking updates and general notifications',
      importance: 3,
      visibility: 1,
      sound: 'default',
      vibration: false
    });
  } catch (err) {
    // Channels are Android-only; ignore errors on unsupported platforms
  }
}

async function saveTokenToBackend(token) {
  if (!token) return;
  localStorage.setItem('fcmToken', token);

  const authToken = localStorage.getItem('authToken') || localStorage.getItem('helperToken');
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem('currentUser') || 'null');
  } catch (e) {
    user = null;
  }

  if (!authToken || !user) return;

  try {
    await axios.post('/api/users/save-fcm-token', {
      token,
      userId: user._id || user.id,
      userType: user.isHelper ? 'helper' : user.isAdmin ? 'admin' : 'user',
      deviceInfo: `Capacitor Android (${navigator.userAgent})`
    });
  } catch (err) {
    console.warn('Could not save native FCM token:', err.message);
  }
}

/**
 * Initializes native push notifications on Android/iOS via @capacitor/push-notifications.
 * Note: Requires google-services.json in client/android/app/ to receive real FCM tokens.
 */
export async function initNativePushNotifications(onNavigate) {
  if (!isNativeApp()) return;

  try {
    await createAndroidChannels();

    if (!listenersInitialized) {
      listenersInitialized = true;

      await PushNotifications.addListener('registration', async (token) => {
        await saveTokenToBackend(token?.value);
      });

      await PushNotifications.addListener('registrationError', (error) => {
        console.warn('Native push registration error (add google-services.json if missing):', error);
      });

      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        const title = notification?.title || 'Service Alert!';
        const body = notification?.body || 'You have a new update';
        const data = notification?.data || {};
        const bookingType = data.bookingType || '';
        const isAuto =
          typeof bookingType === 'string' && bookingType.toLowerCase().includes('auto');

        if (!isAuto) {
          playSoundAlert({ loop: false, maxDurationMs: 15000 });
        }

        appAlert.info(body, { title, duration: 6000 });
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
      return;
    }

    await PushNotifications.register();

    // If a token was already obtained earlier and user just logged in, sync it now
    const existingToken = localStorage.getItem('fcmToken');
    if (existingToken) {
      await saveTokenToBackend(existingToken);
    }
  } catch (err) {
    console.warn('Native push setup skipped:', err.message);
  }
}
