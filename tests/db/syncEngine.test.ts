import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../../src/db/database';
import { createSyncEngine, SyncError, type CursorStore, type RemoteStore } from '../../src/db/syncEngine';
import type { SyncMeta, SyncTable } from '../../src/domain/types';

let counter = 0;

class FakeRemote implements RemoteStore {
  docs = new Map<string, SyncMeta>();
  failPush = new Set<SyncTable>();
  failPull = new Set<SyncTable>();
  beforePush?: () => Promise<void>;

  private key = (table: SyncTable, id: string) => `${table}/${id}`;

  async push(table: SyncTable, rows: SyncMeta[]) {
    if (this.failPush.has(table)) throw new Error('unavailable');
    await this.beforePush?.();
    for (const row of rows) this.docs.set(this.key(table, row.id), row);
  }

  async pull(table: SyncTable, since: number) {
    if (this.failPull.has(table)) throw new Error('unavailable');
    return [...this.docs.entries()]
      .filter(([k, r]) => k.startsWith(`${table}/`) && r.updatedAt > since)
      .map(([, r]) => r);
  }

  seed(table: SyncTable, row: SyncMeta) {
    this.docs.set(this.key(table, row.id), row);
  }
}

const memoryCursors = (): CursorStore => {
  const map = new Map<SyncTable, number>();
  return { get: t => map.get(t) ?? 0, set: (t, v) => { map.set(t, v); } };
};

const log = (id: string, updatedAt: number, dirty: 0 | 1, extra: Record<string, unknown> = {}) =>
  ({ id, date: '2026-01-01', timestamp: 1, name: id, calories: 1, protein: 1, carbs: 1, fat: 1, amount: 1, unit: 'g',
    updatedAt, dirty, deleted: 0, ...extra }) as never;

let database: AppDatabase;
let remote: FakeRemote;
let engine: ReturnType<typeof createSyncEngine>;

beforeEach(() => {
  database = new AppDatabase(`test-sync-${++counter}`);
  remote = new FakeRemote();
  engine = createSyncEngine(database, remote, memoryCursors());
});

describe('push', () => {
  it('uploads dirty rows without the local dirty flag, then marks them clean', async () => {
    await database.foodLogs.put(log('a', 10, 1));
    const report = await engine.syncOnce();

    expect(report.pushed).toBe(1);
    expect(remote.docs.get('foodLogs/a')).not.toHaveProperty('dirty');
    expect((await database.foodLogs.get('a'))!.dirty).toBe(0);
    expect(await engine.countPending()).toBe(0);
  });

  it('keeps a row dirty if it was edited again while the push was in flight', async () => {
    await database.foodLogs.put(log('a', 10, 1));
    remote.beforePush = async () => { await database.foodLogs.put(log('a', 20, 1, { name: 'edited' })); };

    await engine.syncOnce();

    const local = await database.foodLogs.get('a');
    expect(local).toMatchObject({ name: 'edited', dirty: 1, updatedAt: 20 });
  });

  it('leaves rows dirty and intact when the cloud is unreachable', async () => {
    await database.foodLogs.put(log('a', 10, 1));
    remote.failPush.add('foodLogs');

    await expect(engine.syncOnce()).rejects.toBeInstanceOf(SyncError);

    expect(await database.foodLogs.get('a')).toMatchObject({ dirty: 1, name: 'a' });
    expect(await engine.countPending()).toBe(1);
  });

  it('still syncs other tables when one table fails, and reports the failure', async () => {
    await database.foodLogs.put(log('a', 10, 1));
    await database.bodyLogs.put({ id: 'b', date: '2026-01-01', weight: 80, updatedAt: 10, dirty: 1, deleted: 0 });
    remote.failPush.add('foodLogs');

    const error = await engine.syncOnce().catch((e: unknown) => e as SyncError);

    expect(error).toBeInstanceOf(SyncError);
    expect((error as SyncError).failures).toEqual([expect.objectContaining({ table: 'foodLogs', phase: 'push' })]);
    expect(remote.docs.has('bodyLogs/b')).toBe(true);
  });

  it('pushes tombstones so deletes reach the cloud', async () => {
    await database.foodLogs.put(log('a', 10, 1, { deleted: 1 }));
    await engine.syncOnce();
    expect(remote.docs.get('foodLogs/a')).toMatchObject({ deleted: 1 });
  });
});

describe('pull / merge', () => {
  it('adds records that exist only in the cloud as clean rows', async () => {
    remote.seed('foodLogs', log('r', 50, 0));
    const report = await engine.syncOnce();
    expect(report.pulled).toBe(1);
    expect(await database.foodLogs.get('r')).toMatchObject({ dirty: 0 });
  });

  it('two devices adding different records both survive', async () => {
    await database.foodLogs.put(log('phone', 10, 1));
    remote.seed('foodLogs', log('laptop', 11, 0));
    await engine.syncOnce();

    expect((await database.foodLogs.toArray()).map(r => r.id).sort()).toEqual(['laptop', 'phone']);
    expect(remote.docs.has('foodLogs/phone')).toBe(true);
  });

  it('newer cloud version wins over an older clean local copy', async () => {
    await database.foodLogs.put(log('a', 10, 0, { name: 'old' }));
    remote.seed('foodLogs', log('a', 20, 0, { name: 'new' }));
    await engine.syncOnce();
    expect((await database.foodLogs.get('a'))!.name).toBe('new');
  });

  it('a newer local edit is never replaced by an older cloud copy', async () => {
    await database.foodLogs.put(log('a', 30, 1, { name: 'local-new' }));
    remote.seed('foodLogs', log('a', 20, 0, { name: 'cloud-old' }));
    await engine.syncOnce();
    expect((await database.foodLogs.get('a'))!.name).toBe('local-new');
    expect(remote.docs.get('foodLogs/a')).toMatchObject({ name: 'local-new' });
  });

  it('a failed pull does not touch local data and does not block pushing', async () => {
    await database.foodLogs.put(log('a', 10, 1));
    remote.failPull.add('foodLogs');

    await expect(engine.syncOnce()).rejects.toBeInstanceOf(SyncError);

    expect(remote.docs.has('foodLogs/a')).toBe(true);
    expect(await database.foodLogs.count()).toBe(1);
  });
});
