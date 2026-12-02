/**
 * Debounced write-behind for an editable document (e.g. the workout draft).
 *
 * - `schedule(value)` remembers the latest value and writes it after `delayMs`.
 * - `flush()` writes immediately (used when the page is hidden / unmounted).
 * - `cancel()` drops anything pending (used after the document was committed,
 *   so a late timer can never resurrect a finished draft).
 * - Saves never overlap; a failure is reported and the value stays pending so
 *   the next flush retries it.
 */
export interface DebouncedSaverDeps<T> {
  save: (value: T) => Promise<void>;
  onError: (error: unknown) => void;
  delayMs: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export function createDebouncedSaver<T>(deps: DebouncedSaverDeps<T>) {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? (handle => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let pending: { value: T } | null = null;
  let handle: unknown = null;
  let inFlight: Promise<void> = Promise.resolve();

  function stopTimer(): void {
    if (handle !== null) {
      clearTimer(handle);
      handle = null;
    }
  }

  function flush(): Promise<void> {
    stopTimer();
    inFlight = inFlight.then(async () => {
      if (!pending) return;
      const { value } = pending;
      try {
        await deps.save(value);
        // Only clear if nothing newer arrived while saving.
        if (pending?.value === value) pending = null;
      } catch (error) {
        deps.onError(error);
      }
    });
    return inFlight;
  }

  function schedule(value: T): void {
    pending = { value };
    stopTimer();
    handle = setTimer(() => {
      handle = null;
      void flush();
    }, deps.delayMs);
  }

  function cancel(): void {
    stopTimer();
    pending = null;
  }

  return { schedule, flush, cancel, hasPending: () => pending !== null };
}
