import { useMemo } from 'react';
import { findNextProgram, findProgram } from '../../data/catalog';
import { useDraft, useProgress, useSessions, useSettings } from '../../db/hooks';
import { updateSettings } from '../../db/settingsStore';
import { nextPlanDay } from '../../domain/program';
import type { ExerciseType } from '../../domain/types';
import { Button, Card, EmptyState } from '../../ui/controls';
import { DraftEditor } from './DraftEditor';
import { startFreestyle, startFromPlan } from './startWorkout';

export function LogTab() {
  const draft = useDraft();
  const sessions = useSessions();
  const settings = useSettings();
  const progress = useProgress(settings.activeProgramId);
  const program = findProgram(settings.activeProgramId);

  const { knownNames, typeByName, repsByName } = useMemo(() => {
    const types: Record<string, ExerciseType> = {};
    const reps: Record<string, string> = {};
    for (const day of program.weeks[0]?.days ?? []) {
      for (const ex of day.exercises) {
        types[ex.name] = ex.exerciseType;
        reps[ex.name] = ex.targetReps;
      }
    }
    const names = new Set<string>([...Object.keys(types), ...sessions.flatMap(s => s.exercises.map(e => e.name))]);
    return { knownNames: [...names].sort(), typeByName: types, repsByName: reps };
  }, [program, sessions]);

  if (draft === undefined) return <EmptyState>載入中…</EmptyState>;

  if (draft) {
    return (
      <DraftEditor
        key={draft.startedAt}
        initial={draft}
        sessions={sessions}
        knownNames={knownNames}
        typeByName={typeByName}
        repsByName={repsByName}
      />
    );
  }

  const next = nextPlanDay(program, progress);
  const followUp = findNextProgram(program.id);
  return (
    <div className="space-y-3">
      <Card>
        <p className="text-xs text-[var(--muted)]">{program.name}</p>
        {next ? (
          <>
            <p className="mt-1 text-lg font-semibold">第 {next.week} 週 · {next.day.label}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{next.day.exercises.length} 個動作</p>
            <Button
              variant="primary"
              className="mt-3 w-full"
              onClick={() => { void startFromPlan(program, next.week, next.day.dayNumber, sessions); }}
            >
              開始這一天
            </Button>
          </>
        ) : (
          <div className="mt-1 space-y-3">
            <p className="text-sm text-[var(--muted)]">這個課表已經全部完成。</p>
            {followUp ? (
              <Button
                variant="primary"
                className="w-full"
                onClick={() => {
                  updateSettings(s => ({ ...s, activeProgramId: followUp.id })).catch(error => console.error(error));
                }}
              >
                開始下一期：{followUp.name}
              </Button>
            ) : (
              <p className="text-sm text-[var(--muted)]">可以到「課表」換一個課表。</p>
            )}
          </div>
        )}
      </Card>
      <Button className="w-full" onClick={() => { void startFreestyle(); }}>自由訓練（不照課表）</Button>
      {sessions[0] && (
        <p className="pt-2 text-center text-xs text-[var(--muted)]">
          上次訓練：{sessions[0].date} · {sessions[0].label}
        </p>
      )}
    </div>
  );
}
