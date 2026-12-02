import { useState, type ReactNode } from 'react';
import { formatDateLabel, localDateStr } from './domain/date';
import { DietScreen } from './features/diet/DietScreen';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { WorkoutScreen } from './features/workout/WorkoutScreen';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { SyncBadge, Toasts } from './ui/Status';

type Screen = 'workout' | 'diet' | 'settings';

const NAV: { value: Screen; label: string; title: string }[] = [
  { value: 'workout', label: '訓練', title: 'Workout' },
  { value: 'diet', label: '飲食', title: 'Diet' },
  { value: 'settings', label: '設定', title: 'Settings' },
];

const STORAGE_KEY = 'last-screen';

const isScreen = (value: string | null): value is Screen => NAV.some(n => n.value === value);

/** Remember the last tab. Storage may be blocked, in which case we simply start on the workout tab. */
function loadLastScreen(): Screen {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isScreen(saved) ? saved : 'workout';
  } catch (error) {
    console.warn('could not read last screen', error);
    return 'workout';
  }
}

function saveLastScreen(screen: Screen): void {
  try {
    localStorage.setItem(STORAGE_KEY, screen);
  } catch (error) {
    console.warn('could not remember last screen', error);
  }
}

function ScreenView({ screen }: { screen: Screen }): ReactNode {
  switch (screen) {
    case 'workout': return <WorkoutScreen />;
    case 'diet': return <DietScreen />;
    case 'settings': return <SettingsScreen />;
  }
}

function Header({ current, onOpenSettings }: { current: (typeof NAV)[number]; onOpenSettings: () => void }) {
  return (
    <header className="pt-safe px-4 pb-3 pt-3">
      <div className="flex items-center justify-between">
        <span className="chip px-2 py-0.5 text-sm font-semibold">Fitness Log</span>
        <SyncBadge onClick={onOpenSettings} />
      </div>
      <p className="mt-6 flex items-center gap-2 text-xs">
        <span>{current.label}</span>
        <span className="flex-1 border-b border-dotted border-[var(--ink)]" aria-hidden="true" />
        <span>{formatDateLabel(localDateStr())}</span>
      </p>
      <h1 className="display mt-2 text-[52px]">{current.title}</h1>
    </header>
  );
}

function BottomNav({ screen, onSelect }: { screen: Screen; onSelect: (next: Screen) => void }) {
  return (
    <nav className="pb-safe flex gap-1.5 border-t border-[var(--ink)] bg-white p-1.5">
      {NAV.map(item => (
        <button
          key={item.value}
          type="button"
          onClick={() => onSelect(item.value)}
          aria-current={item.value === screen ? 'page' : undefined}
          data-active={item.value === screen}
          className="chip flex-1 py-2.5 text-sm font-semibold"
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}

export function App() {
  const [screen, setScreen] = useState<Screen>(loadLastScreen);
  const current = NAV.find(n => n.value === screen) ?? NAV[0];

  const go = (next: Screen) => {
    setScreen(next);
    saveLastScreen(next);
  };

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      <Header current={current} onOpenSettings={() => go('settings')} />

      <main className="flex-1 overflow-y-auto px-4 pb-6">
        <ErrorBoundary key={screen} label="這個頁面">
          <ScreenView screen={screen} />
        </ErrorBoundary>
      </main>

      <BottomNav screen={screen} onSelect={go} />
      <Toasts />
    </div>
  );
}
