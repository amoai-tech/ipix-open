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
    (root.protocol === "https:" || root.protocol === "http:") &&
    root.pathname.replace(/\/+$/, "").endsWith("/api/model-provider") &&
    !root.search &&
    !root.hash &&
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
) {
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
  async function renew(signal: AbortSignal) {
    if (!refresh) return undefined;
    const response = await base(`${prefix}/pass`, {
      method: "POST",
      headers: { authorization: `Bearer ${refresh}` },
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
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
  return async (init?: RequestInit) => {
    const signal = init?.signal
      ? AbortSignal.any([runSignal, init.signal])
      : runSignal;
    const send = (key: string) => {
      signal.throwIfAborted();
      const headers = new Headers(init?.headers);
      headers.delete("x-openbot-agent-token");
      headers.delete("cookie");
      headers.delete("proxy-authorization");
      headers.set("authorization", `Bearer ${key}`);
      return base(`${prefix}/v1/chat/completions`, {
        ...init,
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
      init?.body instanceof ReadableStream
    )
      return response;
    signal.throwIfAborted();
    if (generation === sentGeneration) {
      renewing ??= renew(signal)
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
      if (!(await renewing)) {
        signal.throwIfAborted();
        return response;
      }
    }
    await response.body?.cancel();
    return send(token);
  };
}
