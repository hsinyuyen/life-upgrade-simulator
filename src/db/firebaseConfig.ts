import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';
import { createCloudSync } from './cloudSync';
import { db } from './database';
import { onLocalChange, syncStatusStore, type SyncStatus } from './events';

// Public web config (not a secret). Access is restricted by firestore.rules.
const firebaseConfig = {
  apiKey: 'AIzaSyDBQ6qNuK3wnD8tM-YincYL_3OIqrGsvIw',
  authDomain: 'morph-lister.firebaseapp.com',
  projectId: 'morph-lister',
  storageBucket: 'morph-lister.firebasestorage.app',
  messagingSenderId: '943807114477',
  appId: '1:943807114477:web:8b3d4588debf90a76330e4',
};

/** localStorage can throw (blocked site data, private mode); fall back to memory so sync still works. */
function resolveStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    const probe = '__storage_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch (error) {
    console.warn('localStorage unavailable, sync cursors kept in memory only', error);
    const memory = new Map<string, string>();
    return {
      getItem: key => memory.get(key) ?? null,
      setItem: (key, value) => { memory.set(key, value); },
    };
  }
}

const app = initializeApp(firebaseConfig);

/** Composition root: the real Firebase + database wired into the cloud sync. */
export const cloud = createCloudSync({
  auth: getAuth(app),
  // Local IndexedDB is the source of truth; Firestore is only a mirror.
  firestore: initializeFirestore(app, { ignoreUndefinedProperties: true }),
  database: db,
  storage: resolveStorage(),
  report: (patch: Partial<SyncStatus>) => syncStatusStore.set({ ...syncStatusStore.get(), ...patch }),
  isOnline: () => navigator.onLine,
  onLocalChange,
});
