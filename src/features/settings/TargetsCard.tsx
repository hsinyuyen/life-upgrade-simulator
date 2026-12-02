import { useEffect, useState } from 'react';
import { useSettings } from '../../db/hooks';
import { updateSettings } from '../../db/settingsStore';
import type { DayType, MacroTarget, Settings } from '../../domain/types';
import { Button, Card, NumField, SectionTitle } from '../../ui/controls';

const FIELDS: { key: keyof MacroTarget; label: string }[] = [
  { key: 'calories', label: 'kcal' },
  { key: 'protein', label: '蛋白質' },
  { key: 'carbs', label: '碳水' },
  { key: 'fat', label: '脂肪' },
];

const DAY_LABEL: Record<DayType, string> = { training: '訓練日（高碳）', rest: '休息日（低碳）' };

export function TargetsCard() {
  const saved = useSettings();
  const [targets, setTargets] = useState<Settings['targets']>(saved.targets);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Pick up changes that arrive from the cloud while this screen is open and untouched.
  useEffect(() => setTargets(saved.targets), [saved]);

  const patch = (day: DayType, key: keyof MacroTarget, value: number) =>
    setTargets(prev => ({ ...prev, [day]: { ...prev[day], [key]: value } }));

  const save = async () => {
    setState('saving');
    try {
      await updateSettings(current => ({ ...current, targets }));
      setState('saved');
    } catch (error) {
      console.error('save targets failed', error); // the repository already told the user
      setState('idle');
    }
  };

  return (
    <Card>
      <SectionTitle>每日巨量營養目標</SectionTitle>
      {(Object.keys(DAY_LABEL) as DayType[]).map(day => (
        <div key={day} className="mb-3">
          <p className="mb-1 text-sm">{DAY_LABEL[day]}</p>
          <div className="grid grid-cols-4 gap-2 text-center text-xs text-[var(--muted)]">
            {FIELDS.map(field => (
              <label key={field.key}>
                {field.label}
                <NumField label={`${DAY_LABEL[day]} ${field.label}`} value={targets[day][field.key]} onChange={value => patch(day, field.key, value)} />
              </label>
            ))}
          </div>
        </div>
      ))}
      <Button variant="primary" className="w-full" disabled={state === 'saving'} onClick={save}>
        {state === 'saved' ? '已儲存 ✓' : '儲存目標'}
      </Button>
    </Card>
  );
}
