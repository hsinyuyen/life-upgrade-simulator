import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { AppDatabase } from '../../src/db/database';
import { importBackup } from '../../src/db/backup';
import { mapLegacyUserDoc, parseLegacyExport, seedMeals } from '../../src/migration/legacyMapper';
import type { ProgramProgress, WorkoutSession } from '../../src/domain/types';

const legacy = {
  workoutData: {
    activeProgramTemplateId: 'tpl-builtin-online6',
    sessions: [
      {
        id: 'ws-1', date: '2026-09-11', timestamp: 1789117666246, bodyParts: ['chest'], totalXP: 99, notes: 'good',
        exercises: [{
          id: 'ex-1', name: '雙槓撐體', xpEarned: 3, isPR: true, notes: 'tempo', supersetGroup: 'A',
          sets: [{ weight: 20, reps: 12, rpe: 8, targetReps: '10-12', targetWeight: 20 }, { weight: 20, reps: 10 }],
        }],
      },
      { id: 'ws-2', date: '2026-09-12', timestamp: 1789200000000, bodyParts: [], exercises: [] },
    ],
    cardioSessions: [{ id: 'c1', date: '2026-05-06', timestamp: 1778072794125, type: 'LISS', activity: '走路', durationMinutes: 30, caloriesBurned: null, rpe: null }],
    trainingProgram: {
      weeks: [{
        weekNumber: 1,
        days: [
          { dayNumber: 1, label: 'Day1 背', completed: true, completedAt: 1789000000000, completedSessionId: 'ws-1' },
          { dayNumber: 2, label: 'Day2 胸', completed: true },
          { dayNumber: 3, label: 'Day3 肩', completed: false },
        ],
      }],
    },
  },
  dietData: {
    profile: { height: 180 },
    bodyLogs: [{ id: 'b1', date: '2026-09-11', weight: 81, bodyFat: 23, muscleMass: 38, notes: 'base' }],
    nutritionData: {
      dayTypes: { '2026-08-20': 'rest' },
      savedFoods: [{ id: 'sf1', name: 'Whey', calories: 391, protein: 71.3, carbs: 15, fat: 5, referenceGrams: 100, timesUsed: 4, createdAt: 1789121115180 }],
      dailyLogs: [{ date: '2026-02-10', entries: [{ id: 'e1', name: 'Rice bowl', calories: 200, protein: 10, carbs: 30, fat: 4, servings: 1.5, timestamp: 1770725611777 }] }],
    },
  },
};

describe('mapLegacyUserDoc', () => {
  const { backup, report } = mapLegacyUserDoc(legacy);

  it('keeps every record and reports counts', () => {
    expect(report).toMatchObject({ sessions: 2, cardio: 1, bodyLogs: 1, foodLogs: 1, completedPlanDays: 2, meals: 2 });
  });

  it('maps a session, linking it to its plan day and dropping XP fields', () => {
    const session = backup.tables.sessions.find(s => s.id === 'ws-1') as WorkoutSession;
    expect(session).toMatchObject({
      label: 'Day1 背', date: '2026-09-11', notes: 'good', planRef: { programId: 'online6', week: 1, day: 1 },
    });
    expect(session.exercises[0]).toEqual({
      name: '雙槓撐體', sets: [{ weight: 20, reps: 12, rpe: 8 }, { weight: 20, reps: 10 }],
      targetReps: '10-12', notes: 'tempo', supersetGroup: 'A',
    });
    expect(session).not.toHaveProperty('totalXP');
  });

  it('labels sessions that were never tied to a plan day', () => {
    const free = backup.tables.sessions.find(s => s.id === 'ws-2') as WorkoutSession;
    expect(free.label).toBe('訓練');
    expect(free.planRef).toBeUndefined();
  });

  it('keeps the completed plan days, including those without a linked session', () => {
    const progress = backup.tables.kv.find(k => k.id === 'progress:online6') as unknown as { value: ProgramProgress };
    expect(Object.keys(progress.value.completed)).toEqual(['1-1', '1-2']);
    expect(progress.value.completed['1-1']).toEqual({ at: 1789000000000, sessionId: 'ws-1' });
  });

  it('maps null optional cardio fields to absent ones', () => {
    const cardio = backup.tables.cardio[0] as unknown as Record<string, unknown>;
    expect(cardio).toMatchObject({ activity: '走路', durationMinutes: 30 });
    expect(cardio).not.toHaveProperty('caloriesBurned');
    expect(cardio).not.toHaveProperty('rpe');
  });

  it('converts per-portion legacy food entries into scaled logs', () => {
    expect(backup.tables.foodLogs[0]).toMatchObject({ name: 'Rice bowl', calories: 300, protein: 15, carbs: 45, fat: 6, amount: 1.5, unit: '份' });
  });

  it('keeps the library and adds the fixed-meal ingredients that are missing', () => {
    const names = backup.tables.foods.map(f => (f as unknown as { name: string }).name);
    expect(names).toContain('Whey');
    expect(names).toContain('雞胸肉(生)');
  });

  it('keeps the carb-cycling day types and height', () => {
    const kv = backup.tables.kv as unknown as { id: string; value: unknown }[];
    expect(kv.find(k => k.id === 'dayType:2026-08-20')?.value).toBe('rest');
    expect((kv.find(k => k.id === 'settings')?.value as { height: number }).height).toBe(180);
  });

  it('seeds the two fixed meals with totals for their baseline grams', () => {
    const { meals } = seedMeals();
    expect(meals.map(m => m.name)).toEqual(['乳清MIX', '雞胸肉燉菜']);
    expect(meals[0].items.reduce((sum, i) => sum + i.protein, 0)).toBeGreaterThan(60);
  });
});

describe('import into the database', () => {
  it('is idempotent: importing twice adds nothing new and never overwrites later edits', async () => {
    const database = new AppDatabase('test-legacy-import');
    const { backup } = mapLegacyUserDoc(legacy);

    const first = await importBackup(database, backup);
    expect(first.added).toBeGreaterThan(0);
    const total = await database.sessions.count();

    await database.sessions.update('ws-1', { notes: 'edited later', updatedAt: Date.now() });
    const second = await importBackup(database, backup);

    expect(second.added).toBe(0);
    expect(second.updated).toBe(0);
    expect(await database.sessions.count()).toBe(total);
    expect((await database.sessions.get('ws-1'))!.notes).toBe('edited later');
  });
});

describe('parseLegacyExport', () => {
  it('accepts a legacy user document', () => {
    expect(parseLegacyExport(JSON.stringify(legacy)).workoutData).toBeTruthy();
  });

  it('rejects files that are not legacy exports', () => {
    expect(() => parseLegacyExport('{"version":2}')).toThrow('不是舊版的資料檔');
    expect(() => parseLegacyExport('oops')).toThrow('不是有效的 JSON');
  });
});
