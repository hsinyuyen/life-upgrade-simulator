import Dexie, { type Table } from 'dexie';
import type {
  BodyLog, CardioSession, Food, FoodLog, KvRow, Meal, WorkoutDraft, WorkoutSession,
} from '../domain/types';

/**
 * Single local database. This is the source of truth for the whole app:
 * the UI reads from it (live queries) and writes go straight into it, so what
 * the user sees is always what is stored. Cloud sync only mirrors it.
 */
export class AppDatabase extends Dexie {
  sessions!: Table<WorkoutSession, string>;
  cardio!: Table<CardioSession, string>;
  bodyLogs!: Table<BodyLog, string>;
  foods!: Table<Food, string>;
  foodLogs!: Table<FoodLog, string>;
  meals!: Table<Meal, string>;
  kv!: Table<KvRow, string>;
  drafts!: Table<WorkoutDraft, string>;

  constructor(name = 'fitness-v2') {
    super(name);
    this.version(1).stores({
      sessions: 'id, date, dirty',
      cardio: 'id, date, dirty',
      bodyLogs: 'id, date, dirty',
      foods: 'id, dirty, barcode',
      foodLogs: 'id, date, dirty',
      meals: 'id, dirty',
      kv: 'id, dirty',
      drafts: 'id',
    });
  }
}

export const db = new AppDatabase();
