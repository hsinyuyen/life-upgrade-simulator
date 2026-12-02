// scripts/restore-firestore.cjs
// 還原 bodyLogs (7 筆) 與 macroTargets (2200 cut)
// 跑前：把下面 UID 改成你真正的 uid
//   node scripts/restore-firestore.cjs

const admin = require('firebase-admin');
const sa = require('../service-account.json');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

// ⚠️ CHANGE THIS to your real uid
const UID = 'JDtFR7FZmGNpmCTkhugfNftpNQl2';

const BODY_LOGS = [
  { id: 'body-baseline-20260429', date: '2026-04-29', weight: 82.3, bodyFat: 24.3, muscleMass: 34.9, notes: '首筆基準點 (restored from weekly review)' },
  { id: 'body-20260505', date: '2026-05-05', weight: 83.0, notes: '(restored)' },
  { id: 'body-20260506', date: '2026-05-06', weight: 82.4, notes: '(restored)' },
  { id: 'body-20260507', date: '2026-05-07', weight: 82.2, notes: '(restored)' },
  { id: 'body-20260508', date: '2026-05-08', weight: 82.0, notes: '(restored)' },
  { id: 'body-20260509', date: '2026-05-09', weight: 81.7, notes: '(restored)' },
  { id: 'body-20260511', date: '2026-05-11', weight: 82.4, notes: '(restored)' },
];

const MACRO_TARGETS = {
  calories: { min: 2090, max: 2310 },  // 2200 ±5%
  protein:  { min: 158, max: 193 },    // 175 ±10%
  carbs:    { min: 185, max: 251 },    // 218 ±15%
  fat:      { min: 60, max: 81 },      // 70 ±15%
};

(async () => {
  const ref = db.collection('users').doc(UID);
  const snap = await ref.get();
  if (!snap.exists) {
    console.error(`✗ UID ${UID} not found. Update UID at top of file.`);
    process.exit(1);
  }
  const data = snap.data();
  const dietData = data.dietData || {};

  // Show current state
  console.log(`Current bodyLogs: ${dietData.bodyLogs?.length ?? 0}`);
  console.log(`Current macroTargets: ${dietData.nutritionData?.macroTargets ? 'present' : 'MISSING'}`);
  console.log(`Current currentPlan: ${dietData.currentPlan?.name || dietData.currentPlan?.totalCalories || '(none)'}`);
  console.log('');

  // Confirm before write
  if (process.argv[2] !== '--apply') {
    console.log('DRY RUN — to actually write, add --apply flag');
    console.log(`Will set ${BODY_LOGS.length} bodyLogs and macroTargets for ${UID}`);
    process.exit(0);
  }

  // Merge nutritionData (preserve existing savedFoods/dailyLogs)
  const nutritionData = {
    savedFoods: dietData.nutritionData?.savedFoods ?? [],
    dailyLogs: dietData.nutritionData?.dailyLogs ?? [],
    macroTargets: MACRO_TARGETS,
  };

  await ref.update({
    'dietData.bodyLogs': BODY_LOGS,
    'dietData.nutritionData': nutritionData,
  });

  console.log(`✓ Restored ${BODY_LOGS.length} bodyLogs and macroTargets to ${UID}`);
  console.log('Reload the app and check Diet panel.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
