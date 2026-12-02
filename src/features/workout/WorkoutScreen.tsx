import { useState } from 'react';
import { Segmented } from '../../ui/controls';
import { CardioTab } from './CardioTab';
import { HistoryTab } from './HistoryTab';
import { LogTab } from './LogTab';
import { PlanTab } from './PlanTab';

type Tab = 'log' | 'plan' | 'history' | 'cardio';

const TABS: { value: Tab; label: string }[] = [
  { value: 'log', label: '記錄' },
  { value: 'plan', label: '課表' },
  { value: 'history', label: '歷史' },
  { value: 'cardio', label: '有氧' },
];

export function WorkoutScreen() {
  const [tab, setTab] = useState<Tab>('log');
  return (
    <div className="space-y-3">
      <Segmented options={TABS} value={tab} onChange={setTab} />
      {tab === 'log' && <LogTab />}
      {tab === 'plan' && <PlanTab onStarted={() => setTab('log')} />}
      {tab === 'history' && <HistoryTab />}
      {tab === 'cardio' && <CardioTab />}
    </div>
  );
}
