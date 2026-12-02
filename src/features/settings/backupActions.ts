import { exportBackup, importBackup, parseBackup, type ImportResult } from '../../db/backup';
import type { AppDatabase } from '../../db/database';
import type { ProgramProgress } from '../../domain/types';
import { mapLegacyUserDoc, parseLegacyExport } from '../../migration/legacyMapper';

export const backupFileName = (date: string): string => `fitness-backup-${date}.json`;

export type ActionOutcome = { tone: 'ok' | 'bad'; text: string } | null;

export interface BackupActionDeps {
  database: AppDatabase;
  today: () => string;
  /** Hand a file to the OS share sheet; resolves false if sharing is unavailable. */
  share: (file: File) => Promise<boolean>;
  download: (file: File) => void;
  afterImport: () => void;
  mergeProgress: (programId: string, completed: ProgramProgress['completed']) => Promise<void>;
}

const PROGRESS_PREFIX = 'progress:';

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const isShareCancel = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

export const describeImport = (r: ImportResult): string =>
  `匯入完成：新增 ${r.added} 筆、更新 ${r.updated} 筆、略過 ${r.skipped} 筆（本機較新）`;

/** Export/import use cases with every platform dependency injected. */
export function createBackupActions(deps: BackupActionDeps) {
  async function exportNow(): Promise<ActionOutcome> {
    try {
      const backup = await exportBackup(deps.database);
      const file = new File([JSON.stringify(backup)], backupFileName(deps.today()), { type: 'application/json' });
      if (!(await deps.share(file))) deps.download(file);
      return { tone: 'ok', text: '已匯出備份檔' };
    } catch (error) {
      if (isShareCancel(error)) return null; // the user closed the share sheet
      return { tone: 'bad', text: `匯出失敗：${messageOf(error)}` };
    }
  }

  async function importFile(file: { text: () => Promise<string> }): Promise<ActionOutcome> {
    try {
      const result = await importBackup(deps.database, parseBackup(await file.text()));
      deps.afterImport();
      return { tone: 'ok', text: describeImport(result) };
    } catch (error) {
      return { tone: 'bad', text: `匯入失敗：${messageOf(error)}` };
    }
  }

  /** Import a legacy app export (the old single-document format) into the new structure. */
  async function importLegacyFile(file: { text: () => Promise<string> }): Promise<ActionOutcome> {
    try {
      const { backup, report } = mapLegacyUserDoc(parseLegacyExport(await file.text()));
      const result = await importBackup(deps.database, backup);
      // Progress is one row per program, so "newer wins" could drop imported days; merge them instead.
      for (const row of backup.tables.kv as unknown as { id: string; value: ProgramProgress }[]) {
        if (row.id.startsWith(PROGRESS_PREFIX)) {
          await deps.mergeProgress(row.id.slice(PROGRESS_PREFIX.length), row.value.completed);
        }
      }
      deps.afterImport();
      const found = `舊資料：訓練 ${report.sessions}、有氧 ${report.cardio}、飲食 ${report.foodLogs}、身體 ${report.bodyLogs}、課表完成 ${report.completedPlanDays} 天。`;
      return { tone: 'ok', text: `${found}${describeImport(result)}` };
    } catch (error) {
      return { tone: 'bad', text: `匯入舊資料失敗：${messageOf(error)}` };
    }
  }

  return { exportNow, importFile, importLegacyFile };
}

export type BackupActions = ReturnType<typeof createBackupActions>;
