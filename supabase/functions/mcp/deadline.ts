export const unavailable = () =>
  new Response("Service unavailable", {
    status: 503,
    headers: { "Retry-After": "10" },
  });

/** Cancels a Supabase call that hangs, Auth and database alike. */
export function boundedFetch(ms: number) {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    // abort() raises AbortError, which supabase-js does not retry; AbortSignal.timeout would be.
    const late = new AbortController();
    setTimeout(() => late.abort(), ms);
    const signal = init?.signal
      ? AbortSignal.any([init.signal, late.signal])
      : late.signal;
    return fetch(input, { ...init, signal });
  };
}

/**
 * Answers 503 when the whole request runs long. A stopped Auth service otherwise holds a request
 * until the gateway gives up, about a minute later.
 */
export function withDeadline(
  handle: (_request: Request) => Response | Promise<Response>,
  ms: number,
): (_request: Request) => Promise<Response> {
  return async (request) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Response>((resolve) => {
      timer = setTimeout(() => {
        console.warn(`MCP request passed ${ms} ms; answering 503`);
        resolve(unavailable());
      }, ms);
    });
    try {
      return await Promise.race([handle(request), late]);
    } finally {
      clearTimeout(timer);
    }
  };
}
