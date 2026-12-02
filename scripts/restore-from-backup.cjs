// scripts/restore-from-backup.cjs
// List & optionally restore from auto-backups (users/{uid}/backups/{timestamp})
//
// List backups (default):
//   node scripts/restore-from-backup.cjs
//
// Restore a specific backup (by timestamp shown in list):
//   node scripts/restore-from-backup.cjs --restore 1715472000000

const admin = require('firebase-admin');
const sa = require('../service-account.json');
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const UID = 'JDtFR7FZmGNpmCTkhugfNftpNQl2'; // ⚠️ change to your real uid

(async () => {
  const backupsRef = db.collection('users').doc(UID).collection('backups');
  const all = await backupsRef.orderBy('_backupAt', 'desc').get();

  if (all.empty) {
    console.log('No backups yet. Auto-backup snapshots are created on each sync (throttled to 1/hour).');
    console.log('Use the app for a while; backups will start appearing after the next sync.');
    process.exit(0);
  }

  console.log(`Found ${all.docs.length} backups for ${UID}:\n`);
  all.docs.forEach((doc, i) => {
    const d = doc.data();
    const ts = d._backupAt;
    const date = new Date(ts).toISOString();
    const summary = {
      bodyLogs: d.dietData?.bodyLogs?.length ?? 0,
      sessions: d.workoutData?.sessions?.length ?? 0,
      cardio: d.workoutData?.cardioSessions?.length ?? 0,
      dailyLogs: d.dietData?.nutritionData?.dailyLogs?.length ?? 0,
      plan: d.dietData?.currentPlan ? 'yes' : 'no',
      program: d.workoutData?.trainingProgram ? 'yes' : 'no',
    };
    console.log(`  [${i+1}] ts=${ts}  ${date}`);
    console.log(`      bodyLogs=${summary.bodyLogs}  sessions=${summary.sessions}  cardio=${summary.cardio}  dailyLogs=${summary.dailyLogs}  plan=${summary.plan}  program=${summary.program}`);
  });

  const restoreIdx = process.argv.indexOf('--restore');
  if (restoreIdx > 0) {
    const targetTs = process.argv[restoreIdx + 1];
    const target = all.docs.find(d => String(d.data()._backupAt) === targetTs);
    if (!target) {
      console.error(`\n✗ Backup ts=${targetTs} not found.`);
      process.exit(1);
    }
    console.log(`\nRestoring backup ${new Date(Number(targetTs)).toISOString()} → users/${UID} ...`);
    const data = target.data();
    delete data._backupAt;
    await db.collection('users').doc(UID).set(data);
    console.log('✓ Restored. Reload the app.');
  } else {
    console.log('\nTo restore one, run:  node scripts/restore-from-backup.cjs --restore <ts>');
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
