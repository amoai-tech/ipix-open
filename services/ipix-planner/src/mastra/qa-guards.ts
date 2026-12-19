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
