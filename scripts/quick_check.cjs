const admin = require('firebase-admin');
const sa = require('../service-account.json');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const UIDS = [
  '3Ro8paduiWhAwjq1ccZDfSu2D0z1',
  '4lDTmrY8LQXEX1NNaC3iIlVSj3h2',
  'JDtFR7FZmGNpmCTkhugfNftpNQl2',
  'bzvtQWT2EnSqiSfUXTJhSCME9UC3',
];

(async () => {
  for (const uid of UIDS) {
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) { console.log(`✗ ${uid}: NOT FOUND`); continue; }
    const d = snap.data();
    const tp = d.workoutData?.trainingProgram;
    const sessions = d.workoutData?.sessions?.length ?? 0;
    console.log(`\n=== ${uid} ===`);
    console.log(`sessions: ${sessions}, planName: ${tp?.name || 'N/A'}`);
    if (tp) {
      console.log(`currentWeek=${tp.currentWeek}, currentDayInWeek=${tp.currentDayInWeek}, totalWeeks=${tp.totalWeeks}`);
      (tp.weeks||[]).forEach(w => {
        const done = (w.days||[]).filter(x => x.completed).map(x => `${x.dayNumber}:${x.label}`);
        if (done.length || w.weekNumber <= (tp.currentWeek||0) + 1)
          console.log(`  W${w.weekNumber}: completed=[${done.join(', ')}]`);
      });
    }
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
