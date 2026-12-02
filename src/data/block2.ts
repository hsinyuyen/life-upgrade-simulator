import type { ProgramDay, ProgramExercise, ProgramWeek, TrainingProgram } from "../domain/types";
import { DAY_TEMPLATES, type DayTemplate } from "./programs";

// ────────────────────────────────────────────────────────────────────────────
// 第二期（4 週）：在第一期的累積容量 / 代謝壓力基礎上
//   · 肩膀強化：Day3 改為肩部主日，Day1/Day2/Day5 各補一個後束或側平舉（三角肌每週 4 次刺激）
//   · 腿部（Day4 股四 / Day6 股二）改為「大重量、低代謝壓力」：
//       3–8 下、RPE 7→9 逐週遞進、組間休 3–5 分鐘、離心 2 秒、
//       不做遞減組 / 超級組 / 高次數力竭，每組留 1–2 下。
//   · 背、胸、手臂維持第一期的做法。
// 這是依第一期紀錄換算的建議課表，重量只是起點，請依當日狀態與教練調整。
// ────────────────────────────────────────────────────────────────────────────

interface Load {
  sets: number;
  reps: string;
  rpe: number;
}

interface WeekPlan {
  squat: Load;
  press: Load;
  hack: Load;
  rdl: Load;
  curl: Load;
}

const WEEKS = 4;

const plan = (squat: Load, press: Load, hack: Load, rdl: Load, curl: Load): WeekPlan => ({ squat, press, hack, rdl, curl });

// 逐週遞進：重量上升、次數下降、RPE 從 7 推到 9。
const PLANS: WeekPlan[] = [
  plan({ sets: 4, reps: "5", rpe: 7 }, { sets: 3, reps: "8", rpe: 7 }, { sets: 3, reps: "8", rpe: 7 }, { sets: 3, reps: "6", rpe: 7 }, { sets: 3, reps: "8", rpe: 7 }),
  plan({ sets: 4, reps: "5", rpe: 8 }, { sets: 4, reps: "6-8", rpe: 8 }, { sets: 3, reps: "6-8", rpe: 8 }, { sets: 4, reps: "5", rpe: 8 }, { sets: 3, reps: "6-8", rpe: 8 }),
  plan({ sets: 5, reps: "4", rpe: 8.5 }, { sets: 4, reps: "6", rpe: 8.5 }, { sets: 3, reps: "6", rpe: 8.5 }, { sets: 4, reps: "5", rpe: 8.5 }, { sets: 3, reps: "6", rpe: 8.5 }),
  plan({ sets: 5, reps: "3", rpe: 9 }, { sets: 4, reps: "5-6", rpe: 9 }, { sets: 3, reps: "5-6", rpe: 9 }, { sets: 4, reps: "4", rpe: 9 }, { sets: 3, reps: "5-6", rpe: 9 }),
];

function planFor(week: number): WeekPlan {
  const found = Number.isInteger(week) ? PLANS[week - 1] : undefined;
  if (!found) throw new Error(`第二期只有第 1–${WEEKS} 週，收到 ${week}`);
  return found;
}

/** Shared by every heavy leg movement: how to execute it safely and keep metabolic stress low. */
const HEAVY_RULES = "大重量低代謝壓力：離心 2 秒、組間休 3–5 分鐘、每組留 1–2 下（不力竭）、不做遞減組。";

const prescribe = (load: Load): string => `${load.sets}組 × ${load.reps}下 @RPE ${load.rpe}`;

type HeavyBase = Pick<ProgramExercise, "name" | "exerciseType" | "tier" | "targetMuscles"> & Partial<ProgramExercise>;

function heavyLeg(base: HeavyBase, load: Load, notes: string): ProgramExercise {
  if (load.sets < 1 || load.rpe > 10) throw new Error(`${base.name} 的負荷設定不合理：${prescribe(load)}`);
  return {
    ...base,
    targetSets: load.sets,
    targetReps: load.reps,
    targetRPE: load.rpe,
    prescription: prescribe(load),
    notes: `${notes} ${HEAVY_RULES}`,
  };
}

// ── Day 模板（肩部加強：Day1/2/5 補一個動作） ───────────────────────────────

function withExtra(day: DayTemplate, extra: ProgramExercise, at?: number): DayTemplate {
  const exercises = [...day.exercises];
  exercises.splice(at ?? exercises.length, 0, extra);
  return { ...day, exercises };
}

const DAY1_BACK: DayTemplate = withExtra(DAY_TEMPLATES[0], {
  name: "反向蝴蝶機(後束)", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "12-15", targetRPE: 8,
  targetMuscles: ["shoulder", "back"],
  notes: "第二期新增：提高後三角頻率。小指帶領、肩胛不要聳起，頂峰停 1 秒。",
});

const DAY2_CHEST: DayTemplate = withExtra(DAY_TEMPLATES[1], {
  name: "繩索側平舉", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "15-20", targetRPE: 9,
  targetMuscles: ["shoulder"],
  notes: "第二期新增：中三角頻率。手肘微屈、軀幹微側傾，頂峰停 1 秒；每週試著多 1–2 下或加 1 格。",
}, 6);

const DAY5_CHEST_BACK: DayTemplate = withExtra(DAY_TEMPLATES[4], {
  name: "啞鈴側平舉", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "15-20", targetRPE: 9,
  targetMuscles: ["shoulder"],
  notes: "第二期新增：中三角頻率。不甩動、離心 2 秒。",
}, 5);

/** Day3：肩部主日。側平舉提前並加量，後束加量，三頭縮減以保留恢復。 */
const DAY3_SHOULDER: DayTemplate = {
  label: "Day3 肩+三頭",
  bodyParts: ["shoulder", "arm"],
  exercises: [
    { name: "Smith 肩推", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "6-10", targetRPE: 9, targetMuscles: ["shoulder", "arm"],
      prescription: "暖身 2 組後，4 組 6–10 下（比第一期略重，離心 1 秒）",
      notes: "第二期肩部主項：手肘略內收、不聳肩。每週在同次數下加 2.5kg 或多 1 下。" },
    { name: "站姿側平舉", exerciseType: "Isolation", tier: "core", targetSets: 5, targetReps: "12-20", targetRPE: 9, targetMuscles: ["shoulder"],
      prescription: "5組 × 12–20下（最後 1 組可接 1 段遞減）", targetWeight: 12,
      notes: "第二期重點：中三角。排在肩推之後第二個做，仍有新鮮感時打滿。上期 12–15kg 為起點。" },
    { name: "啞鈴肩推坐姿", exerciseType: "Secondary", tier: "standard", targetSets: 4, targetReps: "8-12", targetRPE: 9, targetMuscles: ["shoulder"],
      prescription: "4組 × 8–12下", targetWeight: 40,
      notes: "上期 44kg×8–10 為參考；離心半秒、頂峰不鎖肘。" },
    { name: "繩索側平舉(單臂)", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "15-20", targetRPE: 9, targetMuscles: ["shoulder"],
      prescription: "3組 × 15–20下（每邊）",
      notes: "與啞鈴側平舉不同的阻力曲線，底部也有張力。" },
    { name: "繩索臉拉(後束)", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "12-15", targetRPE: 8, targetMuscles: ["shoulder", "back"],
      supersetGroup: "A", prescription: "4組 × 12–15下", targetWeight: 30,
      notes: "超級組 A：接反向蝴蝶機。第二期後束加量（3→4 組）。" },
    { name: "反向蝴蝶機(後束)", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "12-15", targetRPE: 8, targetMuscles: ["shoulder", "back"],
      supersetGroup: "A", prescription: "4組 × 12–15下",
      notes: "超級組 A：後三角。" },
    { name: "牧師蹬 前平舉+側平舉變式", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "15", targetRPE: 8, targetMuscles: ["shoulder"],
      prescription: "10kg啞鈴 × 15 × 3組", targetWeight: 10,
      notes: "側平舉→前平舉→水平外展為一下。" },
    { name: "三頭法式彎舉", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "10-12", targetRPE: 8, targetMuscles: ["arm"],
      supersetGroup: "B", prescription: "3組 × 10–12下", targetWeight: 35,
      notes: "超級組 B：接窄推。第二期三頭縮減，保留肩部恢復。" },
    { name: "窄推", exerciseType: "Secondary", tier: "optional", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["arm", "chest"],
      supersetGroup: "B", prescription: "3組 × 12下", notes: "超級組 B。" },
  ],
};

/** Day4：股四大重量日。 */
function quadDay(week: number): DayTemplate {
  const w = planFor(week);
  return {
    label: "Day4 股四+小腿",
    bodyParts: ["leg"],
    exercises: [
      heavyLeg({ name: "背槓深蹲", exerciseType: "Primary", tier: "core", targetMuscles: ["leg"] }, w.squat,
        "第二期腿部主項。先 2–3 組暖身（RPE 6 以下）再進工作組；第一週用 RPE 7 找起始重量，之後每週加 2.5–5kg。"),
      heavyLeg({ name: "Leg Press", exerciseType: "Primary", tier: "standard", targetMuscles: ["leg"], targetWeight: 140 }, w.press,
        "上期 120kg×12 約等於 e1RM 170kg，6–8 下 RPE 8 約 140kg 為起點（估計值）。膝蓋不鎖死，底部停 1 秒。"),
      heavyLeg({ name: "Hack Squat", exerciseType: "Primary", tier: "standard", targetMuscles: ["leg"], targetWeight: 35 }, w.hack,
        "重量為單邊，上期 30kg×15 → 本期 35kg 左右為起點（估計值）。水平以上即可，不啟動臀部。"),
      { name: "腿伸展", exerciseType: "Isolation", tier: "optional", targetSets: 2, targetReps: "8-10", targetRPE: 8, targetMuscles: ["leg"],
        prescription: "2組 × 8–10下（單一重量）", notes: "輕度補充，不追求燒灼感，不做遞減組。" },
      { name: "坐姿提踵", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "6-10", targetRPE: 8, targetMuscles: ["leg"],
        prescription: "4組 × 6–10下（頂峰與底部各停 2 秒）", targetWeight: 35,
        notes: "重量比第一期重、次數更低，不做遞減與高次數。" },
    ],
  };
}

/** Day6：股二大重量日，其餘（手臂、斜方）維持第一期。 */
function hamstringDay(week: number): DayTemplate {
  const w = planFor(week);
  const keep = DAY_TEMPLATES[5].exercises.slice(2); // 站姿21響炮 … 啞鈴聳肩
  return {
    label: "Day6 股二+二頭+上斜方",
    bodyParts: ["leg", "arm", "shoulder"],
    exercises: [
      heavyLeg({ name: "羅馬尼亞硬舉", exerciseType: "Primary", tier: "core", targetMuscles: ["leg", "back"] }, w.rdl,
        "髖後推、背部中立、槓貼腿，伸展到大腿後側緊繃即止。第一週用 RPE 7 找重量。"),
      heavyLeg({ name: "趴姿腿勾(大重量)", exerciseType: "Isolation", tier: "standard", targetMuscles: ["leg"], targetWeight: 42 }, w.curl,
        "上期 40kg×10 約等於 e1RM 53kg，6–8 下約 42–45kg（估計值）。單一重量，不接遞減。"),
      ...keep,
    ],
  };
}

const buildDay = (dayNumber: number, tpl: DayTemplate): ProgramDay => ({
  dayNumber,
  label: tpl.label,
  bodyParts: [...tpl.bodyParts],
  exercises: tpl.exercises.map(ex => ({ ...ex })),
});

const buildWeek = (weekNumber: number): ProgramWeek => ({
  weekNumber,
  isDeload: false,
  volumeLevel: `第二期 W${weekNumber}`,
  days: [DAY1_BACK, DAY2_CHEST, DAY3_SHOULDER, quadDay(weekNumber), DAY5_CHEST_BACK, hamstringDay(weekNumber)]
    .map((tpl, index) => buildDay(index + 1, tpl)),
});

export const BLOCK2_PROGRAM: TrainingProgram = {
  id: "block2",
  name: "第二期 4 週 — 肩膀強化 + 腿部大重量",
  shortName: "第二期",
  phase: "Cut",
  totalWeeks: WEEKS,
  daysPerWeek: 6,
  splitType: "6-Day Split（背/胸/肩三頭/股四小腿/胸背/股二二頭）",
  specialization: ["shoulder"],
  weeks: Array.from({ length: WEEKS }, (_, i) => buildWeek(i + 1)),
  createdAt: 0,
  iterationCount: 0,
  currentWeek: 1,
  currentDayInWeek: 1,
  aiNotes:
    "第二期：上半身延續第一期的累積容量；肩膀強化（Day3 肩部主日 + Day1/2/5 補後束與側平舉，三角肌每週 4 次）；"
    + "腿部（Day4/Day6）改為大重量低代謝壓力：3–8 下、RPE 7→9、組間休 3–5 分鐘、不做遞減組與高次數力竭。"
    + "建議第 4 週結束後安排 1 週減載。",
};
