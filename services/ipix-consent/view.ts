import type {
  ConsentDecision,
  ConsentState,
  OAuthConsentController,
} from "./consent";

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function detailRow(labelText: string, value: string) {
  const row = element("div");
  const term = element("dt", labelText);
  const description = element("dd", value);
  row.append(term, description);
  return row;
}

export function consentView(
  root: HTMLElement,
  controller: Pick<OAuthConsentController, "decide">,
  location: { pathname: string; search: string },
) {
  // Every update rebuilds the screen, so remember which button to give focus back to.
  let last: ConsentDecision | null = null;

  return (state: ConsentState) => {
    if (state.decision) last = state.decision;
    root.replaceChildren();
    root.append(element("h1", "iPix sign-in"));

    if (state.isLoading || !state.details || !state.email) {
      if (state.isLoading) {
        const status = element("p", "Loading authorization request...");
        status.setAttribute("role", "status");
        root.append(status);
        return;
      }
      const alert = element(
        "p",
        state.error ??
          "Unable to load the authorization request. Start again from your OAuth client.",
      );
      alert.setAttribute("role", "alert");
      root.append(alert);
      if (new URLSearchParams(location.search).has("authorization_id")) {
        const link = element("a", "Sign in again");
        link.href = `/oauth/login?${new URLSearchParams({
          next: `${location.pathname}${location.search}`,
        })}`;
        root.append(link);
      }
      return;
    }

    const clientName = state.details.client?.name ?? "OAuth client";
    root.append(element("h2", `Authorize ${clientName}`));
    const details = element("dl");
    details.append(
      detailRow("Client", clientName),
      detailRow("Redirects to", state.details.redirect_uri ?? ""),
      detailRow("Signed in as", state.email),
    );
    if (state.details.scope)
      details.append(detailRow("Scopes", state.details.scope));
    root.append(details);
    root.append(
      element(
        "p",
        "Allow access only if you recognize this application. It will see your name and email address.",
      ),
    );

    if (state.error) {
      const alert = element("p", state.error);
      alert.setAttribute("role", "alert");
      root.append(alert);
    }

    const button = (action: ConsentDecision, label: string, busy: string) => {
      const node = element("button", state.decision === action ? busy : label);
      node.type = "button";
      node.disabled = state.decision !== null;
      node.addEventListener("click", () => void controller.decide(action));
      root.append(node);
      return node;
    };
    const buttons = {
      deny: button("deny", "Deny", "Denying..."),
      approve: button("approve", "Allow access", "Allowing..."),
    };
    if (state.error && !state.decision && last) buttons[last].focus();
  };
}
