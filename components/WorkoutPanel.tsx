
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { localDateStr } from '../utils/date';
import {
  WorkoutData, WorkoutSession, Exercise, ExerciseSet, BodyPart, BODY_PARTS,
  DietData, SavedExercise, WorkoutRoutine, TrainingPhase, ExerciseType,
  TrainingCycle, E1RMEntry, TrainingProgram, ProgramDay, IterationLog,
  EXERCISE_TIER_CONFIG, PHASE_CONFIG,
  CardioSession, CardioType, RecoveryScore, ProgramExercise,
  ProgramTemplate, ProgramReview, SaveResult } from '../types';
import { geminiService, STAContext } from '../services/geminiService';
import { trainingEngine, parseRepRange } from '../services/trainingEngine';
import { WEEKLY_CARDIO_SCHEDULE, getTodayCardioPlan, BUILTIN_PROGRAM_TEMPLATES } from '../data/initialPlan';
import { WeeklyReportModal } from './WeeklyReportModal';
import {
  X, Plus, Minus, Dumbbell, Trophy, MessageCircle,
  Send, Loader2, ChevronDown, ChevronUp, Trash2,
  Flame, Star, Clock, BarChart3, Zap, Search, Save, BookOpen,
  TrendingUp, AlertTriangle, Target, Calendar, Play, CheckCircle2,
  Heart, Timer, Activity, ClipboardCheck
} from 'lucide-react';

interface WorkoutPanelProps {
  workoutData: WorkoutData;
  dietData: DietData;
  onSave: (data: WorkoutData) => void | Promise<SaveResult>;
  onWorkoutXP: (xp: number, workoutData?: WorkoutData) => void; // callback to add Health XP
  onClose: () => void;
}

// 'coach' = AI 課表設計器（由 PLAN 分頁的「Design a Program」進入，不在分頁列）。
// 原本的 'reviews' 分頁沒有對應的內容區塊，點了是空白頁，已移除。
type Tab = 'log' | 'plan' | 'history' | 'cardio' | 'coach';

// Coach reviews — manually updated each week with feedback from cowork coach.
// Future enhancement: store these in workoutData.coachReviews and add an "Add Review" modal.
interface CoachReview {
  week: number;
  dateRange: string;
  grade: 'A' | 'B' | 'C' | 'D';
  headline?: string;
  sections: Array<{ title: string; body: string; severity: 'green' | 'amber' | 'red' }>;
  nextWeekActions?: string[];
}

const COACH_REVIEWS: CoachReview[] = [
  {
    week: 2,
    dateRange: '2026-05-11 ~ 2026-05-18',
    grade: 'B',
    headline: '訓練量沒崩 + 飲食校準到位，但體重停滯 → 真實 TDEE ≈ 2350（比預估低 300）',
    sections: [
      {
        title: '✅ 飲食熱量幾乎完美達標',
        body: '平均 2187 kcal (目標 2200，差 −13)。蛋白質 159g (目標 175，差 −16)。對比上週的 1844 大幅修正。',
        severity: 'green',
      },
      {
        title: '⚠️ 體重停滯 + 飢餓升高 = TDEE 估高了',
        body: '兩週合計掉 0.6 kg / 14 天 → 真實 TDEE 約 2346 kcal/天，不是原本估的 2660。原因：你 NEAT 比預估低（久坐族常見）。',
        severity: 'amber',
      },
      {
        title: '⚠️ 訓練感覺從 4 降到 3，飢餓從 3 升到 4',
        body: '訓練量沒掉但主觀感受變差 — 是赤字累積的訊號。需要把熱量補回赤字內，或拉 NEAT 避免飢餓持續惡化。',
        severity: 'amber',
      },
      {
        title: '⚠️ 兩個直覺解都不對',
        body: '你想「加 cardio」或「改飲食模式」— 兩個都不該做。加 cardio 會疊加訓練疲勞；改 IF / keto 解決不了根因（TDEE 估高 + NEAT 沒拉）。正解是拉走路 NEAT。',
        severity: 'red',
      },
      {
        title: 'Bench Press 觸發 Double Progression',
        body: '連續 3 次 80kg × 6 = 計畫觸發條件命中。下次（5/25）加重到 82.5kg × 4 啟動新循環。',
        severity: 'green',
      },
    ],
    nextWeekActions: [
      '熱量維持 2200（不加不減）',
      '蛋白質補到 175g — 晚餐後加希臘優格 200g + 杏仁醬 1 匙（解決睡前餓 + 補蛋白）',
      '每天走 8000-10000 步（不加 cardio，靠 NEAT 拉熱量）',
      '訓練穩 4 練（不衝 5）',
      'Bench 5/25 加重到 82.5kg × 4',
    ],
  },
  {
    week: 1,
    dateRange: '2026-05-04 ~ 2026-05-11',
    grade: 'A',
    headline: '執行紀律極強（5 訓 + 7 飲食紀錄），但赤字過大 −31%（不是計畫的 −15%）',
    sections: [
      {
        title: '🚨 熱量赤字超過計畫一倍',
        body: '平均 1844 kcal vs 目標 2200（缺 356）。從 TDEE 2660 → 1844 = 真實赤字 −31%。長期會撞肌肉量損失 + 訓練表現滑坡 + 心情崩。',
        severity: 'red',
      },
      {
        title: '🚨 蛋白質不達標',
        body: '140g vs 目標 175g (缺 35g)。蛋白質 < 1.6g/kg 在赤字下保肌率掉到 60-70%。原計畫的「訓練後乳清 1 匙」本週沒執行。',
        severity: 'red',
      },
      {
        title: '⚠️ Cardio 少做 1 次',
        body: '週六沒做。但週二的「上坡走路 3.5km/h 坡度 20% × 30min」強度抓得很好 — 那就是 Zone 2。',
        severity: 'amber',
      },
      {
        title: '✅ 紀錄完整度滿分',
        body: '訓練 5 次、飲食 7/7 天、體組成 6 次量測 — 對第 1 週來說執行紀律 A。',
        severity: 'green',
      },
    ],
    nextWeekActions: [
      '熱量回到 2200（加訓前點心花生醬 + 晚餐白米 1.5→2 碗）',
      '蛋白質達 175g（至少做到訓後乳清 1 匙）',
      'Cardio 補回 2 次',
    ],
  },
];


export const WorkoutPanel: React.FC<WorkoutPanelProps> = ({ workoutData, dietData, onSave, onWorkoutXP, onClose }) => {
  // Keep a ref to the latest onSave so async callbacks (AI iteration) never use stale closure
  const onSaveRef = useRef(onSave);
  useEffect(() => { onSaveRef.current = onSave; }, [onSave]);

  const [isClosing, setIsClosing] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('log');

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(onClose, 400);
  };

  const [sessions, setSessions] = useState<WorkoutSession[]>(workoutData.sessions || []);
  const [exercisePRs, setExercisePRs] = useState<Record<string, number>>(workoutData.exercisePRs || {});

  // Current workout builder
  const [selectedParts, setSelectedParts] = useState<BodyPart[]>([]);
  const [exercises, setExercises] = useState<{ name: string; sets: ExerciseSet[]; notes?: string; prescription?: string; supersetGroup?: string }[]>([]);
  const [currentExName, setCurrentExName] = useState('');
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [showExerciseForm, setShowExerciseForm] = useState(false);

  // AI Coach (unified)
  const [coachQuestion, setCoachQuestion] = useState('');
  const [isCoachThinking, setIsCoachThinking] = useState(false);
  const [unifiedChatHistory, setUnifiedChatHistory] = useState<{ role: 'user' | 'assistant'; text: string; mode?: string }[]>([]);

  // Saved exercises library & routines
  const [savedExercises, setSavedExercises] = useState<SavedExercise[]>(workoutData.savedExercises || []);
  const [routines, setRoutines] = useState<WorkoutRoutine[]>(workoutData.routines || []);
  const [showSaveRoutine, setShowSaveRoutine] = useState(false);
  const [routineName, setRoutineName] = useState('');

  // STA: Training cycle & phase
  const [currentCycle, setCurrentCycle] = useState<TrainingCycle>(
    workoutData.currentCycle || { week: 1, phase: 'Recomp', accumulatedFatigue: 0 }
  );
  const [exerciseE1RMs, setExerciseE1RMs] = useState<Record<string, E1RMEntry[]>>(workoutData.exerciseE1RMs || {});

  // STA: Exercise types mapping (name -> Primary/Secondary/Isolation)
  const [exerciseTypes, setExerciseTypes] = useState<Record<string, ExerciseType>>(() => {
    const map: Record<string, ExerciseType> = {};
    for (const se of (workoutData.savedExercises || [])) {
      if (se.exerciseType) map[se.name.toLowerCase()] = se.exerciseType;
    }
    return map;
  });

  // Training Program
  const [trainingProgram, setTrainingProgram] = useState<TrainingProgram | undefined>(workoutData.trainingProgram);
  // Program template library + which template is currently active.
  const [programTemplates, setProgramTemplates] = useState<ProgramTemplate[]>(workoutData.programTemplates ?? []);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(workoutData.activeProgramTemplateId ?? null);
  // Exercise history modal: which exercise's weight/rep history to show.
  const [historyExercise, setHistoryExercise] = useState<string | null>(null);
  // 完成訓練的存檔狀態彈窗：等雲端確認寫入完成才讓使用者關閉。
  const [saveStatus, setSaveStatus] = useState<
    { state: 'saving' | 'slow' | 'ok' | 'error'; detail?: string } | null
  >(null);
  // Review modal: which template we're rating + the draft rating/comment.
  const [reviewTarget, setReviewTarget] = useState<ProgramTemplate | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  // Adaptive Execution: 'A' = full-effort day, 'B' = medium, 'C' = survival.
  // Only filters today's plan view & loadPlanToday — does NOT mutate the program itself.
  const [tierMode, setTierMode] = useState<'A' | 'B' | 'C'>('A');
  // Weekly report modal (one-click export of last 7 days for coach review)
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);

  // Map an exercise to its tier (default fallback by exerciseType when undefined).
  const tierFor = (ex: ProgramExercise): 'core' | 'standard' | 'optional' => {
    if (ex.tier) return ex.tier;
    if (ex.exerciseType === 'Primary') return 'standard';
    if (ex.exerciseType === 'Isolation') return 'optional';
    return 'standard';
  };

  // Filter exercises by current Tier mode:
  //   A = all (full day)
  //   B = core + standard (skip optional)
  //   C = core only (survival day)
  const filterByTier = (items: ProgramExercise[] | undefined): ProgramExercise[] => {
    const safe = items ?? [];
    if (tierMode === 'A') return safe;
    if (tierMode === 'B') return safe.filter(e => tierFor(e) !== 'optional');
    return safe.filter(e => tierFor(e) === 'core'); // C
  };

  // AI Coach unified state
  const [pendingProgram, setPendingProgram] = useState<TrainingProgram | undefined>();
  const [iterationNotice, setIterationNotice] = useState<string | null>(null);
  const [pendingPlanUpdate, setPendingPlanUpdate] = useState<TrainingProgram | undefined>();

  // Cardio state
  const [cardioSessions, setCardioSessions] = useState<CardioSession[]>(workoutData.cardioSessions || []);
  const [showAddCardio, setShowAddCardio] = useState(false);
  const [cardioForm, setCardioForm] = useState<{type: CardioType; activity: string; duration: string; calories: string; avgHR: string; distance: string; rpe: string; notes: string}>({
    type: 'LISS', activity: '', duration: '', calories: '', avgHR: '', distance: '', rpe: '', notes: ''
  });

  // Recovery state
  const [showRecoveryCheck, setShowRecoveryCheck] = useState(false);
  const [recoveryForm, setRecoveryForm] = useState({
    sleepHours: '7', sleepQuality: '7', muscleSoreness: '3', energyLevel: '7', stressLevel: '3'
  });
  const [todayReadiness, setTodayReadiness] = useState<number | null>(null);

  // Sync trainingProgram from Firebase when prop updates after initial mount
  React.useEffect(() => {
    setTrainingProgram(workoutData.trainingProgram);
  }, [workoutData.trainingProgram]);

  // Sync template library from parent when it changes.
  React.useEffect(() => {
    if (workoutData.programTemplates) setProgramTemplates(workoutData.programTemplates);
    if (workoutData.activeProgramTemplateId !== undefined) setActiveTemplateId(workoutData.activeProgramTemplateId);
  }, [workoutData.programTemplates, workoutData.activeProgramTemplateId]);

  // Seed the library once, on first mount, when the account has no templates yet.
  // Starts from the built-ins; if a program is already running, register it as the
  // active template (matched by name to a built-in, else stored as a custom entry).
  const seededRef = useRef(false);
  React.useEffect(() => {
    if (seededRef.current) return;
    if ((workoutData.programTemplates?.length ?? 0) > 0) { seededRef.current = true; return; }
    seededRef.current = true;

    const seed: ProgramTemplate[] = BUILTIN_PROGRAM_TEMPLATES.map(t => ({ ...t, reviews: [...t.reviews] }));
    let activeId: string | null = null;
    const running = workoutData.trainingProgram;
    if (running) {
      const match = seed.find(t => t.program.name === running.name || t.program.splitType === running.splitType);
      if (match) {
        match.program = running;                       // keep the in-progress instance
        match.lastActivatedAt = running.createdAt;
        activeId = match.id;
      } else {
        const custom: ProgramTemplate = {
          id: `tpl-custom-${running.id}`,
          name: running.name,
          source: 'custom',
          createdAt: running.createdAt || Date.now(),
          program: running,
          reviews: [],
          lastActivatedAt: running.createdAt,
        };
        seed.unshift(custom);
        activeId = custom.id;
      }
    }
    setProgramTemplates(seed);
    setActiveTemplateId(activeId);
    onSave({ ...workoutData, programTemplates: seed, activeProgramTemplateId: activeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Defense against stale-state bug (same fix applied to DietPanel earlier):
  // When parent's workoutData changes and has MORE data than our local state,
  // adopt parent's. Otherwise keep local (avoids feedback loop on local edits).
  React.useEffect(() => {
    const parentLen = workoutData.sessions?.length ?? 0;
    if (parentLen >= sessions.length && workoutData.sessions) setSessions(workoutData.sessions);
  }, [workoutData.sessions]);
  React.useEffect(() => {
    const parentLen = workoutData.cardioSessions?.length ?? 0;
    if (parentLen >= cardioSessions.length && workoutData.cardioSessions) setCardioSessions(workoutData.cardioSessions);
  }, [workoutData.cardioSessions]);
  React.useEffect(() => {
    const parentLen = workoutData.savedExercises?.length ?? 0;
    if (parentLen >= savedExercises.length && workoutData.savedExercises) setSavedExercises(workoutData.savedExercises);
  }, [workoutData.savedExercises]);
  React.useEffect(() => {
    const parentLen = workoutData.routines?.length ?? 0;
    if (parentLen >= routines.length && workoutData.routines) setRoutines(workoutData.routines);
  }, [workoutData.routines]);
  React.useEffect(() => {
    const parentKeys = Object.keys(workoutData.exerciseE1RMs ?? {}).length;
    if (parentKeys >= Object.keys(exerciseE1RMs).length && workoutData.exerciseE1RMs) setExerciseE1RMs(workoutData.exerciseE1RMs);
  }, [workoutData.exerciseE1RMs]);
  React.useEffect(() => {
    const parentKeys = Object.keys(workoutData.exercisePRs ?? {}).length;
    if (parentKeys >= Object.keys(exercisePRs).length && workoutData.exercisePRs) setExercisePRs(workoutData.exercisePRs);
  }, [workoutData.exercisePRs]);

  React.useEffect(() => {
    trainingEngine.setPhase(currentCycle.phase);
  }, [currentCycle.phase]);

  // PRs are fully derivable from the session history, so rebuild them whenever
  // they disagree with what the sessions actually say. This repairs records
  // written by older builds that stored session volume (e.g. 4000) in a field
  // that now holds e1RM (~124) — a mismatch that froze the PR permanently,
  // since bestE1RM could never exceed a volume figure again.
  React.useEffect(() => {
    if (sessions.length === 0) return;
    const rebuilt = trainingEngine.recomputePRsFromSessions(sessions);
    const drifted = Object.keys(rebuilt).some(k => exercisePRs[k] !== rebuilt[k]);
    if (!drifted) return;
    // Keep PRs for exercises the sessions no longer cover; correct the rest.
    const merged = { ...exercisePRs, ...rebuilt };
    console.log('[WorkoutPanel] Rebuilt exercise PRs from session history', merged);
    setExercisePRs(merged);
    onSaveRef.current({ ...workoutData, exercisePRs: merged });
  }, [sessions]);

  const overallFatigue = useMemo(
    () => trainingEngine.getOverallFatigue(sessions),
    [sessions]
  );

  const bodyPartFatigue = useMemo(
    () => trainingEngine.calculateBodyPartFatigue(sessions, savedExercises),
    [sessions, savedExercises]
  );

  const weeklyMuscleSets = useMemo(
    () => trainingEngine.getWeeklyMuscleSetCount(sessions, savedExercises),
    [sessions, savedExercises]
  );

  const staContext: STAContext = useMemo(() => ({
    cycle: currentCycle,
    overallFatigue,
    bodyPartFatigue,
    weeklyMuscleSets,
    exerciseE1RMs,
    exerciseTypes,
  }), [currentCycle, overallFatigue, bodyPartFatigue, weeklyMuscleSets, exerciseE1RMs, exerciseTypes]);

  // Get next uncompleted program day
  const nextProgramDay = useMemo(() => {
    if (!trainingProgram) return null;
    for (const week of (trainingProgram.weeks ?? [])) {
      for (const day of (week.days ?? [])) {
        if (!day.completed) return { week: week.weekNumber, day };
      }
    }
    return null;
  }, [trainingProgram]);

  const programProgress = useMemo(() => {
    if (!trainingProgram) return null;
    const totalDays = (trainingProgram.weeks ?? []).reduce((s, w) => s + (w.days?.length ?? 0), 0);
    const completedDays = (trainingProgram.weeks ?? []).reduce((s, w) => s + (w.days?.filter(d => d.completed).length ?? 0), 0);
    return { totalDays, completedDays, pct: totalDays > 0 ? Math.round((completedDays / totalDays) * 100) : 0 };
  }, [trainingProgram]);

  // History expanded
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  // Backfill saved exercises from history on first load
  React.useEffect(() => {
    const existing = new Set((workoutData.savedExercises || []).map(se => se.name.toLowerCase()));
    const backfilled: SavedExercise[] = [];

    for (const session of sessions) {
      for (const ex of session.exercises) {
        const key = ex.name.toLowerCase();
        if (!existing.has(key)) {
          existing.add(key);
          backfilled.push({
            id: `saved-ex-backfill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: ex.name,
            lastWeight: ex.sets[0]?.weight || 0,
            lastUsed: session.timestamp,
          });
        }
      }
    }

    if (backfilled.length > 0) {
      const merged = [...(workoutData.savedExercises || []), ...backfilled];
      setSavedExercises(merged);
      onSave({ ...workoutData, savedExercises: merged });
    }
  }, []);

  // Progress memorizing mechanism
  React.useEffect(() => {
    const saved = localStorage.getItem('workout_progress');
    if (saved) {
      try {
        const data = JSON.parse(saved);
        // Only load if it's from today to avoid loading very old stale data
        const isToday = new Date(data.timestamp || 0).toDateString() === new Date().toDateString();
        if (isToday && data.exercises && data.exercises.length > 0) {
          setExercises(data.exercises);
          setSelectedParts(data.selectedParts || []);
          setWorkoutNotes(data.notes || '');
        }
      } catch (e) {
        console.error("Failed to load workout progress", e);
      }
    }
  }, []);

  React.useEffect(() => {
    if (exercises.length > 0 || selectedParts.length > 0 || workoutNotes) {
      const data = {
        exercises,
        selectedParts,
        notes: workoutNotes,
        timestamp: Date.now()
      };
      localStorage.setItem('workout_progress', JSON.stringify(data));
    }
  }, [exercises, selectedParts, workoutNotes]);

  const getTodayStr = () => localDateStr();

  // Toggle body part
  const toggleBodyPart = (part: BodyPart) => {
    setSelectedParts(prev => 
      prev.includes(part) ? prev.filter(p => p !== part) : [...prev, part]
    );
  };

  // Add exercise to current workout
  const addExercise = () => {
    if (!currentExName.trim()) return;
    setExercises(prev => [...prev, { name: currentExName.trim(), sets: [{ weight: 0, reps: 0 }] }]);
    setCurrentExName('');
    setShowExerciseForm(false);
  };

  // Add exercise from saved library (with last weight pre-filled)
  const addExerciseFromLibrary = (savedEx: SavedExercise) => {
    setExercises(prev => [...prev, { name: savedEx.name, sets: [{ weight: savedEx.lastWeight, reps: 0 }] }]);
    setCurrentExName('');
    setShowExerciseForm(false);
  };

  // Filter saved exercises for search
  const getFilteredSavedExercises = () => {
    const query = currentExName.toLowerCase().trim();
    const existingNames = exercises.map(e => e.name.toLowerCase());
    return savedExercises
      .filter(se => !existingNames.includes(se.name.toLowerCase()))
      .filter(se => !query || se.name.toLowerCase().includes(query))
      .sort((a, b) => b.lastUsed - a.lastUsed);
  };

  // Save current workout as routine template
  const saveRoutine = () => {
    if (!routineName.trim() || exercises.length === 0) return;
    const routine: WorkoutRoutine = {
      id: `routine-${Date.now()}`,
      name: routineName.trim(),
      bodyParts: [...selectedParts],
      exerciseNames: exercises.map(e => e.name),
      createdAt: Date.now(),
    };
    const newRoutines = [...routines, routine];
    setRoutines(newRoutines);
    setRoutineName('');
    setShowSaveRoutine(false);
    onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines: newRoutines, currentCycle, exerciseE1RMs, trainingProgram, programTemplates, activeProgramTemplateId: activeTemplateId });
  };

  // Load a routine template
  const loadRoutine = (routine: WorkoutRoutine) => {
    setSelectedParts(routine.bodyParts);
    const newExercises = routine.exerciseNames.map(name => {
      const saved = savedExercises.find(se => se.name.toLowerCase() === name.toLowerCase());
      return { name, sets: [{ weight: saved?.lastWeight || 0, reps: 0 }] };
    });
    setExercises(newExercises);
  };

  // Delete a routine template
  const deleteRoutine = (id: string) => {
    const newRoutines = routines.filter(r => r.id !== id);
    setRoutines(newRoutines);
    onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines: newRoutines, currentCycle, exerciseE1RMs, trainingProgram, programTemplates, activeProgramTemplateId: activeTemplateId });
  };

  // Remove exercise
  const removeExercise = (idx: number) => {
    setExercises(prev => prev.filter((_, i) => i !== idx));
  };

  // Add set to an exercise
  const addSet = (exIdx: number) => {
    setExercises(prev => prev.map((ex, i) => {
      if (i !== exIdx) return ex;
      const lastSet = ex.sets[ex.sets.length - 1];
      return { ...ex, sets: [...ex.sets, { weight: lastSet?.weight || 0, reps: lastSet?.reps || 0 }] };
    }));
  };

  // Remove set from exercise
  const removeSet = (exIdx: number, setIdx: number) => {
    setExercises(prev => prev.map((ex, i) => {
      if (i !== exIdx || ex.sets.length <= 1) return ex;
      return { ...ex, sets: ex.sets.filter((_, si) => si !== setIdx) };
    }));
  };

  // Update set values
  const updateSet = (exIdx: number, setIdx: number, field: 'weight' | 'reps' | 'rpe', value: number) => {
    setExercises(prev => prev.map((ex, i) => {
      if (i !== exIdx) return ex;
      return { ...ex, sets: ex.sets.map((s, si) => si === setIdx ? { ...s, [field]: value } : s) };
    }));
  };

  // STA: Toggle exercise type
  const toggleExerciseType = (exerciseName: string) => {
    const key = exerciseName.toLowerCase();
    const order: ExerciseType[] = ['Primary', 'Secondary', 'Isolation'];
    setExerciseTypes(prev => {
      const current = prev[key] || 'Primary';
      const idx = order.indexOf(current);
      return { ...prev, [key]: order[(idx + 1) % order.length] };
    });
  };

  /**
   * Rep range for an exercise. The plan's targetReps is the single source of
   * truth; the exercise tier only decides the weight increment, never the reps.
   * Returns null when training freestyle with no plan target.
   */
  const repRangeFor = (exerciseName: string, targetReps?: string): [number, number] | null => {
    const fromSet = parseRepRange(targetReps);
    if (fromSet) return fromSet;
    const planned = trainingProgram?.weeks
      .flatMap(w => w.days)
      .flatMap(d => d.exercises)
      .find(pe => pe.name.toLowerCase() === exerciseName.toLowerCase());
    return parseRepRange(planned?.targetReps);
  };

  const getSuggestion = (exerciseName: string, targetReps?: string) => {
    // Increment tier comes from exerciseType. Prefer the user's saved/toggled type,
    // then fall back to the program's exerciseType, then Primary — otherwise an
    // isolation move not yet in the map would suggest +2.5kg instead of +1kg.
    const key = exerciseName.toLowerCase();
    const planned = trainingProgram?.weeks
      .flatMap(w => w.days).flatMap(d => d.exercises)
      .find(pe => pe.name.toLowerCase() === key);
    const exType = exerciseTypes[key] || planned?.exerciseType || 'Primary';
    const history = trainingEngine.getLastExerciseHistory(exerciseName, sessions, overallFatigue);
    if (!history) return null;
    return trainingEngine.getNextStep(exType, history, repRangeFor(exerciseName, targetReps));
  };

  /**
   * Per-exercise history across all past sessions (newest first) for the click-to-
   * inspect view: each session's working weight, per-set weight×reps, best e1RM.
   */
  const getExerciseHistory = (exerciseName: string) => {
    const key = exerciseName.toLowerCase();
    return sessions
      .filter(s => s.exercises.some(e => e.name.toLowerCase() === key))
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .map(s => {
        const ex = s.exercises.find(e => e.name.toLowerCase() === key)!;
        const logged = ex.sets.filter(st => st.weight > 0 && st.reps > 0);
        const topWeight = logged.length ? Math.max(...logged.map(st => st.weight)) : 0;
        const bestE1RM = trainingEngine.getBestE1RM(ex.sets);
        const volume = ex.sets.reduce((sum, st) => sum + st.weight * st.reps, 0);
        return { date: s.date, timestamp: s.timestamp, sets: ex.sets, topWeight, bestE1RM, volume };
      });
  };

  // Complete workout session
  const completeWorkout = async () => {
    if (exercises.length === 0 || selectedParts.length === 0) {
      console.warn('[completeWorkout] 中止：沒有動作或沒選部位', {
        exercises: exercises.length, selectedParts: selectedParts.length,
      });
      return;
    }
    console.log('[completeWorkout] 開始存檔', {
      動作數: exercises.length,
      下一個計畫日: nextProgramDay ? `W${nextProgramDay.week} D${nextProgramDay.day.dayNumber} ${nextProgramDay.day.label}` : '無',
    });

    const newPRs = { ...exercisePRs };
    const newE1RMs = { ...exerciseE1RMs };
    const todayStr = getTodayStr();
    let totalXP = 0;

    const completedExercises: Exercise[] = exercises.map((ex, i) => {
      const totalVolume = ex.sets.reduce((sum, s) => sum + (s.weight * s.reps), 0);
      const bestE1RM = trainingEngine.getBestE1RM(ex.sets);
      const key = ex.name.toLowerCase();
      const prevBestE1RM = newPRs[key] || 0;
      const isPR = bestE1RM > prevBestE1RM && prevBestE1RM > 0;

      const baseXP = ex.sets.length;
      const exerciseXP = isPR ? Math.round(baseXP * 1.5) : baseXP;
      totalXP += exerciseXP;

      if (bestE1RM > prevBestE1RM) {
        newPRs[key] = bestE1RM;
      }

      if (bestE1RM > 0) {
        const history = newE1RMs[key] || [];
        history.push({ date: todayStr, e1rm: bestE1RM });
        newE1RMs[key] = history.slice(-50);
      }

      return {
        id: `ex-${Date.now()}-${i}`,
        name: ex.name,
        sets: ex.sets,
        totalVolume,
        xpEarned: exerciseXP,
        isPR,
        notes: ex.notes,
        prescription: ex.prescription,
        supersetGroup: ex.supersetGroup,
      };
    });

    const session: WorkoutSession = {
      id: `ws-${Date.now()}`,
      date: todayStr,
      timestamp: Date.now(),
      bodyParts: selectedParts,
      exercises: completedExercises,
      totalSets: completedExercises.reduce((s, e) => s + e.sets.length, 0),
      totalXP,
      notes: workoutNotes || undefined,
    };

    const newSessions = [session, ...sessions];
    setSessions(newSessions);
    setExercisePRs(newPRs);
    setExerciseE1RMs(newE1RMs);

    const newFatigue = trainingEngine.getOverallFatigue(newSessions);
    const updatedCycle = { ...currentCycle, accumulatedFatigue: newFatigue };
    setCurrentCycle(updatedCycle);

    const newSavedExercises = [...savedExercises];
    exercises.forEach(ex => {
      const idx = newSavedExercises.findIndex(se => se.name.toLowerCase() === ex.name.toLowerCase());
      const firstSetWeight = ex.sets[0]?.weight || 0;
      const exType = exerciseTypes[ex.name.toLowerCase()];
      if (idx >= 0) {
        newSavedExercises[idx] = {
          ...newSavedExercises[idx],
          lastWeight: firstSetWeight,
          lastUsed: Date.now(),
          exerciseType: exType || newSavedExercises[idx].exerciseType,
        };
      } else {
        newSavedExercises.push({
          id: `saved-ex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: ex.name,
          lastWeight: firstSetWeight,
          lastUsed: Date.now(),
          exerciseType: exType,
        });
      }
    });
    setSavedExercises(newSavedExercises);

    let updatedProgram = trainingProgram;

    if (trainingProgram && nextProgramDay) {
      const dayToMark = nextProgramDay.day;
      const newWeeks = trainingProgram.weeks.map(w => ({
        ...w,
        days: w.days.map(d =>
          d.dayNumber === dayToMark.dayNumber && w.weekNumber === nextProgramDay.week
            ? { ...d, completed: true, completedSessionId: session.id, completedAt: Date.now() }
            : d
        ),
      }));

      const nextWeek = nextProgramDay.week;
      const dayIdx = newWeeks[nextWeek - 1]?.days.findIndex(d => !d.completed) ?? -1;
      const newCurrentDayInWeek = dayIdx >= 0 ? dayIdx + 1 : 1;
      const allDaysInWeekDone = newWeeks[nextWeek - 1]?.days.every(d => d.completed);
      const newCurrentWeek = allDaysInWeekDone ? Math.min(nextWeek + 1, trainingProgram.totalWeeks) : nextWeek;

      updatedProgram = {
        ...trainingProgram,
        weeks: newWeeks,
        currentWeek: newCurrentWeek,
        currentDayInWeek: newCurrentDayInWeek,
      };
      setTrainingProgram(updatedProgram);

      // Auto-iteration disabled — was corrupting program structure (compressing exercises, overwriting weeks).
      // Users can still request plan changes via the unified AI Coach chat.
      console.log('[completeWorkout] Auto-iteration disabled. Workout saved, program unchanged.');
    }

    const newData: WorkoutData = {
      ...workoutData,
      sessions: newSessions,
      exercisePRs: newPRs,
      savedExercises: newSavedExercises,
      routines,
      currentCycle: updatedCycle,
      exerciseE1RMs: newE1RMs,
      trainingProgram: updatedProgram,
    };
    const doneDays = (newData.trainingProgram?.weeks ?? []).flatMap(w => w.days).filter(d => d.completed).length;
    console.log('[completeWorkout] 送出存檔', { sessions: newData.sessions?.length, 已完成天數: doneDays });

    // 等雲端真的確認寫入才報「完成」。以前這裡是送出就不管，
    // 使用者看到畫面關掉就以為存好了，實際上可能整筆沒寫進去。
    setSaveStatus({ state: 'saving' });
    const slowTimer = setTimeout(
      () => setSaveStatus(prev => (prev?.state === 'saving' ? { state: 'slow' } : prev)),
      8000
    );
    try {
      const result = await onSave(newData);
      clearTimeout(slowTimer);
      if (result && result.ok === false) {
        setSaveStatus({ state: 'error', detail: result.reason });
        return;   // 保留輸入內容，讓使用者可以重試
      }
      setSaveStatus({
        state: 'ok',
        detail: `訓練紀錄 ${newData.sessions?.length} 筆 · 課表已完成 ${doneDays} 天`,
      });
    } catch (err: any) {
      clearTimeout(slowTimer);
      setSaveStatus({ state: 'error', detail: String(err?.message || err) });
      return;
    }

    onWorkoutXP(totalXP, newData);

    setSelectedParts([]);
    setExercises([]);
    setWorkoutNotes('');
    localStorage.removeItem('workout_progress');
  };

  // Unified coach: auto-detects mode from message content
  const askUnified = async (userMsg: string) => {
    if (!userMsg.trim()) return;
    setIsCoachThinking(true);

    // Auto-detect mode from message content
    const lower = userMsg.toLowerCase();
    const isDesign = /design|create|build|generate.*(program|plan|mesocycle)|new program|start designing/i.test(lower);
    const isDiscuss = trainingProgram && /swap|replace|change|modify|adjust|add.*exercise|remove.*exercise|extend|shorten|why did you|can you.*my plan/i.test(lower);
    const autoMode = isDesign ? 'design' : isDiscuss ? 'discuss' : 'coach';

    const newHistory = [...unifiedChatHistory, { role: 'user' as const, text: userMsg, mode: autoMode }];
    setUnifiedChatHistory(newHistory);
    try {
      const aiCtx = trainingEngine.buildAIContext(workoutData, dietData);
      const result = await geminiService.unifiedCoachChat(
        newHistory.map(h => ({ role: h.role, text: h.text })),
        userMsg,
        sessions,
        dietData,
        staContext,
        aiCtx,
        trainingProgram,
        autoMode
      );
      setUnifiedChatHistory(prev => [...prev, { role: 'assistant', text: result.text, mode: autoMode }]);
      if (result.program) setPendingProgram(result.program);
      if (result.updatedProgram) setPendingPlanUpdate(result.updatedProgram);
    } catch (e) {
      setUnifiedChatHistory(prev => [...prev, { role: 'assistant', text: 'Coach unavailable right now.', mode: autoMode }]);
    } finally {
      setIsCoachThinking(false);
    }
  };

  // Program Designer conversation
  const saveProgram = (prog: TrainingProgram) => {
    setTrainingProgram(prog);
    setPendingProgram(undefined);
    setUnifiedChatHistory(prev => [...prev, { role: 'assistant', text: '✅ Program saved and activated!' }]);
    // Register an AI-designed program in the library and mark it active, so it
    // shows up in the 範本庫 alongside the built-ins ("可新增").
    const tpl: ProgramTemplate = {
      id: `tpl-ai-${prog.id}`,
      name: prog.name,
      source: 'ai',
      createdAt: Date.now(),
      program: prog,
      reviews: [],
      lastActivatedAt: Date.now(),
    };
    const newTemplates = [tpl, ...programTemplates];
    setProgramTemplates(newTemplates);
    setActiveTemplateId(tpl.id);
    const newData: WorkoutData = {
      ...workoutData,
      sessions, exercisePRs, savedExercises, routines,
      currentCycle, exerciseE1RMs, trainingProgram: prog,
      programTemplates: newTemplates, activeProgramTemplateId: tpl.id,
    };
    onSave(newData);
  };

  // ===== Program template library actions =====

  const persistTemplates = (
    templates: ProgramTemplate[],
    activeId: string | null,
    prog: TrainingProgram | undefined,
  ) => {
    setProgramTemplates(templates);
    setActiveTemplateId(activeId);
    setTrainingProgram(prog);
    onSave({
      ...workoutData,
      sessions, exercisePRs, savedExercises, routines, currentCycle, exerciseE1RMs,
      trainingProgram: prog,
      programTemplates: templates,
      activeProgramTemplateId: activeId,
    });
  };

  /** Deep-copy a template's program into a fresh run (progress reset to W1D1). */
  const activateTemplate = (tpl: ProgramTemplate) => {
    if (trainingProgram && activeTemplateId && activeTemplateId !== tpl.id) {
      if (!confirm(`目前正在執行「${programTemplates.find(t => t.id === activeTemplateId)?.name ?? '一份計畫'}」。\n開始執行「${tpl.name}」會中止目前的計畫並從第 1 週第 1 天重新開始。\n\n確定切換？`)) return;
    }
    const fresh: TrainingProgram = {
      ...JSON.parse(JSON.stringify(tpl.program)),
      id: `prog-${tpl.id}-${Date.now()}`,
      createdAt: Date.now(),
      currentWeek: 1,
      currentDayInWeek: 1,
      iterationCount: 0,
      weeks: (tpl.program.weeks || []).map(w => ({
        ...w,
        days: w.days.map(d => ({ ...d, completed: false, completedAt: undefined, completedSessionId: undefined })),
      })),
    };
    const templates = programTemplates.map(t =>
      t.id === tpl.id ? { ...t, lastActivatedAt: Date.now(), stoppedAt: undefined } : t
    );
    persistTemplates(templates, tpl.id, fresh);
    setActiveTab('plan');
  };

  /** Terminate the active program (progress cleared; template definition kept). */
  const stopActiveProgram = () => {
    const name = programTemplates.find(t => t.id === activeTemplateId)?.name ?? '目前計畫';
    if (!confirm(`確定中止「${name}」？\n目前這輪的完成進度會清空（範本本身保留，之後可再重新開始）。`)) return;
    const templates = programTemplates.map(t =>
      t.id === activeTemplateId ? { ...t, stoppedAt: Date.now() } : t
    );
    persistTemplates(templates, null, undefined);
  };

  /** Save the currently-running program as a new custom template. */
  const saveCurrentAsTemplate = () => {
    if (!trainingProgram) return;
    const name = prompt('把目前執行中的計畫存成新範本，命名：', `${trainingProgram.name} (副本)`);
    if (!name) return;
    const tpl: ProgramTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: name.trim(),
      source: 'custom',
      createdAt: Date.now(),
      program: JSON.parse(JSON.stringify(trainingProgram)),
      reviews: [],
    };
    persistTemplates([tpl, ...programTemplates], activeTemplateId, trainingProgram);
  };

  const submitReview = () => {
    if (!reviewTarget) return;
    const review: ProgramReview = {
      id: `rev-${Date.now()}`,
      timestamp: Date.now(),
      rating: Math.min(5, Math.max(1, reviewRating)),
      comment: reviewComment.trim(),
    };
    const templates = programTemplates.map(t =>
      t.id === reviewTarget.id ? { ...t, reviews: [review, ...t.reviews] } : t
    );
    persistTemplates(templates, activeTemplateId, trainingProgram);
    setReviewTarget(null);
    setReviewComment('');
    setReviewRating(5);
  };

  const avgRating = (t: ProgramTemplate): number | null =>
    t.reviews.length ? Math.round((t.reviews.reduce((s, r) => s + r.rating, 0) / t.reviews.length) * 10) / 10 : null;

  const loadPlanToday = () => {
    if (!nextProgramDay) return;
    const plan = nextProgramDay.day;
    // Honor the Tier toggle: B skips optional, C keeps only core.
    const filtered = filterByTier(plan.exercises);
    if (filtered.length === 0) return;
    setSelectedParts(plan.bodyParts);
    // Carry the plan's exerciseType across. Without this every loaded exercise
    // fell back to 'Primary', so the weight increment (and previously the whole
    // rep range) came from the wrong tier.
    setExerciseTypes(prev => {
      const next = { ...prev };
      for (const pe of filtered) {
        if (pe.exerciseType) next[pe.name.toLowerCase()] = pe.exerciseType;
      }
      return next;
    });
    setExercises(filtered.map((pe) => ({
      name: pe.name,
      // Carry the coach's operation cues into the active log so supersets /
      // drop-sets / tempo notes stay visible while entering numbers.
      notes: pe.notes,
      prescription: pe.prescription,
      supersetGroup: pe.supersetGroup,
      sets: Array.from({ length: pe.targetSets }, () => ({
        weight: pe.targetWeight || 0,
        reps: 0,
        rpe: undefined,
        targetWeight: pe.targetWeight,
        targetReps: pe.targetReps,
        targetRPE: pe.targetRPE,
      })),
    })));
    setActiveTab('log');
  };

  const handleAddCardio = () => {
    const session: CardioSession = {
      id: `cardio_${Date.now()}`,
      date: localDateStr(),
      timestamp: Date.now(),
      type: cardioForm.type,
      activity: cardioForm.activity || cardioForm.type,
      durationMinutes: parseInt(cardioForm.duration) || 0,
      caloriesBurned: cardioForm.calories ? parseInt(cardioForm.calories) : undefined,
      avgHeartRate: cardioForm.avgHR ? parseInt(cardioForm.avgHR) : undefined,
      distanceKm: cardioForm.distance ? parseFloat(cardioForm.distance) : undefined,
      rpe: cardioForm.rpe ? parseInt(cardioForm.rpe) : undefined,
      notes: cardioForm.notes || undefined,
    };
    const updated = [...cardioSessions, session];
    setCardioSessions(updated);
    onSave({ ...workoutData, cardioSessions: updated });
    setShowAddCardio(false);
    setCardioForm({ type: 'LISS', activity: '', duration: '', calories: '', avgHR: '', distance: '', rpe: '', notes: '' });
  };

  const handleRecoverySubmit = () => {
    const sleepHours = parseFloat(recoveryForm.sleepHours) || 7;
    const sleepQuality = parseInt(recoveryForm.sleepQuality) || 7;
    const muscleSoreness = parseInt(recoveryForm.muscleSoreness) || 3;
    const energyLevel = parseInt(recoveryForm.energyLevel) || 7;
    const stressLevel = parseInt(recoveryForm.stressLevel) || 3;
    const readiness = Math.round(((sleepQuality * 0.3) + (energyLevel * 0.25) + ((10 - muscleSoreness) * 0.25) + ((10 - stressLevel) * 0.2)) * 10) / 10;
    const score: RecoveryScore = {
      id: `rec_${Date.now()}`,
      date: localDateStr(),
      timestamp: Date.now(),
      sleepHours, sleepQuality, muscleSoreness, energyLevel, stressLevel,
      overallReadiness: readiness,
    };
    const updated = [...(workoutData.recoveryScores || []), score];
    setTodayReadiness(readiness);
    onSave({ ...workoutData, recoveryScores: updated });
    setShowRecoveryCheck(false);
  };

  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'log', label: 'LOG', icon: <Dumbbell size={14} /> },
    { key: 'plan', label: 'PLAN', icon: <BookOpen size={14} /> },
    { key: 'history', label: 'HISTORY', icon: <BarChart3 size={14} /> },
    { key: 'cardio', label: 'CARDIO', icon: <Activity size={14} /> },
  ];

  return (
    <div className={`fixed inset-0 bg-black/90 backdrop-blur-md z-[600] flex flex-col ${isClosing ? 'tv-screen-off' : 'tv-screen-on'}`} style={{ filter: 'brightness(1.15)', paddingTop: 'max(env(safe-area-inset-top), 48px)' }}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Dumbbell size={22} className="text-rose-400" />
          <h2 className="font-game text-xl text-white">WORKOUT LOG</h2>
        </div>
        <button onClick={handleClose} className="text-slate-500 hover:text-white transition-colors">
          <X size={24} />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-3 flex items-center justify-center gap-1.5 text-xs font-game tracking-wider transition-all ${
              activeTab === tab.key
                ? 'text-rose-400 border-b-2 border-rose-400 bg-rose-500/5'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Floating AI Iteration Notice */}
      {iterationNotice && (
        <div className="mx-4 mt-2 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 flex items-start gap-2">
          <TrendingUp size={16} className="text-amber-400 mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="text-xs font-bold text-amber-300">{iterationNotice.startsWith('⚠️') ? 'AI Analysis' : 'Program Updated'}</p>
            <p className="text-xs text-amber-200/80 mt-0.5">{iterationNotice}</p>
          </div>
          <button onClick={() => setIterationNotice(null)} className="ml-auto text-amber-500/50 hover:text-amber-400">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">

        {/* ===== LOG TAB ===== */}
        {activeTab === 'log' && (
          <div className="space-y-4">
            {/* Recovery Readiness Banner */}
            {todayReadiness === null ? (
              <button
                onClick={() => setShowRecoveryCheck(true)}
                className="w-full bg-violet-600/15 border border-violet-500/30 rounded-2xl py-3 px-4 flex items-center justify-center gap-2 text-violet-400 font-game text-sm hover:bg-violet-600/25 transition-all"
              >
                <Heart size={16} /> CHECK READINESS
              </button>
            ) : (
              <div className={`rounded-2xl py-3 px-4 flex items-center gap-3 border ${
                todayReadiness >= 7 ? 'bg-green-500/10 border-green-500/30' :
                todayReadiness >= 5 ? 'bg-yellow-500/10 border-yellow-500/30' :
                'bg-red-500/10 border-red-500/30'
              }`}>
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg ${
                  todayReadiness >= 7 ? 'bg-green-500/20 text-green-400' :
                  todayReadiness >= 5 ? 'bg-yellow-500/20 text-yellow-400' :
                  'bg-red-500/20 text-red-400'
                }`}>
                  {todayReadiness}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white">Readiness Score</div>
                  <div className={`text-xs ${
                    todayReadiness >= 7 ? 'text-green-400' :
                    todayReadiness >= 5 ? 'text-yellow-400' :
                    'text-red-400'
                  }`}>
                    {todayReadiness >= 7 ? 'Go hard — push for PRs today' :
                     todayReadiness >= 5 ? 'Moderate intensity recommended' :
                     'Consider a light day or active recovery'}
                  </div>
                </div>
              </div>
            )}

            {/* Recovery Check Modal */}
            {showRecoveryCheck && (
              <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 space-y-4">
                <h3 className="font-game text-sm text-violet-400 flex items-center gap-2"><Heart size={14} /> RECOVERY CHECK</h3>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Sleep Hours</label>
                  <input type="number" step="0.5" min="0" max="14" value={recoveryForm.sleepHours} onChange={e => setRecoveryForm(f => ({...f, sleepHours: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1.5 block">Sleep Quality (1-10)</label>
                  <div className="flex gap-1">
                    {[1,2,3,4,5,6,7,8,9,10].map(n => (
                      <button key={n} onClick={() => setRecoveryForm(f => ({...f, sleepQuality: String(n)}))}
                        className={`flex-1 py-1.5 rounded text-xs font-bold transition-all ${parseInt(recoveryForm.sleepQuality) === n ? 'bg-violet-500/30 text-violet-300 border border-violet-500/40' : 'bg-slate-800 text-slate-500 border border-white/5'}`}
                      >{n}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1.5 block">Muscle Soreness (1=none, 10=extreme)</label>
                  <div className="flex gap-1">
                    {[1,2,3,4,5,6,7,8,9,10].map(n => (
                      <button key={n} onClick={() => setRecoveryForm(f => ({...f, muscleSoreness: String(n)}))}
                        className={`flex-1 py-1.5 rounded text-xs font-bold transition-all ${parseInt(recoveryForm.muscleSoreness) === n ? 'bg-orange-500/30 text-orange-300 border border-orange-500/40' : 'bg-slate-800 text-slate-500 border border-white/5'}`}
                      >{n}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1.5 block">Energy Level (1-10)</label>
                  <div className="flex gap-1">
                    {[1,2,3,4,5,6,7,8,9,10].map(n => (
                      <button key={n} onClick={() => setRecoveryForm(f => ({...f, energyLevel: String(n)}))}
                        className={`flex-1 py-1.5 rounded text-xs font-bold transition-all ${parseInt(recoveryForm.energyLevel) === n ? 'bg-green-500/30 text-green-300 border border-green-500/40' : 'bg-slate-800 text-slate-500 border border-white/5'}`}
                      >{n}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1.5 block">Stress Level (1=calm, 10=overwhelmed)</label>
                  <div className="flex gap-1">
                    {[1,2,3,4,5,6,7,8,9,10].map(n => (
                      <button key={n} onClick={() => setRecoveryForm(f => ({...f, stressLevel: String(n)}))}
                        className={`flex-1 py-1.5 rounded text-xs font-bold transition-all ${parseInt(recoveryForm.stressLevel) === n ? 'bg-red-500/30 text-red-300 border border-red-500/40' : 'bg-slate-800 text-slate-500 border border-white/5'}`}
                      >{n}</button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setShowRecoveryCheck(false)} className="flex-1 py-2 rounded-xl text-sm font-bold border border-white/20 text-slate-400">Cancel</button>
                  <button onClick={handleRecoverySubmit} className="flex-1 py-2 rounded-xl text-sm font-bold bg-violet-600 text-white">Submit</button>
                </div>
              </div>
            )}

            {/* Iteration Notification - moved inline, also shown as floating */}

            {/* Quick action: Weekly Report */}
            <button
              onClick={() => setShowWeeklyReport(true)}
              className="w-full py-2.5 bg-violet-600/15 hover:bg-violet-600/25 border border-violet-500/30 rounded-xl text-violet-300 text-sm font-bold transition-all flex items-center justify-center gap-2"
            >
              📊 Generate Weekly Report (本週覆盤)
            </button>

            {/* Today's Plan Card */}
            {trainingProgram && nextProgramDay && (() => {
              const visibleExercises = filterByTier(nextProgramDay.day.exercises);
              const totalCount = nextProgramDay.day.exercises.length;
              const tierLabels = {
                A: { label: 'A · Full', desc: '所有動作', color: 'bg-violet-600 text-white border-violet-500' },
                B: { label: 'B · Medium', desc: '主菜 + 部分補強', color: 'bg-amber-500 text-white border-amber-400' },
                C: { label: 'C · Survival', desc: '只做核心動作', color: 'bg-rose-500 text-white border-rose-400' },
              } as const;
              return (
              <div className="bg-slate-900/60 border border-violet-500/20 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-game text-sm text-violet-400 flex items-center gap-1.5">
                    <Calendar size={14} /> TODAY'S PLAN
                  </h3>
                  <span className="text-xs text-slate-500">
                    Week {nextProgramDay.week} — {nextProgramDay.day.label}
                  </span>
                </div>

                {/* Tier toggle (Adaptive Execution: A/B/C day modes) */}
                <div className="flex items-center gap-1 bg-slate-950/60 border border-white/10 rounded-xl p-1">
                  {(['A', 'B', 'C'] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setTierMode(t)}
                      className={`flex-1 px-2 py-1.5 text-xs font-bold rounded-lg border transition-all ${
                        tierMode === t
                          ? tierLabels[t].color
                          : 'border-transparent text-slate-400 hover:text-white'
                      }`}
                      title={tierLabels[t].desc}
                    >
                      {tierLabels[t].label}
                    </button>
                  ))}
                </div>
                <div className="text-xs text-slate-500 -mt-1">
                  {tierLabels[tierMode].desc} · 顯示 {visibleExercises.length}/{totalCount} 動作
                </div>

                <div className="flex flex-wrap gap-1.5 mb-1">
                  {(nextProgramDay.day.bodyParts ?? []).map(bp => (
                    <span key={bp} className="text-xs bg-violet-500/10 border border-violet-500/20 text-violet-300 px-2 py-0.5 rounded-full">
                      {BODY_PARTS.find(b => b.key === bp)?.emoji} {bp}
                    </span>
                  ))}
                </div>
                <div className="space-y-1.5">
                  {visibleExercises.map((pe, i) => {
                    const prev = visibleExercises[i - 1];
                    const next = visibleExercises[i + 1];
                    const inSuperset = !!pe.supersetGroup;
                    const groupStart = inSuperset && prev?.supersetGroup !== pe.supersetGroup;
                    const groupCont = inSuperset && prev?.supersetGroup === pe.supersetGroup;
                    return (
                    <div key={i} className={`text-xs text-slate-300 bg-slate-800/40 rounded-lg px-3 py-1.5 ${inSuperset ? 'border-l-2 border-cyan-500/50 ml-1' : ''} ${groupCont ? 'mt-0.5' : ''}`}>
                      {groupStart && (
                        <div className="text-[10px] font-game text-cyan-300 mb-1 flex items-center gap-1">
                          <span className="bg-cyan-500/15 px-1.5 py-0.5 rounded">超級組 {pe.supersetGroup}</span>
                          <span className="text-slate-500">背對背執行</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="font-medium flex items-center gap-1.5">
                          {pe.name}
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                            tierFor(pe) === 'core' ? 'bg-rose-500/15 text-rose-300' :
                            tierFor(pe) === 'standard' ? 'bg-amber-500/15 text-amber-300' :
                            'bg-slate-700/40 text-slate-400'
                          }`}>{tierFor(pe)}</span>
                        </span>
                        <span className="text-slate-500 whitespace-nowrap">
                          {pe.targetSets}s x {pe.targetReps} @RPE{pe.targetRPE}
                          {pe.targetWeight ? ` ${pe.targetWeight}kg` : ''}
                        </span>
                      </div>
                      {pe.prescription && (
                        <div className="text-[11px] text-emerald-300/90 mt-1 leading-snug">📋 {pe.prescription}</div>
                      )}
                      {pe.notes && (
                        <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">💡 {pe.notes}</div>
                      )}
                    </div>
                    );
                  })}
                  {visibleExercises.length === 0 && (
                    <div className="text-xs text-slate-500 italic px-3 py-2">
                      Tier C 模式下這天無核心動作 — 可跳過或做 1 組你想練的部位。
                    </div>
                  )}
                </div>
                <button
                  onClick={loadPlanToday}
                  disabled={visibleExercises.length === 0}
                  className="w-full py-2 bg-violet-600 hover:bg-violet-500 disabled:bg-slate-700 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <Play size={14} /> Load Tier {tierMode} Plan
                </button>
              </div>
              );
            })()}

            {/* Cardio Schedule — Zone 2 plan, separate from trainingProgram */}
            {WEEKLY_CARDIO_SCHEDULE.length > 0 && (() => {
              const todayDow = new Date().getDay();
              const todayCardio = getTodayCardioPlan();
              return (
                <div className="bg-slate-900/60 border border-cyan-500/20 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-game text-sm text-cyan-400 flex items-center gap-1.5">
                      <Activity size={14} /> THIS WEEK'S CARDIO
                    </h3>
                    {todayCardio && (
                      <span className="text-xs text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded-full">今天是 cardio 日</span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {WEEKLY_CARDIO_SCHEDULE.map(c => {
                      const dowLabels = ['日', '一', '二', '三', '四', '五', '六'];
                      const isToday = c.dayOfWeek === todayDow;
                      return (
                        <div key={c.dayOfWeek} className={`rounded-xl p-3 border ${isToday ? 'bg-cyan-500/10 border-cyan-500/40' : 'bg-slate-800/40 border-white/5'}`}>
                          <div className="text-xs font-bold text-slate-300 mb-1">週{dowLabels[c.dayOfWeek]} · {c.label}</div>
                          <div className="text-xs text-slate-500">{c.durationMin} 分 · {c.intensity.split(' · ')[2] || c.intensity}</div>
                        </div>
                      );
                    })}
                  </div>
                  {todayCardio && (
                    <div className="text-xs text-slate-400 bg-slate-950/40 rounded-lg p-2 space-y-1">
                      <div className="font-bold text-cyan-300">今日選項：</div>
                      {todayCardio.options.map((opt, i) => (
                        <div key={i}>· {opt}</div>
                      ))}
                      <div className="text-slate-500 italic mt-1">{todayCardio.notes}</div>
                    </div>
                  )}
                  <button
                    onClick={() => setActiveTab('cardio')}
                    className="w-full py-2 bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 rounded-xl text-cyan-300 text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    {todayCardio ? <>Log Today's Cardio <Activity size={14} /></> : <>Cardio Tab <Activity size={14} /></>}
                  </button>
                </div>
              );
            })()}

            {/* Body Part Tags */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <h3 className="font-game text-base text-rose-400">BODY PARTS</h3>
              <div className="flex flex-wrap gap-2">
                {BODY_PARTS.map(bp => (
                  <button
                    key={bp.key}
                    onClick={() => toggleBodyPart(bp.key)}
                    className={`px-3 py-2 rounded-xl text-sm font-bold border transition-all ${
                      selectedParts.includes(bp.key)
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.2)]'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {bp.emoji} {bp.label}
                  </button>
                ))}
              </div>
            </div>

            {/* STA: Phase Selector & Fatigue */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-game text-base text-rose-400 flex items-center gap-1.5">
                  <Target size={16} /> TRAINING PHASE
                </h3>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500">Fatigue:</span>
                  <span className={`font-bold ${overallFatigue > 7 ? 'text-red-400' : overallFatigue > 4 ? 'text-yellow-400' : 'text-emerald-400'}`}>
                    {overallFatigue.toFixed(1)}/10
                  </span>
                  {overallFatigue > 7 && <AlertTriangle size={12} className="text-red-400" />}
                </div>
              </div>
              <div className="flex gap-2">
                {(['Bulk', 'Cut', 'Recomp'] as TrainingPhase[]).map(phase => (
                  <button
                    key={phase}
                    onClick={() => setCurrentCycle(prev => ({ ...prev, phase }))}
                    className={`flex-1 py-2 rounded-xl text-sm font-bold border transition-all ${
                      currentCycle.phase === phase
                        ? phase === 'Bulk' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : phase === 'Cut' ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                          : 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                        : 'bg-slate-900/60 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {phase}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span>Week {currentCycle.week}</span>
                <button
                  onClick={() => setCurrentCycle(prev => ({ ...prev, week: prev.week + 1 }))}
                  className="text-slate-400 hover:text-white underline"
                >+1 week</button>
                <button
                  onClick={() => setCurrentCycle(prev => ({ ...prev, week: Math.max(1, prev.week - 1) }))}
                  className="text-slate-400 hover:text-white underline"
                >-1 week</button>
              </div>
            </div>

            {/* Routines */}
            {(routines.length > 0 || (exercises.length > 0 && selectedParts.length > 0)) && (
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-game text-base text-rose-400 flex items-center gap-1.5">
                    <BookOpen size={16} /> ROUTINES
                  </h3>
                  {exercises.length > 0 && selectedParts.length > 0 && (
                    <button
                      onClick={() => setShowSaveRoutine(!showSaveRoutine)}
                      className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1 transition-colors"
                    >
                      <Save size={12} /> Save Current
                    </button>
                  )}
                </div>

                {showSaveRoutine && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={routineName}
                      onChange={(e) => setRoutineName(e.target.value)}
                      placeholder="Routine name (e.g. Push Day)"
                      className="flex-1 bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 ring-rose-500/50 placeholder:text-slate-500"
                      onKeyDown={(e) => e.key === 'Enter' && saveRoutine()}
                      autoFocus
                    />
                    <button
                      onClick={saveRoutine}
                      disabled={!routineName.trim()}
                      className="px-4 py-2 bg-rose-600 text-white text-sm font-bold rounded-xl hover:bg-rose-500 disabled:opacity-50"
                    >
                      SAVE
                    </button>
                  </div>
                )}

                {routines.length > 0 && (
                  <div className="space-y-2">
                    {routines.map(r => (
                      <div
                        key={r.id}
                        className="flex items-center gap-2 bg-slate-800/40 hover:bg-slate-700/60 rounded-xl px-3 py-2.5 transition-all group"
                      >
                        <button
                          onClick={() => loadRoutine(r)}
                          className="flex-1 text-left"
                        >
                          <div className="text-sm font-bold text-slate-200 group-hover:text-white">{r.name}</div>
                          <div className="text-xs text-slate-500">
                            {r.bodyParts.map(p => BODY_PARTS.find(bp => bp.key === p)?.label).join(', ')} · {r.exerciseNames.length} exercises
                          </div>
                        </button>
                        <button
                          onClick={() => deleteRoutine(r.id)}
                          className="text-slate-600 hover:text-red-400 p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Exercises List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-game text-base text-rose-400">EXERCISES ({exercises.length})</h3>
              </div>

              {exercises.map((ex, exIdx) => {
                // PR is best e1RM, matching what completeWorkout stores. Comparing
                // today's volume against a stored e1RM (as this did) mixed units
                // and made the badge disagree with the saved result.
                const prevBestE1RM = exercisePRs[ex.name.toLowerCase()] || 0;
                const currentVolume = ex.sets.reduce((s, set) => s + (set.weight * set.reps), 0);
                const bestE1RM = trainingEngine.getBestE1RM(ex.sets);
                const isPR = bestE1RM > prevBestE1RM && prevBestE1RM > 0;
                const exType = exerciseTypes[ex.name.toLowerCase()] || 'Primary';
                const planRange = repRangeFor(ex.name, ex.sets[0]?.targetReps);
                const suggestion = getSuggestion(ex.name, ex.sets[0]?.targetReps);

                return (
                  <div key={exIdx} className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Dumbbell size={16} className="text-rose-400" />
                        <button
                          onClick={() => setHistoryExercise(ex.name)}
                          className="font-bold text-white text-base hover:text-sky-300 transition-colors flex items-center gap-1 group"
                          title="查看此動作的歷史重量 / 次數"
                        >
                          {ex.name}
                          <BarChart3 size={13} className="text-slate-500 group-hover:text-sky-400" />
                        </button>
                        {isPR && (
                          <span className="bg-yellow-500/20 border border-yellow-500/30 text-yellow-400 text-xs px-2 py-0.5 rounded-full font-game flex items-center gap-1">
                            <Trophy size={10} /> PR!
                          </span>
                        )}
                        <button
                          onClick={() => toggleExerciseType(ex.name)}
                          className={`text-xs px-2 py-0.5 rounded-full border font-bold transition-all ${
                            exType === 'Primary'
                              ? 'bg-violet-500/15 border-violet-500/30 text-violet-300'
                              : exType === 'Secondary'
                              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                              : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                          }`}
                        >
                          {EXERCISE_TIER_CONFIG[exType].label} (+{EXERCISE_TIER_CONFIG[exType].increment}kg)
                        </button>
                      </div>
                      <button onClick={() => removeExercise(exIdx)} className="text-slate-600 hover:text-red-400 p-1">
                        <Trash2 size={16} />
                      </button>
                    </div>

                    {/* Superset group tag */}
                    {ex.supersetGroup && (
                      <div className="text-[11px] font-game text-cyan-300 flex items-center gap-1">
                        <span className="bg-cyan-500/15 px-1.5 py-0.5 rounded">超級組 {ex.supersetGroup}</span>
                        <span className="text-slate-500">與同組動作背對背執行</span>
                      </div>
                    )}

                    {/* Target from program plan */}
                    {ex.sets[0]?.targetReps && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <Target size={10} className="text-violet-400" />
                        <span className="text-violet-300 font-game">
                          {ex.sets.length}s × {ex.sets[0].targetReps} @RPE{ex.sets[0].targetRPE || '?'}
                          {ex.sets[0].targetWeight ? ` ${ex.sets[0].targetWeight}kg` : ''}
                        </span>
                      </div>
                    )}

                    {/* Coach prescription (compound / drop sets) + operation notes */}
                    {ex.prescription && (
                      <div className="text-xs text-emerald-300/90 bg-emerald-500/5 border border-emerald-500/20 rounded-lg px-2.5 py-1.5 leading-snug">
                        📋 {ex.prescription}
                      </div>
                    )}
                    {ex.notes && (
                      <div className="text-xs text-slate-400 leading-snug">💡 {ex.notes}</div>
                    )}

                    {/* Volume + e1RM info */}
                    <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                      <span>Volume: <span className="font-bold text-white">{currentVolume}</span></span>
                      {prevBestE1RM > 0 && <span>PR e1RM: <span className={`font-bold ${isPR ? 'text-yellow-400' : 'text-slate-300'}`}>{prevBestE1RM}kg</span></span>}
                      <span>Sets: <span className="text-white font-bold">{ex.sets.length}</span></span>
                      {bestE1RM > 0 && (
                        <span className="flex items-center gap-0.5">
                          <TrendingUp size={10} className="text-sky-400" />
                          e1RM: <span className="text-sky-400 font-bold">{bestE1RM}kg</span>
                        </span>
                      )}
                    </div>

                    {/* STA: Next session suggestion */}
                    {suggestion && (
                      <div className={`rounded-lg px-3 py-2 text-xs border ${
                        suggestion.action === 'DELOAD'
                          ? 'bg-red-500/10 border-red-500/20 text-red-300'
                          : suggestion.action === 'INCREASE_WEIGHT'
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                          : suggestion.action === 'INCREASE_REPS'
                          ? 'bg-blue-500/10 border-blue-500/20 text-blue-300'
                          : 'bg-slate-800/60 border-white/5 text-slate-400'
                      }`}>
                        <span className="font-bold">{suggestion.action}:</span>{' '}
                        {suggestion.weight}kg{suggestion.reps ? ` x ${suggestion.reps} reps` : ''}
                        {suggestion.sets != null && ` (${suggestion.sets} sets)`}
                        <span className="text-slate-500 ml-1">— {suggestion.reason}</span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="grid grid-cols-[28px_1fr_1fr_52px_28px] gap-1.5 items-center text-xs text-slate-500 font-game px-1">
                        <span className="text-center">#</span>
                        <span>WEIGHT</span>
                        <span>REPS {planRange && <span className="ml-1 text-slate-600 normal-case">(target {planRange[0]}-{planRange[1]})</span>}</span>
                        <span className="text-center">RPE</span>
                        <span></span>
                      </div>
                      {ex.sets.map((set, setIdx) => {
                        // Only flag reps against the plan's target. Flagging them
                        // against the tier range marked every rep red whenever the
                        // plan and the (defaulted) tier disagreed.
                        const repsOutOfRange = planRange != null && set.reps > 0
                          && (set.reps < planRange[0] || set.reps > planRange[1]);
                        return (
                        <div key={setIdx} className="grid grid-cols-[28px_1fr_1fr_52px_28px] gap-1.5 items-center">
                          <span className="text-xs text-slate-500 font-bold text-center">{setIdx + 1}</span>
                          <input
                            type="number"
                            value={set.weight || ''}
                            onChange={(e) => updateSet(exIdx, setIdx, 'weight', parseFloat(e.target.value) || 0)}
                            placeholder="kg"
                            className="bg-slate-950 border border-white/10 rounded-lg px-2 py-2 text-white text-sm w-full focus:outline-none focus:ring-1 ring-rose-500/50 placeholder:text-slate-600"
                          />
                          <input
                            type="number"
                            value={set.reps || ''}
                            onChange={(e) => updateSet(exIdx, setIdx, 'reps', parseInt(e.target.value) || 0)}
                            placeholder={planRange ? `${planRange[0]}-${planRange[1]}` : 'reps'}
                            title={repsOutOfRange ? `Outside plan target ${planRange![0]}-${planRange![1]}` : undefined}
                            className={`bg-slate-950 border rounded-lg px-2 py-2 text-sm w-full focus:outline-none focus:ring-1 placeholder:text-slate-600 ${repsOutOfRange ? 'border-amber-500/40 text-amber-300 ring-amber-500/50' : 'border-white/10 text-white ring-rose-500/50'}`}
                          />
                          <input
                            type="number"
                            value={set.rpe || ''}
                            onChange={(e) => updateSet(exIdx, setIdx, 'rpe', Math.min(10, Math.max(0, parseFloat(e.target.value) || 0)))}
                            placeholder="RPE"
                            min={1}
                            max={10}
                            className="bg-slate-950 border border-white/10 rounded-lg px-1 py-2 text-amber-300 text-sm text-center w-full focus:outline-none focus:ring-1 ring-amber-500/50 placeholder:text-slate-600"
                          />
                          <button
                            onClick={() => removeSet(exIdx, setIdx)}
                            className="text-slate-600 hover:text-red-400 p-1 flex justify-center"
                            disabled={ex.sets.length <= 1}
                          >
                            <Minus size={14} />
                          </button>
                        </div>
                        );
                      })}
                    </div>

                    <button
                      onClick={() => addSet(exIdx)}
                      className="w-full bg-slate-800/60 text-slate-400 text-xs font-bold py-2 rounded-lg hover:bg-slate-700 hover:text-white transition-all flex items-center justify-center gap-1"
                    >
                      <Plus size={12} /> ADD SET
                    </button>
                  </div>
                );
              })}

              {/* Add Exercise */}
              {showExerciseForm ? (
                <div className="bg-slate-900/60 border border-rose-500/20 rounded-2xl p-4 space-y-3">
                  <div className="relative">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      value={currentExName}
                      onChange={(e) => setCurrentExName(e.target.value)}
                      placeholder="Search or add exercise..."
                      className="w-full bg-slate-950 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-white text-sm focus:outline-none focus:ring-1 ring-rose-500/50 placeholder:text-slate-500"
                      onKeyDown={(e) => e.key === 'Enter' && addExercise()}
                      autoFocus
                    />
                  </div>

                  {getFilteredSavedExercises().length > 0 && (
                    <div className="max-h-40 overflow-y-auto space-y-1">
                      <div className="text-xs text-slate-500 font-game px-1 mb-1">SAVED EXERCISES</div>
                      {getFilteredSavedExercises().slice(0, 8).map(se => (
                        <button
                          key={se.id}
                          onClick={() => addExerciseFromLibrary(se)}
                          className="w-full flex items-center justify-between bg-slate-800/60 hover:bg-slate-700/80 rounded-xl px-3 py-2.5 transition-all group"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm text-slate-200 group-hover:text-white">{se.name}</span>
                            {se.exerciseType && (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                se.exerciseType === 'Compound' ? 'text-violet-400 bg-violet-500/10' : 'text-cyan-400 bg-cyan-500/10'
                              }`}>{se.exerciseType === 'Compound' ? 'C' : 'I'}</span>
                            )}
                          </div>
                          {se.lastWeight > 0 && (
                            <span className="text-xs text-slate-400 bg-slate-900/60 px-2 py-0.5 rounded-lg">
                              {se.lastWeight}kg
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button onClick={() => { setShowExerciseForm(false); setCurrentExName(''); }} className="flex-1 bg-slate-800 text-slate-400 font-bold py-2.5 rounded-xl text-sm hover:bg-slate-700">CANCEL</button>
                    <button onClick={addExercise} disabled={!currentExName.trim()} className="flex-1 bg-rose-600 text-white font-bold py-2.5 rounded-xl text-sm hover:bg-rose-500 disabled:opacity-50">ADD NEW</button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setShowExerciseForm(true)}
                  className="w-full bg-rose-500/10 border border-rose-500/30 rounded-2xl p-4 flex items-center justify-center gap-2 text-rose-400 font-bold hover:bg-rose-500/20 transition-all"
                >
                  <Plus size={18} /> ADD EXERCISE
                </button>
              )}
            </div>

            {/* Notes */}
            <input
              type="text"
              value={workoutNotes}
              onChange={(e) => setWorkoutNotes(e.target.value)}
              placeholder="Workout notes (optional)"
              className="w-full bg-slate-900/60 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:ring-1 ring-rose-500/50 placeholder:text-slate-500"
            />

            {/* Complete Workout */}
            <div className="space-y-2">
              {exercises.length > 0 && selectedParts.length > 0 && (
                <div className="bg-slate-900/60 border border-white/10 rounded-xl p-3 flex items-center justify-between">
                  <span className="text-xs text-slate-400">Total sets: <span className="text-white font-bold">{exercises.reduce((s, e) => s + e.sets.length, 0)}</span></span>
                  <span className="text-xs text-slate-400">Est. XP: <span className="text-emerald-400 font-bold">
                    +{exercises.reduce((total, ex) => {
                      // Must mirror completeWorkout's e1RM comparison, not volume.
                      const bestE1RM = trainingEngine.getBestE1RM(ex.sets);
                      const prev = exercisePRs[ex.name.toLowerCase()] || 0;
                      const isPR = bestE1RM > prev && prev > 0;
                      return total + (isPR ? Math.round(ex.sets.length * 1.5) : ex.sets.length);
                    }, 0)} Health XP
                  </span></span>
                </div>
              )}

              <button
                onClick={completeWorkout}
                disabled={exercises.length === 0 || selectedParts.length === 0}
                className="w-full bg-rose-600 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 hover:bg-rose-500 transition-all shadow-[0_0_20px_rgba(244,63,94,0.3)] disabled:opacity-50 text-base"
              >
                <Flame size={20} /> COMPLETE WORKOUT
              </button>
            </div>
          </div>
        )}

        {/* ===== PLAN TAB ===== */}
        {activeTab === 'plan' && (
          <div className="space-y-3">
            {/* ===== 計畫範本庫 ===== */}
            <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-game text-base text-cyan-300 flex items-center gap-1.5">
                  <BookOpen size={16} /> 計畫範本庫
                </h3>
                {trainingProgram && (
                  <button
                    onClick={saveCurrentAsTemplate}
                    className="text-xs text-slate-400 hover:text-cyan-300 font-game flex items-center gap-1 border border-slate-700 hover:border-cyan-500/40 rounded-lg px-2 py-1 transition-all"
                    title="把目前執行中的計畫另存為新範本"
                  >
                    <Save size={12} /> 存目前為範本
                  </button>
                )}
              </div>

              {programTemplates.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-2">範本庫尚未初始化，重新整理頁面即可載入內建範本。</p>
              ) : (
                <div className="space-y-2">
                  {programTemplates.map(tpl => {
                    const isActive = tpl.id === activeTemplateId;
                    const rating = avgRating(tpl);
                    const sourceLabel = tpl.source === 'builtin' ? '內建' : tpl.source === 'ai' ? 'AI' : '自建';
                    return (
                      <div key={tpl.id} className={`rounded-xl border p-3 space-y-2 ${isActive ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-white/10 bg-slate-800/40'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-white text-sm">{tpl.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/50 text-slate-300">{sourceLabel}</span>
                              {isActive
                                ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-game">執行中</span>
                                : tpl.stoppedAt
                                  ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/40 text-slate-400">已中止</span>
                                  : <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700/40 text-slate-400">未啟用</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {tpl.program.splitType} · {tpl.program.daysPerWeek}天/週 · {tpl.program.totalWeeks}週 · {tpl.program.phase}
                            </div>
                            {rating != null && (
                              <div className="flex items-center gap-1 mt-1 text-[11px] text-amber-300">
                                {[1,2,3,4,5].map(n => (
                                  <Star key={n} size={11} className={n <= Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'text-slate-600'} />
                                ))}
                                <span className="text-slate-400 ml-1">{rating} · {tpl.reviews.length} 則評價</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isActive ? (
                            <button
                              onClick={stopActiveProgram}
                              className="text-xs font-game px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 transition-all"
                            >中止</button>
                          ) : (
                            <button
                              onClick={() => activateTemplate(tpl)}
                              className="text-xs font-game px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-all flex items-center gap-1"
                            ><Play size={12} /> 開始執行</button>
                          )}
                          <button
                            onClick={() => { setReviewTarget(tpl); setReviewRating(5); setReviewComment(''); }}
                            className="text-xs font-game px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-all flex items-center gap-1"
                          ><Star size={12} /> 輸入評價</button>
                        </div>
                        {tpl.reviews.length > 0 && tpl.reviews[0].comment && (
                          <div className="text-[11px] text-slate-400 border-t border-white/5 pt-1.5 leading-snug">
                            💬 {tpl.reviews[0].comment}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!trainingProgram ? (
              <div className="bg-slate-900/60 border border-white/10 rounded-2xl p-6 text-center space-y-3">
                <BookOpen size={32} className="text-slate-600 mx-auto" />
                <p className="text-sm text-slate-400">目前沒有執行中的計畫 — 從上方範本庫「開始執行」一份,或用 AI 設計。</p>
                <button
                  onClick={() => setActiveTab('coach')}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold rounded-xl transition-all"
                >
                  Design a Program
                </button>
              </div>
            ) : (
              <>
                {/* Program Header */}
                <div className="bg-slate-900/60 border border-violet-500/20 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-game text-base text-violet-400">{trainingProgram.name}</h3>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">{trainingProgram.phase}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span>{trainingProgram.splitType}</span>
                    <span>•</span>
                    <span>{trainingProgram.daysPerWeek} days/wk</span>
                    <span>•</span>
                    <span>{trainingProgram.totalWeeks} weeks</span>
                  </div>
                  {programProgress && (
                    <div className="space-y-1">
                      <div className="w-full bg-slate-800 rounded-full h-2">
                        <div className="bg-violet-500 h-2 rounded-full transition-all" style={{ width: `${programProgress.pct}%` }} />
                      </div>
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>{programProgress.completedDays}/{programProgress.totalDays} sessions</span>
                        <span>{programProgress.pct}%</span>
                      </div>
                    </div>
                  )}
                  {trainingProgram.specialization && trainingProgram.specialization.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {trainingProgram.specialization.map(s => (
                        <span key={s} className="text-xs bg-amber-500/10 text-amber-300 px-2 py-0.5 rounded-full border border-amber-500/20">{s}</span>
                      ))}
                    </div>
                  )}
                  {trainingProgram.aiNotes && (
                    <p className="text-xs text-slate-500 italic">{trainingProgram.aiNotes}</p>
                  )}
                  {/* Rewind progress — emergency tool to roll back if PLAN jumped ahead */}
                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => {
                        const input = prompt(
                          '回退進度到哪一格？輸入 "週,日" (例如 3,4 表示「W3 D4 為下一個 NEXT，之前全部 completed、之後全部清空」)',
                          `${trainingProgram.currentWeek},${trainingProgram.currentDayInWeek}`
                        );
                        if (!input) return;
                        const m = input.trim().match(/^(\d+)\s*[,，]\s*(\d+)$/);
                        if (!m) { alert('格式錯誤，應為 "週,日"，例如 3,4'); return; }
                        const cutW = parseInt(m[1], 10);
                        const cutD = parseInt(m[2], 10);
                        if (cutW < 1 || cutW > trainingProgram.totalWeeks || cutD < 1) {
                          alert(`週次必須在 1~${trainingProgram.totalWeeks}、日必須 >= 1`); return;
                        }
                        const newWeeks = trainingProgram.weeks.map(w => ({
                          ...w,
                          days: w.days.map(d => {
                            const shouldBeCompleted =
                              w.weekNumber < cutW || (w.weekNumber === cutW && d.dayNumber < cutD);
                            if (shouldBeCompleted) {
                              return { ...d, completed: true, completedAt: d.completedAt || Date.now() };
                            }
                            return { ...d, completed: false, completedAt: undefined, completedSessionId: undefined };
                          }),
                        }));
                        // Count what we're changing for the confirm
                        const before = trainingProgram.weeks.flatMap(w => w.days).filter(d => d.completed).length;
                        const after = newWeeks.flatMap(w => w.days).filter(d => d.completed).length;
                        if (!confirm(
                          `回退到 W${cutW} D${cutD}\n` +
                          `→ 已完成天數：${before} → ${after}\n` +
                          `→ 下一個 NEXT 會變成 W${cutW} D${cutD}\n\n` +
                          `確定？(已儲存在 Firestore 會自動產生 backup)`
                        )) return;
                        let calcWeek = trainingProgram.totalWeeks;
                        let calcDay = 1;
                        for (const w of newWeeks) {
                          const idx = w.days.findIndex(d => !d.completed);
                          if (idx >= 0) { calcWeek = w.weekNumber; calcDay = idx + 1; break; }
                        }
                        const updated = { ...trainingProgram, weeks: newWeeks, currentWeek: calcWeek, currentDayInWeek: calcDay };
                        setTrainingProgram(updated);
                        onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines, currentCycle, exerciseE1RMs, trainingProgram: updated });
                      }}
                      className="text-xs text-slate-500 hover:text-amber-300 px-2 py-1 border border-slate-700 hover:border-amber-500/40 rounded-lg transition-all"
                      title="緊急回退進度（PLAN 跳格時用）"
                    >
                      ↺ Rewind progress…
                    </button>
                  </div>
                </div>

                {/* Full Week-by-Week Plan */}
                {(trainingProgram.weeks ?? []).map(week => (
                  <div key={week.weekNumber} className="bg-slate-900/60 border border-white/10 rounded-2xl overflow-hidden">
                    {/* Week Header */}
                    <div className={`px-4 py-2.5 flex items-center justify-between border-b border-white/5 ${week.isDeload ? 'bg-amber-500/10' : 'bg-slate-800/40'}`}>
                      <div className="flex items-center gap-2">
                        <span className="font-game text-sm text-white">
                          Week {week.weekNumber}
                        </span>
                        {week.isDeload && <span className="text-xs bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">DELOAD</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">{week.volumeLevel}</span>
                        <span className="text-xs text-slate-600">
                          {(week.days ?? []).filter(d => d.completed).length}/{(week.days ?? []).length}
                        </span>
                      </div>
                    </div>

                    {/* Days */}
                    <div className="divide-y divide-white/5">
                      {(week.days ?? []).map(day => {
                        const isNext = nextProgramDay && nextProgramDay.week === week.weekNumber && nextProgramDay.day.dayNumber === day.dayNumber;
                        return (
                          <div key={day.dayNumber} className={`px-4 py-3 space-y-2 ${day.completed ? 'opacity-60' : ''} ${isNext ? 'bg-violet-500/5 border-l-2 border-violet-500' : ''}`}>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${
                                  day.completed ? 'bg-green-500/20 text-green-400' : isNext ? 'bg-violet-500/20 text-violet-400' : 'bg-slate-800 text-slate-600'
                                }`}>
                                  {day.completed ? '✓' : day.dayNumber}
                                </span>
                                <span className={`text-sm font-medium ${day.completed ? 'text-green-400/80' : 'text-white'}`}>
                                  {day.label}
                                </span>
                                {isNext && <span className="text-xs bg-violet-500/20 text-violet-300 px-1.5 py-0.5 rounded">NEXT</span>}
                              </div>
                              {!day.completed ? (
                                <button
                                  onClick={() => {
                                    // 防手滑跳格：必須二次確認，且強制檢查「不能越過上一個未完成日」。
                                    const flatDays = trainingProgram.weeks.flatMap(w =>
                                      (w.days || []).map(d => ({ week: w.weekNumber, day: d.dayNumber, completed: d.completed }))
                                    );
                                    const firstIncomplete = flatDays.find(x => !x.completed);
                                    const isJump =
                                      !!firstIncomplete &&
                                      (firstIncomplete.week !== week.weekNumber || firstIncomplete.day !== day.dayNumber);
                                    if (isJump) {
                                      const ok = confirm(
                                        `⚠️ 你正要把 W${week.weekNumber} ${day.label} 直接標完成，\n` +
                                        `但 W${firstIncomplete.week} D${firstIncomplete.day} 還沒完成。\n\n` +
                                        `確定要跳過前面那天嗎？通常這代表你誤點了。`
                                      );
                                      if (!ok) return;
                                    } else {
                                      const ok = confirm(
                                        `把 W${week.weekNumber} ${day.label} 標記為已完成？\n` +
                                        `⚠️ 這不會建立 workout session 紀錄，只是標完成。\n` +
                                        `如果你今天有實際練，請改用首頁 "完成訓練" 流程。`
                                      );
                                      if (!ok) return;
                                    }
                                    const newWeeks = trainingProgram.weeks.map(w => ({
                                      ...w,
                                      days: w.days.map(d =>
                                        d.dayNumber === day.dayNumber && w.weekNumber === week.weekNumber
                                          ? { ...d, completed: true, completedAt: Date.now() }
                                          : d
                                      ),
                                    }));
                                    let calcWeek = trainingProgram.totalWeeks;
                                    let calcDay = 1;
                                    for (const w of newWeeks) {
                                      const idx = w.days.findIndex(d => !d.completed);
                                      if (idx >= 0) { calcWeek = w.weekNumber; calcDay = idx + 1; break; }
                                    }
                                    const updated = { ...trainingProgram, weeks: newWeeks, currentWeek: calcWeek, currentDayInWeek: calcDay };
                                    setTrainingProgram(updated);
                                    onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines, currentCycle, exerciseE1RMs, trainingProgram: updated });
                                  }}
                                  className="text-xs text-amber-400/70 hover:text-amber-300 px-2 py-1 border border-amber-500/20 rounded-lg transition-all"
                                >
                                  Mark Done
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (!confirm(`Unmark Week ${week.weekNumber} ${day.label}? 將會把這天還原成未完成，下一個 NEXT 會回到這天（如果是最早未完成的）。`)) return;
                                    const newWeeks = trainingProgram.weeks.map(w => ({
                                      ...w,
                                      days: w.days.map(d =>
                                        d.dayNumber === day.dayNumber && w.weekNumber === week.weekNumber
                                          ? { ...d, completed: false, completedAt: undefined, completedSessionId: undefined }
                                          : d
                                      ),
                                    }));
                                    let calcWeek = trainingProgram.totalWeeks;
                                    let calcDay = 1;
                                    for (const w of newWeeks) {
                                      const idx = w.days.findIndex(d => !d.completed);
                                      if (idx >= 0) { calcWeek = w.weekNumber; calcDay = idx + 1; break; }
                                    }
                                    const updated = { ...trainingProgram, weeks: newWeeks, currentWeek: calcWeek, currentDayInWeek: calcDay };
                                    setTrainingProgram(updated);
                                    onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines, currentCycle, exerciseE1RMs, trainingProgram: updated });
                                  }}
                                  className="text-xs text-slate-500 hover:text-slate-300 px-2 py-1 border border-slate-600/30 rounded-lg transition-all"
                                  title="把這天還原成未完成"
                                >
                                  ↺ Unmark
                                </button>
                              )}
                            </div>
                            {/* Body parts */}
                            <div className="flex flex-wrap gap-1">
                              {day.bodyParts.map(bp => (
                                <span key={bp} className="text-xs bg-slate-800/60 text-slate-400 px-1.5 py-0.5 rounded">
                                  {BODY_PARTS.find(b => b.key === bp)?.emoji} {bp}
                                </span>
                              ))}
                            </div>
                            {/* Exercises */}
                            <div className="space-y-1">
                              {(day.exercises ?? []).map((ex, ei) => {
                                const prevEx = day.exercises[ei - 1];
                                const inSS = !!ex.supersetGroup;
                                const ssStart = inSS && prevEx?.supersetGroup !== ex.supersetGroup;
                                return (
                                <div key={ei} className={`text-xs bg-slate-800/30 rounded-lg px-3 py-1.5 ${inSS ? 'border-l-2 border-cyan-500/50 ml-1' : ''}`}>
                                  {ssStart && (
                                    <div className="text-[10px] font-game text-cyan-300 mb-1">
                                      <span className="bg-cyan-500/15 px-1.5 py-0.5 rounded">超級組 {ex.supersetGroup}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        ex.exerciseType === 'Primary' ? 'bg-red-400' :
                                        ex.exerciseType === 'Secondary' ? 'bg-blue-400' : 'bg-green-400'
                                      }`} />
                                      <span className="text-slate-300">{ex.name}</span>
                                    </div>
                                    <span className="text-slate-500 tabular-nums whitespace-nowrap">
                                      {ex.targetSets}s × {ex.targetReps} @RPE{ex.targetRPE}
                                      {ex.targetWeight ? ` ${ex.targetWeight}kg` : ''}
                                    </span>
                                  </div>
                                  {ex.prescription && (
                                    <div className="text-[11px] text-emerald-300/90 mt-1 leading-snug pl-3.5">📋 {ex.prescription}</div>
                                  )}
                                  {ex.notes && (
                                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug pl-3.5">💡 {ex.notes}</div>
                                  )}
                                </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* ===== HISTORY TAB ===== */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            {/* AI Iteration Logs */}
            {(workoutData.iterationLogs?.length ?? 0) > 0 && (
              <div className="bg-slate-900/60 border border-violet-500/20 rounded-2xl overflow-hidden">
                <button
                  onClick={() => setExpandedSession(expandedSession === 'ai-logs' ? null : 'ai-logs')}
                  className="w-full p-4 flex items-center gap-3 hover:bg-slate-800/40 transition-all"
                >
                  <div className="w-10 h-10 bg-violet-500/10 border border-violet-500/20 rounded-full flex items-center justify-center text-violet-400">
                    <Zap size={18} />
                  </div>
                  <div className="flex-1 text-left">
                    <div className="font-bold text-white text-sm">AI Analysis History</div>
                    <div className="text-xs text-slate-400">{workoutData.iterationLogs!.length} iterations</div>
                  </div>
                  {expandedSession === 'ai-logs' ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
                </button>
                {expandedSession === 'ai-logs' && (
                  <div className="px-4 pb-4 space-y-2 border-t border-white/5 pt-3 max-h-64 overflow-y-auto">
                    {[...workoutData.iterationLogs!].reverse().map(log => (
                      <div key={log.id} className="bg-slate-950/60 rounded-xl p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-violet-400 font-bold">W{log.weekNumber} D{log.dayNumber}</span>
                          <span className="text-xs text-slate-500">{log.date}</span>
                        </div>
                        <p className="text-sm text-slate-300">{log.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {sessions.length > 0 ? sessions.map(session => {
              const isExpanded = expandedSession === session.id;
              return (
                <div key={session.id} className="bg-slate-900/60 border border-white/10 rounded-2xl overflow-hidden">
                  <button
                    onClick={() => setExpandedSession(isExpanded ? null : session.id)}
                    className="w-full p-4 flex items-center gap-3 hover:bg-slate-800/40 transition-all"
                  >
                    <div className="w-10 h-10 bg-rose-500/10 border border-rose-500/20 rounded-full flex items-center justify-center text-rose-400">
                      <Dumbbell size={18} />
                    </div>
                    <div className="flex-1 text-left">
                      <div className="font-bold text-white text-sm">{session.bodyParts.map(p => BODY_PARTS.find(bp => bp.key === p)?.label).join(', ')}</div>
                      <div className="text-xs text-slate-400">
                        {session.date} | {session.exercises.length} exercises, {session.totalSets} sets
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-emerald-400">+{session.totalXP} XP</div>
                      {session.exercises.some(e => e.isPR) && (
                        <div className="text-xs text-yellow-400 flex items-center gap-0.5 justify-end"><Trophy size={10} /> PR</div>
                      )}
                    </div>
                    {isExpanded ? <ChevronUp size={16} className="text-slate-500 shrink-0" /> : <ChevronDown size={16} className="text-slate-500 shrink-0" />}
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 space-y-3 border-t border-white/5 pt-3">
                      {session.exercises.map(ex => {
                        const histE1RM = trainingEngine.getBestE1RM(ex.sets);
                        return (
                          <div key={ex.id} className="bg-slate-950/60 rounded-xl p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-bold text-white flex items-center gap-1.5">
                                {ex.name}
                                {ex.isPR && <Star size={12} className="text-yellow-400" />}
                              </span>
                              <span className="text-xs text-emerald-400 font-bold">+{ex.xpEarned} XP</span>
                            </div>
                            <div className="text-xs text-slate-400 flex items-center gap-2 flex-wrap">
                              <span>Volume: {ex.totalVolume}</span>
                              <span>{ex.sets.length} sets</span>
                              {histE1RM > 0 && (
                                <span className="flex items-center gap-0.5 text-sky-400">
                                  <TrendingUp size={10} /> e1RM: {histE1RM}kg
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {ex.sets.map((s, si) => (
                                <span key={si} className="bg-slate-800 text-slate-300 text-xs px-2 py-1 rounded-lg">
                                  {s.weight}kg × {s.reps}
                                  {s.rpe != null && s.rpe > 0 && (
                                    <span className="text-amber-400 ml-1">@{s.rpe}</span>
                                  )}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {session.notes && (
                        <div className="text-xs text-slate-400 italic">📝 {session.notes}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            }) : (
              <div className="text-center py-16 text-slate-500 space-y-3">
                <Dumbbell size={48} className="mx-auto opacity-30" />
                <p className="font-game text-lg">NO WORKOUTS YET</p>
                <p className="text-sm text-slate-400">Log your first workout to start tracking</p>
              </div>
            )}
          </div>
        )}

        {/* ===== CARDIO TAB ===== */}
        {activeTab === 'cardio' && (
          <div className="space-y-4">
            {/* Add Cardio Button */}
            <button onClick={() => setShowAddCardio(true)} className="w-full bg-cyan-600/20 border border-cyan-500/40 rounded-2xl py-3 flex items-center justify-center gap-2 text-cyan-400 font-game hover:bg-cyan-600/30">
              <Plus size={16} /> LOG CARDIO SESSION
            </button>

            {/* Add Cardio Form */}
            {showAddCardio && (
              <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 space-y-3">
                {/* Quick prefill from wiki cardio plan */}
                {(() => {
                  const todayCardio = getTodayCardioPlan();
                  const showPrefill = !!todayCardio || WEEKLY_CARDIO_SCHEDULE.length > 0;
                  if (!showPrefill) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const plan = todayCardio ?? WEEKLY_CARDIO_SCHEDULE[0];
                        setCardioForm(f => ({
                          ...f,
                          type: 'LISS' as CardioType,
                          activity: plan.options[0],
                          duration: String(plan.durationMin),
                          rpe: '6',
                        }));
                      }}
                      className="w-full py-2 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 rounded-lg text-cyan-300 text-xs font-bold transition-all"
                    >
                      ⚡ Load {todayCardio ? "Today's" : "This Week's"} Cardio Plan
                    </button>
                  );
                })()}
                {/* Type selector: LISS | HIIT | Conditioning | Sport */}
                <div className="grid grid-cols-4 gap-1.5">
                  {(['LISS','HIIT','Conditioning','Sport'] as CardioType[]).map(t => (
                    <button key={t} onClick={() => setCardioForm(f => ({...f, type: t}))}
                      className={`py-2 rounded-lg text-xs font-bold transition-all ${cardioForm.type === t ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30' : 'bg-slate-800 text-slate-400 border border-white/5'}`}
                    >{t}</button>
                  ))}
                </div>
                {/* Activity name */}
                <input placeholder="Activity (e.g. Treadmill, Cycling)" value={cardioForm.activity} onChange={e => setCardioForm(f => ({...f, activity: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                {/* Duration + Calories row */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Duration (min)</label>
                    <input type="number" placeholder="30" value={cardioForm.duration} onChange={e => setCardioForm(f => ({...f, duration: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Calories</label>
                    <input type="number" placeholder="250" value={cardioForm.calories} onChange={e => setCardioForm(f => ({...f, calories: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                  </div>
                </div>
                {/* HR + Distance + RPE row */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Avg HR</label>
                    <input type="number" placeholder="140" value={cardioForm.avgHR} onChange={e => setCardioForm(f => ({...f, avgHR: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">Dist (km)</label>
                    <input type="number" step="0.1" placeholder="5.0" value={cardioForm.distance} onChange={e => setCardioForm(f => ({...f, distance: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 mb-1 block">RPE</label>
                    <input type="number" min="1" max="10" placeholder="6" value={cardioForm.rpe} onChange={e => setCardioForm(f => ({...f, rpe: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                  </div>
                </div>
                {/* Notes */}
                <input placeholder="Notes (optional)" value={cardioForm.notes} onChange={e => setCardioForm(f => ({...f, notes: e.target.value}))} className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                {/* Buttons */}
                <div className="flex gap-2">
                  <button onClick={() => setShowAddCardio(false)} className="flex-1 py-2 rounded-xl text-sm font-bold border border-white/20 text-slate-400">Cancel</button>
                  <button onClick={handleAddCardio} disabled={!cardioForm.duration} className="flex-1 py-2 rounded-xl text-sm font-bold bg-cyan-600 text-white disabled:opacity-50">Save</button>
                </div>
              </div>
            )}

            {/* Cardio History */}
            {cardioSessions.length > 0 ? (
              <div className="space-y-2">
                {[...cardioSessions].reverse().slice(0, 20).map(session => (
                  <div key={session.id} className="bg-slate-900/60 border border-white/10 rounded-xl p-3 flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                      session.type === 'HIIT' ? 'bg-red-500/15 text-red-400' :
                      session.type === 'LISS' ? 'bg-green-500/15 text-green-400' :
                      session.type === 'Conditioning' ? 'bg-orange-500/15 text-orange-400' :                      'bg-blue-500/15 text-blue-400'
                    }`}>
                      {session.type === 'HIIT' ? '\u26A1' : session.type === 'LISS' ? '\uD83C\uDFC3' : session.type === 'Conditioning' ? '\uD83D\uDD25' : '\u26BD'}
                    </div>
                    <div className="flex-1">
                      <div className="text-sm font-bold text-white">{session.activity}</div>
                      <div className="text-xs text-slate-400">{session.date} &bull; {session.type} &bull; {session.durationMinutes}min{session.distanceKm ? ` \u2022 ${session.distanceKm}km` : ''}</div>
                    </div>
                    <div className="text-right">
                      {session.caloriesBurned && <div className="text-sm font-bold text-orange-400">{session.caloriesBurned} kcal</div>}
                      {session.avgHeartRate && <div className="text-xs text-red-400">{'\u2665'} {session.avgHeartRate} bpm</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-16 text-slate-500 space-y-3">
                <Activity size={48} className="mx-auto opacity-30" />
                <p className="font-game text-lg">NO CARDIO YET</p>
                <p className="text-sm">Log your first cardio session</p>
              </div>
            )}
          </div>
        )}

        {/* ===== AI COACH + PROGRAM DESIGNER TAB ===== */}
        {activeTab === 'coach' && (
          <div className="space-y-4">
            {/* Header */}
            <div className="bg-slate-900/60 border border-rose-500/20 rounded-2xl p-4 space-y-1">
              <h3 className="font-game text-base text-rose-400 flex items-center gap-1.5">
                <Zap size={16} /> AI COACH
              </h3>
              <p className="text-xs text-slate-400">
                Ask anything — training advice, plan changes, or design a new program. AI auto-detects what you need.
              </p>
            </div>

            {/* Chat History */}
            {unifiedChatHistory.length > 0 && (
              <div className="space-y-3">
                {unifiedChatHistory.map((msg, i) => (
                  <div
                    key={i}
                    className={`rounded-2xl p-3 ${
                      msg.role === 'user'
                        ? 'bg-rose-500/10 border border-rose-500/20 ml-8'
                        : 'bg-slate-900/60 border border-white/10 mr-4'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.mode && msg.mode !== 'coach' && (
                      <span className={`text-xs px-1.5 py-0.5 rounded mb-1 inline-block ${
                        msg.mode === 'discuss' ? 'bg-amber-500/20 text-amber-400' : 'bg-violet-500/20 text-violet-400'
                      }`}>
                        {msg.mode === 'discuss' ? 'Plan Modify' : 'Program Design'}
                      </span>
                    )}
                    <p className={`text-sm whitespace-pre-wrap leading-relaxed ${
                      msg.role === 'user' ? 'text-rose-200' : 'text-slate-200'
                    }`}>{msg.text}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Pending New Program */}
            {pendingProgram && (
              <div className="bg-slate-900/60 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-game text-sm text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> New Program Ready
                  </h3>
                  <button
                    onClick={() => saveProgram(pendingProgram)}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold rounded-lg transition-all"
                  >
                    Save & Activate
                  </button>
                </div>
                <div className="text-xs text-slate-300 space-y-1">
                  <p><strong>{pendingProgram.name}</strong> — {pendingProgram.splitType}</p>
                  <p>{pendingProgram.totalWeeks} weeks, {pendingProgram.daysPerWeek} days/week, Phase: {pendingProgram.phase}</p>
                </div>
              </div>
            )}

            {/* Pending Plan Update */}
            {pendingPlanUpdate && (
              <div className="bg-slate-900/60 border border-amber-500/30 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-game text-sm text-amber-400 flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> Plan Modification Ready
                  </h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setPendingPlanUpdate(undefined)}
                      className="px-3 py-1.5 border border-white/20 text-slate-400 text-sm rounded-lg hover:text-white transition-all"
                    >
                      Reject
                    </button>
                    <button
                      onClick={() => {
                        setTrainingProgram(pendingPlanUpdate);
                        onSave({ ...workoutData, sessions, exercisePRs, savedExercises, routines, currentCycle, exerciseE1RMs, trainingProgram: pendingPlanUpdate });
                        setPendingPlanUpdate(undefined);
                        setUnifiedChatHistory(prev => [...prev, { role: 'assistant', text: '✅ Plan updated! Your progress has been preserved.' }]);
                      }}
                      className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold rounded-lg transition-all"
                    >
                      Apply Changes
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Input */}
            <div className="bg-slate-900/60 border border-rose-500/20 rounded-2xl p-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={coachQuestion}
                  onChange={(e) => setCoachQuestion(e.target.value)}
                  placeholder="Ask your coach anything..."
                  className="flex-1 bg-transparent text-white text-sm focus:outline-none placeholder:text-slate-500"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && coachQuestion.trim()) {
                      askUnified(coachQuestion);
                      setCoachQuestion('');
                    }
                  }}
                />
                <button
                  onClick={() => { if (coachQuestion.trim()) { askUnified(coachQuestion); setCoachQuestion(''); } }}
                  disabled={isCoachThinking || !coachQuestion.trim()}
                  className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg disabled:opacity-50 transition-all"
                >
                  {isCoachThinking ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                </button>
              </div>
            </div>

            {/* Quick Questions */}
            {unifiedChatHistory.length === 0 && (
              <div className="space-y-2">
                <h4 className="text-xs text-slate-400 font-game px-1">QUICK QUESTIONS</h4>
                {[
                  "What should I train today based on my history?",
                  "Am I eating enough protein for my training?",
                  "How can I break through my plateau?",
                  "Design me a new training program",
                  "Can you swap an exercise in my current plan?",
                ].map((q, i) => (
                  <button
                    key={i}
                    onClick={() => { setCoachQuestion(q); }}
                    className="w-full bg-slate-900/40 border border-white/5 rounded-xl px-4 py-2.5 text-left text-sm text-slate-300 hover:bg-slate-800/60 hover:text-white transition-all"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {unifiedChatHistory.length > 0 && (
              <button
                onClick={() => { setUnifiedChatHistory([]); setPendingProgram(undefined); setPendingPlanUpdate(undefined); }}
                className="w-full py-2 text-xs text-slate-500 hover:text-red-400 transition-colors"
              >
                Clear Conversation
              </button>
            )}
          </div>
        )}
      </div>

      {/* ===== 存檔狀態 modal：寫入雲端確認後才可關閉 ===== */}
      {saveStatus && (
        <div className="fixed inset-0 bg-black/80 z-[800] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6 w-full max-w-xs text-center space-y-4">
            {(saveStatus.state === 'saving' || saveStatus.state === 'slow') && (
              <>
                <Loader2 size={40} className="mx-auto text-violet-400 animate-spin" />
                <div>
                  <p className="font-game text-base text-white">儲存中…</p>
                  <p className="text-xs text-slate-400 mt-1">正在寫入雲端，請勿關閉頁面</p>
                </div>
                {saveStatus.state === 'slow' && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-2 leading-snug">
                    比預期久 —— 網路可能不穩。請保持頁面開啟，仍在等待雲端確認。
                  </p>
                )}
              </>
            )}

            {saveStatus.state === 'ok' && (
              <>
                <CheckCircle2 size={40} className="mx-auto text-emerald-400" />
                <div>
                  <p className="font-game text-base text-emerald-300">已存進雲端</p>
                  {saveStatus.detail && <p className="text-xs text-slate-400 mt-1">{saveStatus.detail}</p>}
                </div>
                <button
                  onClick={() => setSaveStatus(null)}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-sm font-bold rounded-xl transition-all"
                >關閉</button>
              </>
            )}

            {saveStatus.state === 'error' && (
              <>
                <AlertTriangle size={40} className="mx-auto text-rose-400" />
                <div>
                  <p className="font-game text-base text-rose-300">儲存失敗</p>
                  <p className="text-xs text-slate-400 mt-1">這次的紀錄「沒有」存進雲端。</p>
                  {saveStatus.detail && (
                    <p className="text-[11px] text-rose-300/90 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-2 mt-2 text-left leading-snug break-words">
                      {saveStatus.detail}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 mt-2">輸入的內容還留著，可以直接重試。</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSaveStatus(null)}
                    className="flex-1 py-2.5 border border-white/15 text-slate-300 text-sm font-bold rounded-xl hover:bg-white/5 transition-all"
                  >關閉</button>
                  <button
                    onClick={() => { setSaveStatus(null); completeWorkout(); }}
                    className="flex-1 py-2.5 bg-violet-600 hover:bg-violet-500 text-white text-sm font-bold rounded-xl transition-all"
                  >重試</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== 動作歷史 modal ===== */}
      {historyExercise && (() => {
        const hist = getExerciseHistory(historyExercise);
        const e1rms = hist.map(h => h.bestE1RM).filter(v => v > 0);
        const maxE1RM = e1rms.length ? Math.max(...e1rms) : 0;
        const bestEver = maxE1RM;
        return (
          <div className="fixed inset-0 bg-black/70 z-[700] flex items-center justify-center p-4" onClick={() => setHistoryExercise(null)}>
            <div className="bg-slate-900 border border-white/10 rounded-2xl p-5 w-full max-w-md max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-game text-base text-sky-300 flex items-center gap-1.5">
                  <BarChart3 size={16} /> {historyExercise}
                </h3>
                <button onClick={() => setHistoryExercise(null)} className="text-slate-500 hover:text-white"><X size={20} /></button>
              </div>

              {hist.length === 0 ? (
                <p className="text-sm text-slate-400 py-6 text-center">尚無歷史紀錄 —— 完成一次訓練後這裡就會出現重量 / 次數變化。</p>
              ) : (
                <>
                  {/* Summary */}
                  <div className="flex items-center gap-3 text-xs mb-3 flex-wrap">
                    <span className="text-slate-400">紀錄 <span className="text-white font-bold">{hist.length}</span> 次</span>
                    {bestEver > 0 && <span className="text-slate-400">最佳 e1RM <span className="text-sky-400 font-bold">{bestEver}kg</span></span>}
                    <span className="text-slate-400">最近上重 <span className="text-white font-bold">{hist[0].topWeight}kg</span></span>
                  </div>

                  {/* e1RM sparkline (oldest→newest, left→right) */}
                  {e1rms.length >= 2 && (
                    <div className="flex items-end gap-1 h-14 mb-3 px-1">
                      {[...hist].reverse().map((h, i) => {
                        const pct = maxE1RM > 0 ? Math.max(6, Math.round((h.bestE1RM / maxE1RM) * 100)) : 0;
                        const isMax = h.bestE1RM === maxE1RM && h.bestE1RM > 0;
                        return (
                          <div key={i} className="flex-1 flex flex-col justify-end items-center" title={`${h.date}: e1RM ${h.bestE1RM}kg`}>
                            <div className={`w-full rounded-t ${isMax ? 'bg-sky-400' : 'bg-sky-500/40'}`} style={{ height: `${pct}%` }} />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Per-session list, newest first */}
                  <div className="overflow-y-auto space-y-2 pr-1">
                    {hist.map((h, i) => {
                      const prev = hist[i + 1];
                      const e1rmDelta = prev && prev.bestE1RM > 0 && h.bestE1RM > 0 ? Math.round((h.bestE1RM - prev.bestE1RM) * 10) / 10 : null;
                      return (
                        <div key={i} className="bg-slate-800/50 border border-white/5 rounded-xl px-3 py-2">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-slate-300 font-bold">{h.date}</span>
                            <span className="flex items-center gap-2">
                              {h.bestE1RM > 0 && (
                                <span className="text-sky-400">e1RM {h.bestE1RM}kg
                                  {e1rmDelta != null && e1rmDelta !== 0 && (
                                    <span className={e1rmDelta > 0 ? 'text-emerald-400' : 'text-rose-400'}> {e1rmDelta > 0 ? '↑' : '↓'}{Math.abs(e1rmDelta)}</span>
                                  )}
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {h.sets.map((st, si) => (
                              <span key={si} className="text-[11px] bg-slate-900/60 border border-white/5 rounded px-1.5 py-0.5 text-slate-300 tabular-nums">
                                {st.weight}<span className="text-slate-500">kg×</span>{st.reps}
                                {st.rpe ? <span className="text-amber-400/80"> @{st.rpe}</span> : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* ===== 計畫評價 modal ===== */}
      {reviewTarget && (
        <div className="fixed inset-0 bg-black/70 z-[700] flex items-center justify-center p-4" onClick={() => setReviewTarget(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-5 w-full max-w-sm space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-game text-base text-amber-300 flex items-center gap-1.5"><Star size={16} /> 計畫評價</h3>
              <button onClick={() => setReviewTarget(null)} className="text-slate-500 hover:text-white"><X size={20} /></button>
            </div>
            <p className="text-sm text-slate-300 font-bold">{reviewTarget.name}</p>
            <div>
              <div className="text-xs text-slate-400 mb-1.5 font-game">星等</div>
              <div className="flex items-center gap-1">
                {[1,2,3,4,5].map(n => (
                  <button key={n} onClick={() => setReviewRating(n)} className="p-0.5">
                    <Star size={26} className={n <= reviewRating ? 'fill-amber-400 text-amber-400' : 'text-slate-600 hover:text-slate-400'} />
                  </button>
                ))}
                <span className="text-sm text-amber-300 ml-2 font-bold">{reviewRating}/5</span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400 mb-1.5 font-game">文字心得</div>
              <textarea
                value={reviewComment}
                onChange={e => setReviewComment(e.target.value)}
                placeholder="這份計畫的感受、痛點、成效…"
                rows={4}
                className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-500/40 resize-none"
              />
            </div>
            {reviewTarget.reviews.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1.5 border-t border-white/5 pt-2">
                <div className="text-[11px] text-slate-500 font-game">過往評價</div>
                {reviewTarget.reviews.map(r => (
                  <div key={r.id} className="text-[11px] text-slate-400">
                    <span className="text-amber-400">{'★'.repeat(r.rating)}</span>
                    <span className="text-slate-600">{'★'.repeat(5 - r.rating)}</span>
                    {r.comment && <span className="ml-1.5">· {r.comment}</span>}
                  </div>
                ))}
              </div>
            )}
            <button
              onClick={submitReview}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold rounded-xl transition-all"
            >儲存評價</button>
          </div>
        </div>
      )}
    </div>
  );
};
