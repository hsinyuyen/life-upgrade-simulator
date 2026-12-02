import { db, type AppDatabase } from './database';
import type { WorkoutDraft } from '../domain/types';

/**
 * The in-progress workout. Stored locally on every edit so closing or killing
 * the app mid-workout loses nothing. Not synced: it is a scratch document for
 * the single device being used.
 */
export function createDraftStore(database: AppDatabase, now: () => number = () => Date.now()) {
  return {
    async load(): Promise<WorkoutDraft | null> {
      return (await database.drafts.get('current')) ?? null;
    },
    async save(draft: WorkoutDraft): Promise<void> {
      await database.drafts.put({ ...draft, updatedAt: now() });
    },
    async discard(): Promise<void> {
      await database.drafts.delete('current');
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;

/** Draft store bound to the real database. */
export const draftStore = createDraftStore(db);
