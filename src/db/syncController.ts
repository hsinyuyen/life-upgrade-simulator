import type { SyncStatus } from './events';
import { SyncError } from './syncEngine';

/**
 * Decides WHEN to sync (debounce, retry after failure, offline handling,
 * "sync requested while syncing → run again") and reports status.
 * All collaborators are injected so it can be tested with fake timers/engine.
 */

export interface SyncEngineLike {
  syncOnce(): Promise<unknown>;
  countPending(): Promise<number>;
}

export interface SyncControllerDeps {
  engine: SyncEngineLike;
  isOnline: () => boolean;
  report: (patch: Partial<SyncStatus>) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  retryAfterErrorMs?: number;
}

const DEFAULT_RETRY_MS = 30000;

export function createSyncController(deps: SyncControllerDeps) {
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const retryMs = deps.retryAfterErrorMs ?? DEFAULT_RETRY_MS;

  let running = false;
  let rerunRequested = false;
  let handle: unknown = null;

  async function refreshPending(): Promise<void> {
    try {
      deps.report({ pending: await deps.engine.countPending() });
    } catch (error) {
      deps.report({ state: 'error', message: `無法讀取待同步數量：${String(error)}` });
    }
  }

  function request(delayMs = 0): void {
    if (handle !== null) clearTimer(handle);
    handle = setTimer(() => {
      handle = null;
      void run();
    }, delayMs);
  }

  async function run(): Promise<void> {
    if (running) {
      rerunRequested = true;
      return;
    }
    if (!deps.isOnline()) {
      deps.report({ state: 'offline', message: '離線中，紀錄已存在手機，連線後自動同步' });
      return;
    }
    running = true;
    deps.report({ state: 'syncing', message: '' });
    try {
      await deps.engine.syncOnce();
      deps.report({ state: 'synced', lastSyncedAt: now(), message: '' });
    } catch (error) {
      deps.report({ state: 'error', message: error instanceof SyncError ? error.message : String(error) });
      request(retryMs);
    } finally {
      running = false;
      await refreshPending();
      if (rerunRequested) {
        rerunRequested = false;
        request(0);
      }
    }
  }

  return { request, refreshPending, run };
}
