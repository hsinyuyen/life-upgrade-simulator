import type { TrainingProgram, ProgramWeek, ProgramDay, ProgramExercise, ProgramTemplate, DietData, BodyLog } from "../types";

// ────────────────────────────────────────────────────────────────────────────
// Edward — 12週 Online Coaching 訓練計畫 (宥言)  ·  匯入基準 2026-08-19
//
// 來源：十二週Online coaching訓練計畫(宥言).docx
// 6 天分化 + 1 天休息（Push/Pull/Legs 風格的高容量健美課表）：
//   Day1 背 / Day2 胸 / Day3 肩+三頭 / Day4 股四+小腿 / Day5 胸+背 / Day6 股二+二頭+上斜方
//
// 教練的重量為「範例」，實際依當日狀況調整強度（docx 開頭備註）。
// 每個動作保留：
//   · notes        — 技術／節奏(tempo)提示，如「離心半秒、頂峰爆發」
//   · prescription — 複合組/遞減組的精確重量方案，如「45kg×8 → 30kg×10 ×2組」
//   · supersetGroup— 同一字母 = 超級組，連續背對背執行
//
// 週期：先跑 4 週，之後依狀況微調（不強制減載）。
// ────────────────────────────────────────────────────────────────────────────

type ExTpl = ProgramExercise;

// Day templates（不含 dayNumber / completed，由 buildDay 補上）
const DAY_TEMPLATES: Omit<ProgramDay, "dayNumber" | "completed">[] = [
  // ── Day1 背 ──────────────────────────────────────────────────────────────
  {
    label: "Day1 背",
    bodyParts: ["back", "arm"],
    exercises: [
      { name: "引體向上", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "10", targetRPE: 9, targetMuscles: ["back", "arm"],
        supersetGroup: "A", prescription: "自體重×10 ×4組（頂峰爆發＋離心半秒控制）",
        notes: "超級組 A：接斜板高位下拉。手掌心貼附把手，增加闊背肌募集。" },
      { name: "斜板高位下拉", exerciseType: "Secondary", tier: "core", targetSets: 4, targetReps: "10", targetRPE: 9, targetMuscles: ["back"],
        supersetGroup: "A", prescription: "10rm ×4組（頂峰爆發＋離心半秒控制）",
        notes: "超級組 A：刺激闊背下端。把手選斜板高位下拉專用把手。" },
      { name: "斜板啞鈴划船(雙手)", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "B", prescription: "30kg×12（頂峰離心半秒）×3組", targetWeight: 30,
        notes: "超級組 B：肩胛後收，刺激上背肌群。" },
      { name: "常規啞鈴單臂划船", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: "10", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "B", prescription: "45kg×10（離心半秒、向心爆發）×3組", targetWeight: 45,
        notes: "超級組 B：肩伸、闊背肌主導。" },
      { name: "斜凳反手槓鈴划船", exerciseType: "Primary", tier: "standard", targetSets: 4, targetReps: "10-15", targetRPE: 8, targetMuscles: ["back", "arm"],
        prescription: "60kg×15 ×1組 / 80kg×10 ×3組",
        notes: "闊背肌主導，脊柱中立位。無法屈髖，斜板斜度約45度佳；反手做，控制中闊背。" },
      { name: "高位下拉(V桿)", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: "10", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "C", prescription: "80kg×10 ×3組", targetWeight: 80,
        notes: "超級組 C：身體後傾，針對豎脊＋斜方下端。頂峰擠壓，離心相對慢。" },
      { name: "坐姿划船(V桿)", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: "10-12", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "C", prescription: "60kg×10-12（頂峰離心半秒）×3組", targetWeight: 60,
        notes: "超級組 C：水平後收，針對中斜方厚度。" },
      { name: "Rack Pull", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: "10-15", targetRPE: 8, targetMuscles: ["back", "leg"],
        prescription: "140kg×15 ×1組 / 180kg×10-12 ×2組",
        notes: "高次數。臀位置略低於肩膀。" },
    ],
  },

  // ── Day2 胸 ──────────────────────────────────────────────────────────────
  {
    label: "Day2 胸",
    bodyParts: ["chest"],
    exercises: [
      { name: "雙槓撐體(秤體)", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "10-12", targetRPE: 8, targetMuscles: ["chest", "arm"],
        prescription: "自體重×12 ×2組 / 負重15kg×10-12 ×2組",
        notes: "胸主導，身體前傾。" },
      { name: "啞鈴上斜臥推", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "8-15", targetRPE: 9, targetMuscles: ["chest", "shoulder"],
        prescription: "36kg×15（離心1秒）/ 45kg×10（頂峰離心半秒）/ (45kg×8 → 30kg×10)×2組（離心半秒）", targetWeight: 45,
        notes: "後兩組為遞減複合組：45kg力竭後直接降到30kg續做。" },
      { name: "槓鈴平板臥推", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: "8-10", targetRPE: 8, targetMuscles: ["chest"],
        supersetGroup: "A", prescription: "80kg×10 ×1組 / 100kg×8-10 ×2組", targetWeight: 100,
        notes: "超級組 A：接啞鈴平板飛鳥，在槓鈴握推椅做即可。" },
      { name: "啞鈴平板飛鳥", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "10-12", targetRPE: 8, targetMuscles: ["chest"],
        supersetGroup: "A", prescription: "15kg×12 ×1組 / 15kg×10-12 ×2組", targetWeight: 15,
        notes: "超級組 A：臥推後立即接飛鳥。" },
      { name: "下斜槓片式臥推", exerciseType: "Secondary", tier: "standard", targetSets: 4, targetReps: "8-12", targetRPE: 8, targetMuscles: ["chest"],
        prescription: "（重量為一邊）40kg×12（離心1秒）/ 50kg×10（頂峰離心半秒）/ (50kg×8 → 30kg×8-10)×2組（離心半秒）", targetWeight: 50,
        notes: "後兩組遞減複合組。重量為單邊。" },
      { name: "繩索飛鳥(兩個角度)", exerciseType: "Isolation", tier: "optional", targetSets: 4, targetReps: "10-12", targetRPE: 8, targetMuscles: ["chest"],
        prescription: "(水平20kg×12 ＋ 俯身20kg×12)×2組（頂峰1秒、離心半秒）/ (25kg×10 ＋ 25kg×10)×2組（離心皆1秒）",
        notes: "水平角度=中上胸；俯身角度=下胸及胸外延。兩角度為一組複合。" },
      { name: "伏地挺身", exerciseType: "Isolation", tier: "optional", targetSets: 2, targetReps: "力竭", targetRPE: 10, targetMuscles: ["chest"],
        prescription: "自體重 力竭 ×2組",
        notes: "收操。" },
    ],
  },

  // ── Day3 肩+三頭 ──────────────────────────────────────────────────────────
  {
    label: "Day3 肩+三頭",
    bodyParts: ["shoulder", "arm"],
    exercises: [
      { name: "Smith 肩推", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "8-12", targetRPE: 9, targetMuscles: ["shoulder", "arm"],
        prescription: "（一邊重量為主）暖身20kg×12 / 30kg×10-12（離心1秒）/ 40kg×10（頂峰離半秒）/ 50kg×8-10（護肘+補手）/ (40kg×8-10 → 30kg×8-10)×1組",
        notes: "手肘內收，控制肩膀前束發展。最後一組遞減複合。" },
      { name: "啞鈴肩推坐姿", exerciseType: "Secondary", tier: "standard", targetSets: 4, targetReps: "8-12", targetRPE: 9, targetMuscles: ["shoulder"],
        prescription: "30kg×12 / 40kg×10 / 44kg×8-10（護肘+補手、離心半秒）/ 34kg力竭（爆發向心）", targetWeight: 44,
        notes: "最後一組降重到34kg做力竭。" },
      { name: "牧師蹬 前平舉+側平舉變式", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "15", targetRPE: 8, targetMuscles: ["shoulder"],
        prescription: "10kg啞鈴×15 ×4組", targetWeight: 10,
        notes: "側平舉→（水平內收後）轉前平舉→水平外展後放下，以上為一下。" },
      { name: "繩索臉拉(後束)", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["shoulder", "back"],
        supersetGroup: "A", prescription: "30kg×12 ×3組", targetWeight: 30,
        notes: "超級組 A：接空槓俯身提拉，練後三角。" },
      { name: "槓鈴空槓俯身提拉(後束)", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["shoulder", "back"],
        supersetGroup: "A", prescription: "空槓×12 ×3組",
        notes: "超級組 A：後三角。" },
      { name: "站姿側平舉", exerciseType: "Isolation", tier: "optional", targetSets: 4, targetReps: "12-15", targetRPE: 9, targetMuscles: ["shoulder"],
        prescription: "12kg×15 / 15kg×12 / (15kg×10 → 12kg×10 → 10kg×12)×1組 / (15kg×10 → 12kg×10 → 10kg×12 → 8kg×15)×1組",
        notes: "後兩組為多段遞減。" },
      { name: "三頭法式彎舉", exerciseType: "Isolation", tier: "optional", targetSets: 4, targetReps: "10-12", targetRPE: 8, targetMuscles: ["arm"],
        supersetGroup: "B", prescription: "30kg×12 ×2組 / 35kg×10 ×2組", targetWeight: 35,
        notes: "超級組 B：接窄推。" },
      { name: "窄推", exerciseType: "Secondary", tier: "optional", targetSets: 4, targetReps: "12", targetRPE: 8, targetMuscles: ["arm", "chest"],
        supersetGroup: "B", prescription: "×12 ×4組",
        notes: "超級組 B：法式彎舉後立即接窄推。" },
      { name: "單臂三頭過頭臂屈伸", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["arm"],
        supersetGroup: "C", prescription: "單臂啞鈴12kg×12（頂峰離心半秒）×3組", targetWeight: 12,
        notes: "超級組 C：接坐姿雙手過頭臂屈伸。" },
      { name: "坐姿雙手過頭啞鈴臂屈伸", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "10", targetRPE: 8, targetMuscles: ["arm"],
        supersetGroup: "C", prescription: "雙手啞鈴40kg×10（頂峰離心半秒）×3組", targetWeight: 40,
        notes: "超級組 C。" },
    ],
  },

  // ── Day4 股四+小腿 ────────────────────────────────────────────────────────
  {
    label: "Day4 股四+小腿",
    bodyParts: ["leg"],
    exercises: [
      { name: "Leg Press", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "12-40", targetRPE: 9, targetMuscles: ["leg"],
        prescription: "100kg×15 ×1組 / 120kg×12 ×2組 / 80kg×40 ×1組", targetWeight: 120,
        notes: "膝蓋不要打直，控制股四頭的張力。最後 80kg×40 高次數力竭。" },
      { name: "腿伸展", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: "10-12", targetRPE: 9, targetMuscles: ["leg"],
        prescription: "(70kg×10 → 60kg×12)×1組 / (80kg×10 → 70kg×10)×1組 / (60kg×10 → 50kg×10 → 40kg×10)×1組",
        notes: "離心頂峰皆為半秒，腳板勾起。全為遞減複合組。" },
      { name: "Hack Squat", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: "15", targetRPE: 8, targetMuscles: ["leg"],
        prescription: "一邊30kg×15 ×3組（離心1秒、向心爆發）", targetWeight: 30,
        notes: "不要啟動臀部，水平以上即可。" },
      { name: "坐姿提踵", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "10-20", targetRPE: 8, targetMuscles: ["leg"],
        prescription: "20kg×20 / 30kg×12 / (30kg×10 → 20kg×10 → 10kg×10)×2組",
        notes: "頂峰、水平、拉伸皆停頓。若無此器材找替代。" },
      { name: "Smith 提踵(原地)", exerciseType: "Isolation", tier: "optional", targetSets: 2, targetReps: "45秒", targetRPE: 9, targetMuscles: ["leg"],
        prescription: "一邊15kg，半程爆發，一組45秒，連續爆發快速做 ×2組", targetWeight: 15,
        notes: "節奏：半程爆發。" },
    ],
  },

  // ── Day5 胸+背 ────────────────────────────────────────────────────────────
  {
    label: "Day5 胸+背",
    bodyParts: ["chest", "back"],
    exercises: [
      { name: "上斜啞鈴握推", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "8-12", targetRPE: 8, targetMuscles: ["chest", "shoulder"],
        supersetGroup: "A", prescription: "36kg×12 ×1組 / 42kg×10 ×3組", targetWeight: 42,
        notes: "超級組 A：接窄握引體向上。" },
      { name: "窄握引體向上", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: "8-10", targetRPE: 9, targetMuscles: ["back", "arm"],
        supersetGroup: "A", prescription: "自體重×10 ×1組 / 自體重×8-10 ×3組",
        notes: "超級組 A。" },
      { name: "水平槓鈴臥推", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: "8-12", targetRPE: 8, targetMuscles: ["chest"],
        supersetGroup: "B",
        notes: "超級組 B：接 T-Bar Row。" },
      { name: "T-Bar Row", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: "8-12", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "B",
        notes: "超級組 B：後縮肩胛，這次帶上背部，俯身不用過多。" },
      { name: "High Low", exerciseType: "Secondary", tier: "standard", targetSets: 4, targetReps: "8-12", targetRPE: 8, targetMuscles: ["back"],
        prescription: "(80kg×10 → 70kg×12)×1組 / (100kg×8-10 → 70kg×8-10)×3組", targetWeight: 100,
        notes: "有 PANATTA 最好，若無請找 LIFE 或 HAMMER 器材。遞減複合組。" },
      { name: "仰臥過頭啞鈴下壓(上胸)", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["chest"],
        supersetGroup: "C", prescription: "28kg×12 ×3組", targetWeight: 28,
        notes: "超級組 C：接啞鈴單臂划船。" },
      { name: "啞鈴單臂划船", exerciseType: "Secondary", tier: "optional", targetSets: 3, targetReps: "10", targetRPE: 8, targetMuscles: ["back"],
        supersetGroup: "C", prescription: "42kg×10 ×3組", targetWeight: 42,
        notes: "超級組 C。" },
      { name: "雙槓撐體", exerciseType: "Secondary", tier: "optional", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["chest", "arm"],
        prescription: "自體重×12 ×3組",
        notes: "" },
      { name: "羅馬椅", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "12", targetRPE: 8, targetMuscles: ["core", "back"],
        prescription: "(20kg槓片×12 ＋ 自體重×12)×3組", targetWeight: 20,
        notes: "負重+自體為一組複合。" },
    ],
  },

  // ── Day6 股二+二頭+上斜方 ──────────────────────────────────────────────────
  {
    label: "Day6 股二+二頭+上斜方",
    bodyParts: ["leg", "arm", "shoulder"],
    exercises: [
      { name: "趴姿腿勾(遞減)", exerciseType: "Isolation", tier: "core", targetSets: 4, targetReps: "10-15", targetRPE: 9, targetMuscles: ["leg"],
        prescription: "暖身20kg×15（頂峰1秒、離心1秒）/ (40kg×10 → 35kg×10 → 30kg×10)×3組（頂峰離心皆半秒）", targetWeight: 40,
        notes: "工作組為三段遞減複合。" },
      { name: "站姿勾腿", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "10-15", targetRPE: 8, targetMuscles: ["leg"],
        prescription: "一邊10kg×15 ×2組（頂峰離心1秒）/ 一邊(15kg×10 → 10kg×10)×2組（頂峰離心皆半秒）", targetWeight: 15,
        notes: "後兩組遞減。" },
      { name: "站姿21響炮變式", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: "21", targetRPE: 8, targetMuscles: ["arm"],
        prescription: "25kg ×4組", targetWeight: 25,
        notes: "頂峰每一個收縮都停頓1秒，擠壓肌峰。" },
      { name: "斜板啞鈴彎舉 變式", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "8-10", targetRPE: 8, targetMuscles: ["arm"],
        prescription: "10kg ×2組 / 12kg ×1組（單手8次一邊、雙手10次）", targetWeight: 12,
        notes: "" },
      { name: "繩索錘式彎舉 遞減組", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "8-12", targetRPE: 9, targetMuscles: ["arm"],
        prescription: "(8rm → 10rm → 12rm)×3組",
        notes: "三段遞減。" },
      { name: "Cable 二頭彎舉", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "10-15", targetRPE: 8, targetMuscles: ["arm"],
        prescription: "(10rm → 12rm)×2組（離心1秒、頂峰半秒）/ (12rm → 15rm)×1組（離心半秒、頂峰1秒）",
        notes: "遞減複合。" },
      { name: "啞鈴站姿聳肩", exerciseType: "Isolation", tier: "optional", targetSets: 4, targetReps: "12-20", targetRPE: 8, targetMuscles: ["shoulder"],
        prescription: "40kg×12 ×4組（頂峰1秒、離心半秒）/ 自體(空手)×20 ×4組 / 60kg×12", targetWeight: 40,
        notes: "想像肩膀往中間集中（肩胛骨上抬過程）。第二組可視肌耐力下降減重，以本體能執行次數為準。" },
    ],
  },
];

// isDeload 目前一律 false（4 週先跑滿，之後依狀況微調），保留參數以便日後加減載。
const buildDay = (dayNumber: number, template: typeof DAY_TEMPLATES[number], isDeload: boolean): ProgramDay => ({
  dayNumber,
  label: template.label,
  bodyParts: [...template.bodyParts],
  exercises: template.exercises.map((ex: ExTpl) => ({
    ...ex,
    targetSets: isDeload ? Math.max(2, Math.ceil(ex.targetSets / 2)) : ex.targetSets,
    targetRPE: isDeload ? Math.max(6, ex.targetRPE - 2) : ex.targetRPE,
    notes: isDeload ? `[Deload] 重量降~10%, ${ex.notes ?? ""}` : ex.notes,
  })),
});

const buildWeek = (weekNumber: number, isDeload: boolean): ProgramWeek => ({
  weekNumber,
  isDeload,
  volumeLevel: isDeload ? "Deload" : "MAV",
  days: DAY_TEMPLATES.map((tpl, i) => buildDay(i + 1, tpl, isDeload)),
});

export const INITIAL_PLAN_PROGRAM: TrainingProgram = {
  id: `prog-edward-online-${Date.now()}`,
  name: "12週 Online Coaching (宥言) — 6天分化",
  phase: "Cut",
  totalWeeks: 4,                 // 先跑 4 週，之後依狀況微調
  daysPerWeek: 6,
  splitType: "6-Day Split (背/胸/肩三頭/股四小腿/胸背/股二二頭)",
  specialization: [],
  weeks: Array.from({ length: 4 }, (_, i) => buildWeek(i + 1, false)),
  createdAt: Date.now(),
  iterationCount: 0,
  currentWeek: 1,
  currentDayInWeek: 1,
  aiNotes:
    "宥言 12 週線上教練課，先跑 4 週再依狀況微調強度。6 天分化 + 1 天休息。" +
    "動作含超級組（supersetGroup 相同字母 = 背對背執行）與複合組/遞減組（prescription 為精確重量方案）。" +
    "教練重量為範例，實際依當日狀況調整；Cut 期以維持肌肉為主。",
};

// ────────────────────────────────────────────────────────────────────────────
// 舊版：4 天 Upper/Lower Cut 分化（保留為可切換的範本）
// ────────────────────────────────────────────────────────────────────────────
const repsFor = (type: "Primary" | "Secondary" | "Isolation"): string =>
  type === "Primary" ? "4-6" : type === "Secondary" ? "8-12" : "12-15";

const LEGACY_DAY_TEMPLATES: Omit<ProgramDay, "dayNumber" | "completed">[] = [
  {
    label: "Upper Push",
    bodyParts: ["chest", "shoulder", "arm"],
    exercises: [
      { name: "Bench Press", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["chest", "shoulder", "arm"], notes: "主菜，看 e1RM 進步" },
      { name: "DB Shoulder Press", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["shoulder", "arm"], notes: "第二主菜" },
      { name: "Cable Lateral Raise", exerciseType: "Isolation", tier: "standard", targetSets: 4, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["shoulder"], supersetGroup: "A", notes: "超級組 A：配 Tricep Pushdown" },
      { name: "Cable Tricep Pushdown", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["arm"], supersetGroup: "A", notes: "超級組 A：配 Lateral Raise" },
      { name: "Pec Deck", exerciseType: "Secondary", tier: "optional", targetSets: 3, targetReps: repsFor("Secondary"), targetRPE: 8, targetMuscles: ["chest"], notes: "胸補強，machine 心肺友善" },
    ],
  },
  {
    label: "Lower",
    bodyParts: ["leg"],
    exercises: [
      { name: "Back Squat", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["leg"], notes: "心肺壓力最大，組間休 3-4 分" },
      { name: "Romanian Deadlift", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["leg"], notes: "腿後鏈" },
      { name: "Leg Press", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: repsFor("Secondary"), targetRPE: 8, targetMuscles: ["leg"], notes: "坐姿 machine" },
      { name: "Lying Leg Curl", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["leg"], supersetGroup: "A", notes: "超級組 A：配 Calf Raise" },
      { name: "Standing Calf Raise", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["leg"], supersetGroup: "A", notes: "超級組 A：配 Leg Curl" },
    ],
  },
  {
    label: "Upper Pull",
    bodyParts: ["back", "arm", "shoulder"],
    exercises: [
      { name: "Lat Pulldown", exerciseType: "Primary", tier: "core", targetSets: 4, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["back", "arm"], notes: "Pull-up 做不滿 6 下時的替代" },
      { name: "Seated Cable Row", exerciseType: "Primary", tier: "standard", targetSets: 3, targetReps: repsFor("Primary"), targetRPE: 8, targetMuscles: ["back", "arm"], notes: "坐姿，心肺友善" },
      { name: "Face Pull", exerciseType: "Isolation", tier: "standard", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["shoulder", "back"], notes: "後三角 + 棒形姿勢健康" },
      { name: "Cable Bicep Curl", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["arm"], notes: "二頭" },
      { name: "Hammer Curl", exerciseType: "Secondary", tier: "optional", targetSets: 3, targetReps: repsFor("Secondary"), targetRPE: 8, targetMuscles: ["arm"], notes: "二頭收尾，brachialis" },
    ],
  },
  {
    label: "Full Body Accessory",
    bodyParts: ["chest", "back", "shoulder", "arm", "core"],
    exercises: [
      { name: "Incline DB Press", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: repsFor("Secondary"), targetRPE: 8, targetMuscles: ["chest", "shoulder"], notes: "上胸補強" },
      { name: "Lat Pulldown", exerciseType: "Secondary", tier: "standard", targetSets: 3, targetReps: repsFor("Secondary"), targetRPE: 8, targetMuscles: ["back"], notes: "背 frequency 2x/週" },
      { name: "DB Lateral Raise", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["shoulder"], notes: "肩中補強" },
      { name: "Cable Tricep Extension", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: repsFor("Isolation"), targetRPE: 8, targetMuscles: ["arm"], notes: "三頭補強" },
      { name: "Cable Crunch", exerciseType: "Isolation", tier: "optional", targetSets: 3, targetReps: "10-15", targetRPE: 8, targetMuscles: ["core"], notes: "core 收尾" },
    ],
  },
];

const LEGACY_UPPER_LOWER_PROGRAM: TrainingProgram = {
  id: `prog-legacy-upperlower-${Date.now()}`,
  name: "4 天 Upper/Lower Cut 分化",
  phase: "Cut",
  totalWeeks: 4,
  daysPerWeek: 4,
  splitType: "Upper/Lower",
  specialization: [],
  weeks: Array.from({ length: 4 }, (_, i) => ({
    weekNumber: i + 1,
    isDeload: false,
    volumeLevel: "MEV",
    days: LEGACY_DAY_TEMPLATES.map((tpl, di) => ({
      dayNumber: di + 1,
      label: tpl.label,
      bodyParts: [...tpl.bodyParts],
      exercises: tpl.exercises.map(ex => ({ ...ex })),
    })),
  })),
  createdAt: Date.now(),
  iterationCount: 0,
  currentWeek: 1,
  currentDayInWeek: 1,
  aiNotes: "上下分化 4 天 + 2x Zone 2 有氧。Volume 於 MEV 下限（保留肌肉）。含超級組（supersetGroup）。",
};

// ────────────────────────────────────────────────────────────────────────────
// 內建範本庫（種子）。固定 id 讓「執行中」狀態能穩定對應。
// ────────────────────────────────────────────────────────────────────────────
export const BUILTIN_PROGRAM_TEMPLATES: ProgramTemplate[] = [
  {
    id: "tpl-builtin-online6",
    name: INITIAL_PLAN_PROGRAM.name,
    source: "builtin",
    createdAt: Date.now(),
    program: INITIAL_PLAN_PROGRAM,
    reviews: [],
  },
  {
    id: "tpl-builtin-upperlower",
    name: LEGACY_UPPER_LOWER_PROGRAM.name,
    source: "builtin",
    createdAt: Date.now(),
    program: LEGACY_UPPER_LOWER_PROGRAM,
    reviews: [],
  },
];

// ─────── 飲食計畫：2000 kcal 碳循環（訓練高碳 / 休息低碳，蛋白質固定 ~180g） ───────
// 兩段式碳循環全部維持 2000 kcal、蛋白質固定：
//   · 訓練日(高碳)：P180 / C200 / F53  → 用 currentPlan 的 total*
//   · 休息日(低碳)：P180 / C110 / F93  → 用 currentPlan.restDayPlan 的 total*
// DietPanel 依 dayMode(training/rest) 決定當日達標目標（見 DietPanel targets 邏輯）。
export const INITIAL_PLAN_DIET_DATA: Partial<DietData> = {
  profile: {
    height: 177,
    weight: 81,
    bodyFat: 23,
    muscleMass: 38,
    goal: "cut",
    preferences: "mostly whey protein. simple to meal prep",
  },
  currentPlan: {
    id: `diet-edward-carbcycle-${Date.now()}`,
    createdAt: Date.now(),
    // 訓練日（高碳）
    totalCalories: 2000,
    totalProtein: 180,
    totalCarbs: 200,
    totalFat: 53,
    recipes: [],
    groceryList: [],
    aiNotes:
      "2000 kcal 碳循環。訓練日(高碳) P180/C200/F53 為預設；切到 REST DAY 使用休息日(低碳) P180/C110/F93。" +
      "蛋白質固定 ~180g（達標判定為下限，多吃不扣分）；卡路里靠碳水↔脂肪互換，總熱量恆為 2000 維持 cut 赤字。",
    // 休息日（低碳）— DietDayPlan
    restDayPlan: {
      totalCalories: 2000,
      totalProtein: 180,
      totalCarbs: 110,
      totalFat: 93,
      recipes: [],
      groceryList: [],
    },
  },
  bodyLogs: [
    {
      id: `body-edward-${Date.now()}`,
      date: "2026-08-19",
      weight: 81,
      bodyFat: 23,
      muscleMass: 38,
      notes: "碳循環計畫起始基準（177cm / 81kg / 23% BF）。",
    } as BodyLog,
  ],
  // 碳循環由 currentPlan / restDayPlan 的 total* 依日型驅動達標判定，
  // 故不設單一 macroTargets 覆寫（null → 讓日型邏輯接手）。
  nutritionData: {
    savedFoods: [],
    dailyLogs: [],
    macroTargets: null,
  } as any,
};


// ────────────────────────────────────────────────────────────────────────────
// Cardio schedule — 與 trainingProgram 分離，不動課表結構。
// 兩次 Zone 2。Day-of-week 0=Sun ... 6=Sat。
// ────────────────────────────────────────────────────────────────────────────
export interface CardioPlanEntry {
  dayOfWeek: number;       // 0-6 (Sun=0)
  label: string;           // 顯示名稱
  durationMin: number;     // 起跑時長
  intensity: string;       // RPE / 心率提示
  options: string[];       // 推薦器材 / 模式
  notes: string;
}

export const WEEKLY_CARDIO_SCHEDULE: CardioPlanEntry[] = [
  {
    dayOfWeek: 3, // Wed
    label: "Zone 2 Cardio",
    durationMin: 30,
    intensity: "能講話但不能唱歌 · 心率 130-140 · RPE 6-7",
    options: [
      "快走斜坡 4.5-5 km/h、斜度 8-10%",
      "划船機 22-26 spm、低阻",
      "飛輪低阻 70-80 rpm",
    ],
    notes: "不要選跑步。第 4 週升 35 分。",
  },
  {
    dayOfWeek: 6, // Sat
    label: "Zone 2 Cardio",
    durationMin: 30,
    intensity: "能講話但不能唱歌 · 心率 130-140 · RPE 6-7",
    options: [
      "快走斜坡 4.5-5 km/h、斜度 8-10%",
      "划船機 22-26 spm、低阻",
      "飛輪低阻 70-80 rpm",
    ],
    notes: "週中第 2 次有氧，建議跟週三選不同器材。",
  },
];

// Helper: returns today's cardio plan if today is a scheduled cardio day, else undefined.
export const getTodayCardioPlan = (today: Date = new Date()): CardioPlanEntry | undefined => {
  const dow = today.getDay();
  return WEEKLY_CARDIO_SCHEDULE.find(c => c.dayOfWeek === dow);
};

// ────────────────────────────────────────────────────────────────────────────
// 文件瘦身：內建範本的課表內容就寫在這個檔案裡，不需要存進 Firestore。
// 寫入前用 dehydrate 去掉 program（省 ~130KB），讀取後用 hydrate 補回來。
// Firestore 單一文件上限 1 MiB，超過會整筆寫入失敗 → 訓練紀錄靜默遺失。
// ────────────────────────────────────────────────────────────────────────────

/** 存檔前：內建範本只留 metadata 與評價，丟掉可從程式碼還原的 program。 */
export const dehydrateTemplates = (templates?: ProgramTemplate[]): any[] | undefined =>
  templates?.map(t => {
    if (t.source !== 'builtin') return t;
    const { program, ...rest } = t;
    return rest;
  });

/** 讀檔後：把內建範本的 program 從程式碼補回來。 */
export const hydrateTemplates = (templates?: any[]): ProgramTemplate[] | undefined =>
  templates?.map(t => {
    if (t.source !== 'builtin' || t.program) return t as ProgramTemplate;
    const src = BUILTIN_PROGRAM_TEMPLATES.find(b => b.id === t.id);
    return { ...t, program: src ? src.program : undefined } as ProgramTemplate;
  }).filter(t => !!t.program);
