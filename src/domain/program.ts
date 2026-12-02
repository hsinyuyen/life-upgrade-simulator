import type { ProgramDay, ProgramProgress, TrainingProgram } from './types';

export const planDayKey = (week: number, day: number): string => `${week}-${day}`;

export interface PlanPosition {
  week: number;
  day: ProgramDay;
}

/** First day (in program order) that is not marked completed; null when the whole program is done. */
export function nextPlanDay(program: TrainingProgram, progress: ProgramProgress | undefined): PlanPosition | null {
  const completed = progress?.completed ?? {};
  for (const week of program.weeks) {
    for (const day of week.days) {
      if (!completed[planDayKey(week.weekNumber, day.dayNumber)]) return { week: week.weekNumber, day };
    }
  }
  return null;
}

export function programCounts(program: TrainingProgram, progress: ProgramProgress | undefined): { done: number; total: number } {
  const completed = progress?.completed ?? {};
  let total = 0;
  let done = 0;
  for (const week of program.weeks) {
    for (const day of week.days) {
      total++;
      if (completed[planDayKey(week.weekNumber, day.dayNumber)]) done++;
    }
  }
  return { done, total };
}
