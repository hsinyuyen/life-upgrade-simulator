import { useState } from 'react';
import { saveRow } from '../../db/repo';
import { rescaleFoodLog } from '../../domain/foodLog';
import type { FoodLog } from '../../domain/types';
import { Button, NumField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

/** Change the amount of an already-logged food; macros scale proportionally. */
export function EditLogSheet({ log, onClose }: { log: FoodLog; onClose: () => void }) {
  const [amount, setAmount] = useState(log.amount);
  const [busy, setBusy] = useState(false);
  const preview = amount > 0 ? rescaleFoodLog(log, amount) : log;

  const save = async () => {
    setBusy(true);
    try {
      await saveRow('foodLogs', rescaleFoodLog(log, amount));
      onClose();
    } catch (error) {
      console.error('edit log failed', error); // the repository already told the user
      setBusy(false);
    }
  };

  return (
    <Sheet title={log.name} onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-32"><NumField label="份量" value={amount} onChange={setAmount} /></div>
          <span className="text-[var(--muted)]">{log.unit === 'g' ? '克' : '份'}</span>
        </div>
        <p className="text-sm text-[var(--muted)]">
          {preview.calories} kcal · P{preview.protein} C{preview.carbs} F{preview.fat}
        </p>
        <Button variant="primary" className="w-full" disabled={busy || !(amount > 0)} onClick={save}>儲存</Button>
      </div>
    </Sheet>
  );
}
