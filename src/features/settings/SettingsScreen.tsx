import { createReadModel } from '../../db/readModel';
import { db } from '../../db/database';
import { emitLocalChange } from '../../db/events';
import { requestPersistentStorage } from '../../db/persistence';
import { mergeProgress } from '../../db/repo';
import { localDateStr } from '../../domain/date';
import { ErrorBoundary } from '../../ui/ErrorBoundary';
import { createBackupActions } from './backupActions';
import { BackupCard } from './BackupCard';
import { CloudCard } from './CloudCard';
import { StorageCard } from './StorageCard';
import { TargetsCard } from './TargetsCard';

const readModel = createReadModel(db);

/** Share sheet when the platform supports sharing files; otherwise the caller downloads it. */
async function shareFile(file: File): Promise<boolean> {
  if (!navigator.canShare?.({ files: [file] })) return false;
  await navigator.share({ files: [file], title: '健身紀錄備份' });
  return true;
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const backupActions = createBackupActions({
  database: db,
  today: () => localDateStr(),
  share: shareFile,
  download: downloadFile,
  afterImport: emitLocalChange,
  mergeProgress,
});

const requestPersistence = () => requestPersistentStorage();

export function SettingsScreen() {
  return (
    <ErrorBoundary label="設定頁面">
      <div className="space-y-3">
        <StorageCard loadCounts={readModel.counts} requestPersistence={requestPersistence} />
        <CloudCard />
        <TargetsCard />
        <BackupCard actions={backupActions} />
      </div>
    </ErrorBoundary>
  );
}
