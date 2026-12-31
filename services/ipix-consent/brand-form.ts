import { element } from "./view";

export const BRAND_FORM_PATH = "/oauth/register-brand";
const DRAFT_KEY = "ipix-brand-registration";

export function registrationReturn(
  value: string | null,
  origins: string[],
): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return origins.includes(url.origin) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash
      ? url.href
      : null;
  } catch {
    return null;
  }
}

type Draft = { id: string; name: string; website: string };

function readDraft(key: string): Draft | null {
  let draft: Draft | null = null;
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      stored &&
      typeof stored.name === "string" &&
      typeof stored.website === "string" &&
      typeof stored.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        stored.id,
      )
    )
      draft = stored;
  } catch {
    /* Invalid local draft is ignored. */
  }
  return draft;
}

function createForm(draft: Draft | null) {
  const form = element("form");
  const name = element("input");
  name.id = "brand-name";
  name.name = "name";
  name.required = true;
  name.value = draft?.name ?? "";
  name.maxLength = 200;
  const nameLabel = element("label", "Brand name");
  nameLabel.htmlFor = "brand-name";
  const website = element("input");
  website.id = "brand-website";
  website.name = "website";
  website.type = "url";
  website.required = true;
  website.value = draft?.website ?? "";
  website.maxLength = 2048;
  const websiteLabel = element("label", "Brand website");
  websiteLabel.htmlFor = "brand-website";
  const status = element("p");
  status.id = "brand-registration-status";
  status.setAttribute("role", "status");
  const submit = element("button", "Register brand");
  submit.type = "submit";
  form.append(nameLabel, name, websiteLabel, website, submit, status);
  return { form, name, website, status, submit };
}

function submitRegistration(token: string, draft: Draft) {
  return fetch("/oauth/brand-intake", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(draft),
    redirect: "error",
  });
}

async function registrationRefusal(response: Response): Promise<string> {
  const refusal = await response.json().catch(() => null);
  if (refusal?.code === "ORGANIZATION_SELECTION_REQUIRED")
    return "A single eligible company is required. Contact your administrator.";
  if (refusal?.code === "FORBIDDEN_ORIGIN")
    return "Brand registration is not configured for this address. Contact your administrator.";
  return "Your account does not have permission to register this brand.";
}

function registrationLink(label: string, href: string) {
  const link = element("a", label);
  link.href = href;
  return link;
}

export async function renderBrandForm(
  root: HTMLElement,
  getToken: () => string | null,
  // eslint-disable-next-line no-unused-vars -- a parameter name in a type
  getActor: (token: string) => Promise<string | undefined>,
  origins: string[],
) {
  const back = registrationReturn(
    new URLSearchParams(location.search).get("return"),
    origins,
  );
  const next = back
    ? `${BRAND_FORM_PATH}?${new URLSearchParams({ return: back }).toString()}`
    : BRAND_FORM_PATH;
  const login = `/oauth/login?${new URLSearchParams({ next }).toString()}`;
  const currentToken = () => {
    try {
      return getToken();
    } catch {
      return null;
    }
  };
  const initialSession = currentToken();
  const heading = element("h1", "Register your brand");
  root.replaceChildren(heading);
  const actor = initialSession
    ? await getActor(initialSession).catch(() => undefined)
    : undefined;
  if (!root.contains(heading)) return;
  if (!initialSession || !actor || currentToken() !== initialSession) {
    const link = element("a", "Sign in to register your brand");
    link.href = login;
    root.append(link);
    return;
  }
  const key = `${DRAFT_KEY}:${actor}`;
  const draft = readDraft(key);
  const submittedKey = `${key}:submitted`;
  let submitted = readDraft(submittedKey) ?? draft;
  const { form, name, website, status, submit } = createForm(draft);
  root.append(form);
  let busy = false;
  const save = (sending = false) => {
    const fields = { name: name.value.trim(), website: website.value.trim() };
    const id =
      submitted &&
      submitted.name === fields.name &&
      submitted.website === fields.website
        ? submitted.id
        : crypto.randomUUID();
    const nextDraft = { id, ...fields };
    sessionStorage.setItem(key, JSON.stringify(nextDraft));
    if (sending) {
      sessionStorage.setItem(submittedKey, JSON.stringify(nextDraft));
      submitted = nextDraft;
    }
    return nextDraft;
  };
  const invalid = (field: HTMLInputElement, message: string) => {
    status.textContent = message;
    field.setAttribute("aria-invalid", "true");
    field.setAttribute("aria-describedby", status.id);
    field.disabled = false;
    field.focus();
  };
  form.addEventListener("input", (event) => {
    if (busy || submit.disabled) return;
    const field = event.target === name ? name : website;
    if (field.hasAttribute("aria-invalid")) {
      field.removeAttribute("aria-invalid");
      field.removeAttribute("aria-describedby");
      status.textContent = "";
    }
    try {
      save();
    } catch {
      status.textContent =
        "Enable browser session storage to safely register your brand.";
    }
  });
  const sessionIsCurrent = () => {
    if (!form.isConnected) return false;
    if (currentToken() === initialSession) return true;
    status.replaceChildren(registrationLink("Sign in again", login));
    return false;
  };
  const handleRefusal = async (response: Response) => {
    if (response.status === 401) {
      status.replaceChildren(registrationLink("Sign in again", login));
      return true;
    }
    if (response.status === 403) {
      status.textContent = await registrationRefusal(response);
      return true;
    }
    if (response.status === 409) {
      status.textContent =
        "Registration conflicts with an existing brand. Check existing brands in iPix.";
      return true;
    }
    if (response.status === 422) {
      invalid(website, "Enter a public website address for your brand.");
      return true;
    }
    return false;
  };
  const register = async () => {
    if (busy || submit.disabled) return;
    if (!name.value.trim() || name.value.trim().length > name.maxLength) {
      invalid(name, "Enter a brand name of up to 200 characters.");
      return;
    }
    busy = true;
    submit.disabled = true;
    name.disabled = true;
    website.disabled = true;
    let completed = false;
    try {
      if (!sessionIsCurrent()) return;
      let draft: Draft;
      try {
        draft = save(true);
      } catch {
        status.textContent =
          "Enable browser session storage to safely register your brand.";
        return;
      }
      const response = await submitRegistration(initialSession, draft);
      if (await handleRefusal(response)) return;
      if (!response.ok) throw new Error("Registration refused");
      const result = await response.json();
      if (!sessionIsCurrent()) return;
      if (result.id !== draft.id)
        throw new Error("Unexpected registration result");
      status.textContent = "Brand registered. Return to iPix to continue.";
      if (back) root.append(registrationLink("Continue to iPix", back));
      completed = true;
      return;
    } catch {
      status.textContent =
        "Unable to confirm registration. Check your details and retry.";
    } finally {
      busy = false;
      name.disabled = completed;
      website.disabled = completed;
      submit.disabled = completed;
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void register();
  });
}
