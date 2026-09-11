import React, { useState, useMemo } from 'react';
import { X, Copy, Check } from 'lucide-react';
import type { WorkoutData, DietData, ExerciseSet } from '../types';
import { trainingEngine } from '../services/trainingEngine';

interface WeeklyReportModalProps {
  workoutData: WorkoutData;
  dietData: DietData;
  onClose: () => void;
}

export const WeeklyReportModal: React.FC<WeeklyReportModalProps> = ({ workoutData, dietData, onClose }) => {
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => {
    const now = Date.now();
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    const cutoff = now - SEVEN_DAYS;
    const cutoffDate = new Date(cutoff).toISOString().slice(0, 10);
    const todayDate = new Date(now).toISOString().slice(0, 10);

    // Filter recent items
    const sessions = (workoutData.sessions ?? []).filter(s => s.timestamp >= cutoff);
    const cardio = (workoutData.cardioSessions ?? []).filter(s => s.timestamp >= cutoff);
    const dailyLogs = (dietData.nutritionData?.dailyLogs ?? []).filter(l => l.date >= cutoffDate);
    const bodyLogs = (dietData.bodyLogs ?? []).filter(b => b.date >= cutoffDate);

    // Compute weekly diet averages
    const proteinTarget = dietData.nutritionData?.macroTargets?.protein
      ? (dietData.nutritionData.macroTargets.protein.min + dietData.nutritionData.macroTargets.protein.max) / 2
      : 175;
    const calorieTarget = dietData.nutritionData?.macroTargets?.calories
      ? (dietData.nutritionData.macroTargets.calories.min + dietData.nutritionData.macroTargets.calories.max) / 2
      : 2200;
    const avgKcal = dailyLogs.length > 0
      ? Math.round(dailyLogs.reduce((s, l) => s + l.totalCalories, 0) / dailyLogs.length)
      : 0;
    const avgProtein = dailyLogs.length > 0
      ? Math.round(dailyLogs.reduce((s, l) => s + l.totalProtein, 0) / dailyLogs.length)
      : 0;
    const macroHitDays = dailyLogs.filter(l => l.macroHit).length;

    // Compute weight delta (this week first vs last)
    const sortedBody = [...bodyLogs].sort((a, b) => a.date.localeCompare(b.date));
    const weightDelta = sortedBody.length >= 2
      ? sortedBody[sortedBody.length - 1].weight - sortedBody[0].weight
      : 0;

    // Build markdown
    const lines: string[] = [];
    lines.push(`## 週覆盤 (${cutoffDate} ~ ${todayDate})`);
    lines.push("");

    // 1. 執行率
    lines.push("### 1. 執行率");
    lines.push(`- 訓練: ${sessions.length} 次`);
    lines.push(`- 心肺: ${cardio.length} 次`);
    lines.push(`- 飲食紀錄天數: ${dailyLogs.length} / 7`);
    lines.push(`- 體組成量測: ${bodyLogs.length} 次`);
    lines.push("");

    // 2. 訓練詳情
    if (sessions.length > 0) {
      lines.push("### 2. 訓練紀錄");
      [...sessions].sort((a, b) => a.timestamp - b.timestamp).forEach(s => {
        const exNames = s.exercises.map(e => e.name).join(", ");
        const totalSets = s.exercises.reduce((sum, e) => sum + e.sets.length, 0);
        lines.push(`- **${s.date}** · ${exNames || "(無動作)"} · ${totalSets} 組`);
        // Top exercise highlights — show top set per Primary-looking exercise
        s.exercises.slice(0, 5).forEach(ex => {
          const topSet = ex.sets.reduce(
            (best: ExerciseSet | null, set: ExerciseSet) =>
              !best || set.weight * set.reps > best.weight * best.reps ? set : best,
            null as ExerciseSet | null
          );
          if (topSet && topSet.weight > 0) {
            const e1rm = trainingEngine.calculateE1RM(topSet.weight, topSet.reps);
            lines.push(`  - ${ex.name}: ${topSet.weight}kg × ${topSet.reps}${topSet.rpe ? ` @RPE${topSet.rpe}` : ""} (e1RM ~${Math.round(e1rm)}kg)`);
          }
        });
      });
      lines.push("");
    }

    // 3. 心肺紀錄
    if (cardio.length > 0) {
      lines.push("### 3. 心肺紀錄");
      [...cardio].sort((a, b) => a.timestamp - b.timestamp).forEach(c => {
        const parts = [
          `${c.date}`,
          `${c.activity || c.type}`,
          `${c.durationMinutes}min`,
          c.distanceKm ? `${c.distanceKm}km` : null,
          c.avgHeartRate ? `HR ${c.avgHeartRate}` : null,
          c.rpe ? `RPE ${c.rpe}` : null,
        ].filter(Boolean);
        lines.push(`- ${parts.join(" · ")}`);
      });
      lines.push("");
    }

    // 4. 飲食
    lines.push("### 4. 飲食");
    if (dailyLogs.length > 0) {
      lines.push(`- 平均熱量: **${avgKcal}** kcal (目標 ${Math.round(calorieTarget)}, 差 ${avgKcal - Math.round(calorieTarget) >= 0 ? "+" : ""}${avgKcal - Math.round(calorieTarget)})`);
      lines.push(`- 平均蛋白質: **${avgProtein}** g (目標 ${Math.round(proteinTarget)})`);
      lines.push(`- macro 達標天數: ${macroHitDays} / ${dailyLogs.length}`);
    } else {
      lines.push("- (本週無飲食紀錄)");
    }
    lines.push("");

    // 5. 體組成
    if (bodyLogs.length > 0) {
      lines.push("### 5. 體組成");
      sortedBody.forEach(b => {
        const extras = [];
        if (b.bodyFat != null) extras.push(`${b.bodyFat}% BF`);
        if (b.muscleMass != null) extras.push(`${b.muscleMass}kg muscle`);
        lines.push(`- ${b.date}: **${b.weight}kg**${extras.length ? ` · ${extras.join(" / ")}` : ""}`);
      });
      if (sortedBody.length >= 2) {
        lines.push(`- **本週體重變化**: ${weightDelta >= 0 ? "+" : ""}${weightDelta.toFixed(1)} kg`);
      }
      lines.push("");
    }

    // 6. 主觀感受 (空白給使用者填)
    lines.push("### 6. 主觀感受 (請手動填寫)");
    lines.push("- 心情整體 (1-5):");
    lines.push("- 訓練感覺 (1-5):");
    lines.push("- 飢餓感 (1-5):");
    lines.push("- 睡眠平均小時:");
    lines.push("- 異常 / 不舒服:");
    lines.push("");

    // 7. 想調整的事
    lines.push("### 7. 想調整的事");
    lines.push("(自由文字)");

    return lines.join("\n");
  }, [workoutData, dietData]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      // Fallback: select the textarea
      const ta = document.getElementById('weekly-report-textarea') as HTMLTextAreaElement | null;
      if (ta) { ta.select(); document.execCommand('copy'); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-white/10">
          <h2 className="font-game text-lg text-white">WEEKLY REPORT</h2>
          <button onClick={onClose} className="p-2 bg-white/10 rounded-full text-white hover:bg-white/20">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <p className="text-xs text-slate-400">
            把下方內容複製貼回 cowork 給 coach，做週覆盤。包含過去 7 天的所有訓練 / 心肺 / 飲食 / 體組成資料。
          </p>
          <textarea
            id="weekly-report-textarea"
            readOnly
            value={report}
            className="w-full h-96 bg-slate-950 border border-white/10 rounded-lg p-3 text-xs text-slate-200 font-mono focus:outline-none focus:ring-1 ring-violet-500/50"
          />
        </div>
        <div className="p-4 border-t border-white/10 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-sm font-bold border border-white/20 text-slate-400 hover:text-white"
          >
            Close
          </button>
          <button
            onClick={handleCopy}
            className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 ${
              copied ? "bg-green-600 text-white" : "bg-violet-600 hover:bg-violet-500 text-white"
            }`}
          >
            {copied ? <><Check size={14} /> Copied!</> : <><Copy size={14} /> Copy Report</>}
          </button>
        </div>
      </div>
    </div>
  );
};
