import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFoodLogger, type FoodLoggerDeps } from '../../src/features/diet/foodLogger';
import type { Food, Meal } from '../../src/domain/types';

const rice: Food = {
  id: 'f1', updatedAt: 1, dirty: 0, name: 'Rice', calories: 130, protein: 2.7, carbs: 28, fat: 0.3,
  unit: 'g', basisAmount: 100, timesUsed: 2, lastUsed: 1,
};

const draft = { name: 'Egg', calories: 143, protein: 12.6, carbs: 0.7, fat: 9.9, unit: 'g' as const, basisAmount: 100 };

let deps: FoodLoggerDeps;
let seq: number;

beforeEach(() => {
  seq = 0;
  deps = {
    saveFoodLog: vi.fn(async () => undefined),
    saveFoodLogs: vi.fn(async () => undefined),
    saveFood: vi.fn(async () => undefined),
    newId: () => `id-${++seq}`,
    now: () => 5000,
    warn: vi.fn(),
  };
});

describe('logLibraryFood', () => {
  it('writes the log first, then bumps the usage counter', async () => {
    await createFoodLogger(deps).logLibraryFood(rice, 200, '2026-01-02');
    expect(deps.saveFoodLog).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rice', calories: 260, amount: 200, foodId: 'f1' }));
    expect(deps.saveFood).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1', timesUsed: 3, lastUsed: 5000 }));
  });

  it('still succeeds when the usage counter fails (the entry must never be lost)', async () => {
    deps.saveFood = vi.fn(async () => { throw new Error('quota'); });
    await expect(createFoodLogger(deps).logLibraryFood(rice, 100, '2026-01-02')).resolves.toBeUndefined();
    expect(deps.saveFoodLog).toHaveBeenCalledTimes(1);
    expect(deps.warn).toHaveBeenCalledWith('更新常用次數', expect.any(Error));
  });

  it('propagates a failed log write so the UI can keep the amount on screen', async () => {
    deps.saveFoodLog = vi.fn(async () => { throw new Error('disk full'); });
    await expect(createFoodLogger(deps).logLibraryFood(rice, 100, '2026-01-02')).rejects.toThrow('disk full');
    expect(deps.saveFood).not.toHaveBeenCalled();
  });
});

describe('logNewFood', () => {
  it('logs and saves to the library when asked', async () => {
    await createFoodLogger(deps).logNewFood(draft, 100, '2026-01-02', true);
    expect(deps.saveFoodLog).toHaveBeenCalledWith(expect.objectContaining({ name: 'Egg', calories: 143 }));
    expect(deps.saveFood).toHaveBeenCalledWith(expect.objectContaining({ name: 'Egg', timesUsed: 1 }));
  });

  it('only logs when the library option is off', async () => {
    await createFoodLogger(deps).logNewFood(draft, 100, '2026-01-02', false);
    expect(deps.saveFood).not.toHaveBeenCalled();
  });

  it('keeps the log even if saving to the library fails', async () => {
    deps.saveFood = vi.fn(async () => { throw new Error('quota'); });
    await createFoodLogger(deps).logNewFood(draft, 100, '2026-01-02', true);
    expect(deps.saveFoodLog).toHaveBeenCalledTimes(1);
    expect(deps.warn).toHaveBeenCalledWith('存進食物庫', expect.any(Error));
  });
});

describe('logMeal', () => {
  it('writes all items in one batch', async () => {
    const meal: Meal = {
      id: 'm', updatedAt: 1, dirty: 0, name: 'Mix',
      items: [
        { name: 'A', amount: 1, unit: '份', calories: 10, protein: 1, carbs: 1, fat: 1 },
        { name: 'B', amount: 2, unit: '份', calories: 20, protein: 2, carbs: 2, fat: 2 },
      ],
    };
    await createFoodLogger(deps).logMeal(meal, '2026-01-02');
    expect(deps.saveFoodLogs).toHaveBeenCalledTimes(1);
    expect((deps.saveFoodLogs as ReturnType<typeof vi.fn>).mock.calls[0][0]).toHaveLength(2);
  });
});
