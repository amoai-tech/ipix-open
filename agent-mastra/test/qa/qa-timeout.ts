export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Clock-bound on purpose: bounds the live QA run, and the tests of the deadline itself
  // (.github/real-clock-bounds.json).
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(label));
      }, ms);
    }),
  ]).finally(() => {
    clearTimeout(timer);
  });
}

export function createDeadline(ms: number, cleanup: () => void) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
    cleanup();
  }, ms);
  return {
    signal: controller.signal,
    dispose() {
      clearTimeout(timer);
    },
  };
}
