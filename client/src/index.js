import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './styles/mobileApp.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import axios from 'axios';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { configureApiDefaults, isNativeApp } from './utils/apiConfig';

// Route relative /api and /uploads calls to the live backend when running inside Capacitor
configureApiDefaults();

// Tag document body so app-only layout tweaks (safe-areas, native polish) can apply cleanly
if (typeof document !== 'undefined' && isNativeApp()) {
    document.body.classList.add('sh-native-app');
}

// Attach JWT bearer token to axios requests when available (without overriding explicit headers)
axios.interceptors.request.use((config) => {
    config.headers = config.headers || {};
    if (!config.headers.Authorization && !config.headers.authorization) {
        const token = localStorage.getItem('authToken') || localStorage.getItem('helperToken');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
    }
    return config;
});

// ✅ ADD FIREBASE SERVICE WORKER REGISTRATION HERE (web only; native apps use native push)
if (!isNativeApp() && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/firebase-messaging-sw.js')
        .then((registration) => {
        })
        .catch((error) => {
        });
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId="717835472146-q64jshe0dmc9l9jfa260m69uqn4ut1et.apps.googleusercontent.com">
      <App />
    </GoogleOAuthProvider>
  </React.StrictMode>
);

reportWebVitals();