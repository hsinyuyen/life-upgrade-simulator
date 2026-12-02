import type { Table } from 'dexie';
import type { AppDatabase } from './database';
import { SYNC_TABLES, type SyncMeta, type SyncTable } from '../domain/types';

/**
 * Mirrors the local database to a remote store, one record at a time.
 *
 * Rules that keep data from being lost:
 * - Local is the source of truth. A failed push or pull never modifies or
 *   removes local rows.
 * - A row is only marked clean after the remote confirmed it AND it was not
 *   edited again while the push was in flight (compared by updatedAt).
 * - Merge is last-write-wins per record (updatedAt), never per collection, so
 *   two devices adding different records both survive.
 * - One failing table/phase does not stop the others; all failures are
 *   collected and reported together as a SyncError.
 */

export interface RemoteStore {
  push(table: SyncTable, rows: SyncMeta[]): Promise<void>;
  /** Rows with updatedAt greater than `since`. */
  pull(table: SyncTable, since: number): Promise<SyncMeta[]>;
}

export interface CursorStore {
  get(table: SyncTable): number;
  set(table: SyncTable, value: number): void;
}

export interface SyncReport {
  pushed: number;
  pulled: number;
}

export interface SyncFailure {
  table: SyncTable;
  phase: 'push' | 'pull';
  cause: unknown;
}

export class SyncError extends Error {
  constructor(readonly failures: SyncFailure[], readonly partial: SyncReport) {
    super(failures.map(f => `${f.phase} ${f.table}: ${describe(f.cause)}`).join('; '));
    this.name = 'SyncError';
  }
}

function describe(cause: unknown): string {
  if (cause && typeof cause === 'object' && 'code' in cause) return String((cause as { code: unknown }).code);
  return cause instanceof Error ? cause.message : String(cause);
}

const BATCH_SIZE = 400;
/** Re-read this much history on each pull to tolerate clock skew between devices. */
const PULL_OVERLAP_MS = 5 * 60 * 1000;

type AnyTable = Table<SyncMeta, string>;

export function createSyncEngine(database: AppDatabase, remote: RemoteStore, cursors: CursorStore) {
  const tableOf = (name: SyncTable): AnyTable => database[name] as unknown as AnyTable;

  async function pullTable(name: SyncTable): Promise<number> {
    const table = tableOf(name);
    const since = cursors.get(name);
    const remoteRows = await remote.pull(name, Math.max(0, since - PULL_OVERLAP_MS));
    let applied = 0;
    let newest = since;
    for (const row of remoteRows) {
      newest = Math.max(newest, row.updatedAt);
      await database.transaction('rw', table, async () => {
        const local = await table.get(row.id);
        if (local && local.updatedAt >= row.updatedAt) return;
        await table.put({ ...row, dirty: 0 });
        applied++;
      });
    }
    cursors.set(name, newest);
    return applied;
  }

  async function pushTable(name: SyncTable): Promise<number> {
    const table = tableOf(name);
    const dirtyRows = await table.where('dirty').equals(1).toArray();
    let pushed = 0;
    for (let i = 0; i < dirtyRows.length; i += BATCH_SIZE) {
      const batch = dirtyRows.slice(i, i + BATCH_SIZE);
      await remote.push(name, batch.map(({ dirty: _dirty, ...rest }) => rest as SyncMeta));
      await database.transaction('rw', table, async () => {
        for (const sent of batch) {
          const current = await table.get(sent.id);
          if (current && current.updatedAt === sent.updatedAt) {
            await table.put({ ...current, dirty: 0 });
          }
        }
      });
      pushed += batch.length;
    }
    return pushed;
  }

  async function countPending(): Promise<number> {
    const counts = await Promise.all(SYNC_TABLES.map(name => tableOf(name).where('dirty').equals(1).count()));
    return counts.reduce((a, b) => a + b, 0);
  }

  /** Push first (so local work reaches the cloud even if pulling fails), then pull. */
  async function syncOnce(): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, pulled: 0 };
    const failures: SyncFailure[] = [];

    for (const table of SYNC_TABLES) {
      try {
        report.pushed += await pushTable(table);
      } catch (cause) {
        failures.push({ table, phase: 'push', cause });
      }
    }
    for (const table of SYNC_TABLES) {
      try {
        report.pulled += await pullTable(table);
      } catch (cause) {
        failures.push({ table, phase: 'pull', cause });
      }
    }

    if (failures.length > 0) throw new SyncError(failures, report);
    return report;
  }

  return { syncOnce, countPending };
}
