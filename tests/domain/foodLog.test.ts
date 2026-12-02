import { describe, expect, it } from 'vitest';
import { foodFromDraft, foodLogFromFood, foodLogsFromMeal, isFoodDraftValid } from '../../src/domain/foodLog';
import { buildCardioInput } from '../../src/domain/cardio';
import { buildDraftFromPlan, cleanExercises, hasLoggedSets } from '../../src/domain/draft';
import { PROGRAMS } from '../../src/data/catalog';
import type { Food, Meal, WorkoutSession } from '../../src/domain/types';

const rice: Food = {
  id: 'f1', updatedAt: 1, dirty: 0, name: 'Rice', calories: 130, protein: 2.7, carbs: 28, fat: 0.3,
  unit: 'g', basisAmount: 100, timesUsed: 0, lastUsed: 0,
};

describe('food logs', () => {
  it('scales the library food into a self-contained log row', () => {
    const log = foodLogFromFood(rice, 150, '2026-01-02', 'l1', 99);
    expect(log).toMatchObject({ id: 'l1', date: '2026-01-02', name: 'Rice', calories: 195, carbs: 42, amount: 150, unit: 'g', foodId: 'f1' });
  });

  it('refuses a zero or negative amount', () => {
    expect(() => foodLogFromFood(rice, 0, '2026-01-02', 'l1', 1)).toThrow('份量');
    expect(() => foodLogFromFood(rice, -5, '2026-01-02', 'l1', 1)).toThrow('份量');
  });

  it('expands a meal into one log per item, in order, with unique ids', () => {
    const meal: Meal = {
      id: 'm', updatedAt: 1, dirty: 0, name: 'Whey mix',
      items: [
        { name: 'Whey', amount: 80, unit: 'g', calories: 312, protein: 62, carbs: 8, fat: 5 },
        { name: 'Oats', amount: 40, unit: 'g', calories: 156, protein: 7, carbs: 26, fat: 3 },
      ],
    };
    let n = 0;
    const logs = foodLogsFromMeal(meal, '2026-01-02', () => `id-${++n}`, 1000);
    expect(logs.map(l => l.id)).toEqual(['id-1', 'id-2']);
    expect(logs.map(l => l.name)).toEqual(['Whey', 'Oats']);
    expect(logs[0].timestamp).toBeLessThan(logs[1].timestamp);
  });
});

describe('food drafts', () => {
  const draft = { name: ' Egg ', calories: 143, protein: 12.6, carbs: 0.7, fat: 9.9, unit: 'g' as const, basisAmount: 100 };

  it('validates name and basis', () => {
    expect(isFoodDraftValid(draft)).toBe(true);
    expect(isFoodDraftValid({ ...draft, name: '  ' })).toBe(false);
    expect(isFoodDraftValid({ ...draft, basisAmount: 0 })).toBe(false);
  });

  it('trims the name and keeps usage stats when editing', () => {
    expect(foodFromDraft(draft, 'f', 5, { timesUsed: 3, lastUsed: 2 })).toMatchObject({ name: 'Egg', timesUsed: 3, lastUsed: 2 });
    expect(foodFromDraft(draft, 'f', 5)).toMatchObject({ timesUsed: 0, lastUsed: 5 });
  });

  it('throws on an invalid draft instead of saving garbage', () => {
    expect(() => foodFromDraft({ ...draft, basisAmount: 0 }, 'f', 1)).toThrow('基準份量');
  });
});

describe('cardio form', () => {
  const now = new Date(2026, 0, 5, 23, 40);

  it('builds a row with local date and omits unset optional numbers', () => {
    const input = buildCardioInput({ type: 'LISS', activity: ' 走路 ', minutes: 30, kcal: 0, heartRate: 0 }, 'c1', now);
    expect(input).toMatchObject({ id: 'c1', date: '2026-01-05', activity: '走路', durationMinutes: 30 });
    expect(input).toMatchObject({ caloriesBurned: undefined, avgHeartRate: undefined });
  });

  it('returns null while the form is incomplete', () => {
    expect(buildCardioInput({ type: 'LISS', activity: '', minutes: 30, kcal: 0, heartRate: 0 }, 'c', now)).toBeNull();
    expect(buildCardioInput({ type: 'LISS', activity: 'x', minutes: 0, kcal: 0, heartRate: 0 }, 'c', now)).toBeNull();
  });
});

describe('workout drafts', () => {
  const program = PROGRAMS[0];

  it('builds a draft from a plan day with a plan reference and blank sets', () => {
    const draft = buildDraftFromPlan(program, 1, 1, [], 123);
    expect(draft.planRef).toEqual({ programId: 'online6', week: 1, day: 1 });
    expect(draft.label).toBe('Day1 背');
    expect(draft.exercises.length).toBeGreaterThan(0);
    expect(draft.exercises[0].sets.every(s => s.reps === 0)).toBe(true);
    expect(hasLoggedSets(draft)).toBe(false);
  });

  it('pre-fills weight from progression on the previous session', () => {
    const first = program.weeks[0].days[0].exercises[0];
    const history: WorkoutSession[] = [{
      id: 's', updatedAt: 1, dirty: 0, date: '2026-01-01', timestamp: 1, label: 'x', bodyParts: [],
      exercises: [{ name: first.name, sets: [{ weight: 40, reps: 10 }, { weight: 40, reps: 10 }] }],
    }];
    const draft = buildDraftFromPlan(program, 1, 1, history, 5);
    expect(draft.exercises[0].sets[0].weight).toBeGreaterThanOrEqual(40);
  });

  it('throws a clear error for a plan day that does not exist', () => {
    expect(() => buildDraftFromPlan(program, 99, 1, [], 1)).toThrow('找不到課表');
  });

  it('drops unfilled sets and empty exercises when finishing', () => {
    const cleaned = cleanExercises([
      { name: 'A', sets: [{ weight: 50, reps: 8 }, { weight: 50, reps: 0 }] },
      { name: 'B', sets: [{ weight: 20, reps: 0 }] },
    ]);
    expect(cleaned).toEqual([{ name: 'A', sets: [{ weight: 50, reps: 8 }] }]);
  });
});
