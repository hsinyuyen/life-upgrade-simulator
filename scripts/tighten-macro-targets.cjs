// scripts/tighten-macro-targets.cjs
// 把 dietData.nutritionData.macroTargets.protein 收緊：
//   min: <原值> → 175  (達不到 175 就不算達標)
//   max: <原值> → 9999 (蛋白質沒有上限)
// 其他 macro (calories/carbs/fat) 不動。
//
// 用法：
//   node scripts/tighten-macro-targets.cjs --uid <UID>           # dry-run
//   node scripts/tighten-macro-targets.cjs --uid <UID> --apply   # 真寫入
//
// 自動備份到 users/<UID>/backups/<ts>。

const admin = require('firebase-admin');
const sa = require('../service-account.json');

const args = process.argv.slice(2);
const getFlag = (name, def) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return def;
  const v = args[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const UID = getFlag('uid', null);
const APPLY = !!getFlag('apply', false);
const PROTEIN_TARGET = parseInt(getFlag('protein', '175'), 10);

if (!UID) {
  console.error('Missing --uid.');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

(async () => {
  const ref = db.collection('users').doc(UID);
  const snap = await ref.get();
  if (!snap.exists) {
    console.error('User ' + UID + ' not found');
    process.exit(2);
  }
  const data = snap.data();
  const macroTargets = data.dietData && data.dietData.nutritionData && data.dietData.nutritionData.macroTargets;
  if (!macroTargets) {
    console.error('No dietData.nutritionData.macroTargets on this user.');
    process.exit(3);
  }

  const before = JSON.parse(JSON.stringify(macroTargets));
  const after = {
    ...macroTargets,
    protein: { min: PROTEIN_TARGET, max: 9999 },
  };

  console.log('UID:', UID);
  console.log('');
  console.log('=== BEFORE ===');
  console.log('  calories: ' + before.calories.min + ' - ' + before.calories.max);
  console.log('  protein:  ' + before.protein.min + ' - ' + before.protein.max);
  console.log('  carbs:    ' + before.carbs.min + ' - ' + before.carbs.max);
  console.log('  fat:      ' + before.fat.min + ' - ' + before.fat.max);
  console.log('');
  console.log('=== AFTER ===');
  console.log('  calories: ' + after.calories.min + ' - ' + after.calories.max + '  (unchanged)');
  console.log('  protein:  ' + after.protein.min + ' - ' + after.protein.max + '  *** TIGHTENED ***');
  console.log('  carbs:    ' + after.carbs.min + ' - ' + after.carbs.max + '  (unchanged)');
  console.log('  fat:      ' + after.fat.min + ' - ' + after.fat.max + '  (unchanged)');
  console.log('');

  if (!APPLY) {
    console.log('DRY-RUN ONLY. 加 --apply 真寫入。');
    process.exit(0);
  }

  const ts = Date.now();
  await ref.collection('backups').doc(String(ts)).set({
    ...data,
    _backupAt: ts,
    _backupReason: 'tighten-macro-targets (protein floor ' + PROTEIN_TARGET + 'g)',
  });
  console.log('Backup written to users/' + UID + '/backups/' + ts);

  await ref.set({
    dietData: {
      ...data.dietData,
      nutritionData: {
        ...data.dietData.nutritionData,
        macroTargets: after,
      },
    },
  }, { merge: true });

  console.log('Fix applied. 重新整理 App 即可。');
  process.exit(0);
})().catch((e) => {
  console.error('Error:', e.message);
  console.error(e.stack);
  process.exit(99);
});
