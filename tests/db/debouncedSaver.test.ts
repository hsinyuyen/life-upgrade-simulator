import { describe, expect, it, vi } from 'vitest';
import { createDebouncedSaver } from '../../src/db/debouncedSaver';

function setup(save: (value: string) => Promise<void> = async () => {}) {
  const timers = new Map<number, () => void>();
  let nextId = 1;
  const onError = vi.fn();
  const saveSpy = vi.fn(save);
  const saver = createDebouncedSaver<string>({
    save: saveSpy,
    onError,
    delayMs: 250,
    setTimer: fn => { const id = nextId++; timers.set(id, fn); return id; },
    clearTimer: handle => { timers.delete(handle as number); },
  });
  const fireTimers = async () => {
    const due = [...timers.values()];
    timers.clear();
    due.forEach(fn => fn());
    await saver.flush();
  };
  return { saver, saveSpy, onError, timers, fireTimers };
}

describe('createDebouncedSaver', () => {
  it('writes only the latest value after the delay', async () => {
    const { saver, saveSpy, fireTimers } = setup();
    saver.schedule('a');
    saver.schedule('ab');
    saver.schedule('abc');
    await fireTimers();
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy).toHaveBeenCalledWith('abc');
    expect(saver.hasPending()).toBe(false);
  });

  it('flush writes immediately without waiting for the timer', async () => {
    const { saver, saveSpy, timers } = setup();
    saver.schedule('draft');
    await saver.flush();
    expect(saveSpy).toHaveBeenCalledWith('draft');
    expect(timers.size).toBe(0);
  });

  it('cancel drops the pending value so a committed draft is never resurrected', async () => {
    const { saver, saveSpy, fireTimers } = setup();
    saver.schedule('draft');
    saver.cancel();
    await fireTimers();
    expect(saveSpy).not.toHaveBeenCalled();
    expect(saver.hasPending()).toBe(false);
  });

  it('reports a failed save, keeps the value pending and retries on the next flush', async () => {
    const save = vi.fn<(value: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValue(undefined);
    const { saver, onError } = setup(save);
    saver.schedule('keep-me');

    await saver.flush();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }));
    expect(saver.hasPending()).toBe(true);

    await saver.flush();
    expect(save).toHaveBeenLastCalledWith('keep-me');
    expect(saver.hasPending()).toBe(false);
  });

  it('keeps a newer value that arrived while an older one was saving', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const calls: string[] = [];
    const { saver } = setup(async value => { calls.push(value); if (value === 'first') await gate; });

    saver.schedule('first');
    const firstFlush = saver.flush();
    await new Promise(resolve => setTimeout(resolve, 0)); // let the first save actually start
    saver.schedule('second');
    release();
    await firstFlush;
    await saver.flush();

    expect(calls).toEqual(['first', 'second']);
    expect(saver.hasPending()).toBe(false);
  });
});
