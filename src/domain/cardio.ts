import { localDateStr } from './date';
import type { CardioSession, CardioType } from './types';

export interface CardioForm {
  type: CardioType;
  activity: string;
  minutes: number;
  kcal: number;
  heartRate: number;
}

export const EMPTY_CARDIO_FORM: CardioForm = { type: 'LISS', activity: '', minutes: 0, kcal: 0, heartRate: 0 };

export type CardioInput = Omit<CardioSession, 'updatedAt' | 'dirty' | 'deleted'>;

export const isCardioFormValid = (form: CardioForm): boolean =>
  form.activity.trim().length > 0 && form.minutes > 0;

/** Turn the form into a row to save; returns null when the form is incomplete. Optional numbers of 0 are omitted. */
export function buildCardioInput(form: CardioForm, id: string, now: Date): CardioInput | null {
  if (!isCardioFormValid(form)) return null;
  return {
    id,
    date: localDateStr(now),
    timestamp: now.getTime(),
    type: form.type,
    activity: form.activity.trim(),
    durationMinutes: form.minutes,
    caloriesBurned: form.kcal > 0 ? form.kcal : undefined,
    avgHeartRate: form.heartRate > 0 ? form.heartRate : undefined,
  };
}
