// Read-only: dump every legacy user doc (+ backups) to legacy-export/<uid>.json
const admin = require('firebase-admin');
const fs = require('fs');
admin.initializeApp({ credential: admin.credential.cert(require('../service-account.json')) });
const db = admin.firestore();
(async () => {
  fs.mkdirSync('legacy-export', { recursive: true });
  const users = await db.collection('users').listDocuments();
  for (const ref of users) {
    const snap = await ref.get();
    if (!snap.exists) continue;
    const d = snap.data();
    fs.writeFileSync(`legacy-export/${ref.id}.json`, JSON.stringify(d, null, 2));
    console.log(ref.id, 'sessions', d.workoutData?.sessions?.length ?? 0,
      'cardio', d.workoutData?.cardioSessions?.length ?? 0,
      'dailyLogs', d.dietData?.nutritionData?.dailyLogs?.length ?? 0,
      'bodyLogs', d.dietData?.bodyLogs?.length ?? 0,
      'savedFoods', d.dietData?.nutritionData?.savedFoods?.length ?? 0);
  }
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
