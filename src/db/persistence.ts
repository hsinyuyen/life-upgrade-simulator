/**
 * Ask the browser/WebView not to evict our storage when the device is low on
 * space. Returns whether persistence is granted. Never throws: browsers
 * without the API simply report false.
 */
export interface StorageManagerLike {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
}

export async function requestPersistentStorage(
  manager: StorageManagerLike | undefined = typeof navigator === 'undefined' ? undefined : navigator.storage,
): Promise<boolean> {
  if (!manager?.persist || !manager.persisted) return false;
  try {
    if (await manager.persisted()) return true;
    return await manager.persist();
  } catch (error) {
    console.warn('persistent storage request failed', error);
    return false;
  }
}
