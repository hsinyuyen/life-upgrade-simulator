// Tiny external stores (toasts + sync status) usable with useSyncExternalStore.

export type SyncState = 'disabled' | 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSyncedAt: number | null;
  message: string;
}

export interface Toast {
  id: number;
  kind: 'error' | 'info';
  text: string;
}

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach(l => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const syncStatusStore = createStore<SyncStatus>({
  state: 'disabled',
  pending: 0,
  lastSyncedAt: null,
  message: '',
});

export const toastStore = createStore<Toast[]>([]);

let toastSeq = 0;

export function showToast(kind: Toast['kind'], text: string, ttlMs = 6000): void {
  const id = ++toastSeq;
  toastStore.set([...toastStore.get(), { id, kind, text }]);
  setTimeout(() => {
    toastStore.set(toastStore.get().filter(t => t.id !== id));
  }, ttlMs);
}

/** Local-change signal: the repository fires it, the sync engine listens. */
const changeListeners = new Set<() => void>();

export function onLocalChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => { changeListeners.delete(listener); };
}

export function emitLocalChange(): void {
  changeListeners.forEach(l => l());
}
