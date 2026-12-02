// scripts/check-firestore.cjs
// Run from project root: node scripts/check-firestore.cjs
// Requires: npm install firebase-admin --no-save  (one-time)

const admin = require('firebase-admin');
const sa = require('../service-account.json');

admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const UIDS = [
  '3Ro8paduiWhAwjq1ccZDfSu2D0z1',
  '4lDTmrY8LQXEX1NNaC3iIlVSj3h2',
  'JDtFR7FZmGNpmCTkhugfNftpNQl2',
  'bzvtQWT2EnSqiSfUXTJhSCME9UC3',
  'edward_user_1',
];

(async () => {
  let active = null;
  for (const uid of UIDS) {
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) {
      console.log(`✗ ${uid}: NOT FOUND`);
      continue;
    }
    const d = snap.data();
    const bodyLogs = d.dietData?.bodyLogs?.length ?? 0;
    const hasPlan = !!d.dietData?.currentPlan;
    const sessions = d.workoutData?.sessions?.length ?? 0;
    const cardio = d.workoutData?.cardioSessions?.length ?? 0;
    const dailyLogs = d.dietData?.nutritionData?.dailyLogs?.length ?? 0;
    const macroTargets = !!d.dietData?.nutritionData?.macroTargets;
    const activities = d.activities?.length ?? 0;
    console.log(`✓ ${uid}:`);
    console.log(`  bodyLogs: ${bodyLogs}, currentPlan: ${hasPlan}, macroTargets: ${macroTargets}`);
    console.log(`  workoutSessions: ${sessions}, cardioSessions: ${cardio}, dailyLogs: ${dailyLogs}`);
    console.log(`  activities: ${activities}, level: ${d.stats?.level ?? '?'}`);
    if (bodyLogs > 0 || sessions > 0) {
      active = { uid, data: d };
    }
  }

  if (active) {
    console.log('\n========== ACTIVE USER FOUND ==========');
    console.log(`UID: ${active.uid}`);
    const d = active.data;
    if (d.dietData?.bodyLogs?.length) {
      console.log(`\n--- bodyLogs (${d.dietData.bodyLogs.length}) ---`);
      d.dietData.bodyLogs.forEach(b => console.log(`  ${b.date}: ${b.weight}kg${b.bodyFat ? ` / ${b.bodyFat}%BF` : ''}${b.muscleMass ? ` / ${b.muscleMass}kg muscle` : ''}`));
    } else {
      console.log('\n--- bodyLogs: EMPTY ⚠️  ---');
    }
    if (d.dietData?.currentPlan) {
      const p = d.dietData.currentPlan;
      console.log(`\n--- currentPlan: ${p.name || '(unnamed)'} ${p.totalCalories || '?'}kcal / ${p.totalProtein || '?'}g P ---`);
    } else {
      console.log('\n--- currentPlan: NULL ⚠️  ---');
    }
    if (d.dietData?.nutritionData?.macroTargets) {
      const m = d.dietData.nutritionData.macroTargets;
      console.log(`\n--- macroTargets ---`);
      console.log(`  calories: ${m.calories?.min}-${m.calories?.max}`);
      console.log(`  protein:  ${m.protein?.min}-${m.protein?.max}`);
    }
    // Dump dietData to a file for manual recovery if needed
    const fs = require('fs');
    fs.writeFileSync('firestore-dump.json', JSON.stringify(d, null, 2));
    console.log(`\n→ Full doc dumped to firestore-dump.json (for safety / manual restore)`);
  } else {
    console.log('\n⚠️  No active user found in any of the 5 UIDs.');
  }
  process.exit(0);
})().catch(e => {
  console.error('Error:', e.message);
  process.exit(1);
});
