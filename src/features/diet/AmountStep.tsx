import { useState } from 'react';
import type { FoodDraft } from '../../domain/foodLog';
import { scaleFood } from '../../domain/nutrition';
import { Button, Card, NumField } from '../../ui/controls';

interface AmountStepProps {
  food: FoodDraft;
  /** Show the "also save to my food library" option (for foods not in the library yet). */
  offerSave: boolean;
  /** Grams in one package serving, when known — adds a quick "1 serving" button. */
  servingGrams?: number;
  onConfirm: (amount: number, saveToLibrary: boolean) => Promise<void>;
  onBack: () => void;
}

const QUICK_G = [50, 100, 150, 200, 300];
const QUICK_SERVING = [0.5, 1, 1.5, 2];

export function AmountStep({ food, offerSave, servingGrams, onConfirm, onBack }: AmountStepProps) {
  const [amount, setAmount] = useState(food.unit === 'g' ? food.basisAmount : 1);
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);

  const preview = amount > 0 ? scaleFood(food, amount) : { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const quick = food.unit === 'g' ? QUICK_G : QUICK_SERVING;

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(amount, offerSave && save);
    } catch (error) {
      // Stay on this step with the amount intact; the repository already showed the error.
      console.error('log food failed', error);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="text-sm text-[var(--muted)]">← 重新選擇</button>
      <Card>
        <p className="font-semibold">{food.name}</p>
        <p className="mt-0.5 text-xs text-[var(--muted)]">
          每 {food.basisAmount}{food.unit}：{food.calories} kcal · P{food.protein} C{food.carbs} F{food.fat}
        </p>
      </Card>

      <div className="flex items-center gap-3">
        <div className="w-32"><NumField label="份量" value={amount} onChange={setAmount} placeholder="份量" /></div>
        <span className="text-[var(--muted)]">{food.unit === 'g' ? '克' : '份'}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {quick.map(q => (
          <button key={q} type="button" onClick={() => setAmount(q)} className="chip px-3 py-1 text-sm">{q}</button>
        ))}
        {servingGrams && food.unit === 'g' && (
          <button type="button" onClick={() => setAmount(servingGrams)} className="chip px-3 py-1 text-sm">
            包裝 1 份 {servingGrams}g
          </button>
        )}
      </div>

      <Card>
        <p className="text-center text-2xl font-semibold">{preview.calories} <span className="text-sm text-[var(--muted)]">kcal</span></p>
        <p className="mt-1 text-center text-sm text-[var(--muted)]">蛋白 {preview.protein}g · 碳水 {preview.carbs}g · 脂肪 {preview.fat}g</p>
      </Card>

      {offerSave && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={save} onChange={event => setSave(event.target.checked)} />
          同時存進我的食物庫
        </label>
      )}
      <Button variant="primary" className="w-full" disabled={busy || !(amount > 0)} onClick={confirm}>
        {busy ? '記錄中…' : '記錄'}
      </Button>
    </div>
  );
}
