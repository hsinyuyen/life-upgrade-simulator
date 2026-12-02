export interface ServiceWorkerLike {
  getRegistrations: () => Promise<readonly { unregister: () => Promise<boolean> }[]>;
}

export interface CacheStorageLike {
  keys: () => Promise<string[]>;
  delete: (key: string) => Promise<boolean>;
}

/**
 * The legacy app registered a service worker that may still be serving stale
 * files. Remove it (and its caches) so the new app is what actually loads.
 * Returns how many registrations were removed. Never throws.
 */
export async function removeLegacyServiceWorkers(
  serviceWorker: ServiceWorkerLike | undefined,
  caches: CacheStorageLike | undefined,
): Promise<number> {
  let removed = 0;
  try {
    for (const registration of (await serviceWorker?.getRegistrations()) ?? []) {
      if (await registration.unregister()) removed++;
    }
    for (const key of (await caches?.keys()) ?? []) {
      await caches?.delete(key);
    }
  } catch (error) {
    console.warn('legacy service worker cleanup failed', error);
  }
  return removed;
}

export interface StartAppDeps {
  container: HTMLElement | null;
  root: Parameters<typeof applyPlatformInsets>[0];
  isNative: boolean;
  serviceWorker: ServiceWorkerLike | undefined;
  caches: CacheStorageLike | undefined;
  requestPersistence: () => Promise<boolean>;
  startSync: () => void;
  render: (container: HTMLElement) => void;
}

/**
 * Start-up sequence. Order matters: the UI renders even if any housekeeping
 * step fails, because the local database works without any of them.
 */
export function startApp(deps: StartAppDeps): void {
  if (!deps.container) throw new Error('Missing #root element in index.html');
  applyPlatformInsets(deps.root, deps.isNative);
  void removeLegacyServiceWorkers(deps.serviceWorker, deps.caches);
  deps.requestPersistence().catch(error => console.warn('persistence request failed', error));
  try {
    deps.startSync();
  } catch (error) {
    console.error('cloud sync failed to start; continuing local-only', error);
  }
  deps.render(deps.container);
}

/** Last-resort screen when start-up itself fails: say what happened instead of showing a blank page. */
export function renderFatalError(target: HTMLElement, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error);
  target.textContent = '';
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'padding:24px;font-family:system-ui,sans-serif;color:#ececf1';
  const title = document.createElement('p');
  title.textContent = 'App 啟動失敗';
  title.style.cssText = 'font-size:18px;font-weight:600';
  const body = document.createElement('p');
  body.textContent = `${detail}（你的紀錄仍保存在手機裡，沒有被刪除。請關閉後重開 App。）`;
  box.append(title, body);
  target.append(box);
}

/** Extra top padding (px) for Android edge-to-edge status bars when running as the native app. */
export const NATIVE_TOP_INSET_PX = 40;

export function applyPlatformInsets(root: { style: { setProperty: (name: string, value: string) => void } }, isNative: boolean): void {
  root.style.setProperty('--safe-top-extra', isNative ? `${NATIVE_TOP_INSET_PX}px` : '0px');
}
