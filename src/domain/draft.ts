import { lastHistory, parseRepRange, suggestNext } from './training';
import type {
  LoggedExercise, PlanRef, ProgramDay, TrainingProgram, WorkoutDraft, WorkoutSession, WorkoutSet,
} from './types';

/** Empty set row: reps 0 means "not filled in yet" and is dropped when the workout is finished. */
export const blankSet = (weight = 0): WorkoutSet => ({ weight, reps: 0 });

const isFilled = (set: WorkoutSet): boolean => set.reps > 0;

export function emptyDraft(now: number, label = '自由訓練'): WorkoutDraft {
  return { id: 'current', startedAt: now, label, bodyParts: [], exercises: [], notes: '', updatedAt: now };
}

/** Pre-fill one exercise with progression-aware starting weights from the user's own history. */
export function buildPlannedExercise(
  program: ProgramDay['exercises'][number],
  history: WorkoutSession[],
): LoggedExercise {
  const last = lastHistory(program.name, history);
  const suggested = last
    ? suggestNext(program.exerciseType, last, parseRepRange(program.targetReps)).weight
    : program.targetWeight ?? 0;
  return {
    name: program.name,
    sets: Array.from({ length: Math.max(1, program.targetSets) }, () => blankSet(suggested)),
    targetSets: program.targetSets,
    targetReps: program.targetReps,
    targetWeight: program.targetWeight,
    notes: program.notes || undefined,
    prescription: program.prescription,
    supersetGroup: program.supersetGroup,
  };
}

export function buildDraftFromPlan(
  program: TrainingProgram,
  week: number,
  dayNumber: number,
  history: WorkoutSession[],
  now: number,
): WorkoutDraft {
  const day = program.weeks.find(w => w.weekNumber === week)?.days.find(d => d.dayNumber === dayNumber);
  if (!day) throw new Error(`找不到課表 ${program.name} 的第 ${week} 週第 ${dayNumber} 天`);
  const planRef: PlanRef = { programId: program.id, week, day: dayNumber };
  return {
    id: 'current',
    startedAt: now,
    label: day.label,
    bodyParts: [...day.bodyParts],
    exercises: day.exercises.map(ex => buildPlannedExercise(ex, history)),
    notes: '',
    planRef,
    updatedAt: now,
  };
}

/** Drop unfilled sets and exercises with nothing logged. */
export function cleanExercises(exercises: LoggedExercise[]): LoggedExercise[] {
  return exercises
    .map(ex => ({ ...ex, sets: ex.sets.filter(isFilled) }))
    .filter(ex => ex.sets.length > 0);
}

export const hasLoggedSets = (draft: Pick<WorkoutDraft, 'exercises'>): boolean =>
  draft.exercises.some(ex => ex.sets.some(isFilled));
