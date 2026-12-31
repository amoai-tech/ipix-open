/**
 * Two opt-in settings for the model calls a Bot makes on a compatible Chat Completions endpoint,
 * both unset by default, so a deployment that sets neither sends exactly what it sent before.
 *
 * `BOT_THINKING=off` adds `chat_template_kwargs: { enable_thinking: false }` to each call. FOUND 23 DEC
 * 2026 on staging, on NVIDIA's hosted Nemotron 3.5 Super (3 direct runs each, one 200-word
 * campaign prompt): thinking left alone, the first visible word came after 16 to 19 s (850 to 1,344
 * reasoning tokens first); with it off, after 0.3 to 6 s (no reasoning tokens, one slow run that was
 * the endpoint's queue, not thinking). NVIDIA documents the setting in the model's API reference
 * (docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-super-120b-a12b-infer). `low_effort` was not
 * reliable (487 to 985 reasoning tokens, one run of 36 s), so it is not offered. Turn thinking off
 * only where the answer does not need it, and only on an endpoint that accepts the field (NVIDIA's,
 * vLLM): one that does not may refuse the call. A call that already names `chat_template_kwargs`
 * keeps what it named.
 *
 * `BOT_MODEL_TIMEOUT_MS` ends a model call that has not finished by then, answer stream included, so a
 * stalled endpoint is an error a person sees rather than a run that waits for as long as the endpoint
 * does. Set it above your slowest honest answer: a long answer cut off at the limit is an error too.
 * No retry sits beneath OpenBot's (index.ts), so a timed-out call is not asked again here.
 */

export type RequestOptions = {
  thinking: "default" | "off";
  timeoutMs?: number;
};

type Env = Record<string, string | undefined>;

/** The options an environment asks for. A value this does not know is refused, not guessed at. */
export function requestOptionsFromEnv(env: Env = process.env): RequestOptions {
  const thinking = (env.BOT_THINKING ?? "").trim().toLowerCase();
  if (thinking !== "" && thinking !== "default" && thinking !== "off") {
    throw new Error(
      `BOT_THINKING=${env.BOT_THINKING} is not one this Bot knows. Use off, or leave it unset.`,
    );
  }
  const raw = (env.BOT_MODEL_TIMEOUT_MS ?? "").trim();
  if (raw === "") return { thinking: thinking === "off" ? "off" : "default" };
  const timeoutMs = Number(raw);
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new Error(
      `BOT_MODEL_TIMEOUT_MS=${raw} must be a whole number of milliseconds from 1 to 2147483647.`,
    );
  }
  return { thinking: thinking === "off" ? "off" : "default", timeoutMs };
}

/** The call's JSON body with thinking turned off, or the body as it came when that does not apply. */
function withThinkingOff(body: unknown): unknown {
  if (typeof body !== "string") return body;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return body;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    return body;
  const call = parsed as Record<string, unknown>;
  if (!Array.isArray(call.messages)) return body;
  const named = call.chat_template_kwargs;
  if (
    named !== undefined &&
    (typeof named !== "object" || named === null || Array.isArray(named))
  ) {
    return body;
  }
  return JSON.stringify({
    ...call,
    chat_template_kwargs: {
      enable_thinking: false,
      ...(named as object | undefined),
    },
  });
}

/** `inner` (the global fetch by default) with the options applied to each call. */
export function withRequestOptions(
  options: RequestOptions,
  inner?: typeof fetch,
): typeof fetch {
  if (options.thinking === "default" && options.timeoutMs === undefined) {
    return inner ?? globalThis.fetch;
  }
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const next: RequestInit = { ...init };
    if (options.thinking === "off")
      next.body = withThinkingOff(init?.body) as BodyInit | undefined;
    if (options.timeoutMs !== undefined) {
      const limit = AbortSignal.timeout(options.timeoutMs);
      const caller =
        init?.signal === undefined
          ? input instanceof Request
            ? input.signal
            : undefined
          : init.signal;
      next.signal = caller ? AbortSignal.any([caller, limit]) : limit;
    }
    const send = inner ?? globalThis.fetch;
    const signal = next.signal;
    if (!signal || options.timeoutMs === undefined) return send(input, next);
    // The gateway may await shared pass renewal independently of this signal.
    // Bound this caller's wait without cancelling renewal for other callers.
    signal.throwIfAborted();
    let abort: (() => void) | undefined;
    try {
      return await Promise.race([
        send(input, next),
        new Promise<never>((_, reject) => {
          abort = () => {
            const reason: unknown = signal.reason;
            reject(
              reason instanceof Error ? reason : new Error(String(reason)),
            );
          };
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) abort();
        }),
      ]);
    } finally {
      if (abort) signal.removeEventListener("abort", abort);
    }
  }) as typeof fetch;
}
