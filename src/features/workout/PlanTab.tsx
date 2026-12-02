import { useState } from 'react';
import { PROGRAMS, findProgram, programLabel } from '../../data/catalog';
import { useDraft, useProgress, useSessions, useSettings } from '../../db/hooks';
import { deleteRow, progressKey, setPlanDayDone } from '../../db/repo';
import { updateSettings } from '../../db/settingsStore';
import { nextPlanDay, planDayKey, programCounts } from '../../domain/program';
import type { ProgramDay } from '../../domain/types';
import { Bar, Button, Card, Segmented, SectionTitle } from '../../ui/controls';
import { startFromPlan } from './startWorkout';

interface PlanTabProps {
  /** Called after a plan day has been started, so the screen can jump to the log tab. */
  onStarted: () => void;
}

export function PlanTab({ onStarted }: PlanTabProps) {
  const settings = useSettings();
  const sessions = useSessions();
  const draft = useDraft();
  const program = findProgram(settings.activeProgramId);
  const progress = useProgress(program.id);
  const [weekNumber, setWeekNumber] = useState<number | null>(null);
  const [openDay, setOpenDay] = useState<number | null>(null);

  const counts = programCounts(program, progress);
  const next = nextPlanDay(program, progress);
  const shownWeek = weekNumber ?? next?.week ?? 1;
  const week = program.weeks.find(w => w.weekNumber === shownWeek) ?? program.weeks[0];

  const start = async (day: ProgramDay) => {
    if (draft && !window.confirm('目前有一份進行中的訓練草稿，開始新的會取代它。繼續？')) return;
    if (await startFromPlan(program, week.weekNumber, day.dayNumber, sessions)) onStarted();
  };

  const toggleDone = (day: ProgramDay, done: boolean) =>
    setPlanDayDone(program.id, week.weekNumber, day.dayNumber, done).catch(error => console.error(error));

  const resetProgress = async () => {
    if (!window.confirm('清除這個課表的完成進度？（訓練紀錄不會被刪除）')) return;
    await deleteRow('kv', progressKey(program.id)).catch(error => console.error(error));
  };

  const switchProgram = (id: string) =>
    updateSettings(s => ({ ...s, activeProgramId: id })).catch(error => console.error(error));

  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle>目前課表</SectionTitle>
        <Segmented
          options={PROGRAMS.map(p => ({ value: p.id, label: programLabel(p) }))}
          value={program.id}
          onChange={switchProgram}
        />
        <p className="mt-3 text-sm">{program.name}</p>
        <div className="mt-2 flex items-center gap-3">
          <div className="flex-1"><Bar value={counts.done} max={counts.total} /></div>
          <span className="text-xs text-[var(--muted)]">{counts.done}/{counts.total}</span>
        </div>
        {counts.done > 0 && (
          <button type="button" onClick={resetProgress} className="mt-2 text-xs text-[var(--muted)] underline">重置進度</button>
        )}
      </Card>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {program.weeks.map(w => (
          <button
            key={w.weekNumber}
            type="button"
            onClick={() => setWeekNumber(w.weekNumber)}
            data-active={w.weekNumber === week.weekNumber}
            className="chip shrink-0 px-4 py-1.5 text-sm"
          >
            第 {w.weekNumber} 週
          </button>
        ))}
      </div>

      {week.days.map(day => {
        const done = Boolean(progress?.completed[planDayKey(week.weekNumber, day.dayNumber)]);
        const isNext = next?.week === week.weekNumber && next.day.dayNumber === day.dayNumber;
        const expanded = openDay === day.dayNumber;
        return (
          <Card key={day.dayNumber} className={isNext ? 'border-[var(--accent)]' : ''}>
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              onClick={() => setOpenDay(expanded ? null : day.dayNumber)}
            >
              <span>
                <span className="font-semibold">{day.label}</span>
                <span className="ml-2 text-xs text-[var(--muted)]">{day.exercises.length} 個動作</span>
              </span>
              <span className={done ? 'text-[var(--good)]' : 'text-[var(--muted)]'}>{done ? '✓ 完成' : isNext ? '下一個' : ''}</span>
            </button>

            {expanded && (
              <ul className="mt-3 space-y-3 text-sm">
                {day.exercises.map(ex => (
                  <li key={ex.name} className={ex.supersetGroup ? 'border-l-2 border-[var(--ink)] pl-2' : ''}>
                    <div className="flex justify-between gap-2">
                      <span className="min-w-0">
                        {ex.supersetGroup && <span className="chip mr-1.5 px-1.5 text-xs">超級組 {ex.supersetGroup}</span>}
                        <span className="font-semibold">{ex.name}</span>
                      </span>
                      <span className="shrink-0">{ex.targetSets}×{ex.targetReps}</span>
                    </div>
                    {ex.prescription && <p className="mt-0.5 text-xs">處方：{ex.prescription}</p>}
                    {ex.notes && <p className="mt-0.5 text-xs text-[var(--muted)]">{ex.notes}</p>}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex gap-2">
              {!done && <Button small variant="primary" onClick={() => { void start(day); }}>開始訓練</Button>}
              <Button small onClick={() => { void toggleDone(day, !done); }}>{done ? '取消完成' : '標記完成'}</Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
