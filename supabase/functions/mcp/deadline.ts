/**
 * Answers 503 when a dependency hangs. A stopped Auth service otherwise holds a request until the
 * gateway gives up, about a minute later.
 */
export function withDeadline(
  handle: (request: Request) => Response | Promise<Response>,
  ms: number,
): (request: Request) => Promise<Response> {
  return async (request) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Response>((resolve) => {
      timer = setTimeout(
        () => resolve(new Response("Service unavailable", { status: 503 })),
        ms,
      );
    });
    try {
      return await Promise.race([handle(request), late]);
    } finally {
      clearTimeout(timer);
    }
  };
}
