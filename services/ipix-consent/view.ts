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
  controller: Pick<OAuthConsentController, "decide" | "signOut">,
  location: { pathname: string; search: string },
) {
  // Every update rebuilds the screen, so remember which button to give focus back to.
  let last: ConsentDecision | null = null;

  // The status region stays in the page so screen readers hear it change.
  const status = element("p");
  status.setAttribute("role", "status");
  // Kept in the page; after loading it is announced but not shown.
  const showStatus = (visible: boolean) => {
    Object.assign(status.style, {
      position: visible ? "" : "absolute",
      clipPath: visible ? "" : "inset(50%)",
    });
  };
  const body = element("div");
  root.replaceChildren(status, body);

  const signOutButton = (disabled: boolean) => {
    const node = element("button", "Sign out");
    node.type = "button";
    node.disabled = disabled;
    node.addEventListener("click", () => void controller.signOut());
    body.append(node);
  };

  return (state: ConsentState) => {
    if (state.decision) last = state.decision;
    status.textContent = state.isLoading
      ? "Loading authorization request..."
      : state.details
        ? "Request ready."
        : "";
    showStatus(state.isLoading);
    body.replaceChildren();
    body.append(element("h1", "iPix sign-in"));

    if (state.isLoading || !state.details || !state.email) {
      if (state.isLoading) return;
      const alert = element(
        "p",
        state.error ??
          "Unable to load the authorization request. Start again from your OAuth client.",
      );
      alert.setAttribute("role", "alert");
      body.append(alert);
      if (state.signInAgain) {
        const link = element("a", "Sign in again");
        link.href = `/oauth/login?${new URLSearchParams({
          next: `${location.pathname}${location.search}`,
        })}`;
        body.append(link);
      }
      if (state.signedIn) signOutButton(false);
      return;
    }

    const clientName = state.details.client?.name ?? "OAuth client";
    body.append(element("h2", `Authorize ${clientName}`));
    const details = element("dl");
    details.append(
      detailRow("Client", clientName),
      detailRow("Redirects to", state.details.redirect_uri ?? ""),
      detailRow("Signed in as", state.email),
    );
    if (state.details.scope)
      details.append(detailRow("Scopes", state.details.scope));
    body.append(details);
    body.append(
      element(
        "p",
        "Allow access only if you recognize this application. It will see your name and email address.",
      ),
    );

    if (state.error) {
      const alert = element("p", state.error);
      alert.setAttribute("role", "alert");
      body.append(alert);
    }

    const button = (action: ConsentDecision, label: string, busy: string) => {
      const node = element("button", state.decision === action ? busy : label);
      node.type = "button";
      node.disabled = state.decision !== null;
      node.addEventListener("click", () => void controller.decide(action));
      body.append(node);
      return node;
    };
    const buttons = {
      deny: button("deny", "Deny", "Denying..."),
      approve: button("approve", "Allow access", "Allowing..."),
    };
    buttons.approve.classList.add("primary");
    signOutButton(state.decision !== null);
    if (state.error && !state.decision && last) buttons[last].focus();
  };
}
