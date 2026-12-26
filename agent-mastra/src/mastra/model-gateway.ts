// ADAPT OpenBot shared/model-pass.ts at e0fd8e72519c9cd28cda3f15e1651a509e409dc2.
// Connected Bots renew with the refresh bearer, not a managed engine secret.
export type NativeModelRoute = {
  // The wire may carry either supported wire; this receiver accepts only openai.
  via: string;
  url: string;
  policy: string;
  refresh?: string;
};

function normalizedGatewayRoot(value: string): string | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (!isNativeGatewayRoot(url)) return undefined;
  url.pathname = url.pathname.replace(/\/+$/, "");
  return url.href;
}

export function isNativeGatewayRoot(root: URL): boolean {
  return (
    (root.protocol === "https:" ||
      (root.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(root.hostname))) &&
    root.pathname.replace(/\/+$/, "").endsWith("/api/model-provider") &&
    !root.href.includes("?") &&
    !root.href.includes("#") &&
    !root.username &&
    !root.password
  );
}

export function nativeRouteMatches(
  route: NativeModelRoute,
  root: URL,
): boolean {
  const routeRoot =
    typeof route.url === "string"
      ? normalizedGatewayRoot(route.url)
      : undefined;
  const configuredRoot = normalizedGatewayRoot(root.href);
  return (
    route.via === "openai" &&
    routeRoot !== undefined &&
    routeRoot === configuredRoot &&
    isNativeGatewayRoot(root) &&
    route.policy === "openai-compatible" &&
    (route.refresh === undefined ||
      (typeof route.refresh === "string" &&
        route.refresh.length > 0 &&
        route.refresh.length <= 16000 &&
        !/\s/.test(route.refresh)))
  );
}

export function scopedGatewayFetch(
  root: URL,
  initial: string,
  refresh: string | undefined,
  runSignal: AbortSignal,
  base: typeof fetch = fetch,
): typeof fetch {
  if (
    !isNativeGatewayRoot(root) ||
    !initial ||
    initial.length > 16000 ||
    /\s/.test(initial)
  ) {
    throw new Error("Invalid native gateway configuration");
  }
  const prefix = root.href.replace(/\/+$/, "");
  let token = initial;
  let generation = 0;
  let renewing: Promise<string | undefined> | undefined;
  async function renew() {
    if (!refresh) return undefined;
    const response = await base(`${prefix}/pass`, {
      method: "POST",
      headers: { authorization: `Bearer ${refresh}` },
      redirect: "error",
      signal: AbortSignal.any([runSignal, AbortSignal.timeout(20000)]),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return undefined;
    }
    const body = (await response.json().catch(() => undefined)) as
      | { token?: unknown }
      | undefined;
    return typeof body?.token === "string" &&
      body.token.length > 0 &&
      body.token.length <= 16000 &&
      !/\s/.test(body.token)
      ? body.token
      : undefined;
  }
  const scoped = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const gateway = new URL(prefix);
    if (
      url.origin !== gateway.origin ||
      !url.pathname.startsWith(`${gateway.pathname}/v1/`) ||
      url.username ||
      url.password ||
      url.hash ||
      /%2f|%5c|%25/i.test(url.pathname)
    )
      throw new Error("Invalid native gateway destination");
    const replayable =
      !(input instanceof Request && input.body) &&
      !(init?.body instanceof ReadableStream);
    const requestSignal = request.signal;
    const signal = AbortSignal.any([runSignal, requestSignal]);
    const send = (key: string) => {
      signal.throwIfAborted();
      const headers = new Headers(request.headers);
      headers.delete("x-openbot-agent-token");
      headers.delete("cookie");
      if (init?.body instanceof FormData) headers.delete("content-type");
      headers.delete("proxy-authorization");
      headers.set("authorization", `Bearer ${key}`);
      return base(url, {
        ...init,
        method: request.method,
        body: replayable ? init?.body : request.body,
        headers,
        signal,
        redirect: "error",
      });
    };
    const sent = token;
    const sentGeneration = generation;
    const response = await send(sent);
    if (
      response.status !== 401 ||
      response.headers.get("x-openbot-pass") !== "expired" ||
      !refresh ||
      !replayable
    )
      return response;
    signal.throwIfAborted();
    if (generation === sentGeneration) {
      renewing ??= renew()
        .catch(() => undefined)
        .then((fresh) => {
          if (fresh) {
            token = fresh;
            generation += 1;
          }
          return fresh;
        })
        .finally(() => {
          renewing = undefined;
        });
      const pending = renewing;
      const fresh = await new Promise<string | undefined>((resolve, reject) => {
        const abort = () => {
          signal.removeEventListener("abort", abort);
          reject(
            signal.reason instanceof Error
              ? signal.reason
              : new Error("The run was cancelled", { cause: signal.reason }),
          );
        };
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) abort();
        void pending.then(resolve, reject).finally(() => {
          signal.removeEventListener("abort", abort);
        });
      }).catch(async (error: unknown) => {
        await response.body?.cancel();
        throw error;
      });
      if (!fresh) {
        signal.throwIfAborted();
        return response;
      }
    }
    await response.body?.cancel();
    return send(token);
  };
  return Object.assign(scoped, { preconnect: fetch.preconnect });
}
