import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './database';
import { showToast } from './events';
import { createReadModel } from './readModel';
import { withDefaults } from '../domain/nutrition';

const read = createReadModel(db);

/** Live query that reports a failed read (instead of silently showing an empty screen). */
function useRead<T>(label: string, query: () => Promise<T>, deps: unknown[], fallback: T): T {
  return useLiveQuery(
    async () => {
      try {
        return await query();
      } catch (error) {
        console.error(`read ${label} failed`, error);
        showToast('error', `讀取${label}失敗：${error instanceof Error ? error.message : String(error)}`);
        return fallback;
      }
    },
    deps,
    fallback,
  );
}

const NONE: never[] = [];

export const useSessions = () => useRead('訓練紀錄', read.sessions, [], NONE as Awaited<ReturnType<typeof read.sessions>>);
export const useCardio = () => useRead('有氧紀錄', read.cardio, [], NONE as Awaited<ReturnType<typeof read.cardio>>);
export const useBodyLogs = () => useRead('身體紀錄', read.bodyLogs, [], NONE as Awaited<ReturnType<typeof read.bodyLogs>>);
export const useFoods = () => useRead('食物庫', read.foods, [], NONE as Awaited<ReturnType<typeof read.foods>>);
export const useMeals = () => useRead('餐點組合', read.meals, [], NONE as Awaited<ReturnType<typeof read.meals>>);
export const useFoodLogs = (date: string) =>
  useRead('飲食紀錄', () => read.foodLogs(date), [date], NONE as Awaited<ReturnType<typeof read.foodLogs>>);
export const useDaySummaries = (limit: number) =>
  useRead('每日摘要', () => read.daySummaries(limit), [limit], NONE as Awaited<ReturnType<typeof read.daySummaries>>);
export const useSettings = () => useRead('設定', read.settings, [], withDefaults(undefined));
export const useProgress = (programId: string) =>
  useRead('課表進度', () => read.progress(programId), [programId], undefined);
export const useDayType = (date: string) => useRead('日型態', () => read.dayType(date), [date], 'training' as const);
/** undefined = still loading, null = no draft. */
export const useDraft = () => useRead('訓練草稿', read.draft, [], undefined as Awaited<ReturnType<typeof read.draft>> | undefined);
