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

export async function renderBrandForm(
  root: HTMLElement,
  getToken: () => string | null,
  getActor: (token: string) => Promise<string | undefined>,
  origins: string[],
) {
  const back = registrationReturn(
    new URLSearchParams(location.search).get("return"),
    origins,
  );
  const next = back
    ? `${BRAND_FORM_PATH}?${new URLSearchParams({ return: back })}`
    : BRAND_FORM_PATH;
  const login = `/oauth/login?${new URLSearchParams({ next })}`;
  const token = getToken();
  root.replaceChildren(element("h1", "Register your brand"));
  const actor = token
    ? await getActor(token).catch(() => undefined)
    : undefined;
  if (!token || !actor) {
    const link = element("a", "Sign in to register your brand");
    link.href = login;
    root.append(link);
    return;
  }
  const key = `${DRAFT_KEY}:${actor}`;
  let draft: { id: string; name: string; website: string } | null = null;
  try {
    draft = JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    /* Invalid local draft is ignored. */
  }
  const form = element("form");
  const name = element("input");
  name.id = "brand-name";
  name.required = true;
  name.value = draft?.name ?? "";
  name.maxLength = 200;
  const nameLabel = element("label", "Brand name");
  nameLabel.htmlFor = name.id;
  const website = element("input");
  website.id = "brand-website";
  website.type = "url";
  website.required = true;
  website.value = draft?.website ?? "";
  website.maxLength = 2048;
  const websiteLabel = element("label", "Brand website");
  websiteLabel.htmlFor = website.id;
  const status = element("p");
  status.setAttribute("role", "status");
  const submit = element("button", "Register brand");
  submit.type = "submit";
  form.append(nameLabel, name, websiteLabel, website, submit, status);
  root.append(form);
  let busy = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    try {
      const fields = { name: name.value.trim(), website: website.value.trim() };
      const previous = JSON.parse(sessionStorage.getItem(key) ?? "null");
      const id =
        previous?.name === fields.name && previous?.website === fields.website
          ? previous.id
          : crypto.randomUUID();
      sessionStorage.setItem(key, JSON.stringify({ id, ...fields }));
      const response = await fetch("/oauth/brand-intake", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, ...fields }),
        redirect: "error",
      });
      if (response.status === 401) {
        const link = element("a", "Sign in again");
        link.href = login;
        status.replaceChildren(link);
        return;
      }
      if (!response.ok) throw new Error("Registration refused");
      const result = await response.json();
      if (result.id !== id) throw new Error("Unexpected registration result");
      status.textContent = "Brand registered. Return to iPix to continue.";
      if (back) {
        const link = element("a", "Continue to iPix");
        link.href = back;
        root.append(link);
      }
      name.disabled = true;
      website.disabled = true;
      return;
    } catch {
      status.textContent =
        "Unable to confirm registration. Check your details and retry.";
    } finally {
      busy = false;
      submit.disabled = name.disabled;
    }
  });
}
