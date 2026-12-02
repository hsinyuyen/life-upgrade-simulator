import { getKv, setKv } from './repo';
import { withDefaults } from '../domain/nutrition';
import type { Settings } from '../domain/types';

export const SETTINGS_KEY = 'settings';

/** Read-modify-write of the settings row. Only the fields `change` returns are replaced. */
export async function updateSettings(change: (current: Settings) => Settings): Promise<Settings> {
  const current = withDefaults(await getKv<Partial<Settings>>(SETTINGS_KEY));
  const next = change(current);
  await setKv(SETTINGS_KEY, next);
  return next;
}
