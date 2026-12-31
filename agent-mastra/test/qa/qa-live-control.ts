// QA-only controls; no production provider policy.
export function createRequestBudget(limit: number) {
  let count = 0;
  let exceeded = false;
  return {
    get count() {
      return count;
    },
    get exceeded() {
      return exceeded;
    },
    take() {
      if (count >= limit) {
        exceeded = true;
        return false;
      }
      count++;
      return true;
    },
  };
}

export function qaFailure(
  signal: AbortSignal,
  exceeded: boolean,
  error: unknown,
  coolingDown = false,
) {
  if (signal.aborted) return "QA deadline exceeded";
  if (exceeded) return "QA request budget exceeded";
  const message = error instanceof Error ? error.message : "";
  if (
    coolingDown &&
    (message === "Reader timeout" || message === "Model start timeout")
  )
    return "Provider cooldown";
  return message;
}

export function cleanupQA(actions: (() => void)[]) {
  const errors: unknown[] = [];
  for (const action of actions) {
    try {
      action();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, "QA cleanup failed");
}

// Pace QA calls without replaying requests or changing production retry policy.
export function createProviderPacer(
  now: () => number,
  sleep: (ms: number, signal: AbortSignal) => Promise<void>,
) {
  let next = 0;
  let failures = 0;
  let cooldownUntil = 0;
  return {
    get coolingDown() {
      return cooldownUntil > now();
    },
    async wait(signal: AbortSignal) {
      signal.throwIfAborted();
      while (next > now()) {
        await sleep(next - now(), signal);
        signal.throwIfAborted();
      }
      next = now() + 2000;
    },
    observe(status: number, retryAfter: string | null) {
      if (status !== 429 && status !== 503) {
        failures = 0;
        cooldownUntil = 0;
        return;
      }
      failures++;
      const seconds =
        retryAfter && /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : NaN;
      const date = retryAfter ? Date.parse(retryAfter) - now() : NaN;
      const delay = Number.isFinite(seconds) ? seconds : date;
      next = Math.max(
        next,
        now() +
          Math.max(
            5000 * 2 ** Math.min(failures - 1, 3),
            Number.isFinite(delay) ? delay : 0,
          ),
      );
      cooldownUntil = next;
    },
  };
}
