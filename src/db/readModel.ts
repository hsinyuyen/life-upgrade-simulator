import type { AppDatabase } from './database';
import { dayTypeKey, progressKey } from './repo';
import { withDefaults } from '../domain/nutrition';
import type {
  BodyLog, CardioSession, DayType, Food, FoodLog, KvRow, Meal, ProgramProgress, Settings,
  WorkoutDraft, WorkoutSession,
} from '../domain/types';

/**
 * Read side of the app. Plain async functions over a database so they can be
 * tested without React; hooks.ts subscribes the UI to them with live queries.
 * Soft-deleted rows are filtered out here, once.
 */

export interface DaySummary {
  date: string;
  calories: number;
  protein: number;
}

const alive = <T extends { deleted?: 0 | 1 }>(row: T): boolean => !row.deleted;

export function createReadModel(database: AppDatabase) {
  async function kvValue<T>(key: string): Promise<T | undefined> {
    const row = (await database.kv.get(key)) as KvRow<T> | undefined;
    return row && alive(row) ? row.value : undefined;
  }

  return {
    sessions: async (): Promise<WorkoutSession[]> =>
      (await database.sessions.toArray()).filter(alive).sort((a, b) => b.timestamp - a.timestamp),

    cardio: async (): Promise<CardioSession[]> =>
      (await database.cardio.toArray()).filter(alive).sort((a, b) => b.timestamp - a.timestamp),

    bodyLogs: async (): Promise<BodyLog[]> =>
      (await database.bodyLogs.toArray()).filter(alive).sort((a, b) => b.date.localeCompare(a.date)),

    foods: async (): Promise<Food[]> =>
      (await database.foods.toArray()).filter(alive).sort((a, b) => b.lastUsed - a.lastUsed),

    meals: async (): Promise<Meal[]> =>
      (await database.meals.toArray()).filter(alive).sort((a, b) => a.name.localeCompare(b.name)),

    foodLogs: async (date: string): Promise<FoodLog[]> =>
      (await database.foodLogs.where('date').equals(date).toArray()).filter(alive).sort((a, b) => a.timestamp - b.timestamp),

    /** Logged days with their totals, newest first. */
    daySummaries: async (limit: number): Promise<DaySummary[]> => {
      const byDate = new Map<string, { calories: number; protein: number }>();
      for (const log of (await database.foodLogs.toArray()).filter(alive)) {
        const entry = byDate.get(log.date) ?? { calories: 0, protein: 0 };
        byDate.set(log.date, { calories: entry.calories + log.calories, protein: entry.protein + log.protein });
      }
      return [...byDate.entries()]
        .map(([date, totals]) => ({ date, ...totals }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, limit);
    },

    settings: async (): Promise<Settings> => withDefaults(await kvValue<Partial<Settings>>('settings')),

    progress: (programId: string): Promise<ProgramProgress | undefined> =>
      kvValue<ProgramProgress>(progressKey(programId)),

    dayType: async (date: string): Promise<DayType> => (await kvValue<DayType>(dayTypeKey(date))) ?? 'training',

    draft: async (): Promise<WorkoutDraft | null> => (await database.drafts.get('current')) ?? null,

    /** Number of live (not deleted) records per area, for the "data on this phone" panel. */
    counts: async (): Promise<Record<string, number>> => {
      const live = async (rows: Promise<{ deleted?: 0 | 1 }[]>) => (await rows).filter(alive).length;
      return {
        訓練: await live(database.sessions.toArray()),
        有氧: await live(database.cardio.toArray()),
        飲食記錄: await live(database.foodLogs.toArray()),
        身體紀錄: await live(database.bodyLogs.toArray()),
        食物庫: await live(database.foods.toArray()),
      };
    },
  };
}

export type ReadModel = ReturnType<typeof createReadModel>;
