import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: 'AIzaSyBBE-yvRrmvb67FZlpM6BWH1qDsCVAQ_CM',
  authDomain: 'brain-voltz.firebaseapp.com',
  databaseURL: 'https://brain-voltz-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'brain-voltz',
  storageBucket: 'brain-voltz.firebasestorage.app',
  messagingSenderId: '506917273097',
  appId: '1:506917273097:web:2ca6c31b933a73b03042d8',
  measurementId: 'G-E2877Z63S8',
};

/**
 * Shared Firebase app instance (reused across Vite HMR reloads).
 */
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

/**
 * Shared Firebase Realtime Database instance.
 */
export const db = getDatabase(app);

export let analytics = null;

/**
 * Initializes Firebase Analytics only when supported by the current browser context.
 */
export const analyticsPromise =
  typeof window !== 'undefined'
    ? isSupported()
        .then((supported) => {
          if (!supported) return null;
          analytics = getAnalytics(app);
          return analytics;
        })
        .catch(() => null)
    : Promise.resolve(null);
