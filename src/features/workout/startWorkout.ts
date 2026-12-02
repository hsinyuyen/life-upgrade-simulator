import { draftStore } from '../../db/draftStore';
import { showToast } from '../../db/events';
import { buildDraftFromPlan, emptyDraft } from '../../domain/draft';
import type { TrainingProgram, WorkoutSession } from '../../domain/types';

function reportStartFailure(error: unknown): void {
  showToast('error', `無法開始訓練：${error instanceof Error ? error.message : String(error)}`);
}

/** Create the draft for a plan day (pre-filled from the user's history). Returns whether it started. */
export async function startFromPlan(
  program: TrainingProgram,
  week: number,
  dayNumber: number,
  history: WorkoutSession[],
): Promise<boolean> {
  try {
    await draftStore.save(buildDraftFromPlan(program, week, dayNumber, history, Date.now()));
    return true;
  } catch (error) {
    reportStartFailure(error);
    return false;
  }
}

export async function startFreestyle(): Promise<boolean> {
  try {
    await draftStore.save(emptyDraft(Date.now()));
    return true;
  } catch (error) {
    reportStartFailure(error);
    return false;
  }
}
