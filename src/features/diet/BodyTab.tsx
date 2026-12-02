import { useState } from 'react';
import { useBodyLogs, useDaySummaries, useSettings } from '../../db/hooks';
import { deleteRow, newId, saveRow } from '../../db/repo';
import { localDateStr } from '../../domain/date';
import type { BodyLog } from '../../domain/types';
import { Button, Card, EmptyState, NumField, SectionTitle } from '../../ui/controls';

export function WeightChart({ logs }: { logs: Pick<BodyLog, 'date' | 'weight'>[] }) {
  const points = [...logs].sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
  if (points.length < 2) return null;
  const weights = points.map(p => p.weight);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const span = max - min || 1;
  const width = 300;
  const height = 80;
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - ((p.weight - min) / span) * (height - 10) - 5;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-20 w-full" role="img" aria-label="體重趨勢">
        <polyline points={coords.join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <div className="flex justify-between text-xs text-[var(--muted)]">
        <span>{points[0].date.slice(5)} · {points[0].weight}kg</span>
        <span>{points[points.length - 1].date.slice(5)} · {points[points.length - 1].weight}kg</span>
      </div>
    </div>
  );
}

export function BodyTab() {
  const logs = useBodyLogs();
  const summaries = useDaySummaries(14);
  const settings = useSettings();
  const [weight, setWeight] = useState(0);
  const [bodyFat, setBodyFat] = useState(0);
  const [muscle, setMuscle] = useState(0);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!(weight > 0)) return;
    setSaving(true);
    try {
      await saveRow('bodyLogs', {
        id: newId(),
        date: localDateStr(),
        weight,
        bodyFat: bodyFat > 0 ? bodyFat : undefined,
        muscleMass: muscle > 0 ? muscle : undefined,
      });
      setWeight(0);
      setBodyFat(0);
      setMuscle(0);
    } catch (error) {
      console.error('save body log failed', error); // the repository already told the user
    } finally {
      setSaving(false);
    }
  };

  const remove = async (log: BodyLog) => {
    if (!window.confirm(`刪除 ${log.date} 的身體紀錄？`)) return;
    await deleteRow('bodyLogs', log.id).catch(error => console.error(error));
  };

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle>記錄今天的身體數據</SectionTitle>
        <div className="grid grid-cols-3 gap-2 text-center text-xs text-[var(--muted)]">
          <label>體重 kg<NumField label="體重" value={weight} onChange={setWeight} placeholder="81" /></label>
          <label>體脂 %<NumField label="體脂" value={bodyFat} onChange={setBodyFat} placeholder="-" /></label>
          <label>肌肉 kg<NumField label="肌肉量" value={muscle} onChange={setMuscle} placeholder="-" /></label>
        </div>
        <Button variant="primary" className="mt-3 w-full" onClick={save} disabled={saving || !(weight > 0)}>
          {saving ? '儲存中…' : '儲存'}
        </Button>
      </Card>

      {logs.length > 1 && <Card><SectionTitle>體重趨勢</SectionTitle><WeightChart logs={logs} /></Card>}

      {logs.length === 0 ? (
        <EmptyState>還沒有身體紀錄</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-[var(--line)]">
            {logs.slice(0, 30).map(log => (
              <li key={log.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  <span className="text-[var(--muted)]">{log.date}</span>
                  <span className="ml-3 font-semibold">{log.weight} kg</span>
                  {log.bodyFat != null && <span className="ml-2 text-[var(--muted)]">{log.bodyFat}%</span>}
                  {log.muscleMass != null && <span className="ml-2 text-[var(--muted)]">肌 {log.muscleMass}kg</span>}
                </span>
                <button type="button" onClick={() => { void remove(log); }} className="px-2 text-[var(--muted)]" aria-label={`刪除 ${log.date}`}>×</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {summaries.length > 0 && (
        <Card>
          <SectionTitle>最近每日攝取</SectionTitle>
          <ul className="divide-y divide-[var(--line)] text-sm">
            {summaries.map(day => (
              <li key={day.date} className="flex justify-between py-1.5">
                <span className="text-[var(--muted)]">{day.date}</span>
                <span>
                  {day.calories} kcal · P{Math.round(day.protein)}
                  {day.protein >= settings.targets.training.protein && <span className="ml-1 text-[var(--good)]">✓</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
