// scripts/fix-plan-progress.cjs
// ─────────────────────────────────────────────────────────────────────────────
// 修正 trainingProgram 進度被「自動完成過頭」的問題。
// 預設 cutoff = W3 D4：保留 weeks 1–2 全部 completed + W3 D1/D2/D3 completed，
//                       其餘 days 全部 unmark；currentWeek=3, currentDayInWeek=4。
//
// 用法：
//   node scripts/fix-plan-progress.cjs --uid <USER_UID>                # dry-run
//   node scripts/fix-plan-progress.cjs --uid <USER_UID> --apply        # 真寫入
//   node scripts/fix-plan-progress.cjs --uid <UID> --week 3 --day 4    # 自訂 cutoff
//
// 需要：scripts/check-firestore.cjs 已能正常執行（即 firebase-admin 已安裝、
//      service-account.json 在專案根目錄）。
// ─────────────────────────────────────────────────────────────────────────────

const admin = require('firebase-admin');
const sa = require('../service-account.json');

// --- args ---
const args = process.argv.slice(2);
const getFlag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const UID    = getFlag('uid', null);
const APPLY  = !!getFlag('apply', false);
const CUT_W  = parseInt(getFlag('week', '3'), 10);   // 第幾週開始 unmark
const CUT_D  = parseInt(getFlag('day',  '4'), 10);   // 該週從第幾天開始 unmark

if (!UID) {
  console.error('Missing --uid. Example:\n  node scripts/fix-plan-progress.cjs --uid 3Ro8paduiWhAwjq1ccZDfSu2D0z1');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

(async () => {
  const ref = db.collection('users').doc(UID);
  const snap = await ref.get();
  if (!snap.exists) {
    console.error(`✗ user ${UID} NOT FOUND`);
    process.exit(2);
  }
  const data = snap.data();
  const tp = data.workoutData && data.workoutData.trainingProgram;
  if (!tp || !Array.isArray(tp.weeks)) {
    console.error('✗ workoutData.trainingProgram or its .weeks is missing.');
    process.exit(3);
  }

  console.log(`UID: ${UID}`);
  console.log(`Program: ${tp.name || '(unnamed)'}  (totalWeeks=${tp.totalWeeks})`);
  console.log(`Current state: currentWeek=${tp.currentWeek}, currentDayInWeek=${tp.currentDayInWeek}`);
  console.log(`Cutoff: keep weeks < ${CUT_W} 全部 + week ${CUT_W} day < ${CUT_D} 為 completed，其餘 unmark`);
  console.log('');

  // ── build new weeks ──
  let changes = 0;
  const newWeeks = tp.weeks.map(w => {
    const newDays = (w.days || []).map(d => {
      const shouldBeCompleted =
        w.weekNumber < CUT_W ||
        (w.weekNumber === CUT_W && d.dayNumber < CUT_D);
      if (shouldBeCompleted) {
        // 保持原狀；如果原本沒完成就強制標完成（理論上不會發生但保險）
        if (!d.completed) {
          changes++;
          return { ...d, completed: true, completedAt: d.completedAt || Date.now() };
        }
        return d;
      } else {
        // 應該未完成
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

  // ── recompute currentWeek / currentDayInWeek ──
  let newCurWeek = tp.totalWeeks || newWeeks.length;
  let newCurDay  = 1;
  for (const w of newWeeks) {
    const idx = (w.days || []).findIndex(d => !d.completed);
    if (idx >= 0) { newCurWeek = w.weekNumber; newCurDay = idx + 1; break; }
  }

  // ── print diff ──
  console.log('── per-week status (after fix) ──');
  newWeeks.forEach(w => {
    const done = (w.days || []).filter(d => d.completed).map(d => `${d.dayNumber}:${d.label || '?'}`);
    const all  = (w.days || []).length;
    console.log(`  W${String(w.weekNumber).padStart(2)} (${done.length}/${all}): [${done.join(', ')}]`);
  });
  console.log('');
  console.log(`New currentWeek=${newCurWeek}, currentDayInWeek=${newCurDay}`);
  console.log(`Total field changes on days: ${changes}`);
  console.log('');

  if (!APPLY) {
    console.log('🟡 DRY-RUN ONLY. 加 --apply 真寫入。');
    process.exit(0);
  }

  // ── backup before write ──
  const ts = Date.now();
  const backupRef = ref.collection('backups').doc(String(ts));
  await backupRef.set({
    ...data,
    _backupAt: ts,
    _backupReason: `fix-plan-progress (cutoff W${CUT_W}D${CUT_D})`,
  });
  console.log(`✓ Backup written to users/${UID}/backups/${ts}`);

  // ── write fix ──
  const updatedTP = {
    ...tp,
    weeks: newWeeks,
    currentWeek: newCurWeek,
    currentDayInWeek: newCurDay,
  };
  await ref.set({
    workoutData: { ...data.workoutData, trainingProgram: updatedTP },
  }, { merge: true });

  console.log('✓ Fix applied. 重新整理 App 即可。');
  process.exit(0);
})().catch(e => {
  console.error('Error:', e.message);
  console.error(e.stack);
  process.exit(99);
});
