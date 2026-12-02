import { useState } from 'react';
import { useFoods, useMeals } from '../../db/hooks';
import { deleteRow, newId, saveRow } from '../../db/repo';
import { EMPTY_FOOD_DRAFT, foodFromDraft, type FoodDraft } from '../../domain/foodLog';
import { toMealItem } from '../../domain/nutrition';
import type { Food, Meal, MealItem } from '../../domain/types';
import { Button, Card, EmptyState, SectionTitle, Segmented, TextField, NumField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { ManualFoodForm } from './ManualFoodForm';

type View = 'foods' | 'meals';

export function LibraryTab() {
  const [view, setView] = useState<View>('foods');
  return (
    <div className="space-y-3">
      <Segmented<View> options={[{ value: 'foods', label: '食物' }, { value: 'meals', label: '整餐組合' }]} value={view} onChange={setView} />
      {view === 'foods' ? <FoodList /> : <MealList />}
    </div>
  );
}

const toDraft = (f: Food): FoodDraft => ({
  name: f.name, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat,
  unit: f.unit, basisAmount: f.basisAmount, barcode: f.barcode,
});

function FoodList() {
  const foods = useFoods();
  const [editing, setEditing] = useState<Food | 'new' | null>(null);

  const save = async (draft: FoodDraft) => {
    try {
      const existing = editing && editing !== 'new' ? editing : undefined;
      await saveRow('foods', foodFromDraft(draft, existing?.id ?? newId(), Date.now(), existing));
      setEditing(null);
    } catch (error) {
      console.error('save food failed', error); // the repository already told the user
    }
  };

  const remove = async (food: Food) => {
    if (!window.confirm(`從食物庫刪除「${food.name}」？（已記錄的飲食不受影響）`)) return;
    await deleteRow('foods', food.id).catch(error => console.error(error));
  };

  return (
    <>
      <Button className="w-full" onClick={() => setEditing('new')}>＋ 新增食物</Button>
      {foods.length === 0 ? (
        <EmptyState>食物庫是空的</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-[var(--line)]">
            {foods.map(food => (
              <li key={food.id} className="flex items-center justify-between gap-2 py-2">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(food)}>
                  <span className="block truncate">{food.name}</span>
                  <span className="text-xs text-[var(--muted)]">
                    每 {food.basisAmount}{food.unit}：{food.calories} kcal · P{food.protein} C{food.carbs} F{food.fat}
                  </span>
                </button>
                <button type="button" onClick={() => { void remove(food); }} className="shrink-0 px-2 text-[var(--muted)]" aria-label={`刪除 ${food.name}`}>×</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {editing && (
        <Sheet title={editing === 'new' ? '新增食物' : '編輯食物'} onClose={() => setEditing(null)}>
          <ManualFoodForm initial={editing === 'new' ? EMPTY_FOOD_DRAFT : toDraft(editing)} submitLabel="儲存" onSubmit={save} />
        </Sheet>
      )}
    </>
  );
}

function MealList() {
  const meals = useMeals();
  const foods = useFoods();
  const [editing, setEditing] = useState<Meal | 'new' | null>(null);

  const remove = async (meal: Meal) => {
    if (!window.confirm(`刪除整餐組合「${meal.name}」？`)) return;
    await deleteRow('meals', meal.id).catch(error => console.error(error));
  };

  return (
    <>
      <Button className="w-full" onClick={() => setEditing('new')} disabled={foods.length === 0}>＋ 新增整餐組合</Button>
      {foods.length === 0 && <p className="text-center text-xs text-[var(--muted)]">先在「食物」加入幾樣食物才能組合</p>}
      {meals.length === 0 ? (
        <EmptyState>還沒有整餐組合。把固定吃的幾樣食物存成一餐，之後一鍵記錄。</EmptyState>
      ) : (
        meals.map(meal => (
          <Card key={meal.id}>
            <div className="flex items-start justify-between gap-2">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(meal)}>
                <p className="font-semibold">{meal.name}</p>
                <p className="text-xs text-[var(--muted)]">
                  {meal.items.map(i => `${i.name} ${i.amount}${i.unit}`).join('、')}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {Math.round(meal.items.reduce((s, i) => s + i.calories, 0))} kcal · P{Math.round(meal.items.reduce((s, i) => s + i.protein, 0))}
                </p>
              </button>
              <button type="button" onClick={() => { void remove(meal); }} className="px-2 text-[var(--muted)]" aria-label={`刪除 ${meal.name}`}>×</button>
            </div>
          </Card>
        ))
      )}
      {editing && <MealEditor meal={editing === 'new' ? null : editing} foods={foods} onClose={() => setEditing(null)} />}
    </>
  );
}

/** One meal line. `foodId` links to the library when possible; otherwise the stored item is scaled proportionally. */
interface Line { foodId: string; base: MealItem; amount: number }

const scaleItem = (item: MealItem, amount: number): MealItem => {
  const factor = item.amount > 0 ? amount / item.amount : 0;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    ...item, amount,
    calories: Math.round(item.calories * factor),
    protein: round1(item.protein * factor), carbs: round1(item.carbs * factor), fat: round1(item.fat * factor),
  };
};

function MealEditor({ meal, foods, onClose }: { meal: Meal | null; foods: Food[]; onClose: () => void }) {
  const [name, setName] = useState(meal?.name ?? '');
  const [lines, setLines] = useState<Line[]>(() =>
    (meal?.items ?? []).map(item => ({
      foodId: foods.find(f => f.name === item.name)?.id ?? '',
      base: item,
      amount: item.amount,
    })));
  const [pickId, setPickId] = useState('');

  const items = lines.flatMap(line => {
    if (!(line.amount > 0)) return [];
    const food = foods.find(f => f.id === line.foodId);
    return [food ? toMealItem(food, line.amount) : scaleItem(line.base, line.amount)];
  });

  const save = async () => {
    try {
      await saveRow('meals', { id: meal?.id ?? newId(), name: name.trim(), items });
      onClose();
    } catch (error) {
      console.error('save meal failed', error); // the repository already told the user
    }
  };

  const addLine = () => {
    const food = foods.find(f => f.id === pickId);
    if (!food) return;
    setLines(prev => [...prev, { foodId: food.id, base: toMealItem(food, food.basisAmount), amount: food.basisAmount }]);
    setPickId('');
  };

  return (
    <Sheet title={meal ? '編輯整餐' : '新增整餐'} onClose={onClose}>
      <div className="space-y-3">
        <TextField label="整餐名稱" value={name} onChange={setName} placeholder="例：乳清MIX" />
        <SectionTitle>內容</SectionTitle>
        {lines.map((line, index) => (
          <div key={`${line.base.name}-${index}`} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm">{line.base.name}</span>
            <div className="w-24">
              <NumField label={`${line.base.name}份量`} value={line.amount} onChange={amount => setLines(prev => prev.map((l, i) => (i === index ? { ...l, amount } : l)))} />
            </div>
            <span className="w-6 text-xs text-[var(--muted)]">{line.base.unit}</span>
            <button type="button" onClick={() => setLines(prev => prev.filter((_, i) => i !== index))} className="px-1 text-[var(--muted)]" aria-label="移除">×</button>
          </div>
        ))}
        <div className="flex gap-2">
          <select
            aria-label="選擇食物"
            value={pickId}
            onChange={event => setPickId(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2 py-2"
          >
            <option value="">選擇食物…</option>
            {foods.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <Button onClick={addLine} disabled={!pickId}>加入</Button>
        </div>
        <p className="text-sm text-[var(--muted)]">
          合計 {Math.round(items.reduce((s, i) => s + i.calories, 0))} kcal · 蛋白 {Math.round(items.reduce((s, i) => s + i.protein, 0))}g
        </p>
        <Button variant="primary" className="w-full" disabled={!name.trim() || items.length === 0} onClick={save}>儲存</Button>
      </div>
    </Sheet>
  );
}
