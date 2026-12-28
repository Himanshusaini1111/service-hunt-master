import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { isNativeApp } from '../utils/apiConfig';
import { appAlert } from '../utils/appAlert';
import { initNativePushNotifications } from '../utils/nativePush';

const EXIT_ROUTES = new Set(['/', '/home']);

const MobileAppBridge = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location.pathname);
  const lastBackPressRef = useRef(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    locationRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (!isNativeApp()) {
      return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    let backListenerPromise;
    let networkListenerPromise;

    const initNative = async () => {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setStyle({ style: Style.Light });
        await StatusBar.setBackgroundColor({ color: '#EFF2FF' });
      } catch (e) {
        // Ignore on unsupported devices
      }

      try {
        const status = await Network.getStatus();
        setIsOnline(status.connected);
      } catch (e) {
        // Fallback to navigator.onLine
      }

      try {
        await SplashScreen.hide();
      } catch (e) {
        // Ignore if already hidden
      }

      // Initialize native FCM push notifications (safe no-op if google-services.json not yet added)
      initNativePushNotifications((targetPath) => navigate(targetPath));

      backListenerPromise = CapApp.addListener('backButton', () => {
        const currentPath = locationRef.current;
        if (!EXIT_ROUTES.has(currentPath)) {
          navigate(-1);
          return;
        }

        const now = Date.now();
        if (now - lastBackPressRef.current < 2000) {
          CapApp.exitApp();
        } else {
          lastBackPressRef.current = now;
          appAlert.info('Press back again to exit', {
            title: 'Service Hunt',
            duration: 2000
          });
        }
      });

      networkListenerPromise = Network.addListener('networkStatusChange', (status) => {
        setIsOnline(status.connected);
      });
    };

    initNative();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (backListenerPromise) {
        backListenerPromise.then((handle) => handle.remove()).catch(() => {});
      }
      if (networkListenerPromise) {
        networkListenerPromise.then((handle) => handle.remove()).catch(() => {});
      }
    };
  }, [navigate]);

  const handleRetry = async () => {
    if (isNativeApp()) {
      try {
        const status = await Network.getStatus();
        setIsOnline(status.connected);
        if (status.connected) {
          window.location.reload();
        }
        return;
      } catch (e) {
        // Fallback below
      }
    }
    if (navigator.onLine) {
      setIsOnline(true);
      window.location.reload();
    }
  };

  if (isOnline || !isNativeApp()) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        backgroundColor: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        textAlign: 'center'
      }}
    >
      <div style={{ fontSize: '48px', marginBottom: '12px' }}>📶</div>
      <h2 style={{ margin: '0 0 8px', color: '#111827', fontSize: '20px' }}>
        No Internet Connection
      </h2>
      <p style={{ margin: '0 0 20px', color: '#6b7280', fontSize: '14px', maxWidth: '280px' }}>
        Please check your mobile data or Wi-Fi connection and try again.
      </p>
      <button
        type="button"
        onClick={handleRetry}
        style={{
          backgroundColor: '#1976d2',
          color: '#ffffff',
          border: 'none',
          borderRadius: '8px',
          padding: '10px 24px',
          fontSize: '15px',
          fontWeight: 600,
          cursor: 'pointer'
        }}
      >
        Retry
      </button>
    </div>
  );
};

export default MobileAppBridge;
