import { SocialLogin } from '@capgo/capacitor-social-login';
import { isNativeApp } from './apiConfig';

const GOOGLE_WEB_CLIENT_ID =
  process.env.REACT_APP_GOOGLE_CLIENT_ID ||
  '717835472146-q64jshe0dmc9l9jfa260m69uqn4ut1et.apps.googleusercontent.com';

let isInitialized = false;

async function ensureSocialLoginInitialized() {
  if (isInitialized || !isNativeApp()) return;
  await SocialLogin.initialize({
    google: {
      webClientId: GOOGLE_WEB_CLIENT_ID,
      mode: 'online'
    }
  });
  isInitialized = true;
}

/**
 * Triggers native Android/iOS Google Sign-In and returns the Google ID token
 * compatible with POST /api/users/google-login ({ credential: idToken }).
 */
export async function signInWithNativeGoogle() {
  await ensureSocialLoginInitialized();

  const response = await SocialLogin.login({
    provider: 'google',
    options: {
      scopes: ['email', 'profile']
    }
  });

  const idToken = response?.result?.idToken;
  if (!idToken) {
    throw new Error(
      'Google Sign-In did not return an ID token. Check Android SHA-1 and OAuth configuration.'
    );
  }
  return idToken;
}

export async function signOutNativeGoogle() {
  if (!isNativeApp() || !isInitialized) return;
  try {
    await SocialLogin.logout({ provider: 'google' });
  } catch (e) {
    // Ignore logout errors
  }
}
