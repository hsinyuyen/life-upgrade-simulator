import { useMemo, useState } from 'react';
import { createFoodLookup, createTimeoutFetch } from '../../services/foodLookup';
import { Segmented } from '../../ui/controls';
import { ErrorBoundary } from '../../ui/ErrorBoundary';
import { BodyTab } from './BodyTab';
import { LibraryTab } from './LibraryTab';
import { TodayTab } from './TodayTab';

type Tab = 'today' | 'library' | 'body';

const TABS: { value: Tab; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'library', label: '食物庫' },
  { value: 'body', label: '身體' },
];

const LOOKUP_TIMEOUT_MS = 15000;

export function DietScreen() {
  const [tab, setTab] = useState<Tab>('today');
  const lookup = useMemo(
    () => createFoodLookup({
      fetchImpl: createTimeoutFetch(LOOKUP_TIMEOUT_MS),
      // Optional: without a key, search falls back to Open Food Facts.
      geminiApiKey: import.meta.env.VITE_GEMINI_API_KEY || undefined,
    }),
    [],
  );

  return (
    <div className="space-y-3">
      <Segmented options={TABS} value={tab} onChange={setTab} />
      <ErrorBoundary key={tab} label="飲食頁面">
        {tab === 'today' && <TodayTab lookup={lookup} />}
        {tab === 'library' && <LibraryTab />}
        {tab === 'body' && <BodyTab />}
      </ErrorBoundary>
    </div>
  );
}
