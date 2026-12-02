import { useEffect, useMemo, useRef, useState } from 'react';
import { createDebouncedSaver } from '../../db/debouncedSaver';
import { draftStore } from '../../db/draftStore';
import { showToast } from '../../db/events';
import { commitWorkout, newId } from '../../db/repo';
import { blankSet, cleanExercises, hasLoggedSets } from '../../domain/draft';
import { localDateStr } from '../../domain/date';
import { lastHistory, parseRepRange, suggestNext } from '../../domain/training';
import { BODY_PARTS, type BodyPart, type ExerciseType, type LoggedExercise, type WorkoutDraft, type WorkoutSession } from '../../domain/types';
import { ExerciseCard } from './ExerciseCard';
import { Button, Card, TextField } from '../../ui/controls';

interface DraftEditorProps {
  initial: WorkoutDraft;
  sessions: WorkoutSession[];
  knownNames: string[];
  /** exerciseType per exercise name from the active program, used for progression suggestions. */
  typeByName: Record<string, ExerciseType>;
  repsByName: Record<string, string>;
}

const AUTOSAVE_DELAY_MS = 250;

function useDraftAutosave(draft: WorkoutDraft) {
  const saver = useMemo(
    () => createDebouncedSaver<WorkoutDraft>({
      save: value => draftStore.save(value),
      onError: error => showToast('error', `草稿暫存失敗：${error instanceof Error ? error.message : String(error)}`),
      delayMs: AUTOSAVE_DELAY_MS,
    }),
    [],
  );
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    saver.schedule(draft);
  }, [draft, saver]);

  // Write immediately whenever the page is hidden or the editor goes away.
  useEffect(() => {
    const flushNow = () => { void saver.flush(); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flushNow(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, [saver]);

  return saver;
}

export function DraftEditor({ initial, sessions, knownNames, typeByName, repsByName }: DraftEditorProps) {
  const [draft, setDraft] = useState(initial);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const saver = useDraftAutosave(draft);

  const patch = (change: Partial<WorkoutDraft>) => setDraft(prev => ({ ...prev, ...change }));
  const updateExercise = (index: number, next: LoggedExercise) =>
    setDraft(prev => ({ ...prev, exercises: prev.exercises.map((e, i) => (i === index ? next : e)) }));
  const removeExercise = (index: number) =>
    setDraft(prev => ({ ...prev, exercises: prev.exercises.filter((_, i) => i !== index) }));

  const addExercise = () => {
    const name = newName.trim();
    if (!name) return;
    const last = lastHistory(name, sessions);
    patch({ exercises: [...draft.exercises, { name, sets: [blankSet(last?.weight ?? 0)] }] });
    setNewName('');
  };

  const toggleBodyPart = (part: BodyPart) =>
    patch({ bodyParts: draft.bodyParts.includes(part) ? draft.bodyParts.filter(p => p !== part) : [...draft.bodyParts, part] });

  const finish = async () => {
    if (!hasLoggedSets(draft)) {
      showToast('info', '還沒有填任何一組（次數要大於 0）');
      return;
    }
    setBusy(true);
    saver.cancel(); // a late timer must never re-create the draft after it is committed
    const session: Omit<WorkoutSession, 'updatedAt' | 'dirty' | 'deleted'> = {
      id: newId(),
      date: localDateStr(new Date(draft.startedAt)),
      timestamp: Date.now(),
      label: draft.label,
      bodyParts: draft.bodyParts,
      exercises: cleanExercises(draft.exercises),
      notes: draft.notes.trim() || undefined,
      planRef: draft.planRef,
    };
    try {
      await commitWorkout(session);
      showToast('info', '✅ 訓練已存進手機');
    } catch (error) {
      console.error('commitWorkout failed', error);
      saver.schedule(draft); // keep the draft safe; the repo already showed the error
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!window.confirm('放棄這次訓練草稿？已填的組數會消失。')) return;
    saver.cancel();
    try {
      await draftStore.discard();
    } catch (error) {
      showToast('error', `放棄草稿失敗：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="space-y-3">
      <Card>
        <TextField label="訓練名稱" value={draft.label} onChange={label => patch({ label })} />
        <div className="mt-3 flex flex-wrap gap-2">
          {BODY_PARTS.filter(p => p.key !== 'cardio').map(part => (
            <button
              key={part.key}
              type="button"
              onClick={() => toggleBodyPart(part.key)}
              data-active={draft.bodyParts.includes(part.key)}
              className="chip px-3 py-1 text-sm"
            >
              {part.label}
            </button>
          ))}
        </div>
      </Card>

      {draft.exercises.map((exercise, index) => {
        const history = lastHistory(exercise.name, sessions);
        const type = typeByName[exercise.name] ?? 'Secondary';
        const suggestion = history ? suggestNext(type, history, parseRepRange(repsByName[exercise.name] ?? exercise.targetReps)) : null;
        return (
          <ExerciseCard
            key={`${exercise.name}-${index}`}
            exercise={exercise}
            history={history}
            suggestion={suggestion}
            onChange={next => updateExercise(index, next)}
            onRemove={() => removeExercise(index)}
          />
        );
      })}

      <Card>
        <div className="flex gap-2">
          <input
            list="known-exercises"
            value={newName}
            onChange={event => setNewName(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') addExercise(); }}
            placeholder="加入動作…"
            aria-label="新增動作名稱"
            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 outline-none focus:border-[var(--accent)]"
          />
          <datalist id="known-exercises">
            {knownNames.map(name => <option key={name} value={name} />)}
          </datalist>
          <Button onClick={addExercise} disabled={!newName.trim()}>加入</Button>
        </div>
      </Card>

      <Card>
        <textarea
          aria-label="訓練備註"
          value={draft.notes}
          onChange={event => patch({ notes: event.target.value })}
          placeholder="備註（狀態、睡眠、受傷…）"
          rows={2}
          className="w-full resize-none rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 outline-none focus:border-[var(--accent)]"
        />
      </Card>

      <div className="flex gap-2 pb-4">
        <Button variant="danger" onClick={discard} disabled={busy}>放棄</Button>
        <Button variant="primary" className="flex-1" onClick={finish} disabled={busy}>
          {busy ? '儲存中…' : '完成訓練'}
        </Button>
      </div>
      <p className="pb-2 text-center text-xs text-[var(--muted)]">每一組都會即時暫存在手機，關掉 App 也不會掉。</p>
    </div>
  );
}
