import type { Macros } from '../../domain/nutrition';
import type { MacroTarget } from '../../domain/types';
import { Bar, Card } from '../../ui/controls';

interface MacroSummaryProps {
  total: Macros;
  target: MacroTarget;
}

interface Row {
  label: string;
  value: number;
  goal: number;
  unit: string;
  color: string;
}

/** Remaining text: "還可吃 N", or "超過 N" once the goal is passed. */
export function remainingText(value: number, goal: number, unit: string): string {
  const diff = Math.round((goal - value) * 10) / 10;
  return diff >= 0 ? `還可吃 ${diff}${unit}` : `超過 ${Math.abs(diff)}${unit}`;
}

export function MacroSummary({ total, target }: MacroSummaryProps) {
  const rows: Row[] = [
    { label: '熱量', value: total.calories, goal: target.calories, unit: 'kcal', color: 'var(--accent)' },
    { label: '蛋白質', value: total.protein, goal: target.protein, unit: 'g', color: 'var(--good)' },
    { label: '碳水', value: total.carbs, goal: target.carbs, unit: 'g', color: 'var(--warn)' },
    { label: '脂肪', value: total.fat, goal: target.fat, unit: 'g', color: '#c084fc' },
  ];
  return (
    <Card className="space-y-3">
      {rows.map(row => (
        <div key={row.label}>
          <div className="mb-1 flex items-baseline justify-between text-sm">
            <span>{row.label}</span>
            <span>
              <span className="font-semibold">{row.value}</span>
              <span className="text-[var(--muted)]"> / {row.goal}{row.unit}</span>
            </span>
          </div>
          <Bar value={row.value} max={row.goal} color={row.color} />
          <p className="mt-0.5 text-right text-xs text-[var(--muted)]">{remainingText(row.value, row.goal, row.unit)}</p>
        </div>
      ))}
    </Card>
  );
}
