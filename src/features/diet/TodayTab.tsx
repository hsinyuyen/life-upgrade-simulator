import { useState } from 'react';
import { useDayType, useFoodLogs, useSettings } from '../../db/hooks';
import { dayTypeKey, deleteRow, setKv } from '../../db/repo';
import { addDays, formatDateLabel, localDateStr } from '../../domain/date';
import { targetFor, totalsOf } from '../../domain/nutrition';
import type { DayType, FoodLog } from '../../domain/types';
import { Button, Card, EmptyState, Segmented } from '../../ui/controls';
import { AddFoodSheet } from './AddFoodSheet';
import { EditLogSheet } from './EditLogSheet';
import type { FoodLookupApi } from './FoodFinders';
import { MacroSummary } from './MacroSummary';

export function TodayTab({ lookup }: { lookup: FoodLookupApi }) {
  const today = localDateStr();
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FoodLog | null>(null);

  const settings = useSettings();
  const logs = useFoodLogs(date);
  const dayType = useDayType(date);
  const total = totalsOf(logs);

  const changeDayType = (next: DayType) => {
    setKv(dayTypeKey(date), next).catch(error => console.error(error));
  };

  const remove = async (log: FoodLog) => {
    if (!window.confirm(`刪除「${log.name}」這筆？`)) return;
    await deleteRow('foodLogs', log.id).catch(error => console.error(error));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Button small onClick={() => setDate(addDays(date, -1))} aria-label="前一天">‹</Button>
        <button type="button" onClick={() => setDate(today)} className="font-semibold">{formatDateLabel(date, today)}</button>
        <Button small onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="後一天">›</Button>
      </div>

      <Segmented<DayType>
        options={[{ value: 'training', label: '訓練日（高碳）' }, { value: 'rest', label: '休息日（低碳）' }]}
        value={dayType}
        onChange={changeDayType}
      />

      <MacroSummary total={total} target={targetFor(settings, dayType)} />

      <Button variant="primary" className="w-full" onClick={() => setAdding(true)}>＋ 加入食物</Button>

      {logs.length === 0 ? (
        <EmptyState>這天還沒有記錄</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-[var(--line)]">
            {logs.map(log => (
              <li key={log.id} className="flex items-center justify-between gap-2 py-2">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(log)}>
                  <span className="block truncate">{log.name}</span>
                  <span className="text-xs text-[var(--muted)]">
                    {log.amount}{log.unit} · {log.calories} kcal · P{log.protein} C{log.carbs} F{log.fat}
                  </span>
                </button>
                <button type="button" onClick={() => { void remove(log); }} className="shrink-0 px-2 text-[var(--muted)]" aria-label={`刪除 ${log.name}`}>×</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {adding && <AddFoodSheet date={date} lookup={lookup} onClose={() => setAdding(false)} />}
      {editing && <EditLogSheet log={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
