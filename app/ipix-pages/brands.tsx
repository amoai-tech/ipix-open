// iPix Brands, published in OpenBot as a "page" artifact: { files: { "main.tsx": this file },
// entry: "main.tsx", packages: react and react-dom 19.2.0 }. It reads the viewer's brands through their
// own "iPix brands" connection and writes nothing.
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

type Brand = {
  name: string;
  brand_url: string | null;
  instagram_handle: string | null;
  intake_status: string;
  approved_profile_at: string | null;
  approved_profile_version: number | null;
};
type Apps = {
  list(): Promise<{ action: string }[]>;
  call(action: string): Promise<{ refused: boolean; result: string }>;
};
type State =
  | { status: "loading" }
  | { status: "problem"; message: string }
  | { status: "ready"; brands: Brand[]; note?: string; at: Date };

// The app's ID, the same one config/ipix/skills.yaml names. No other app can have it.
const BRANDS_ACTION = "ipix-brands/show_brand_profile";
const NO_APPS =
  "This page needs your iPix brands app. Open it while signed in to OpenBot, allow it to use your apps, and pick a Bot that has iPix brands.";

async function readBrands(): Promise<State> {
  const problem = (message: string): State => ({ status: "problem", message });
  const openbot = (
    window as { openbot?: { use(name: "apps"): Promise<Apps | null> } }
  ).openbot;
  const apps = await openbot?.use("apps");
  if (!apps) return problem(NO_APPS);
  if (!(await apps.list()).some((a) => a.action === BRANDS_ACTION)) {
    return problem(NO_APPS);
  }
  const { refused, result } = await apps.call(BRANDS_ACTION);
  if (refused) return problem(result);
  try {
    const data = JSON.parse(result);
    if (Array.isArray(data.brands)) {
      return {
        status: "ready",
        brands: data.brands,
        note: data.note,
        at: new Date(),
      };
    }
  } catch {
    // Not JSON: the tool answered with a sentence saying why, shown below.
  }
  return problem(result);
}

// The database's brand_intake_status values, in words. One the page does not know shows as it is.
const STATUS: Record<string, string> = {
  brand_created: "Created",
  crawl_running: "Reading website",
  crawl_complete: "Website read",
  analysis_running: "Analyzing",
  scores_complete: "Scored",
  draft_ready: "Draft to review",
  ready: "Ready",
  failed: "Failed",
};
const statusOf = (brand: Brand) =>
  STATUS[brand.intake_status] ?? brand.intake_status;

function Website({ url }: { url: string | null }) {
  // Only web addresses become links: a javascript: address must stay text.
  return /^https?:\/\//i.test(url ?? "") ? (
    <a href={url as string} target="_blank" rel="noreferrer">
      {url}
    </a>
  ) : (
    url
  );
}

const style = `
  body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: var(--foreground, #111); background: var(--background, #fff); }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  input, select, button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 10px; }
  .table { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; text-align: left; }
  th, td { padding: 8px; border-bottom: 1px solid var(--border, #ddd); }
  dt { opacity: 0.7; margin-top: 12px; }
  dd { margin: 0; overflow-wrap: anywhere; }
  .muted { opacity: 0.7; }
  @media (max-width: 520px) { th:nth-child(2), td:nth-child(2), th:nth-child(3), td:nth-child(3) { display: none; } }
`;

function Brands() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  // The tool sends no ID and names can repeat, so a brand is its place in the list just read.
  const [open, setOpen] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    setOpen(null);
    setLast(null);
    readBrands()
      .then(setState)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setState({ status: "problem", message });
      });
  }, []);
  useEffect(load, [load]);

  const brands = state.status === "ready" ? state.brands : [];
  const shown = brands.filter(
    (brand) =>
      brand.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (status === "all" || brand.intake_status === status),
  );
  const selected = open === null ? undefined : brands[open];

  return (
    <main>
      <style>{style}</style>
      <h1>Brands</h1>
      {state.status === "loading" && <p role="status">Loading your brands…</p>}
      {state.status === "problem" && (
        <div role="alert">
          <p>{state.message}</p>
          <button type="button" onClick={load}>
            Try again
          </button>
        </div>
      )}
      {state.status === "ready" && (
        <>
          <p className="muted">
            Updated {state.at.toLocaleString()}{" "}
            <button type="button" onClick={load}>
              Refresh
            </button>
          </p>
          {state.note && <p className="muted">{state.note}</p>}
          {selected ? (
            <section aria-label={selected.name}>
              <button
                type="button"
                // biome-ignore lint/a11y/noAutofocus: keeps the keyboard user's place when the list is replaced.
                autoFocus
                onClick={() => {
                  setOpen(null);
                }}
              >
                Back to all brands
              </button>
              <h2>{selected.name}</h2>
              <dl>
                <dt>Status</dt>
                <dd>{statusOf(selected)}</dd>
                <dt>Website</dt>
                <dd>
                  {selected.brand_url ? (
                    <Website url={selected.brand_url} />
                  ) : (
                    "Not set"
                  )}
                </dd>
                <dt>Instagram</dt>
                <dd>{selected.instagram_handle || "Not set"}</dd>
                <dt>Approved profile</dt>
                <dd>
                  {selected.approved_profile_at
                    ? `Version ${selected.approved_profile_version ?? "unknown"}, approved ${new Date(selected.approved_profile_at).toLocaleDateString()}`
                    : "None yet"}
                </dd>
              </dl>
            </section>
          ) : (
            <>
              <div className="filters">
                <input
                  type="search"
                  aria-label="Search brands"
                  placeholder="Search brands"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                  }}
                />
                <select
                  aria-label="Status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                  }}
                >
                  <option value="all">All statuses</option>
                  {Object.entries(STATUS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {(search || status !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatus("all");
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      <th>Brand</th>
                      <th>Website</th>
                      <th>Instagram</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((brand) => {
                      const place = brands.indexOf(brand);
                      return (
                        <tr key={place}>
                          <td>
                            <button
                              type="button"
                              // biome-ignore lint/a11y/noAutofocus: returns focus to the brand just looked at.
                              autoFocus={place === last}
                              onClick={() => {
                                setOpen(place);
                                setLast(place);
                              }}
                            >
                              {brand.name}
                            </button>
                          </td>
                          <td>
                            <Website url={brand.brand_url} />
                          </td>
                          <td>{brand.instagram_handle}</td>
                          <td>{statusOf(brand)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {brands.length > 0 && shown.length === 0 && (
                <p>No brands match.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

createRoot(
  document.getElementById("root") ??
    document.body.appendChild(document.createElement("div")),
).render(<Brands />);
