import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type Auth, type User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { AppDatabase } from './database';
import type { SyncStatus } from './events';
import { createFirestoreRemote, createStorageCursors } from './firestoreRemote';
import { createSyncController } from './syncController';
import { createSyncEngine } from './syncEngine';
import { SYNC_TABLES } from '../domain/types';

export interface CloudSyncDeps {
  auth: Auth;
  firestore: Firestore;
  database: AppDatabase;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  report: (patch: Partial<SyncStatus>) => void;
  isOnline: () => boolean;
  /** Subscribe to "a local row changed"; returns an unsubscribe function. */
  onLocalChange: (listener: () => void) => () => void;
  requestTimeoutMs?: number;
  pollIntervalMs?: number;
  debounceMs?: number;
}

type Controller = ReturnType<typeof createSyncController>;

/**
 * Connects auth state to the sync controller. Without a signed-in account the
 * app keeps working locally; signing in just starts mirroring to the cloud.
 */
export function createCloudSync(deps: CloudSyncDeps) {
  const timeoutMs = deps.requestTimeoutMs ?? 20000;
  const pollMs = deps.pollIntervalMs ?? 60000;
  const debounceMs = deps.debounceMs ?? 1500;
  let controller: Controller | null = null;

  async function countLocalPending(): Promise<number> {
    const counts = await Promise.all(
      SYNC_TABLES.map(name => deps.database[name].where('dirty').equals(1).count()),
    );
    return counts.reduce((a, b) => a + b, 0);
  }

  function reportLocalPending(): void {
    countLocalPending().then(
      pending => deps.report({ pending }),
      error => deps.report({ state: 'error', message: `無法讀取本機資料：${String(error)}` }),
    );
  }

  function attach(user: User): void {
    const engine = createSyncEngine(
      deps.database,
      createFirestoreRemote(deps.firestore, user.uid, timeoutMs),
      createStorageCursors(user.uid, deps.storage),
    );
    controller = createSyncController({ engine, isOnline: deps.isOnline, report: deps.report });
    void controller.refreshPending();
    controller.request(0);
  }

  function detach(): void {
    controller = null;
    deps.report({ state: 'disabled', message: '尚未連接雲端（資料只存在這支手機）' });
    reportLocalPending();
  }

  function start(): void {
    onAuthStateChanged(deps.auth, user => (user ? attach(user) : detach()));
    deps.onLocalChange(() => {
      if (!controller) {
        reportLocalPending();
        return;
      }
      void controller.refreshPending();
      controller.request(debounceMs);
    });
    window.addEventListener('online', () => controller?.request(0));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') controller?.request(0);
    });
    setInterval(() => controller?.request(0), pollMs);
  }

  return {
    start,
    syncNow: () => controller?.request(0),
    signIn: async (email: string, password: string): Promise<void> => {
      await signInWithEmailAndPassword(deps.auth, email, password);
    },
    signOut: () => signOut(deps.auth),
  };
}
