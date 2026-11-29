import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  Auth,
  GoogleAuthProvider
} from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';

/**
 * SkwelaDabaw Firebase Configuration
 * Created by: Kurzyrio
 *
 * Uses same-origin authDomain when hosted on Firebase Hosting so iOS Safari ITP
 * does not block redirect/popup session state, with explicit IndexedDB -> localStorage persistence.
 */

const DEFAULT_AUTH_DOMAIN = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'skweladabaw.firebaseapp.com';

function resolveFirebaseAuthDomain(): string {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    if (host === 'skweladabaw.web.app' || host === 'skweladabaw.firebaseapp.com') {
      return host;
    }
  }
  return DEFAULT_AUTH_DOMAIN;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: resolveFirebaseAuthDomain(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'skweladabaw',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'skweladabaw.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || ''
};

export const isFirebaseConfigured = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
export const googleProvider = new GoogleAuthProvider();

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApps()[0];
  }

  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver
    });
  } catch {
    // Fallback if Auth was already initialized (e.g., HMR) or environment restricts persistence
    auth = getAuth(app);
  }

  db = getFirestore(app);
} catch (error) {
  console.warn('Firebase initialized in offline/fallback mode:', error);
}

export { app, auth, db };
