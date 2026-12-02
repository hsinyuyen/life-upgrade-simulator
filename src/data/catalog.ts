import type { TrainingProgram } from "../domain/types";
import { BLOCK2_PROGRAM } from "./block2";
import { INITIAL_PLAN_PROGRAM, LEGACY_UPPER_LOWER_PROGRAM } from "./programs";

/** Programs shipped with the app. Ids are fixed: progress is stored against them. */
export const PROGRAMS: TrainingProgram[] = [INITIAL_PLAN_PROGRAM, BLOCK2_PROGRAM, LEGACY_UPPER_LOWER_PROGRAM];

/** Which program follows which, so finishing one can offer to start the next. */
const NEXT_PROGRAM_ID: Record<string, string | undefined> = {
  [INITIAL_PLAN_PROGRAM.id]: BLOCK2_PROGRAM.id,
};

/** Program by id; unknown or missing ids fall back to the first program. */
export const findProgram = (id: string | undefined): TrainingProgram =>
  PROGRAMS.find(p => p.id === id) ?? PROGRAMS[0];

export const findNextProgram = (id: string | undefined): TrainingProgram | undefined => {
  const nextId = id ? NEXT_PROGRAM_ID[id] : undefined;
  return nextId ? PROGRAMS.find(p => p.id === nextId) : undefined;
};

export const programLabel = (program: TrainingProgram): string => program.shortName ?? program.name;
