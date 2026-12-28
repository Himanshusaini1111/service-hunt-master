import axios from 'axios';
import { Capacitor } from '@capacitor/core';

const DEFAULT_API_ORIGIN = 'https://service-hunt-master.onrender.com';

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch (e) {
    return false;
  }
}

export function getPlatform() {
  try {
    return Capacitor.getPlatform();
  } catch (e) {
    return 'web';
  }
}

export function getApiOrigin() {
  const envApiUrl = process.env.REACT_APP_API_URL || '';
  if (envApiUrl) {
    return envApiUrl.replace(/\/api\/?$/, '').replace(/\/$/, '');
  }
  return DEFAULT_API_ORIGIN;
}

export function shouldRewriteRelativeApi() {
  return isNativeApp();
}

export function getApiUrl(path) {
  if (!path || typeof path !== 'string') return path;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return shouldRewriteRelativeApi() ? `${getApiOrigin()}${normalized}` : normalized;
}

export function configureApiDefaults() {
  if (!shouldRewriteRelativeApi()) {
    return;
  }

  const origin = getApiOrigin();
  axios.defaults.baseURL = origin;

  // Ensure relative fetch('/api/...') and fetch('/uploads/...') hit the live backend inside Capacitor
  if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.__serviceHuntFetchPatched) {
    const originalFetch = window.fetch.bind(window);
    window.__serviceHuntFetchPatched = true;

    window.fetch = (input, init) => {
      if (typeof input === 'string' && (input.startsWith('/api/') || input.startsWith('/uploads/'))) {
        return originalFetch(`${origin}${input}`, init);
      }

      if (typeof Request !== 'undefined' && input instanceof Request) {
        try {
          const url = new URL(input.url);
          if (
            url.origin === window.location.origin &&
            (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/'))
          ) {
            const rewritten = `${origin}${url.pathname}${url.search}`;
            return originalFetch(new Request(rewritten, input), init);
          }
        } catch (e) {
          // Fall through to original fetch
        }
      }

      return originalFetch(input, init);
    };
  }
}
