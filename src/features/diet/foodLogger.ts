import type { RowInput } from '../../db/repo';
import { foodFromDraft, foodLogFromFood, foodLogsFromMeal, type FoodDraft } from '../../domain/foodLog';
import type { Food, FoodLog, Meal } from '../../domain/types';

export interface FoodLoggerDeps {
  saveFoodLog: (row: RowInput<FoodLog>) => Promise<unknown>;
  saveFoodLogs: (rows: RowInput<FoodLog>[]) => Promise<unknown>;
  saveFood: (row: RowInput<Food>) => Promise<unknown>;
  newId: () => string;
  now: () => number;
  /** Non-critical failures (e.g. usage counter) are reported here instead of failing the log. */
  warn: (message: string, error: unknown) => void;
}

/**
 * Everything that writes a diet log. The log row is always written FIRST and on
 * its own: bookkeeping that follows (library save, usage counter) can fail
 * without ever costing the user the entry they just made.
 */
export function createFoodLogger(deps: FoodLoggerDeps) {
  async function bestEffort(label: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      deps.warn(label, error);
    }
  }

  async function logLibraryFood(food: Food, amount: number, date: string): Promise<void> {
    await deps.saveFoodLog(foodLogFromFood(food, amount, date, deps.newId(), deps.now()));
    await bestEffort('更新常用次數', () =>
      deps.saveFood({ ...food, timesUsed: food.timesUsed + 1, lastUsed: deps.now() }));
  }

  async function logNewFood(draft: FoodDraft, amount: number, date: string, saveToLibrary: boolean): Promise<void> {
    const now = deps.now();
    const food = foodFromDraft(draft, deps.newId(), now);
    const asFood = { ...food, updatedAt: now, dirty: 0 as const } satisfies Food;
    await deps.saveFoodLog(foodLogFromFood(asFood, amount, date, deps.newId(), now));
    if (saveToLibrary) {
      await bestEffort('存進食物庫', () => deps.saveFood({ ...food, timesUsed: 1, lastUsed: now }));
    }
  }

  async function logMeal(meal: Meal, date: string): Promise<void> {
    await deps.saveFoodLogs(foodLogsFromMeal(meal, date, deps.newId, deps.now()));
  }

  return { logLibraryFood, logNewFood, logMeal };
}
