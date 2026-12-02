// Read-only: scan users/*/backups and report/save the fullest snapshot per user.
const admin = require('firebase-admin');
const fs = require('fs');
admin.initializeApp({ credential: admin.credential.cert(require('../service-account.json')) });
const db = admin.firestore();
const score = d => (d.workoutData?.sessions?.length ?? 0) + (d.workoutData?.cardioSessions?.length ?? 0)
  + (d.dietData?.nutritionData?.dailyLogs?.length ?? 0) + (d.dietData?.bodyLogs?.length ?? 0);
(async () => {
  for (const ref of await db.collection('users').listDocuments()) {
    const b = await ref.collection('backups').get();
    let best = null;
    b.forEach(s => { const d = s.data(); if (!best || score(d) > score(best.d)) best = { id: s.id, d }; });
    console.log(ref.id, 'backups', b.size, best ? `best=${best.id} score=${score(best.d)} sessions=${best.d.workoutData?.sessions?.length} dailyLogs=${best.d.dietData?.nutritionData?.dailyLogs?.length} body=${best.d.dietData?.bodyLogs?.length}` : '');
    if (best) fs.writeFileSync(`legacy-export/${ref.id}.best-backup.json`, JSON.stringify(best.d, null, 2));
  }
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
