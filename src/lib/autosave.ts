/**
 * Debounced auto-save with a ceiling. Every change calls schedule(); the save runs `delay` ms after the LAST change,
 * but never later than `maxWait` ms after the FIRST unsaved change, so a person typing non-stop is still saved regularly.
 * That ceiling is the most that closing the app can lose.
 */
export interface Autosaver {
  schedule(): void;
  /** Save now if anything is waiting; resolves when it is on disk. Rejects if the save fails. */
  flush(): Promise<void>;
  cancel(): void;
  pending(): boolean;
}

export function createAutosaver(
  save: () => Promise<void>,
  opts: { delay?: number; maxWait?: number; onError?: (e: unknown) => void } = {},
): Autosaver {
  const delay = opts.delay ?? 1200, maxWait = opts.maxWait ?? 4000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let firstAt = 0, waiting = false;
  let tail: Promise<void> = Promise.resolve();

  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const run = (): Promise<void> => {
    clear(); waiting = false;
    const p = tail.then(save);
    tail = p.catch(() => undefined); // one failed save must not block the next one
    return p;
  };
  const arm = (ms: number) => {
    clear();
    timer = setTimeout(() => { run().catch((e) => { opts.onError?.(e); schedule(); /* try again, the data is still on screen */ }); }, ms);
  };
  function schedule() {
    const now = Date.now();
    if (!waiting) { waiting = true; firstAt = now; }
    arm(Math.max(0, Math.min(delay, firstAt + maxWait - now)));
  }
  return {
    schedule,
    flush: () => (waiting ? run() : tail),
    cancel: () => { clear(); waiting = false; },
    pending: () => waiting,
  };
}
