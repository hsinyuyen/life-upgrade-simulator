import { useState } from 'react';
import { Button, Card, NumField } from '../../ui/controls';
import type { ExerciseHistory, Suggestion } from '../../domain/training';
import type { LoggedExercise, WorkoutSet } from '../../domain/types';

interface ExerciseCardProps {
  exercise: LoggedExercise;
  history: ExerciseHistory | null;
  suggestion: Suggestion | null;
  onChange: (next: LoggedExercise) => void;
  onRemove: () => void;
}

const ACTION_LABEL: Record<Suggestion['action'], string> = {
  INCREASE_WEIGHT: '加重',
  INCREASE_REPS: '加次數',
  MAINTAIN: '維持',
  DELOAD: '減載',
};

export function ExerciseCard({ exercise, history, suggestion, onChange, onRemove }: ExerciseCardProps) {
  // Expanded by default: the prescription (drop sets, superset partner) is needed while training.
  const [showNotes, setShowNotes] = useState(Boolean(exercise.notes || exercise.prescription));

  const setSets = (sets: WorkoutSet[]) => onChange({ ...exercise, sets });
  const patchSet = (index: number, patch: Partial<WorkoutSet>) =>
    setSets(exercise.sets.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const addSet = () => {
    const last = exercise.sets[exercise.sets.length - 1];
    setSets([...exercise.sets, { weight: last?.weight ?? 0, reps: 0, rpe: last?.rpe }]);
  };
  const removeSet = (index: number) => setSets(exercise.sets.filter((_, i) => i !== index));

  const doneSets = exercise.sets.filter(s => s.reps > 0).length;
  const hasDetails = Boolean(exercise.notes || exercise.prescription);

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {exercise.supersetGroup && (
              <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-xs text-[var(--accent)]">
                超級組 {exercise.supersetGroup}
              </span>
            )}
            <h3 className="truncate font-semibold">{exercise.name}</h3>
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {exercise.targetSets ? `目標 ${exercise.targetSets} 組 × ${exercise.targetReps ?? '-'}` : '自選動作'}
            {' · '}已完成 {doneSets} 組
          </p>
        </div>
        <button type="button" onClick={onRemove} className="px-2 text-sm text-[var(--muted)]" aria-label={`移除 ${exercise.name}`}>
          移除
        </button>
      </div>

      {history && (
        <p className="mt-2 text-xs text-[var(--muted)]">
          上次（{history.date.slice(5)}）{history.weight}kg × {history.reps.join(', ')}
          {history.avgRpe != null && ` · RPE ${history.avgRpe}`}
        </p>
      )}
      {suggestion && (
        <p className="mt-1 text-xs text-[var(--accent)]">
          建議：{ACTION_LABEL[suggestion.action]} → {suggestion.weight}kg · {suggestion.reason}
        </p>
      )}

      {hasDetails && (
        <button type="button" onClick={() => setShowNotes(v => !v)} className="mt-2 text-xs text-[var(--muted)] underline">
          {showNotes ? '收起說明' : '動作說明'}
        </button>
      )}
      {showNotes && (
        <div className="mt-1 space-y-1 rounded-lg bg-[var(--surface-2)] p-2 text-xs text-[var(--muted)]">
          {exercise.prescription && <p>處方：{exercise.prescription}</p>}
          {exercise.notes && <p>{exercise.notes}</p>}
        </div>
      )}

      <div className="mt-3 grid grid-cols-[1.5rem_1fr_1fr_3.5rem_1.75rem] items-center gap-2 text-center text-xs text-[var(--muted)]">
        <span>#</span>
        <span>重量 kg</span>
        <span>次數</span>
        <span>RPE</span>
        <span />
        {exercise.sets.map((set, index) => (
          <SetRow key={index} index={index} set={set} onPatch={patch => patchSet(index, patch)} onRemove={() => removeSet(index)} />
        ))}
      </div>

      <Button small className="mt-3 w-full" onClick={addSet}>＋ 加一組</Button>
    </Card>
  );
}

interface SetRowProps {
  index: number;
  set: WorkoutSet;
  onPatch: (patch: Partial<WorkoutSet>) => void;
  onRemove: () => void;
}

function SetRow({ index, set, onPatch, onRemove }: SetRowProps) {
  return (
    <>
      <span className="text-sm text-[var(--muted)]">{index + 1}</span>
      <NumField label={`第 ${index + 1} 組重量`} value={set.weight} onChange={weight => onPatch({ weight })} placeholder="0" />
      <NumField label={`第 ${index + 1} 組次數`} value={set.reps} onChange={reps => onPatch({ reps })} placeholder="0" />
      <NumField label={`第 ${index + 1} 組 RPE`} value={set.rpe ?? 0} onChange={rpe => onPatch({ rpe: rpe > 0 ? Math.min(10, rpe) : undefined })} placeholder="-" />
      <button type="button" onClick={onRemove} className="text-lg text-[var(--muted)]" aria-label={`刪除第 ${index + 1} 組`}>×</button>
    </>
  );
}
