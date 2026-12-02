import { useSyncExternalStore } from 'react';
import { syncStatusStore, toastStore, type SyncStatus } from '../db/events';

export function describeSync(status: SyncStatus, now: number = Date.now()): { text: string; tone: 'good' | 'warn' | 'bad' | 'muted' } {
  const pending = status.pending > 0 ? `（${status.pending} 筆待同步）` : '';
  switch (status.state) {
    case 'synced': {
      const seconds = status.lastSyncedAt ? Math.max(0, Math.round((now - status.lastSyncedAt) / 1000)) : 0;
      const ago = seconds < 60 ? '剛剛' : `${Math.round(seconds / 60)} 分鐘前`;
      return { text: `☁ 已同步 · ${ago}${pending}`, tone: status.pending > 0 ? 'warn' : 'good' };
    }
    case 'syncing': return { text: `☁ 同步中…${pending}`, tone: 'muted' };
    case 'offline': return { text: `離線 · 已存在手機${pending}`, tone: 'warn' };
    case 'error': return { text: `☁ 同步失敗，稍後重試${pending}`, tone: 'bad' };
    case 'disabled': return { text: `僅存在這支手機${pending}`, tone: 'warn' };
    default: return { text: `☁ 等待同步${pending}`, tone: 'muted' };
  }
}

const TONE_COLOR = { good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)', muted: 'var(--muted)' } as const;

export function SyncBadge({ onClick }: { onClick?: () => void }) {
  const status = useSyncExternalStore(syncStatusStore.subscribe, syncStatusStore.get);
  const { text, tone } = describeSync(status);
  return (
    <button type="button" onClick={onClick} className="chip px-2 py-0.5 text-xs" style={{ color: TONE_COLOR[tone] }} title={status.message || undefined}>
      {text}
    </button>
  );
}

export function Toasts() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col gap-2 p-3 pt-safe">
      {toasts.map(toast => (
        <div
          key={toast.id}
          role="alert"
          className={`pointer-events-auto border border-[var(--ink)] px-4 py-3 text-sm text-white ${
            toast.kind === 'error' ? 'bg-[var(--bad)]' : 'bg-[var(--ink)]'
          }`}
        >
          {toast.text}
        </div>
      ))}
    </div>
  );
}
