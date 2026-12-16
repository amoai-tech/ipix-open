import {
  isOAuthEnvironmentEnabled,
  type OAuthEnvironment,
} from "./environment";

const env = process.env;
const url = env.SUPABASE_URL?.trim();
const key = env.SUPABASE_PUBLISHABLE_KEY?.trim();
const configuredOrigin = env.IPIX_OAUTH_QA_ORIGIN?.trim();
const origin = configuredOrigin ?? "http://127.0.0.1:4175";

if (!url || !key) {
  console.error(
    "SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required for the isolated iPix QA OAuth host.",
  );
  process.exit(1);
}

const environment: OAuthEnvironment = {
  dev: url === "http://127.0.0.1:56421",
  origin,
  url,
  key,
  qaOrigin: configuredOrigin,
  qaProjectRef: env.IPIX_OAUTH_QA_PROJECT_REF?.trim(),
};

if (!isOAuthEnvironmentEnabled(environment)) {
  console.error(
    "Refusing to start: iPix OAuth is disabled outside the isolated QA environment.",
  );
  process.exit(1);
}

const entry = new URL("./browser.ts", import.meta.url).pathname;
const build = await Bun.build({
  entrypoints: [entry],
  target: "browser",
  format: "esm",
});
const clientJs = build.success ? await build.outputs[0]?.text() : null;
if (!clientJs) {
  for (const log of build.logs) console.error(log.message);
  console.error("Unable to build the isolated QA OAuth browser bundle.");
  process.exit(1);
}

const pageConfig = {
  url,
  key,
  origin,
  allowedRedirectOrigins: [new URL(origin).origin],
};
const serializedConfig = JSON.stringify(pageConfig).replace(/</g, "\\u003c");
const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>iPix QA OAuth</title>
  </head>
  <body>
    <div id="root"></div>
    <script>window.__IPIX_OAUTH_QA__ = ${serializedConfig};</script>
    <script type="module" src="/oauth-qa.js"></script>
  </body>
</html>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(env.PORT) || 4175,
  fetch(request) {
    const pathname = new URL(request.url).pathname;
    if (pathname === "/oauth-qa.js") {
      return new Response(clientJs, {
        headers: {
          "Content-Type": "text/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }
    if (pathname === "/") {
      return Response.redirect(new URL("/oauth/login", request.url), 302);
    }
    if (
      pathname === "/oauth/login" ||
      pathname === "/oauth/consent" ||
      pathname === "/oauth/test-callback"
    ) {
      return new Response(page, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(
  `Isolated iPix QA OAuth host listening on ${origin} (${server.port})`,
);
