import type { ExerciseType, LoggedExercise, WorkoutSession, WorkoutSet } from './types';

/** Weight increment per exercise tier (kg). */
const INCREMENT: Record<ExerciseType, number> = { Primary: 2.5, Secondary: 2.5, Isolation: 1 };

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Parse a plan's targetReps ("8", "8-12", "10-15 each side", "AMRAP") into [min, max].
 * Returns null when there is no numeric range.
 */
export function parseRepRange(targetReps?: string | null): [number, number] | null {
  if (!targetReps) return null;
  const match = String(targetReps).match(/(\d+)\s*(?:[-–—~]\s*(\d+))?/);
  if (!match) return null;
  const low = parseInt(match[1], 10);
  const high = match[2] != null ? parseInt(match[2], 10) : low;
  if (low <= 0 || high < low) return null;
  return [low, high];
}

/**
 * e1RM formulas are only trustworthy for low-to-moderate reps. A 30-rep drop
 * set would "predict" an absurd 1RM, so sets above this are not counted.
 */
export const MAX_E1RM_REPS = 12;

/** Brzycki-style e1RM (same formula as the legacy app). Returns 0 for sets it cannot estimate. */
export function calculateE1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0 || reps > MAX_E1RM_REPS) return 0;
  if (reps === 1) return weight;
  return round1(weight * (36 / (37 - reps)));
}

export function bestE1RM(sets: WorkoutSet[]): number {
  return sets.reduce((best, s) => Math.max(best, calculateE1RM(s.weight, s.reps)), 0);
}

export const sessionVolume = (session: Pick<WorkoutSession, 'exercises'>): number =>
  session.exercises.reduce(
    (total, ex) => total + ex.sets.reduce((sum, s) => sum + s.weight * s.reps, 0), 0);

export const countSets = (session: Pick<WorkoutSession, 'exercises'>): number =>
  session.exercises.reduce((total, ex) => total + ex.sets.length, 0);

/** Best e1RM per exercise, derived from history — never stored, so it cannot go stale or be corrupted. */
export function personalRecords(sessions: WorkoutSession[]): Record<string, number> {
  const records: Record<string, number> = {};
  for (const session of sessions) {
    for (const ex of session.exercises) {
      const best = bestE1RM(ex.sets);
      const key = ex.name.toLowerCase();
      if (best > (records[key] ?? 0)) records[key] = best;
    }
  }
  return records;
}

export interface PersonalRecord {
  name: string;
  /** Best estimated 1RM from sets of <= MAX_E1RM_REPS; 0 if the exercise only has high-rep sets. */
  e1rm: number;
  /** Heaviest set ever logged (ties broken by more reps). */
  topWeight: number;
  topReps: number;
  /** Date of the e1RM best, or of the heaviest set when there is no e1RM. */
  date: string;
}

/** Per-exercise records derived from history, best e1RM first. Never stored, so they cannot go stale. */
export function personalRecordDetails(sessions: WorkoutSession[]): PersonalRecord[] {
  const byKey = new Map<string, PersonalRecord & { topDate: string }>();
  for (const session of [...sessions].sort((a, b) => a.timestamp - b.timestamp)) {
    for (const ex of session.exercises) {
      const key = ex.name.toLowerCase();
      const record = byKey.get(key) ?? { name: ex.name, e1rm: 0, topWeight: 0, topReps: 0, date: session.date, topDate: session.date };
      for (const set of ex.sets) {
        if (set.reps <= 0) continue;
        const e1rm = calculateE1RM(set.weight, set.reps);
        if (e1rm > record.e1rm) { record.e1rm = e1rm; record.date = session.date; }
        if (set.weight > record.topWeight || (set.weight === record.topWeight && set.reps > record.topReps)) {
          record.topWeight = set.weight;
          record.topReps = set.reps;
          record.topDate = session.date;
        }
      }
      byKey.set(key, record);
    }
  }
  return [...byKey.values()]
    .map(({ topDate, ...record }) => ({ ...record, date: record.e1rm > 0 ? record.date : topDate }))
    .filter(record => record.topReps > 0) // keeps bodyweight movements (weight 0) too
    .sort((a, b) => b.e1rm - a.e1rm || b.topWeight - a.topWeight);
}

export function e1rmSeries(name: string, sessions: WorkoutSession[]): { date: string; e1rm: number }[] {
  const key = name.toLowerCase();
  return [...sessions]
    .sort((a, b) => a.timestamp - b.timestamp)
    .flatMap(session => {
      const ex = session.exercises.find(e => e.name.toLowerCase() === key);
      const e1rm = ex ? bestE1RM(ex.sets) : 0;
      return e1rm > 0 ? [{ date: session.date, e1rm }] : [];
    });
}

export interface ExerciseHistory {
  weight: number;
  reps: number[];
  /** null when no RPE was logged — "unknown", never "effortless". */
  avgRpe: number | null;
  sets: number;
  date: string;
}

/** Most recent session containing the exercise. Working sets = those at the heaviest weight used. */
export function lastHistory(name: string, sessions: WorkoutSession[]): ExerciseHistory | null {
  const key = name.toLowerCase();
  const ordered = [...sessions].sort((a, b) => b.timestamp - a.timestamp);
  for (const session of ordered) {
    const ex = session.exercises.find((e: LoggedExercise) => e.name.toLowerCase() === key);
    const logged = ex?.sets.filter(s => s.weight > 0 && s.reps > 0) ?? [];
    if (!ex || logged.length === 0) continue;
    const weight = Math.max(...logged.map(s => s.weight));
    const working = logged.filter(s => s.weight === weight);
    const rpes = working.filter(s => s.rpe != null && s.rpe > 0).map(s => s.rpe as number);
    return {
      weight,
      reps: working.map(s => s.reps),
      avgRpe: rpes.length ? round1(rpes.reduce((a, b) => a + b, 0) / rpes.length) : null,
      sets: ex.sets.length,
      date: session.date,
    };
  }
  return null;
}

export type ProgressionAction = 'INCREASE_WEIGHT' | 'INCREASE_REPS' | 'MAINTAIN' | 'DELOAD';

export interface Suggestion {
  action: ProgressionAction;
  weight: number;
  reason: string;
}

/**
 * Double progression against the plan's rep range: add weight only when every
 * working set reached the top of the range (and it did not feel maximal).
 */
export function suggestNext(
  type: ExerciseType,
  history: ExerciseHistory,
  repRange: [number, number] | null,
): Suggestion {
  const { weight, reps, avgRpe } = history;
  const increase = INCREMENT[type];

  if (avgRpe != null && avgRpe >= 10) {
    return { action: 'DELOAD', weight: round1(weight * 0.92), reason: `上次 RPE ${avgRpe}，建議降 8% 重量` };
  }
  if (!repRange) {
    if (avgRpe != null && avgRpe <= 7) {
      return { action: 'INCREASE_WEIGHT', weight: round1(weight + increase), reason: `上次 RPE ${avgRpe}，可加重` };
    }
    return { action: 'MAINTAIN', weight, reason: '維持重量，記錄 RPE' };
  }
  const [, high] = repRange;
  const allAtTop = reps.length > 0 && reps.every(r => r >= high);
  if (allAtTop && (avgRpe == null || avgRpe <= 9)) {
    return { action: 'INCREASE_WEIGHT', weight: round1(weight + increase), reason: `每組都達 ${high} 下，加重` };
  }
  const average = reps.length ? reps.reduce((a, b) => a + b, 0) / reps.length : 0;
  if (average < high) {
    return { action: 'INCREASE_REPS', weight, reason: `同重量把每組推到 ${high} 下` };
  }
  return { action: 'MAINTAIN', weight, reason: '狀態穩定，維持' };
}
