/**
 * Answers 503 when a dependency hangs. A stopped Auth service otherwise holds a request until the
 * gateway gives up, about a minute later. Auth calls cannot be cancelled here; they end there.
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
        resolve(
          new Response("Service unavailable", {
            status: 503,
            headers: { "Retry-After": "10" },
          }),
        );
      }, ms);
    });
    try {
      return await Promise.race([handle(request), late]);
    } finally {
      clearTimeout(timer);
    }
  };
}
