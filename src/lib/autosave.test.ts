import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosaver } from './autosave';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
afterEach(() => vi.useRealTimers());

describe('autosaver', () => {
  it('saves once, 1200 ms after the last change', async () => {
    const saves: number[] = [];
    const a = createAutosaver(async () => { saves.push(Date.now()); });
    a.schedule();
    await vi.advanceTimersByTimeAsync(1199);
    expect(saves).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(saves).toEqual([1200]);
    expect(a.pending()).toBe(false);
  });

  it('each new change pushes the save back (debounce)', async () => {
    const saves: number[] = [];
    const a = createAutosaver(async () => { saves.push(Date.now()); });
    a.schedule(); await vi.advanceTimersByTimeAsync(1000);
    a.schedule(); await vi.advanceTimersByTimeAsync(1000);
    expect(saves).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(saves).toEqual([2200]);
  });

  it('(GUARD) closing the app mid-form loses at most the last interval, even while typing non-stop', async () => {
    const MAX = 4000;
    const saves: number[] = [];
    const a = createAutosaver(async () => { saves.push(Date.now()); }, { delay: 1200, maxWait: MAX });
    let worstLoss = 0;
    // someone types something every 500 ms for 30 seconds
    for (let t = 0; t <= 30_000; t += 500) {
      vi.setSystemTime(t); a.schedule();
      await vi.advanceTimersByTimeAsync(0);
      const lastSave = saves.length ? saves[saves.length - 1] : 0;
      worstLoss = Math.max(worstLoss, t - lastSave); // the app is closed right now: this much typing is lost
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(saves.length).toBeGreaterThanOrEqual(7);
    expect(saves.slice(0, 3)).toEqual([4000, 8000, 12_000]); // a save at least every 4 s although the pauses are only 0.5 s
    expect(worstLoss).toBeLessThanOrEqual(MAX);
  });

  it('flush saves immediately and waits for it; with nothing waiting it does nothing', async () => {
    const save = vi.fn(async () => undefined);
    const a = createAutosaver(save);
    await a.flush(); expect(save).not.toHaveBeenCalled();
    a.schedule(); await a.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1); // the timer was cancelled by the flush
  });

  it('never runs two saves at the same time', async () => {
    let running = 0, maxRunning = 0;
    const a = createAutosaver(async () => { running++; maxRunning = Math.max(maxRunning, running); await new Promise((r) => setTimeout(r, 3000)); running--; }, { delay: 100 });
    a.schedule(); await vi.advanceTimersByTimeAsync(150);
    a.schedule(); const f = a.flush();
    await vi.advanceTimersByTimeAsync(7000); await f;
    expect(maxRunning).toBe(1);
  });

  it('a failed save is reported and tried again, so nothing typed is dropped', async () => {
    let n = 0; const errors: unknown[] = [];
    const a = createAutosaver(async () => { n++; if (n === 1) throw new Error('disk full'); }, { delay: 1000, onError: (e) => errors.push(e) });
    a.schedule();
    await vi.advanceTimersByTimeAsync(1000);
    expect(errors).toHaveLength(1); expect(n).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(n).toBe(2);
  });
});
