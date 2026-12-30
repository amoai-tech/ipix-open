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
) {
  if (signal.aborted) return "QA deadline exceeded";
  if (exceeded) return "QA request budget exceeded";
  return error instanceof Error ? error.message : "";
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
