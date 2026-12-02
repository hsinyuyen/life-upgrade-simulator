import type { AmountUnit, DayType, Food, FoodLog, MacroTarget, MealItem, Settings } from './types';

export interface Macros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export const DEFAULT_SETTINGS: Settings = {
  // 2000 kcal carb cycling: protein fixed, carbs/fat swap between day types.
  targets: {
    training: { calories: 2000, protein: 180, carbs: 200, fat: 53 },
    rest: { calories: 2000, protein: 180, carbs: 110, fat: 93 },
  },
  height: 177,
  activeProgramId: 'online6',
};

/** Macros for `amount` of a food whose label values are per `basisAmount`. */
export function scaleFood(food: Pick<Food, 'calories' | 'protein' | 'carbs' | 'fat' | 'basisAmount'>, amount: number): Macros {
  if (!(food.basisAmount > 0)) throw new Error('Food basisAmount must be greater than 0');
  const factor = amount / food.basisAmount;
  return {
    calories: Math.round(food.calories * factor),
    protein: round1(food.protein * factor),
    carbs: round1(food.carbs * factor),
    fat: round1(food.fat * factor),
  };
}

export function sumMacros(items: Macros[]): Macros {
  const total = items.reduce(
    (acc, m) => ({
      calories: acc.calories + m.calories,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return { calories: Math.round(total.calories), protein: round1(total.protein), carbs: round1(total.carbs), fat: round1(total.fat) };
}

export const totalsOf = (logs: Pick<FoodLog, 'calories' | 'protein' | 'carbs' | 'fat'>[]): Macros => sumMacros(logs);

export const targetFor = (settings: Settings, dayType: DayType): MacroTarget => settings.targets[dayType];

export function toMealItem(food: Food, amount: number): MealItem {
  return { name: food.name, amount, unit: food.unit, ...scaleFood(food, amount) };
}

export const unitLabel = (unit: AmountUnit): string => (unit === 'g' ? 'g' : '份');

/** Merge persisted settings over defaults so older/partial rows never leave a field undefined. */
export function withDefaults(saved: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    targets: {
      training: { ...DEFAULT_SETTINGS.targets.training, ...saved?.targets?.training },
      rest: { ...DEFAULT_SETTINGS.targets.rest, ...saved?.targets?.rest },
    },
  };
}
