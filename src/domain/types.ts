// Domain types for the v2 app (workout + diet only).
//
// This module is declarations only: no I/O and no failure paths, so there is
// nothing to handle here. Validation of persisted data lives in src/db/.
//
// Every persisted record is a flat row with its own id: appending or editing
// one record can never overwrite any other record.

export type BodyPart = 'chest' | 'back' | 'shoulder' | 'arm' | 'leg' | 'core' | 'cardio';

export const BODY_PARTS: { key: BodyPart; label: string }[] = [
  { key: 'chest', label: '胸' },
  { key: 'back', label: '背' },
  { key: 'shoulder', label: '肩' },
  { key: 'arm', label: '手臂' },
  { key: 'leg', label: '腿' },
  { key: 'core', label: '核心' },
  { key: 'cardio', label: '有氧' },
];

export type ExerciseType = 'Primary' | 'Secondary' | 'Isolation';
export type TrainingPhase = 'Bulk' | 'Cut' | 'Recomp';
export type ExerciseTier = 'core' | 'standard' | 'optional';

// ── Training program (read-only, shipped in code) ───────────────────────────

export interface ProgramExercise {
  name: string;
  exerciseType: ExerciseType;
  targetSets: number;
  targetReps: string;
  targetRPE: number;
  targetWeight?: number;
  targetMuscles: BodyPart[];
  notes?: string;
  prescription?: string;
  supersetGroup?: string;
  tier?: ExerciseTier;
}

export interface ProgramDay {
  dayNumber: number;
  label: string;
  bodyParts: BodyPart[];
  exercises: ProgramExercise[];
  completed?: boolean;
}

export interface ProgramWeek {
  weekNumber: number;
  isDeload: boolean;
  volumeLevel: string;
  days: ProgramDay[];
}

export interface TrainingProgram {
  id: string;
  name: string;
  /** Short label for the program picker (falls back to `name`). */
  shortName?: string;
  phase: TrainingPhase;
  totalWeeks: number;
  daysPerWeek: number;
  splitType: string;
  specialization: BodyPart[];
  weeks: ProgramWeek[];
  createdAt: number;
  aiNotes: string;
  currentWeek: number;
  currentDayInWeek: number;
  iterationCount: number;
}

// ── Persisted rows ──────────────────────────────────────────────────────────

/** Fields every synced row carries. Managed by the repository, never by UI code. */
export interface SyncMeta {
  id: string;
  updatedAt: number;
  /** 1 = has local changes not yet confirmed by the cloud. */
  dirty: 0 | 1;
  /** 1 = soft-deleted (tombstone, so deletes sync too). */
  deleted?: 0 | 1;
}

export interface WorkoutSet {
  weight: number;
  reps: number;
  rpe?: number;
}

export interface LoggedExercise {
  name: string;
  sets: WorkoutSet[];
  targetSets?: number;
  targetReps?: string;
  targetWeight?: number;
  notes?: string;
  prescription?: string;
  supersetGroup?: string;
}

export interface PlanRef {
  programId: string;
  week: number;
  day: number;
}

export interface WorkoutSession extends SyncMeta {
  date: string; // YYYY-MM-DD (local)
  timestamp: number;
  label: string;
  bodyParts: BodyPart[];
  exercises: LoggedExercise[];
  notes?: string;
  planRef?: PlanRef;
}

export type CardioType = 'LISS' | 'HIIT' | 'Conditioning' | 'Sport';

export interface CardioSession extends SyncMeta {
  date: string;
  timestamp: number;
  type: CardioType;
  activity: string;
  durationMinutes: number;
  caloriesBurned?: number;
  avgHeartRate?: number;
  distanceKm?: number;
  rpe?: number;
  notes?: string;
}

export interface BodyLog extends SyncMeta {
  date: string;
  weight: number;
  bodyFat?: number;
  muscleMass?: number;
  notes?: string;
}

export type AmountUnit = 'g' | '份';

/** A food in the library. Macros are for `basisAmount` of `unit`. */
export interface Food extends SyncMeta {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  unit: AmountUnit;
  basisAmount: number;
  barcode?: string;
  timesUsed: number;
  lastUsed: number;
}

/** One logged food. Macros are already scaled to `amount`, so history never shifts if the library is edited. */
export interface FoodLog extends SyncMeta {
  date: string;
  timestamp: number;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  amount: number;
  unit: AmountUnit;
  foodId?: string;
}

export interface MealItem {
  name: string;
  amount: number;
  unit: AmountUnit;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** A saved combination of foods that can be logged in one tap. */
export interface Meal extends SyncMeta {
  name: string;
  items: MealItem[];
}

export type DayType = 'training' | 'rest';

export interface MacroTarget {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Settings {
  targets: Record<DayType, MacroTarget>;
  height?: number;
  activeProgramId: string;
}

/** Completion map for one program, keyed "week-day". */
export interface ProgramProgress {
  completed: Record<string, { at: number; sessionId?: string }>;
}

export interface KvRow<T = unknown> extends SyncMeta {
  /** Same value as id; kept so rows read naturally ("settings", "dayType:2026-01-01"). */
  key: string;
  value: T;
}

/** In-progress workout, persisted on every change so an app kill loses nothing. Local only. */
export interface WorkoutDraft {
  id: 'current';
  startedAt: number;
  label: string;
  bodyParts: BodyPart[];
  exercises: LoggedExercise[];
  notes: string;
  planRef?: PlanRef;
  updatedAt: number;
}

export type SyncTable = 'sessions' | 'cardio' | 'bodyLogs' | 'foods' | 'foodLogs' | 'meals' | 'kv';

export const SYNC_TABLES: SyncTable[] = ['sessions', 'cardio', 'bodyLogs', 'foods', 'foodLogs', 'meals', 'kv'];
