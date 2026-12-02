import {
  collection, doc, getDocs, query, where, writeBatch, type Firestore,
} from 'firebase/firestore';
import type { CursorStore, RemoteStore } from './syncEngine';
import type { SyncMeta, SyncTable } from '../domain/types';

const FIRESTORE_BATCH_LIMIT = 400;

/** Rejects if `work` does not settle in time (Firestore queues writes forever when offline). */
export function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} 逾時`)), ms);
    work.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

/** One Firestore document per record: users/{uid}/{table}/{id}. */
export function createFirestoreRemote(firestore: Firestore, uid: string, timeoutMs: number): RemoteStore {
  const path = (table: SyncTable) => `users/${uid}/${table}`;
  return {
    async push(table, rows) {
      for (let i = 0; i < rows.length; i += FIRESTORE_BATCH_LIMIT) {
        const batch = writeBatch(firestore);
        for (const row of rows.slice(i, i + FIRESTORE_BATCH_LIMIT)) {
          batch.set(doc(firestore, path(table), row.id), row);
        }
        await withTimeout(batch.commit(), timeoutMs, `寫入 ${table}`);
      }
    },
    async pull(table, since) {
      const snapshot = await withTimeout(
        getDocs(query(collection(firestore, path(table)), where('updatedAt', '>', since))),
        timeoutMs,
        `讀取 ${table}`,
      );
      return snapshot.docs.map(d => d.data() as SyncMeta);
    },
  };
}

/** Pull cursors persisted in a Storage-like object; falls back to memory if storage throws. */
export function createStorageCursors(uid: string, storage: Pick<Storage, 'getItem' | 'setItem'>): CursorStore {
  const key = (table: SyncTable) => `sync-cursor:${uid}:${table}`;
  const memory = new Map<SyncTable, number>();
  return {
    get(table) {
      try {
        return Number(storage.getItem(key(table))) || memory.get(table) || 0;
      } catch (error) {
        console.warn('cursor read failed, using memory', error);
        return memory.get(table) ?? 0;
      }
    },
    set(table, value) {
      memory.set(table, value);
      try {
        storage.setItem(key(table), String(value));
      } catch (error) {
        console.warn('cursor write failed, kept in memory', error);
      }
    },
  };
}
