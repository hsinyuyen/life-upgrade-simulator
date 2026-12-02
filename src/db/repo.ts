import type { Table } from 'dexie';
import { db as defaultDb, type AppDatabase } from './database';
import { emitLocalChange, showToast } from './events';
import type {
  BodyLog, CardioSession, Food, FoodLog, KvRow, Meal, ProgramProgress, SyncMeta,
  SyncTable, WorkoutSession,
} from '../domain/types';

/**
 * The ONLY write path to the database.
 *
 * - One call touches exactly one row (or one explicit atomic transaction), so
 *   saving a record can never overwrite another record.
 * - Rows are never rewritten from UI state snapshots: callers pass the row they
 *   mean to save, and the repository stamps it.
 * - Failures are always surfaced (via `notifyError`) and re-thrown; nothing is
 *   swallowed.
 *
 * `createRepo` takes its collaborators (database, clock, notifications) so it
 * can be tested against an in-memory database; the exports at the bottom are
 * the instance wired to the real app.
 */

interface RowTypes {
  sessions: WorkoutSession;
  cardio: CardioSession;
  bodyLogs: BodyLog;
  foods: Food;
  foodLogs: FoodLog;
  meals: Meal;
  kv: KvRow;
}

export type RowInput<T> = Omit<T, 'updatedAt' | 'dirty' | 'deleted'>;

type AnyTable = Table<SyncMeta, string>;
type LooseRow = RowInput<SyncMeta> & Record<string, unknown>;

export interface RepoDeps {
  now: () => number;
  notifyError: (message: string) => void;
  onChange: () => void;
}

const defaultDeps: RepoDeps = {
  now: () => Date.now(),
  notifyError: message => showToast('error', message, 12000),
  onChange: emitLocalChange,
};

export const progressKey = (programId: string): string => `progress:${programId}`;
export const dayTypeKey = (date: string): string => `dayType:${date}`;

export function createRepo(database: AppDatabase, overrides: Partial<RepoDeps> = {}) {
  const deps: RepoDeps = { ...defaultDeps, ...overrides };
  const tableOf = (name: SyncTable): AnyTable => database[name] as unknown as AnyTable;

  /** Stamp and write one row; must run inside a transaction covering `table`. */
  async function writeRow(table: AnyTable, row: LooseRow): Promise<SyncMeta> {
    const existing = await table.get(row.id);
    const updatedAt = Math.max(deps.now(), (existing?.updatedAt ?? 0) + 1);
    const stamped = { ...row, updatedAt, dirty: 1 as const, deleted: 0 as const };
    await table.put(stamped);
    return stamped;
  }

  function fail(action: string, error: unknown): never {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    deps.notifyError(`❌ ${action}失敗，資料沒有存進去：${detail}`);
    throw error;
  }

  async function saveRow<K extends SyncTable>(name: K, row: RowInput<RowTypes[K]>): Promise<RowTypes[K]> {
    try {
      const table = tableOf(name);
      const saved = await database.transaction('rw', table, () => writeRow(table, row as LooseRow));
      deps.onChange();
      return saved as RowTypes[K];
    } catch (error) {
      return fail('儲存', error);
    }
  }

  /** Save several rows of one table atomically: all of them are stored, or none. */
  async function saveRows<K extends SyncTable>(name: K, rows: RowInput<RowTypes[K]>[]): Promise<void> {
    if (rows.length === 0) return;
    try {
      const table = tableOf(name);
      await database.transaction('rw', table, async () => {
        for (const row of rows) await writeRow(table, row as LooseRow);
      });
      deps.onChange();
    } catch (error) {
      fail('儲存', error);
    }
  }

  /** Soft delete: keeps a tombstone so the deletion also reaches the cloud. */
  async function deleteRow(name: SyncTable, id: string): Promise<void> {
    try {
      const table = tableOf(name);
      await database.transaction('rw', table, async () => {
        const existing = await table.get(id);
        if (!existing) return;
        await table.put({ ...existing, deleted: 1, dirty: 1, updatedAt: Math.max(deps.now(), existing.updatedAt + 1) });
      });
      deps.onChange();
    } catch (error) {
      fail('刪除', error);
    }
  }

  async function getKv<T>(key: string): Promise<T | undefined> {
    const row = await database.kv.get(key);
    return row && !row.deleted ? (row.value as T) : undefined;
  }

  const setKv = <T,>(key: string, value: T) => saveRow('kv', { id: key, key, value });

  /** Read-modify-write of a program's completion map inside the caller's transaction. */
  async function updateProgress(
    programId: string,
    change: (completed: ProgramProgress['completed']) => ProgramProgress['completed'],
  ): Promise<void> {
    const key = progressKey(programId);
    const current = await database.kv.get(key);
    const progress: ProgramProgress = current && !current.deleted
      ? (current.value as ProgramProgress)
      : { completed: {} };
    await writeRow(database.kv as unknown as AnyTable, {
      id: key, key, value: { completed: change({ ...progress.completed }) },
    });
  }

  /**
   * Finish a workout: write the session, mark the plan day done and clear the
   * draft in ONE transaction. Either all of it is stored or none of it is —
   * the draft is only removed once the session is safely in the database.
   */
  async function commitWorkout(session: RowInput<WorkoutSession>): Promise<void> {
    try {
      await database.transaction('rw', database.sessions, database.kv, database.drafts, async () => {
        await writeRow(database.sessions as unknown as AnyTable, session as LooseRow);
        if (session.planRef) {
          const { programId, week, day } = session.planRef;
          await updateProgress(programId, completed => ({
            ...completed,
            [`${week}-${day}`]: { at: session.timestamp, sessionId: session.id },
          }));
        }
        await database.drafts.delete('current');
      });
      deps.onChange();
    } catch (error) {
      fail('完成訓練', error);
    }
  }

  /**
   * Add completed plan days from another source (e.g. an older import) without
   * removing or replacing any day already recorded here.
   */
  async function mergeProgress(programId: string, incoming: ProgramProgress['completed']): Promise<void> {
    try {
      await database.transaction('rw', database.kv, () =>
        updateProgress(programId, existing => ({ ...incoming, ...existing })));
      deps.onChange();
    } catch (error) {
      fail('合併課表進度', error);
    }
  }

  /** Mark/unmark a plan day by hand (e.g. trained it without logging). */
  async function setPlanDayDone(programId: string, week: number, day: number, done: boolean): Promise<void> {
    try {
      await database.transaction('rw', database.kv, () =>
        updateProgress(programId, completed => {
          if (done) completed[`${week}-${day}`] = { at: deps.now() };
          else delete completed[`${week}-${day}`];
          return completed;
        }));
      deps.onChange();
    } catch (error) {
      fail('更新課表進度', error);
    }
  }

  return { saveRow, saveRows, deleteRow, getKv, setKv, commitWorkout, setPlanDayDone, mergeProgress };
}

const repo = createRepo(defaultDb);

export const newId = (): string => crypto.randomUUID();
export const { saveRow, saveRows, deleteRow, getKv, setKv, commitWorkout, setPlanDayDone, mergeProgress } = repo;
