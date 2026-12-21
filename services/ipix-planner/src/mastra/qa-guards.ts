export function requireLiveQA(env: Record<string, string | undefined>): string {
  if (env.IPIX_LIVE_QA !== "1")
    throw new Error("Explicit live QA opt-in required");
  const key = env.NVIDIA_API_KEY;
  if (!key?.startsWith("nvapi-"))
    throw new Error("Approved NVIDIA credential required");
  return key;
}

export function cancelOnce(cancel: () => Promise<void>): () => Promise<void> {
  let pending: Promise<void> | undefined;
  return () => {
    pending ??= Promise.resolve().then(cancel);
    return pending;
  };
}

// An errored fetch body can reject cancel after its own signal aborts.
export async function cancelProviderReader(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  upstream: AbortSignal,
  stopped: AbortSignal,
): Promise<void> {
  try {
    await reader.cancel();
  } catch (error) {
    if (
      !(
        error instanceof DOMException &&
        error.name === "AbortError" &&
        upstream.aborted &&
        stopped.aborted &&
        upstream.reason === error &&
        stopped.reason === error
      )
    )
      throw error;
    // The closed promise must confirm the same local abort, not another error.
    await reader.closed.catch((closedError: unknown) => {
      if (closedError !== error) throw closedError;
    });
  }
}

// Drain upstream while downstream is held, so EOF cannot masquerade as Stop.
export function observeActiveReader(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  stopped: AbortSignal,
) {
  let completed = false;
  let cancelling = false;
  const observation = (async () => {
    try {
      while (!(await reader.read()).done) {
        if (stopped.aborted) return;
      }
      completed = !cancelling;
    } catch (error) {
      if (!stopped.aborted) throw error;
    }
  })();
  return {
    observation,
    async beginCancellation() {
      // Let an already queued EOF settle before initiating cancellation.
      await Promise.resolve();
      if (completed) throw new Error("Provider completed before Stop");
      cancelling = true;
    },
    assertActive() {
      if (completed) throw new Error("Provider completed before Stop");
    },
  };
}
