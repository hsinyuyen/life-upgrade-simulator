import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppDatabase } from '../../src/db/database';
import { createRepo } from '../../src/db/repo';
import type { ProgramProgress, WorkoutDraft } from '../../src/domain/types';

let counter = 0;
let database: AppDatabase;
let notifyError: ReturnType<typeof vi.fn<(message: string) => void>>;
let onChange: ReturnType<typeof vi.fn<() => void>>;
let repo: ReturnType<typeof createRepo>;
let clock: number;

const foodLog = (id: string, name = 'rice') => ({
  id, date: '2026-01-01', timestamp: 1, name, calories: 100, protein: 1, carbs: 20, fat: 0,
  amount: 100, unit: 'g' as const,
});

const session = (id: string, planRef?: { programId: string; week: number; day: number }) => ({
  id, date: '2026-01-01', timestamp: 1000, label: 'Day1', bodyParts: [], exercises: [], planRef,
});

beforeEach(() => {
  database = new AppDatabase(`test-repo-${++counter}`);
  notifyError = vi.fn<(message: string) => void>();
  onChange = vi.fn<() => void>();
  clock = 1000;
  repo = createRepo(database, { now: () => clock, notifyError, onChange });
});

describe('saveRow', () => {
  it('stamps updatedAt, marks the row dirty and signals a change', async () => {
    const saved = await repo.saveRow('foodLogs', foodLog('a'));
    expect(saved).toMatchObject({ id: 'a', updatedAt: 1000, dirty: 1, deleted: 0 });
    expect(await database.foodLogs.get('a')).toMatchObject({ dirty: 1 });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('never overwrites other records: saving B leaves A untouched', async () => {
    await repo.saveRow('foodLogs', foodLog('a', 'rice'));
    await repo.saveRow('foodLogs', foodLog('b', 'egg'));
    const names = (await database.foodLogs.toArray()).map(r => r.name).sort();
    expect(names).toEqual(['egg', 'rice']);
  });

  it('keeps every record when many saves run concurrently', async () => {
    await Promise.all(Array.from({ length: 100 }, (_, i) => repo.saveRow('foodLogs', foodLog(`id-${i}`))));
    expect(await database.foodLogs.count()).toBe(100);
  });

  it('keeps updatedAt strictly increasing even if the clock does not move', async () => {
    const first = await repo.saveRow('foodLogs', foodLog('a'));
    const second = await repo.saveRow('foodLogs', { ...foodLog('a'), name: 'edited' });
    expect(second.updatedAt).toBeGreaterThan(first.updatedAt);
  });

  it('reports a failed write and rethrows instead of failing silently', async () => {
    vi.spyOn(database.foodLogs, 'put').mockRejectedValueOnce(new Error('QuotaExceededError'));
    await expect(repo.saveRow('foodLogs', foodLog('a'))).rejects.toThrow('QuotaExceededError');
    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('儲存失敗'));
    expect(await database.foodLogs.count()).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('saveRows', () => {
  it('stores every row in one transaction', async () => {
    await repo.saveRows('foodLogs', [foodLog('a'), foodLog('b'), foodLog('c')]);
    expect(await database.foodLogs.count()).toBe(3);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('stores nothing if any row fails (no half-logged meals)', async () => {
    const realPut = database.foodLogs.put.bind(database.foodLogs);
    let calls = 0;
    vi.spyOn(database.foodLogs, 'put').mockImplementation(((row: never) => {
      calls++;
      return calls === 2 ? Promise.reject(new Error('boom')) : realPut(row);
    }) as never);

    await expect(repo.saveRows('foodLogs', [foodLog('a'), foodLog('b'), foodLog('c')])).rejects.toThrow('boom');

    expect(await database.foodLogs.count()).toBe(0);
    expect(notifyError).toHaveBeenCalled();
  });

  it('does nothing for an empty list', async () => {
    await repo.saveRows('foodLogs', []);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('deleteRow', () => {
  it('leaves a dirty tombstone so the delete can sync', async () => {
    await repo.saveRow('foodLogs', foodLog('a'));
    clock = 2000;
    await repo.deleteRow('foodLogs', 'a');
    expect(await database.foodLogs.get('a')).toMatchObject({ deleted: 1, dirty: 1, updatedAt: 2000 });
  });

  it('ignores ids that do not exist', async () => {
    await repo.deleteRow('foodLogs', 'missing');
    expect(await database.foodLogs.count()).toBe(0);
    expect(notifyError).not.toHaveBeenCalled();
  });
});

describe('kv', () => {
  it('round-trips a value and hides deleted keys', async () => {
    await repo.setKv('settings', { a: 1 });
    expect(await repo.getKv('settings')).toEqual({ a: 1 });
    await repo.deleteRow('kv', 'settings');
    expect(await repo.getKv('settings')).toBeUndefined();
  });
});

describe('commitWorkout', () => {
  const draft: WorkoutDraft = {
    id: 'current', startedAt: 1, label: 'Day1', bodyParts: [], exercises: [], notes: '', updatedAt: 1,
  };

  it('stores the session, marks the plan day done and clears the draft together', async () => {
    await database.drafts.put(draft);
    await repo.commitWorkout(session('s1', { programId: 'p', week: 2, day: 3 }));

    expect(await database.sessions.get('s1')).toBeTruthy();
    const progress = await repo.getKv<ProgramProgress>('progress:p');
    expect(progress?.completed['2-3']).toMatchObject({ sessionId: 's1' });
    expect(await database.drafts.get('current')).toBeUndefined();
  });

  it('keeps previously completed days when completing another', async () => {
    await repo.commitWorkout(session('s1', { programId: 'p', week: 1, day: 1 }));
    await repo.commitWorkout(session('s2', { programId: 'p', week: 1, day: 2 }));
    const progress = await repo.getKv<ProgramProgress>('progress:p');
    expect(Object.keys(progress!.completed).sort()).toEqual(['1-1', '1-2']);
  });

  it('rolls everything back and keeps the draft if any part of the commit fails', async () => {
    await database.drafts.put(draft);
    vi.spyOn(database.kv, 'put').mockRejectedValueOnce(new Error('disk full'));

    await expect(repo.commitWorkout(session('s1', { programId: 'p', week: 1, day: 1 }))).rejects.toThrow('disk full');

    expect(await database.sessions.count()).toBe(0);
    expect(await database.drafts.get('current')).toBeTruthy();
    expect(notifyError).toHaveBeenCalled();
  });

  it('works for a freestyle workout without a plan reference', async () => {
    await repo.commitWorkout(session('free'));
    expect(await database.sessions.get('free')).toBeTruthy();
    expect(await database.kv.count()).toBe(0);
  });
});

describe('mergeProgress', () => {
  it('adds missing days and never replaces or removes existing ones', async () => {
    await repo.setPlanDayDone('p', 1, 1, true);
    clock = 5000;
    await repo.mergeProgress('p', { '1-1': { at: 1 }, '1-2': { at: 2 } });
    const progress = await repo.getKv<ProgramProgress>('progress:p');
    expect(Object.keys(progress!.completed).sort()).toEqual(['1-1', '1-2']);
    expect(progress!.completed['1-1'].at).toBe(1000); // the existing entry wins
  });

  it('restores incoming days even if the progress row was deleted (tombstone)', async () => {
    await repo.setPlanDayDone('p', 1, 1, true);
    await repo.deleteRow('kv', 'progress:p');
    await repo.mergeProgress('p', { '2-3': { at: 9 } });
    expect(Object.keys((await repo.getKv<ProgramProgress>('progress:p'))!.completed)).toEqual(['2-3']);
  });
});

describe('setPlanDayDone', () => {
  it('toggles a day on and off', async () => {
    await repo.setPlanDayDone('p', 1, 1, true);
    expect(Object.keys((await repo.getKv<ProgramProgress>('progress:p'))!.completed)).toEqual(['1-1']);
    await repo.setPlanDayDone('p', 1, 1, false);
    expect((await repo.getKv<ProgramProgress>('progress:p'))!.completed).toEqual({});
  });
});
