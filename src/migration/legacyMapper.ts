import { BACKUP_VERSION, type BackupFile } from '../db/backup';
import { FIXED_MEALS } from '../data/fixedMeals';
import { dayTypeKey, progressKey } from '../db/repo';
import { DEFAULT_SETTINGS } from '../domain/nutrition';
import type {
  BodyLog, CardioSession, Food, FoodLog, KvRow, Meal, ProgramProgress, SyncMeta, SyncTable,
  WorkoutSession,
} from '../domain/types';

/**
 * Converts one legacy `users/{uid}` document (single big doc with everything
 * inside) into a v2 backup. Pure: no I/O, no clock.
 *
 * Idempotent by design: legacy ids are kept and every row's `updatedAt` is
 * derived from the record's own timestamp, so importing twice never creates
 * duplicates and never overwrites edits made after the first import.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- legacy data is untyped JSON */
type Legacy = Record<string, any>;

const PROGRAM_ID_BY_TEMPLATE: Record<string, string> = {
  'tpl-builtin-online6': 'online6',
  'tpl-builtin-upperlower': 'upperlower',
};

export interface LegacyReport {
  sessions: number;
  cardio: number;
  bodyLogs: number;
  foods: number;
  foodLogs: number;
  meals: number;
  completedPlanDays: number;
}

const num = (value: unknown): number | undefined => {
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== '' ? n : undefined;
};

const dateToMillis = (date: string): number => {
  const parsed = new Date(`${date}T12:00:00`).getTime();
  return Number.isFinite(parsed) ? parsed : 1;
};

const meta = (id: string, updatedAt: number): Pick<SyncMeta, 'id' | 'updatedAt' | 'dirty' | 'deleted'> =>
  ({ id, updatedAt: Math.max(1, Math.round(updatedAt)), dirty: 0, deleted: 0 });

const round1 = (n: number): number => Math.round(n * 10) / 10;

function mapProgress(program: Legacy | undefined): {
  progress: ProgramProgress;
  bySessionId: Map<string, { week: number; day: number; label: string }>;
  newest: number;
} {
  const completed: ProgramProgress['completed'] = {};
  const bySessionId = new Map<string, { week: number; day: number; label: string }>();
  let newest = 1;
  for (const week of program?.weeks ?? []) {
    for (const day of week.days ?? []) {
      if (!day.completed) continue;
      const at = num(day.completedAt) ?? 1;
      newest = Math.max(newest, at);
      completed[`${week.weekNumber}-${day.dayNumber}`] = {
        at,
        ...(day.completedSessionId ? { sessionId: String(day.completedSessionId) } : {}),
      };
      if (day.completedSessionId) {
        bySessionId.set(String(day.completedSessionId), { week: week.weekNumber, day: day.dayNumber, label: String(day.label ?? '') });
      }
    }
  }
  return { progress: { completed }, bySessionId, newest };
}

function mapSessions(raw: Legacy[], programId: string, bySessionId: Map<string, { week: number; day: number; label: string }>): WorkoutSession[] {
  return raw.map(s => {
    const planned = bySessionId.get(String(s.id));
    return {
      ...meta(String(s.id), num(s.timestamp) ?? dateToMillis(String(s.date))),
      date: String(s.date),
      timestamp: num(s.timestamp) ?? dateToMillis(String(s.date)),
      label: planned?.label || (s.bodyParts?.length ? `訓練（${s.bodyParts.join('、')}）` : '訓練'),
      bodyParts: s.bodyParts ?? [],
      exercises: (s.exercises ?? []).map((ex: Legacy) => ({
        name: String(ex.name),
        sets: (ex.sets ?? []).map((set: Legacy) => ({
          weight: num(set.weight) ?? 0,
          reps: num(set.reps) ?? 0,
          ...(num(set.rpe) ? { rpe: num(set.rpe) } : {}),
        })),
        ...(ex.sets?.[0]?.targetReps ? { targetReps: String(ex.sets[0].targetReps) } : {}),
        ...(ex.notes ? { notes: String(ex.notes) } : {}),
        ...(ex.prescription ? { prescription: String(ex.prescription) } : {}),
        ...(ex.supersetGroup ? { supersetGroup: String(ex.supersetGroup) } : {}),
      })),
      ...(s.notes ? { notes: String(s.notes) } : {}),
      ...(planned ? { planRef: { programId, week: planned.week, day: planned.day } } : {}),
    };
  });
}

function mapCardio(raw: Legacy[]): CardioSession[] {
  return raw.map(c => ({
    ...meta(String(c.id), num(c.timestamp) ?? dateToMillis(String(c.date))),
    date: String(c.date),
    timestamp: num(c.timestamp) ?? dateToMillis(String(c.date)),
    type: c.type ?? 'LISS',
    activity: String(c.activity ?? ''),
    durationMinutes: num(c.durationMinutes) ?? 0,
    ...(num(c.caloriesBurned) != null ? { caloriesBurned: num(c.caloriesBurned) } : {}),
    ...(num(c.avgHeartRate) != null ? { avgHeartRate: num(c.avgHeartRate) } : {}),
    ...(num(c.distanceKm) != null ? { distanceKm: num(c.distanceKm) } : {}),
    ...(num(c.rpe) != null ? { rpe: num(c.rpe) } : {}),
    ...(c.notes ? { notes: String(c.notes) } : {}),
  }));
}

function mapBodyLogs(raw: Legacy[]): BodyLog[] {
  return raw.map(b => ({
    ...meta(String(b.id), dateToMillis(String(b.date))),
    date: String(b.date),
    weight: num(b.weight) ?? 0,
    ...(num(b.bodyFat) != null ? { bodyFat: num(b.bodyFat) } : {}),
    ...(num(b.muscleMass) != null ? { muscleMass: num(b.muscleMass) } : {}),
    ...(b.notes ? { notes: String(b.notes) } : {}),
  }));
}

function mapFoods(raw: Legacy[]): Food[] {
  return raw.map(f => ({
    ...meta(String(f.id), num(f.createdAt) ?? 1),
    name: String(f.name),
    calories: num(f.calories) ?? 0,
    protein: num(f.protein) ?? 0,
    carbs: num(f.carbs) ?? 0,
    fat: num(f.fat) ?? 0,
    unit: 'g' as const,
    basisAmount: num(f.referenceGrams) ?? 100,
    ...(f.barcode ? { barcode: String(f.barcode) } : {}),
    timesUsed: num(f.timesUsed) ?? 0,
    lastUsed: num(f.createdAt) ?? 1,
  }));
}

/** Legacy entries store macros per portion; the logged amount is `servings` portions. */
function mapFoodLogs(dailyLogs: Legacy[]): FoodLog[] {
  return dailyLogs.flatMap(day =>
    (day.entries ?? []).map((e: Legacy) => {
      const servings = num(e.servings) ?? 1;
      return {
        ...meta(String(e.id), num(e.timestamp) ?? dateToMillis(String(day.date))),
        date: String(day.date),
        timestamp: num(e.timestamp) ?? dateToMillis(String(day.date)),
        name: String(e.name),
        calories: Math.round((num(e.calories) ?? 0) * servings),
        protein: round1((num(e.protein) ?? 0) * servings),
        carbs: round1((num(e.carbs) ?? 0) * servings),
        fat: round1((num(e.fat) ?? 0) * servings),
        amount: servings,
        unit: '份' as const,
      };
    }));
}

/** The two fixed meals from the legacy app, as one-tap meal combinations at their baseline grams. */
export function seedMeals(): { meals: Meal[]; foods: Food[] } {
  const foods: Food[] = [];
  const meals: Meal[] = FIXED_MEALS.map(meal => ({
    ...meta(meal.id, 1),
    name: meal.name,
    items: meal.ingredients.map(ing => {
      const factor = ing.grams / 100;
      return {
        name: ing.name,
        amount: ing.grams,
        unit: 'g' as const,
        calories: Math.round(ing.kcal100 * factor),
        protein: round1(ing.p100 * factor),
        carbs: round1(ing.c100 * factor),
        fat: round1(ing.f100 * factor),
      };
    }),
  }));
  for (const meal of FIXED_MEALS) {
    for (const ing of meal.ingredients) {
      foods.push({
        ...meta(`seed-${ing.name}`, 1),
        name: ing.name, calories: ing.kcal100, protein: ing.p100, carbs: ing.c100, fat: ing.f100,
        unit: 'g', basisAmount: 100, timesUsed: 0, lastUsed: 1,
      });
    }
  }
  return { meals, foods };
}

export function mapLegacyUserDoc(doc: Legacy): { backup: BackupFile; report: LegacyReport } {
  const workout: Legacy = doc.workoutData ?? {};
  const nutrition: Legacy = doc.dietData?.nutritionData ?? {};
  const templateId = String(workout.activeProgramTemplateId ?? 'tpl-builtin-online6');
  const programId = PROGRAM_ID_BY_TEMPLATE[templateId] ?? DEFAULT_SETTINGS.activeProgramId;

  const { progress, bySessionId, newest } = mapProgress(workout.trainingProgram);
  const sessions = mapSessions(workout.sessions ?? [], programId, bySessionId);
  const cardio = mapCardio(workout.cardioSessions ?? []);
  const bodyLogs = mapBodyLogs(doc.dietData?.bodyLogs ?? []);
  const libraryFoods = mapFoods(nutrition.savedFoods ?? []);
  const foodLogs = mapFoodLogs(nutrition.dailyLogs ?? []);

  // Seed the fixed meals; add their ingredients only where the library has no food of that name.
  const seeded = seedMeals();
  const known = new Set(libraryFoods.map(f => f.name));
  const foods = [...libraryFoods, ...seeded.foods.filter(f => !known.has(f.name))];

  const kv: KvRow[] = [
    { ...meta(progressKey(programId), newest), key: progressKey(programId), value: progress },
    {
      ...meta('settings', 1),
      key: 'settings',
      value: { ...DEFAULT_SETTINGS, activeProgramId: programId, height: num(doc.dietData?.profile?.height) ?? DEFAULT_SETTINGS.height },
    },
    ...Object.entries((nutrition.dayTypes ?? {}) as Record<string, string>).map(([date, type]) => ({
      ...meta(dayTypeKey(date), dateToMillis(date)), key: dayTypeKey(date), value: type,
    })),
  ];

  const tables: Record<SyncTable, SyncMeta[]> = {
    sessions, cardio, bodyLogs, foods, foodLogs, meals: seeded.meals, kv,
  };

  return {
    backup: { version: BACKUP_VERSION, exportedAt: 0, tables },
    report: {
      sessions: sessions.length,
      cardio: cardio.length,
      bodyLogs: bodyLogs.length,
      foods: foods.length,
      foodLogs: foodLogs.length,
      meals: seeded.meals.length,
      completedPlanDays: Object.keys(progress.completed).length,
    },
  };
}

/** Parse a legacy export file's text. Throws a readable error if it is not a legacy user document. */
export function parseLegacyExport(text: string): Legacy {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`不是有效的 JSON 檔：${error instanceof Error ? error.message : String(error)}`);
  }
  const doc = raw as Legacy | null;
  if (!doc || typeof doc !== 'object' || !(doc.workoutData || doc.dietData)) {
    throw new Error('不是舊版的資料檔（找不到 workoutData / dietData）');
  }
  return doc;
}
