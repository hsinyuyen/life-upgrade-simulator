import type { Table } from 'dexie';
import type { AppDatabase } from './database';
import { SYNC_TABLES, type SyncMeta, type SyncTable } from '../domain/types';

export const BACKUP_VERSION = 2;

export interface BackupFile {
  version: typeof BACKUP_VERSION;
  exportedAt: number;
  tables: Record<SyncTable, SyncMeta[]>;
}

export interface ImportResult {
  added: number;
  updated: number;
  skipped: number;
}

type AnyTable = Table<SyncMeta, string>;
const tableOf = (database: AppDatabase, name: SyncTable): AnyTable => database[name] as unknown as AnyTable;

export async function exportBackup(database: AppDatabase, now = Date.now()): Promise<BackupFile> {
  const tables = {} as Record<SyncTable, SyncMeta[]>;
  for (const name of SYNC_TABLES) {
    tables[name] = await tableOf(database, name).toArray();
  }
  return { version: BACKUP_VERSION, exportedAt: now, tables };
}

const isRow = (value: unknown): value is SyncMeta =>
  typeof value === 'object' && value !== null
  && typeof (value as SyncMeta).id === 'string' && (value as SyncMeta).id.length > 0
  && typeof (value as SyncMeta).updatedAt === 'number';

/** Parse + validate a backup. Throws an Error with a human-readable reason. */
export function parseBackup(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`不是有效的 JSON 檔：${error instanceof Error ? error.message : String(error)}`);
  }
  const file = raw as Partial<BackupFile> | null;
  if (!file || file.version !== BACKUP_VERSION || typeof file.tables !== 'object' || file.tables === null) {
    throw new Error(`不是這個 App 的備份檔（需要 version ${BACKUP_VERSION}）`);
  }
  const tables = {} as Record<SyncTable, SyncMeta[]>;
  for (const name of SYNC_TABLES) {
    const rows = (file.tables as Record<string, unknown>)[name] ?? [];
    if (!Array.isArray(rows)) throw new Error(`備份檔的 ${name} 格式錯誤`);
    const bad = rows.findIndex(row => !isRow(row));
    if (bad >= 0) throw new Error(`備份檔的 ${name} 第 ${bad + 1} 筆缺少 id 或 updatedAt`);
    tables[name] = rows as SyncMeta[];
  }
  return { version: BACKUP_VERSION, exportedAt: Number(file.exportedAt) || 0, tables };
}

/**
 * Merge a backup into the database, last-write-wins per record. Never deletes
 * anything. Applied rows are marked dirty so they also reach the cloud.
 */
export async function importBackup(database: AppDatabase, backup: BackupFile): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, skipped: 0 };
  for (const name of SYNC_TABLES) {
    const table = tableOf(database, name);
    await database.transaction('rw', table, async () => {
      for (const row of backup.tables[name]) {
        const local = await table.get(row.id);
        if (local && local.updatedAt >= row.updatedAt) {
          result.skipped++;
          continue;
        }
        await table.put({ ...row, dirty: 1 });
        if (local) result.updated++;
        else result.added++;
      }
    });
  }
  return result;
}
