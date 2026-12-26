export const unavailable = () =>
  new Response("Service unavailable", {
    status: 503,
    headers: { "Retry-After": "10" },
  });

/** Cancels a Supabase call that hangs, Auth and database alike. Calls go to one origin only. */
export function boundedFetch(ms: number, origin: string) {
  const allowed = new URL(origin).origin;
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== allowed) throw new Error("Unexpected Supabase origin");
    // abort() raises AbortError, which supabase-js does not retry; AbortSignal.timeout would be.
    const late = new AbortController();
    const timer = setTimeout(() => {
      late.abort();
    }, ms);
    const signal = init?.signal
      ? AbortSignal.any([init.signal, late.signal])
      : late.signal;
    try {
      // The origin was checked above; redirects are refused so it cannot change.
      // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
      const response = await fetch(input, {
        ...init,
        redirect: "error",
        signal,
      });
      // Auth and PostgREST consume finite JSON bodies, not streaming responses.
      const body = response.body ? await response.arrayBuffer() : null;
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * Answers 503 when the whole request runs long. A stopped Auth service otherwise holds a request
 * until the gateway gives up, about a minute later.
 */
// eslint-disable-next-line no-unused-vars -- a parameter name in a type
type Handler = (request: Request) => Response | Promise<Response>;

export function withDeadline(handle: Handler, ms: number) {
  return async (request: Request): Promise<Response> => {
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
