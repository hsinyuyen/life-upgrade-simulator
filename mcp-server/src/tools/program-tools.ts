import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { getUserData, updateUserData, db } from '../firebase.js';

const DEFAULT_USER_ID = 'JDtFR7FZmGNpmCTkhugfNftpNQl2';

export const programTools: Tool[] = [
  {
    name: 'get_training_program',
    description: 'Get current training program with day completion status',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string', description: 'Firebase Auth UID (optional, defaults to Edward)' },
      },
      required: [],
    },
  },
  {
    name: 'fix_plan_progress',
    description:
      'Fix trainingProgram progress that got auto-completed too far. Sets all weeks < cutoffWeek as completed, week cutoffWeek days < cutoffDayInWeek as completed, and clears the rest. Recalculates currentWeek/currentDayInWeek. Defaults to dry-run; pass apply=true to write. Always backs up to users/{uid}/backups/{ts} before writing.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string', description: 'Firebase Auth UID (optional, defaults to Edward)' },
        cutoffWeek: { type: 'number', description: 'Week number you are actually on (e.g. W3 = 3)' },
        cutoffDayInWeek: { type: 'number', description: 'Next undone dayNumber within that week (e.g. did D3, next is D4 = 4)' },
        apply: { type: 'boolean', description: 'true to actually write; defaults to false (dry-run)', default: false },
      },
      required: ['cutoffWeek', 'cutoffDayInWeek'],
    },
  },
];

export async function handleProgramTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const userId = (args.userId as string) || DEFAULT_USER_ID;

  if (name === 'fix_plan_progress') {
    return handleFixPlanProgress(userId, args);
  }

  const userData = await getUserData(userId);
  const workoutData = userData.workoutData as WorkoutData | undefined;

  switch (name) {
    case 'get_training_program':
      return handleGetTrainingProgram(workoutData);
    default:
      throw new Error('Unknown program tool: ' + name);
  }
}

async function handleFixPlanProgress(
  userId: string,
  args: Record<string, unknown>
): Promise<string> {
  const cutoffWeek = Number(args.cutoffWeek);
  const cutoffDay = Number(args.cutoffDayInWeek);
  const apply = args.apply === true;

  if (!Number.isFinite(cutoffWeek) || cutoffWeek < 1) {
    throw new Error('cutoffWeek must be a positive number');
  }
  if (!Number.isFinite(cutoffDay) || cutoffDay < 1) {
    throw new Error('cutoffDayInWeek must be a positive number');
  }

  const userData = await getUserData(userId);
  const workoutData = userData.workoutData as WorkoutData | undefined;
  const tp = workoutData?.trainingProgram;
  if (!tp || !Array.isArray(tp.weeks)) {
    throw new Error('No trainingProgram on this user - nothing to fix.');
  }

  let changes = 0;
  const newWeeks = tp.weeks.map((w) => {
    const newDays = (w.days || []).map((d) => {
      const shouldBeCompleted =
        w.weekNumber < cutoffWeek ||
        (w.weekNumber === cutoffWeek && d.dayNumber < cutoffDay);
      if (shouldBeCompleted) {
        if (!d.completed) {
          changes++;
          return { ...d, completed: true, completedAt: d.completedAt || Date.now() };
        }
        return d;
      } else {
        if (d.completed) {
          changes++;
          const { completedAt, completedSessionId, ...rest } = d;
          return { ...rest, completed: false };
        }
        return d;
      }
    });
    return { ...w, days: newDays };
  });

  let newCurWeek: number = tp.totalWeeks || newWeeks.length;
  let newCurDay = 1;
  for (const w of newWeeks) {
    const idx = (w.days || []).findIndex((d) => !d.completed);
    if (idx >= 0) {
      newCurWeek = w.weekNumber;
      newCurDay = idx + 1;
      break;
    }
  }

  const weeksSummary = newWeeks.map((w) => ({
    weekNumber: w.weekNumber,
    completed: (w.days || []).filter((d) => d.completed).map((d) => d.dayNumber + ':' + d.label),
  }));

  const summaryBase = {
    userId,
    cutoff: { week: cutoffWeek, dayInWeek: cutoffDay },
    beforeFix: { currentWeek: tp.currentWeek, currentDayInWeek: tp.currentDayInWeek },
    afterFix: { currentWeek: newCurWeek, currentDayInWeek: newCurDay },
    fieldChanges: changes,
    weeks: weeksSummary,
  };

  if (!apply) {
    return JSON.stringify({
      ...summaryBase,
      applied: false,
      backupPath: null,
      mode: 'dry-run',
      hint: 'Pass apply=true to actually write.',
    });
  }

  const ts = Date.now();
  await db
    .collection('users')
    .doc(userId)
    .collection('backups')
    .doc(String(ts))
    .set({
      ...userData,
      _backupAt: ts,
      _backupReason: 'fix_plan_progress (cutoff W' + cutoffWeek + 'D' + cutoffDay + ')',
    });

  const updatedTP = {
    ...tp,
    weeks: newWeeks,
    currentWeek: newCurWeek,
    currentDayInWeek: newCurDay,
  };
  await updateUserData(userId, {
    workoutData: { ...workoutData, trainingProgram: updatedTP },
  });

  return JSON.stringify({
    ...summaryBase,
    applied: true,
    backupPath: 'users/' + userId + '/backups/' + ts,
    mode: 'applied',
  });
}

function handleGetTrainingProgram(workoutData: WorkoutData | undefined): string {
  if (!workoutData?.trainingProgram) {
    return JSON.stringify({ error: 'No training program' });
  }
  const program = workoutData.trainingProgram;
  const totalDays = program.weeks.reduce((acc, w) => acc + w.days.length, 0);
  const completedDays = program.weeks.reduce(
    (acc, w) => acc + w.days.filter((d) => d.completed).length,
    0
  );
  const currentWeekData = program.weeks.find((w) => w.weekNumber === program.currentWeek);
  const nextUncompletedDay = currentWeekData?.days.find((d) => !d.completed);

  return JSON.stringify({
    program: {
      id: program.id,
      name: program.name,
      phase: program.phase,
      splitType: program.splitType,
      specialization: program.specialization,
      totalWeeks: program.totalWeeks,
      daysPerWeek: program.daysPerWeek,
      currentWeek: program.currentWeek,
      currentDayInWeek: program.currentDayInWeek,
      iterationCount: program.iterationCount,
      aiNotes: program.aiNotes,
      createdAt: program.createdAt,
      lastIteratedAt: program.lastIteratedAt,
    },
    progress: {
      totalDays,
      completedDays,
      progressPct: Math.round((completedDays / totalDays) * 100),
      nextDay: nextUncompletedDay
        ? {
            weekNumber: program.currentWeek,
            dayNumber: nextUncompletedDay.dayNumber,
            label: nextUncompletedDay.label,
            bodyParts: nextUncompletedDay.bodyParts,
            exercises: nextUncompletedDay.exercises,
          }
        : null,
    },
    weeks: program.weeks.map((week) => ({
      weekNumber: week.weekNumber,
      isDeload: week.isDeload,
      volumeLevel: week.volumeLevel,
      days: week.days.map((day) => ({
        dayNumber: day.dayNumber,
        label: day.label,
        bodyParts: day.bodyParts,
        completed: day.completed ?? false,
        completedAt: day.completedAt,
        completedSessionId: day.completedSessionId,
        exercises: day.exercises.map((ex) => ({
          name: ex.name,
          exerciseType: ex.exerciseType,
          targetSets: ex.targetSets,
          targetReps: ex.targetReps,
          targetRPE: ex.targetRPE,
          targetWeight: ex.targetWeight,
          targetMuscles: ex.targetMuscles,
          notes: ex.notes,
        })),
      })),
    })),
  });
}

interface WorkoutData {
  trainingProgram?: {
    id: string;
    name: string;
    phase: string;
    totalWeeks: number;
    daysPerWeek: number;
    splitType: string;
    specialization: string[];
    currentWeek: number;
    currentDayInWeek: number;
    iterationCount: number;
    lastIteratedAt?: number;
    aiNotes: string;
    createdAt: number;
    weeks: Array<{
      weekNumber: number;
      isDeload: boolean;
      volumeLevel: string;
      days: Array<{
        dayNumber: number;
        label: string;
        bodyParts: string[];
        exercises: Array<{
          name: string;
          exerciseType: string;
          targetSets: number;
          targetReps: string;
          targetRPE: number;
          targetWeight?: number;
          targetMuscles: string[];
          notes?: string;
        }>;
        completed?: boolean;
        completedSessionId?: string;
        completedAt?: number;
      }>;
    }>;
  };
}
