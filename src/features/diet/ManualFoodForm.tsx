import { useState } from 'react';
import { isFoodDraftValid, type FoodDraft } from '../../domain/foodLog';
import type { AmountUnit } from '../../domain/types';
import { Button, NumField, Segmented, TextField } from '../../ui/controls';

interface ManualFoodFormProps {
  initial: FoodDraft;
  submitLabel: string;
  onSubmit: (draft: FoodDraft) => void;
}

/** Food label form: macros are "per basis amount" (e.g. per 100 g, or per 1 份). */
export function ManualFoodForm({ initial, submitLabel, onSubmit }: ManualFoodFormProps) {
  const [draft, setDraft] = useState(initial);
  const patch = (change: Partial<FoodDraft>) => setDraft(prev => ({ ...prev, ...change }));
  const unitText = draft.unit === 'g' ? 'g' : '份';

  const changeUnit = (unit: AmountUnit) => patch({ unit, basisAmount: unit === 'g' ? 100 : 1 });

  return (
    <div className="space-y-3">
      <TextField label="食物名稱" value={draft.name} onChange={name => patch({ name })} placeholder="食物名稱" />
      <Segmented<AmountUnit>
        options={[{ value: 'g', label: '以克計（每 N g）' }, { value: '份', label: '以份計（每 1 份）' }]}
        value={draft.unit}
        onChange={changeUnit}
      />
      <div className="grid grid-cols-5 gap-2 text-center text-xs text-[var(--muted)]">
        <label>每 ({unitText})<NumField label="基準份量" value={draft.basisAmount} onChange={basisAmount => patch({ basisAmount })} /></label>
        <label>kcal<NumField label="熱量" value={draft.calories} onChange={calories => patch({ calories })} /></label>
        <label>蛋白<NumField label="蛋白質" value={draft.protein} onChange={protein => patch({ protein })} /></label>
        <label>碳水<NumField label="碳水" value={draft.carbs} onChange={carbs => patch({ carbs })} /></label>
        <label>脂肪<NumField label="脂肪" value={draft.fat} onChange={fat => patch({ fat })} /></label>
      </div>
      <Button variant="primary" className="w-full" disabled={!isFoodDraftValid(draft)} onClick={() => onSubmit(draft)}>
        {submitLabel}
      </Button>
    </div>
  );
}
