import { initializeApp, getApps } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  connectFirestoreEmulator,
  terminate,
  clearIndexedDbPersistence,
} from 'firebase/firestore';

export function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  };
}

export function isFirebaseConfigured() {
  const cfg = getFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

let app = null;
let auth = null;
let db = null;
let emulatorsConnected = false;

export function getFirebaseServices() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase configuration is missing. Copy .env.example to .env.local and add your Firebase Web App keys.');
  }
  if (!app) {
    app = getApps().length ? getApps()[0] : initializeApp(getFirebaseConfig());
  }
  if (!auth) {
    auth = getAuth(app);
  }
  if (!db) {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  }
  if (!emulatorsConnected && String(import.meta.env.VITE_FIREBASE_EMULATOR).toLowerCase() === 'true') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    emulatorsConnected = true;
  }
  return { app, auth, db };
}

/**
 * Terminate Firestore and clear built-in offline IndexedDB cache.
 * Returns { cleared: boolean, reason?: string }.
 */
export async function clearFirestoreOfflineCache() {
  if (!db) return { cleared: true };
  const currentDb = db;
  db = null;
  try {
    await terminate(currentDb);
    await clearIndexedDbPersistence(currentDb);
    return { cleared: true };
  } catch (err) {
    console.warn('Could not clear Firestore offline cache:', err);
    if (err?.code === 'failed-precondition') {
      return {
        cleared: false,
        reason: 'Another tab of My Life OS is open. Close other tabs to finish clearing cached data on this device.',
      };
    }
    return {
      cleared: false,
      reason: 'Signed out, but the browser offline cache could not be cleared automatically.',
    };
  }
}
