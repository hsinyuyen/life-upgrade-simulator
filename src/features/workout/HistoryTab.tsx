import { useMemo, useState } from 'react';
import { useSessions } from '../../db/hooks';
import { deleteRow } from '../../db/repo';
import { countSets, e1rmSeries, personalRecordDetails, sessionVolume } from '../../domain/training';
import type { WorkoutSession } from '../../domain/types';
import { Card, EmptyState, Segmented, SectionTitle } from '../../ui/controls';

type View = 'sessions' | 'records';

export function HistoryTab() {
  const sessions = useSessions();
  const [view, setView] = useState<View>('sessions');

  return (
    <div className="space-y-3">
      <Segmented
        options={[{ value: 'sessions', label: `訓練紀錄 (${sessions.length})` }, { value: 'records', label: '個人紀錄 PR' }]}
        value={view}
        onChange={setView}
      />
      {view === 'sessions' ? <SessionList sessions={sessions} /> : <RecordList sessions={sessions} />}
    </div>
  );
}

function SessionList({ sessions }: { sessions: WorkoutSession[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  const remove = async (session: WorkoutSession) => {
    if (!window.confirm(`刪除 ${session.date} ${session.label} 這筆訓練紀錄？`)) return;
    await deleteRow('sessions', session.id).catch(error => console.error(error));
  };

  if (sessions.length === 0) return <EmptyState>還沒有訓練紀錄</EmptyState>;

  return (
    <>
      {sessions.map(session => {
        const open = openId === session.id;
        return (
          <Card key={session.id}>
            <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpenId(open ? null : session.id)}>
              <span>
                <span className="font-semibold">{session.label}</span>
                <span className="ml-2 text-xs text-[var(--muted)]">{session.date}</span>
              </span>
              <span className="text-xs text-[var(--muted)]">
                {countSets(session)} 組 · {Math.round(sessionVolume(session)).toLocaleString()} kg
              </span>
            </button>
            {open && (
              <div className="mt-3 space-y-3 text-sm">
                {session.exercises.map(ex => (
                  <div key={ex.name}>
                    <p className="font-medium">{ex.name}</p>
                    <p className="text-[var(--muted)]">
                      {ex.sets.map(s => `${s.weight}×${s.reps}${s.rpe ? `@${s.rpe}` : ''}`).join('  ')}
                    </p>
                  </div>
                ))}
                {session.notes && <p className="text-[var(--muted)]">備註：{session.notes}</p>}
                <button type="button" onClick={() => { void remove(session); }} className="text-xs text-[var(--bad)] underline">
                  刪除這筆
                </button>
              </div>
            )}
          </Card>
        );
      })}
    </>
  );
}

function RecordList({ sessions }: { sessions: WorkoutSession[] }) {
  const records = useMemo(() => personalRecordDetails(sessions), [sessions]);
  const [openName, setOpenName] = useState<string | null>(null);

  if (records.length === 0) return <EmptyState>完成訓練後，這裡會顯示每個動作的最佳紀錄</EmptyState>;

  return (
    <Card>
      <SectionTitle>個人紀錄（由歷史紀錄即時計算）</SectionTitle>
      <p className="mb-2 text-xs text-[var(--muted)]">
        預估 1RM 只採計 12 下以內的組；只有高次數組的動作改顯示最重的一組。
      </p>
      <ul className="divide-y divide-[var(--line)]">
        {records.map(record => {
          const open = openName === record.name;
          const series = open ? e1rmSeries(record.name, sessions) : [];
          return (
            <li key={record.name} className="py-2">
              <button type="button" className="flex w-full justify-between gap-2 text-left" onClick={() => setOpenName(open ? null : record.name)}>
                <span className="min-w-0">
                  <span className="block truncate">{record.name}</span>
                  <span className="text-xs text-[var(--muted)]">
                    最重 {record.topWeight > 0 ? `${record.topWeight}kg` : '自體重'} × {record.topReps} · {record.date}
                  </span>
                </span>
                <span className="shrink-0 font-semibold">{record.e1rm > 0 ? `${record.e1rm} kg` : '—'}</span>
              </button>
              {open && (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {series.length > 0 ? `e1RM：${series.map(p => `${p.date.slice(5)} ${p.e1rm}`).join(' → ')}` : '這個動作沒有可估算 1RM 的組（次數 > 12）'}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
