import { describe, expect, it, vi } from 'vitest';
import { createSyncController } from '../../src/db/syncController';
import { SyncError } from '../../src/db/syncEngine';
import type { SyncStatus } from '../../src/db/events';

function setup(overrides: { online?: boolean; syncOnce?: () => Promise<unknown> } = {}) {
  const timers: { fn: () => void; ms: number; id: number }[] = [];
  let nextId = 1;
  const reports: Partial<SyncStatus>[] = [];
  const engine = {
    syncOnce: vi.fn(overrides.syncOnce ?? (async () => ({ pushed: 0, pulled: 0 }))),
    countPending: vi.fn(async () => 0),
  };
  const controller = createSyncController({
    engine,
    isOnline: () => overrides.online ?? true,
    report: patch => reports.push(patch),
    now: () => 777,
    setTimer: (fn, ms) => { const id = nextId++; timers.push({ fn, ms, id }); return id; },
    clearTimer: handle => {
      const index = timers.findIndex(t => t.id === handle);
      if (index >= 0) timers.splice(index, 1);
    },
    retryAfterErrorMs: 5000,
  });
  return { controller, engine, reports, timers };
}

describe('createSyncController', () => {
  it('debounces: a second request replaces the pending one', () => {
    const { controller, timers } = setup();
    controller.request(1500);
    controller.request(1500);
    expect(timers).toHaveLength(1);
  });

  it('reports synced with the completion time after a successful run', async () => {
    const { controller, reports } = setup();
    await controller.run();
    expect(reports).toContainEqual({ state: 'synced', lastSyncedAt: 777, message: '' });
  });

  it('does not call the engine while offline and says so', async () => {
    const { controller, engine, reports } = setup({ online: false });
    await controller.run();
    expect(engine.syncOnce).not.toHaveBeenCalled();
    expect(reports[0]).toMatchObject({ state: 'offline' });
  });

  it('reports the failure and schedules a retry', async () => {
    const failure = new SyncError([{ table: 'foodLogs', phase: 'push', cause: new Error('unavailable') }], { pushed: 0, pulled: 0 });
    const { controller, reports, timers } = setup({ syncOnce: async () => { throw failure; } });

    await controller.run();

    expect(reports).toContainEqual({ state: 'error', message: expect.stringContaining('push foodLogs') });
    expect(timers.map(t => t.ms)).toContain(5000);
  });

  it('runs again after finishing if a sync was requested while one was running', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const { controller, engine, timers } = setup({ syncOnce: () => gate });

    const first = controller.run();
    await controller.run(); // arrives while the first is still running
    release();
    await first;

    expect(engine.syncOnce).toHaveBeenCalledTimes(1);
    expect(timers.map(t => t.ms)).toContain(0);
  });
});
