import type { HostConfig } from "./config";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** The one small page that belongs to the host, not to OpenBot. */
export function loginPage(config: HostConfig): string {
  const signup = config.allowSignup
    ? `<p class="alt">Local QA only: <button type="button" data-action="sign-up">Create local QA user</button></p>`
    : "";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>iPix host sign-in (local PoC)</title>
    <style>
      body { font: 16px/1.5 system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; }
      form { display: grid; gap: 0.75rem; }
      input, button { font: inherit; min-height: 2.5rem; padding: 0.35rem 0.6rem; }
      .status { min-height: 1.5rem; }
      .alt { margin-top: 1.25rem; color: #555; }
      code { font-size: 0.9em; }
    </style>
  </head>
  <body>
    <main>
      <h1>iPix host sign-in</h1>
      <p>Dev-only local PoC host. Sign in with a local Supabase QA account once; OpenBot is embedded next.</p>
      <form id="sign-in-form">
        <label>Email <input name="email" type="email" autocomplete="username" required /></label>
        <label>Password <input name="password" type="password" autocomplete="current-password" required /></label>
        <button type="submit">Sign in</button>
      </form>
      <p class="status" id="status" role="status"></p>
      ${signup}
      <p class="alt">Local host origin: <code>${escapeHtml(config.hostOrigin)}</code></p>
    </main>
    <script>
      (() => {
        const form = document.getElementById("sign-in-form");
        const status = document.getElementById("status");
        const email = form.elements.namedItem("email");
        const password = form.elements.namedItem("password");
        async function send(path, action) {
          status.textContent = "Working…";
          const answer = await fetch(path, {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: email.value, password: password.value }),
          }).catch(() => null);
          if (answer && answer.ok) {
            window.location.assign("/");
            return;
          }
          let code = "UNAVAILABLE";
          if (answer) {
            try {
              const body = await answer.json();
              if (body && typeof body.code === "string") code = body.code;
            } catch {}
          }
          status.textContent =
            action === "sign-up"
              ? "Could not create the local QA user (" + code + ")."
              : "Could not sign in (" + code + ").";
        }
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          void send("/__host/api/sign-in", "sign-in");
        });
        const signUp = document.querySelector('[data-action="sign-up"]');
        if (signUp) {
          signUp.addEventListener("click", () => {
            void send("/__host/api/sign-up", "sign-up");
          });
        }
      })();
    </script>
  </body>
</html>`;
}

function safeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

/**
 * Inject the host bootstrap before OpenBot's app code starts.
 *
 * The host serves the OpenBot web app build at its own origin (embedded mode's document origin is
 * the host's — app/src/lib/socket-url.ts). `getAssertion` is one stable function: a new function
 * would count as a new embed configuration and would revive a signed-out app (app/src/lib/embed).
 */
export function injectEmbedBootstrap(
  appHtml: string,
  config: HostConfig,
): string {
  const apiBaseUrl = safeScriptJson(config.openbotApiOrigin);
  const bootstrap = `<script>
(() => {
  const readCookie = (name) => {
    for (const part of document.cookie.split(";")) {
      const [key, ...rest] = part.trim().split("=");
      if (key === name) return decodeURIComponent(rest.join("="));
    }
    return "";
  };
  const goToLogin = () => window.location.assign("/__host/login");
  async function getAssertion() {
    const csrf = readCookie("ipix_embed_host_csrf");
    const answer = await fetch("/__host/api/embed/assertion", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-ipix-csrf": csrf },
      body: "{}",
    }).catch(() => null);
    if (!answer || !answer.ok) {
      if (answer && answer.status === 401) goToLogin();
      throw new Error("Host sign-in is unavailable");
    }
    const body = await answer.json();
    if (!body || typeof body.assertion !== "string") {
      throw new Error("Host returned no assertion");
    }
    return body.assertion;
  }
  window.__OPENBOT_EMBED__ = {
    apiBaseUrl: ${apiBaseUrl},
    getAssertion: getAssertion,
    onSignedOut: () => {
      const csrf = readCookie("ipix_embed_host_csrf");
      void fetch("/__host/api/sign-out", {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        headers: { "content-type": "application/json", "x-ipix-csrf": csrf },
        body: "{}",
      })
        .catch(() => undefined)
        .finally(() => goToLogin());
    },
  };
})();
</script>`;
  if (appHtml.includes("</head>")) {
    return appHtml.replace("</head>", `${bootstrap}\n</head>`);
  }
  return `${bootstrap}\n${appHtml}`;
}

export function errorPage(title: string, detail: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(
    title,
  )}</title></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(
    detail,
  )}</p></body></html>`;
}
