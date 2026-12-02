import { useMemo, useState } from 'react';
import { showToast } from '../../db/events';
import { useFoods, useMeals } from '../../db/hooks';
import { newId, saveRow, saveRows } from '../../db/repo';
import { EMPTY_FOOD_DRAFT, type FoodDraft } from '../../domain/foodLog';
import type { Food, Meal } from '../../domain/types';
import type { FoodCandidate } from '../../services/foodLookup';
import { Button, EmptyState, Segmented, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { AmountStep } from './AmountStep';
import { PhotoPane, ScanPane, SearchPane, type FoodLookupApi } from './FoodFinders';
import { createFoodLogger } from './foodLogger';
import { ManualFoodForm } from './ManualFoodForm';

const logger = createFoodLogger({
  saveFoodLog: row => saveRow('foodLogs', row),
  saveFoodLogs: rows => saveRows('foodLogs', rows),
  saveFood: row => saveRow('foods', row),
  newId,
  now: () => Date.now(),
  warn: (label, error) => console.warn(`${label}失敗（不影響這筆紀錄）`, error),
});

type Mode = 'mine' | 'search' | 'photo' | 'scan' | 'manual';

interface Picked {
  draft: FoodDraft;
  library?: Food;
  servingGrams?: number;
}

interface AddFoodSheetProps {
  date: string;
  lookup: FoodLookupApi;
  onClose: () => void;
}

const draftFromFood = (food: Food): FoodDraft => ({
  name: food.name, calories: food.calories, protein: food.protein, carbs: food.carbs, fat: food.fat,
  unit: food.unit, basisAmount: food.basisAmount, barcode: food.barcode,
});

const draftFromCandidate = (c: FoodCandidate): FoodDraft => ({
  name: c.name, calories: c.calories, protein: c.protein, carbs: c.carbs, fat: c.fat,
  unit: 'g', basisAmount: c.basisAmount, barcode: c.barcode,
});

export function AddFoodSheet({ date, lookup, onClose }: AddFoodSheetProps) {
  const [mode, setMode] = useState<Mode>('mine');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [manualBarcode, setManualBarcode] = useState<string | undefined>(undefined);
  const foods = useFoods();
  const meals = useMeals();

  const pickCandidate = (candidate: FoodCandidate) => {
    const known = candidate.barcode ? foods.find(f => f.barcode === candidate.barcode) : undefined;
    setPicked(known
      ? { draft: draftFromFood(known), library: known }
      : { draft: draftFromCandidate(candidate), servingGrams: candidate.servingGrams });
  };

  const confirm = async (amount: number, saveToLibrary: boolean) => {
    if (!picked) return;
    if (picked.library) await logger.logLibraryFood(picked.library, amount, date);
    else await logger.logNewFood(picked.draft, amount, date, saveToLibrary);
    showToast('info', `✅ 已記錄 ${picked.draft.name}`, 2500);
    onClose();
  };

  const logMeal = async (meal: Meal) => {
    try {
      await logger.logMeal(meal, date);
      showToast('info', `✅ 已記錄「${meal.name}」`, 2500);
      onClose();
    } catch (error) {
      console.error('log meal failed', error); // the repository already told the user
    }
  };

  if (picked) {
    return (
      <Sheet title="記錄份量" onClose={onClose}>
        <AmountStep
          food={picked.draft}
          offerSave={!picked.library}
          servingGrams={picked.servingGrams}
          onConfirm={confirm}
          onBack={() => setPicked(null)}
        />
      </Sheet>
    );
  }

  return (
    <Sheet title="加入食物" onClose={onClose}>
      <div className="space-y-3">
        <Segmented<Mode>
          options={[
            { value: 'mine', label: '常用' }, { value: 'search', label: '搜尋' },
            { value: 'photo', label: '拍照' }, { value: 'scan', label: '掃碼' }, { value: 'manual', label: '手動' },
          ]}
          value={mode}
          onChange={next => { setMode(next); setManualBarcode(undefined); }}
        />
        {mode === 'mine' && <MinePane foods={foods} meals={meals} onFood={food => setPicked({ draft: draftFromFood(food), library: food })} onMeal={logMeal} />}
        {mode === 'search' && <SearchPane lookup={lookup} onPick={pickCandidate} />}
        {mode === 'photo' && <PhotoPane lookup={lookup} onPick={pickCandidate} />}
        {mode === 'scan' && (
          <ScanPane
            lookup={lookup}
            onPick={pickCandidate}
            onManual={barcode => { setManualBarcode(barcode); setMode('manual'); }}
          />
        )}
        {mode === 'manual' && (
          <ManualFoodForm
            initial={{ ...EMPTY_FOOD_DRAFT, barcode: manualBarcode }}
            submitLabel="下一步：輸入份量"
            onSubmit={draft => setPicked({ draft })}
          />
        )}
      </div>
    </Sheet>
  );
}

interface MinePaneProps {
  foods: Food[];
  meals: Meal[];
  onFood: (food: Food) => void;
  onMeal: (meal: Meal) => void;
}

function MinePane({ foods, meals, onFood, onMeal }: MinePaneProps) {
  const [filter, setFilter] = useState('');
  const shown = useMemo(
    () => foods.filter(f => f.name.toLowerCase().includes(filter.trim().toLowerCase())),
    [foods, filter],
  );

  return (
    <div className="space-y-3">
      {meals.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-[var(--muted)]">一鍵記錄整餐</p>
          {meals.map(meal => (
            <Button key={meal.id} className="w-full text-left" onClick={() => onMeal(meal)}>
              {meal.name}
              <span className="ml-2 text-xs text-[var(--muted)]">
                {Math.round(meal.items.reduce((s, i) => s + i.calories, 0))} kcal · {meal.items.length} 項
              </span>
            </Button>
          ))}
        </div>
      )}
      {foods.length === 0 ? (
        <EmptyState>食物庫還是空的。用「搜尋 / 掃碼 / 手動」加入食物後，下次就能在這裡直接選。</EmptyState>
      ) : (
        <>
          <TextField label="篩選食物庫" value={filter} onChange={setFilter} placeholder="篩選我的食物…" />
          <ul className="divide-y divide-[var(--line)]">
            {shown.map(food => (
              <li key={food.id}>
                <button type="button" className="w-full py-3 text-left" onClick={() => onFood(food)}>
                  <span className="block">{food.name}</span>
                  <span className="text-xs text-[var(--muted)]">
                    每 {food.basisAmount}{food.unit}：{food.calories} kcal · P{food.protein} C{food.carbs} F{food.fat}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
