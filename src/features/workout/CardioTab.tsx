import { useState } from 'react';
import { getTodayCardioPlan } from '../../data/programs';
import { useCardio } from '../../db/hooks';
import { deleteRow, newId, saveRow } from '../../db/repo';
import { buildCardioInput, EMPTY_CARDIO_FORM, isCardioFormValid, type CardioForm, type CardioInput } from '../../domain/cardio';
import type { CardioType } from '../../domain/types';
import { Button, Card, EmptyState, NumField, SectionTitle, TextField } from '../../ui/controls';

const TYPES: CardioType[] = ['LISS', 'HIIT', 'Conditioning', 'Sport'];

interface CardioFormCardProps {
  onSave: (input: CardioInput) => Promise<void>;
  idFactory?: () => string;
  clock?: () => Date;
}

/** The entry form. Persistence is injected so the form itself has no knowledge of the database. */
export function CardioFormCard({ onSave, idFactory = newId, clock = () => new Date() }: CardioFormCardProps) {
  const [form, setForm] = useState<CardioForm>(EMPTY_CARDIO_FORM);
  const [saving, setSaving] = useState(false);
  const patch = (change: Partial<CardioForm>) => setForm(prev => ({ ...prev, ...change }));

  const submit = async () => {
    const input = buildCardioInput(form, idFactory(), clock());
    if (!input) return;
    setSaving(true);
    try {
      await onSave(input);
      setForm(prev => ({ ...EMPTY_CARDIO_FORM, type: prev.type }));
    } catch (error) {
      // The form keeps its values so nothing typed is lost; the repository already told the user why.
      console.error('save cardio failed', error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <SectionTitle>新增有氧</SectionTitle>
      <div className="mb-2 flex flex-wrap gap-2">
        {TYPES.map(type => (
          <button
            key={type}
            type="button"
            onClick={() => patch({ type })}
            data-active={type === form.type}
            className="chip px-3 py-1 text-sm"
          >
            {type}
          </button>
        ))}
      </div>
      <TextField label="活動內容" value={form.activity} onChange={activity => patch({ activity })} placeholder="例：上坡走路 速度3.5 坡度12" />
      <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs text-[var(--muted)]">
        <label>分鐘<NumField label="分鐘" value={form.minutes} onChange={minutes => patch({ minutes })} placeholder="30" /></label>
        <label>消耗 kcal<NumField label="消耗熱量" value={form.kcal} onChange={kcal => patch({ kcal })} placeholder="-" /></label>
        <label>平均心率<NumField label="平均心率" value={form.heartRate} onChange={heartRate => patch({ heartRate })} placeholder="-" /></label>
      </div>
      <Button variant="primary" className="mt-3 w-full" onClick={submit} disabled={saving || !isCardioFormValid(form)}>
        {saving ? '儲存中…' : '儲存有氧'}
      </Button>
    </Card>
  );
}

export function CardioTab() {
  const sessions = useCardio();
  const plan = getTodayCardioPlan();

  const remove = async (id: string, label: string) => {
    if (!window.confirm(`刪除有氧紀錄「${label}」？`)) return;
    await deleteRow('cardio', id).catch(error => console.error(error));
  };

  return (
    <div className="space-y-3">
      {plan && (
        <Card>
          <SectionTitle>今天的有氧計畫</SectionTitle>
          <p className="font-semibold">{plan.label} · {plan.durationMin} 分鐘</p>
          <p className="mt-1 text-xs text-[var(--muted)]">{plan.intensity}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">{plan.options.join(' / ')}</p>
        </Card>
      )}

      <CardioFormCard onSave={async input => { await saveRow('cardio', input); }} />

      {sessions.length === 0 ? (
        <EmptyState>還沒有有氧紀錄</EmptyState>
      ) : (
        <Card>
          <SectionTitle>最近紀錄</SectionTitle>
          <ul className="divide-y divide-[var(--line)]">
            {sessions.slice(0, 30).map(s => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{s.activity}</span>
                  <span className="text-xs text-[var(--muted)]">
                    {s.date} · {s.type} · {s.durationMinutes} 分{s.caloriesBurned ? ` · ${s.caloriesBurned} kcal` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => { void remove(s.id, s.activity); }} className="shrink-0 px-2 text-[var(--muted)]" aria-label={`刪除 ${s.activity}`}>×</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
