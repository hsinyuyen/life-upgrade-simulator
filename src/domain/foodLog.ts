import { scaleFood } from './nutrition';
import type { AmountUnit, Food, FoodLog, Meal } from './types';

export type FoodLogInput = Omit<FoodLog, 'updatedAt' | 'dirty' | 'deleted'>;
export type FoodInput = Omit<Food, 'updatedAt' | 'dirty' | 'deleted'>;

/** Log `amount` of a library food. Macros are copied (scaled) so later library edits never rewrite history. */
export function foodLogFromFood(food: Food, amount: number, date: string, id: string, now: number): FoodLogInput {
  if (!(amount > 0)) throw new Error('份量必須大於 0');
  return {
    id,
    date,
    timestamp: now,
    name: food.name,
    ...scaleFood(food, amount),
    amount,
    unit: food.unit,
    foodId: food.id,
  };
}

/** Same entry at a different amount: macros scale proportionally to the old amount. */
export function rescaleFoodLog(log: FoodLog, amount: number): FoodLogInput {
  if (!(amount > 0) || !(log.amount > 0)) throw new Error('份量必須大於 0');
  const factor = amount / log.amount;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const { updatedAt: _u, dirty: _d, deleted: _x, ...rest } = log;
  return {
    ...rest,
    amount,
    calories: Math.round(log.calories * factor),
    protein: round1(log.protein * factor),
    carbs: round1(log.carbs * factor),
    fat: round1(log.fat * factor),
  };
}

/** One log row per item of a saved meal, all stamped with the same moment. */
export function foodLogsFromMeal(meal: Meal, date: string, idFactory: () => string, now: number): FoodLogInput[] {
  return meal.items.map((item, index) => ({
    id: idFactory(),
    date,
    timestamp: now + index, // keeps the meal's own order when sorted by time
    name: item.name,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    amount: item.amount,
    unit: item.unit,
  }));
}

export interface FoodDraft {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  unit: AmountUnit;
  basisAmount: number;
  barcode?: string;
}

export const isFoodDraftValid = (draft: FoodDraft): boolean =>
  draft.name.trim().length > 0 && draft.basisAmount > 0 && draft.calories >= 0;

export function foodFromDraft(draft: FoodDraft, id: string, now: number, existing?: Pick<Food, 'timesUsed' | 'lastUsed'>): FoodInput {
  if (!isFoodDraftValid(draft)) throw new Error('食物需要名稱與大於 0 的基準份量');
  return {
    id,
    name: draft.name.trim(),
    calories: draft.calories,
    protein: draft.protein,
    carbs: draft.carbs,
    fat: draft.fat,
    unit: draft.unit,
    basisAmount: draft.basisAmount,
    barcode: draft.barcode,
    timesUsed: existing?.timesUsed ?? 0,
    lastUsed: existing?.lastUsed ?? now,
  };
}

export const EMPTY_FOOD_DRAFT: FoodDraft = { name: '', calories: 0, protein: 0, carbs: 0, fat: 0, unit: 'g', basisAmount: 100 };
