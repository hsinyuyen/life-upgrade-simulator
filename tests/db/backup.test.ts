import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../../src/db/database';
import { BACKUP_VERSION, exportBackup, importBackup, parseBackup } from '../../src/db/backup';

let counter = 0;
let source: AppDatabase;
let target: AppDatabase;

const log = (id: string, updatedAt: number, name = id) =>
  ({ id, date: '2026-01-01', timestamp: 1, name, calories: 1, protein: 1, carbs: 1, fat: 1, amount: 1, unit: 'g',
    updatedAt, dirty: 0, deleted: 0 }) as never;

beforeEach(() => {
  source = new AppDatabase(`test-backup-src-${++counter}`);
  target = new AppDatabase(`test-backup-dst-${counter}`);
});

describe('export + import', () => {
  it('round-trips records into an empty database and marks them for sync', async () => {
    await source.foodLogs.put(log('a', 10));
    await source.bodyLogs.put({ id: 'b', date: '2026-01-01', weight: 80, updatedAt: 5, dirty: 0, deleted: 0 });

    const parsed = parseBackup(JSON.stringify(await exportBackup(source)));
    const result = await importBackup(target, parsed);

    expect(result).toEqual({ added: 2, updated: 0, skipped: 0 });
    expect(await target.foodLogs.get('a')).toMatchObject({ name: 'a', dirty: 1 });
    expect(await target.bodyLogs.count()).toBe(1);
  });

  it('keeps the newer local record and never deletes local-only records', async () => {
    await source.foodLogs.put(log('a', 10, 'from-backup'));
    await target.foodLogs.put(log('a', 20, 'local-newer'));
    await target.foodLogs.put(log('only-local', 1));

    const result = await importBackup(target, parseBackup(JSON.stringify(await exportBackup(source))));

    expect(result.skipped).toBe(1);
    expect((await target.foodLogs.get('a'))!.name).toBe('local-newer');
    expect(await target.foodLogs.get('only-local')).toBeTruthy();
  });

  it('replaces an older local record with the backup copy', async () => {
    await source.foodLogs.put(log('a', 30, 'from-backup'));
    await target.foodLogs.put(log('a', 20, 'local-older'));

    const result = await importBackup(target, parseBackup(JSON.stringify(await exportBackup(source))));

    expect(result.updated).toBe(1);
    expect((await target.foodLogs.get('a'))!.name).toBe('from-backup');
  });
});

describe('parseBackup', () => {
  it('rejects text that is not JSON', () => {
    expect(() => parseBackup('not json')).toThrow('不是有效的 JSON');
  });

  it('rejects files from another app/version', () => {
    expect(() => parseBackup(JSON.stringify({ version: 1, tables: {} }))).toThrow('不是這個 App 的備份檔');
  });

  it('rejects rows without an id, naming the table and position', () => {
    const bad = { version: BACKUP_VERSION, exportedAt: 1, tables: { foodLogs: [{ updatedAt: 1 }] } };
    expect(() => parseBackup(JSON.stringify(bad))).toThrow('foodLogs 第 1 筆');
  });

  it('treats missing tables as empty', () => {
    const minimal = { version: BACKUP_VERSION, exportedAt: 1, tables: {} };
    expect(parseBackup(JSON.stringify(minimal)).tables.sessions).toEqual([]);
  });
});
