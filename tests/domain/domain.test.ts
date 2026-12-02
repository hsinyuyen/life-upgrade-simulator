import { describe, expect, it } from 'vitest';
import { addDays, formatDateLabel, localDateStr, parseLocalDate } from '../../src/domain/date';
import {
  bestE1RM, calculateE1RM, e1rmSeries, lastHistory, parseRepRange, personalRecordDetails, personalRecords, suggestNext,
} from '../../src/domain/training';
import { DEFAULT_SETTINGS, scaleFood, sumMacros, withDefaults } from '../../src/domain/nutrition';
import { nextPlanDay, programCounts } from '../../src/domain/program';
import { PROGRAMS } from '../../src/data/catalog';
import type { WorkoutSession } from '../../src/domain/types';

const session = (id: string, timestamp: number, sets: { weight: number; reps: number; rpe?: number }[], name = 'Bench'): WorkoutSession => ({
  id, updatedAt: 1, dirty: 0, date: '2026-01-01', timestamp, label: 'x', bodyParts: [],
  exercises: [{ name, sets }],
});

describe('dates', () => {
  it('uses the local calendar day, not UTC', () => {
    const lateNight = new Date(2026, 0, 5, 23, 30); // local 23:30
    expect(localDateStr(lateNight)).toBe('2026-01-05');
    const earlyMorning = new Date(2026, 0, 5, 0, 10);
    expect(localDateStr(earlyMorning)).toBe('2026-01-05');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('rejects malformed date strings', () => {
    expect(() => parseLocalDate('2026/01/01')).toThrow('Invalid date string');
  });

  it('labels today and yesterday', () => {
    expect(formatDateLabel('2026-03-10', '2026-03-10')).toMatch(/^今天/);
    expect(formatDateLabel('2026-03-09', '2026-03-10')).toMatch(/^昨天/);
    expect(formatDateLabel('2026-03-01', '2026-03-10')).not.toMatch(/今天|昨天/);
  });
});

describe('training math', () => {
  it('parses rep ranges', () => {
    expect(parseRepRange('8-12')).toEqual([8, 12]);
    expect(parseRepRange('10')).toEqual([10, 10]);
    expect(parseRepRange('10-15 each side')).toEqual([10, 15]);
    expect(parseRepRange('AMRAP')).toBeNull();
    expect(parseRepRange(undefined)).toBeNull();
  });

  it('computes e1RM and ignores invalid sets', () => {
    expect(calculateE1RM(100, 1)).toBe(100);
    expect(calculateE1RM(100, 10)).toBeCloseTo(133.3, 1);
    expect(calculateE1RM(0, 10)).toBe(0);
    expect(calculateE1RM(100, 40)).toBe(0);
    expect(bestE1RM([{ weight: 60, reps: 10 }, { weight: 80, reps: 5 }])).toBe(calculateE1RM(80, 5));
  });

  it('derives PRs from history so they cannot go stale', () => {
    const records = personalRecords([
      session('a', 1, [{ weight: 80, reps: 5 }]),
      session('b', 2, [{ weight: 100, reps: 5 }]),
    ]);
    expect(records.bench).toBe(calculateE1RM(100, 5));
  });

  it('does not let high-rep sets inflate e1RM (a 30-rep drop set is not a 164 kg curl)', () => {
    expect(calculateE1RM(32, 30)).toBe(0);
    expect(calculateE1RM(40, 13)).toBe(0);
    expect(calculateE1RM(40, 12)).toBeGreaterThan(0);
    expect(bestE1RM([{ weight: 32, reps: 30 }])).toBe(0);
  });

  it('builds detailed records: best e1RM from low-rep sets, heaviest set, date', () => {
    const records = personalRecordDetails([
      session('a', 1, [{ weight: 100, reps: 5 }, { weight: 60, reps: 12 }]),
      { ...session('b', 2, [{ weight: 110, reps: 3 }]), date: '2026-02-02' },
    ]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ name: 'Bench', topWeight: 110, topReps: 3, date: '2026-02-02' });
    expect(records[0].e1rm).toBe(calculateE1RM(110, 3));
  });

  it('falls back to the heaviest set when an exercise only has high-rep sets, and keeps bodyweight moves', () => {
    const records = personalRecordDetails([
      session('a', 1, [{ weight: 32, reps: 30 }, { weight: 32, reps: 28 }], 'Leg curl drop'),
      session('b', 2, [{ weight: 0, reps: 12 }, { weight: 0, reps: 15 }], 'Pull-up'),
    ]);
    const curl = records.find(r => r.name === 'Leg curl drop')!;
    expect(curl).toMatchObject({ e1rm: 0, topWeight: 32, topReps: 30 });
    const pullUp = records.find(r => r.name === 'Pull-up')!;
    expect(pullUp).toMatchObject({ topWeight: 0, topReps: 15 });
  });

  it('ignores unfilled sets', () => {
    expect(personalRecordDetails([session('a', 1, [{ weight: 50, reps: 0 }])])).toEqual([]);
  });

  it('builds an e1RM series in date order', () => {
    const series = e1rmSeries('bench', [
      session('b', 2, [{ weight: 100, reps: 5 }]),
      session('a', 1, [{ weight: 80, reps: 5 }]),
    ]);
    expect(series.map(p => p.e1rm)).toEqual([calculateE1RM(80, 5), calculateE1RM(100, 5)]);
  });

  it('uses the most recent session by timestamp, working sets only', () => {
    const history = lastHistory('bench', [
      session('old', 1, [{ weight: 50, reps: 10 }]),
      session('new', 9, [{ weight: 20, reps: 15 }, { weight: 80, reps: 8, rpe: 8 }, { weight: 80, reps: 7, rpe: 9 }]),
    ]);
    expect(history).toMatchObject({ weight: 80, reps: [8, 7], avgRpe: 8.5, sets: 3 });
    expect(lastHistory('squat', [])).toBeNull();
  });

  it('suggests more weight only when every set hit the top of the range', () => {
    const base = { avgRpe: 8, sets: 3, date: 'd' };
    expect(suggestNext('Primary', { ...base, weight: 80, reps: [12, 12, 12] }, [8, 12])).toMatchObject({ action: 'INCREASE_WEIGHT', weight: 82.5 });
    expect(suggestNext('Isolation', { ...base, weight: 20, reps: [15, 15] }, [12, 15])).toMatchObject({ weight: 21 });
    expect(suggestNext('Primary', { ...base, weight: 80, reps: [12, 10, 9] }, [8, 12]).action).toBe('INCREASE_REPS');
  });

  it('suggests a deload at RPE 10 and holds when RPE is unknown without a range', () => {
    expect(suggestNext('Primary', { weight: 100, reps: [5], avgRpe: 10, sets: 3, date: 'd' }, [4, 6]).action).toBe('DELOAD');
    expect(suggestNext('Primary', { weight: 100, reps: [5], avgRpe: null, sets: 3, date: 'd' }, null).action).toBe('MAINTAIN');
  });
});

describe('nutrition', () => {
  const rice = { calories: 130, protein: 2.7, carbs: 28, fat: 0.3, basisAmount: 100 };

  it('scales macros by amount', () => {
    expect(scaleFood(rice, 200)).toEqual({ calories: 260, protein: 5.4, carbs: 56, fat: 0.6 });
  });

  it('refuses a zero basis instead of producing NaN', () => {
    expect(() => scaleFood({ ...rice, basisAmount: 0 }, 100)).toThrow('basisAmount');
  });

  it('sums macros and handles an empty day', () => {
    expect(sumMacros([])).toEqual({ calories: 0, protein: 0, carbs: 0, fat: 0 });
    expect(sumMacros([{ calories: 100, protein: 1.1, carbs: 2, fat: 3 }, { calories: 50, protein: 2.2, carbs: 1, fat: 0 }]))
      .toEqual({ calories: 150, protein: 3.3, carbs: 3, fat: 3 });
  });

  it('fills missing settings fields from defaults', () => {
    const merged = withDefaults({ targets: { training: { calories: 2500 } } as never });
    expect(merged.targets.training).toEqual({ ...DEFAULT_SETTINGS.targets.training, calories: 2500 });
    expect(merged.targets.rest).toEqual(DEFAULT_SETTINGS.targets.rest);
    expect(withDefaults(undefined)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('program progress', () => {
  const program = PROGRAMS[0];

  it('starts at week 1 day 1 and moves to the first unfinished day', () => {
    expect(nextPlanDay(program, undefined)).toMatchObject({ week: 1, day: { dayNumber: 1 } });
    const progress = { completed: { '1-1': { at: 1 }, '1-2': { at: 2 } } };
    expect(nextPlanDay(program, progress)).toMatchObject({ week: 1, day: { dayNumber: 3 } });
  });

  it('skips over days marked done out of order and returns null when finished', () => {
    const all = Object.fromEntries(program.weeks.flatMap(w => w.days.map(d => [`${w.weekNumber}-${d.dayNumber}`, { at: 1 }])));
    expect(nextPlanDay(program, { completed: all })).toBeNull();
    expect(programCounts(program, { completed: all })).toEqual({ done: 24, total: 24 });
  });

  it('ships programs with stable ids (progress is stored against them)', () => {
    expect(PROGRAMS.map(p => p.id)).toEqual(['online6', 'block2', 'upperlower']);
    expect(DEFAULT_SETTINGS.activeProgramId).toBe('online6');
  });
});
