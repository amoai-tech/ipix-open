// iPix Overview, published in OpenBot as a "page" artifact: { files: { "main.tsx": this file },
// entry: "main.tsx", packages: react and react-dom 19.2.0 }. It reads the viewer's brands through their
// own "iPix brands" connection and writes nothing.
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

type Brand = {
  name: string;
  brand_url: string | null;
  instagram_handle: string | null;
  approved_profile_at: string | null;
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

const style = `
  body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: var(--foreground, #111); background: var(--background, #fff); }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 16px 0; }
  .card { border: 1px solid var(--border, #ddd); border-radius: 12px; padding: 16px; }
  .card strong { display: block; font-size: 28px; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  input, select, button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 6px 10px; }
  .table { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; text-align: left; }
  th, td { padding: 8px; border-bottom: 1px solid var(--border, #ddd); }
  .muted { opacity: 0.7; }
  @media (max-width: 520px) { th:nth-child(2), td:nth-child(2), th:nth-child(3), td:nth-child(3) { display: none; } }
`;

function Overview() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState("all");

  const load = useCallback(() => {
    setState({ status: "loading" });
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
      (profile === "all" ||
        (profile === "approved") === Boolean(brand.approved_profile_at)),
  );

  return (
    <main>
      <style>{style}</style>
      <h1>Overview</h1>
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
          <div className="cards">
            <div className="card">
              Brands loaded<strong>{brands.length}</strong>
            </div>
            <div className="card">
              Approved profiles
              <strong>
                {brands.filter((brand) => brand.approved_profile_at).length}
              </strong>
            </div>
            <div className="card">
              Upcoming shoots<strong>—</strong>Not available yet
            </div>
            <div className="card">
              Campaigns<strong>—</strong>Not available yet
            </div>
          </div>
          <h2>My brands</h2>
          {state.note && <p className="muted">{state.note}</p>}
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
              aria-label="Profile"
              value={profile}
              onChange={(event) => {
                setProfile(event.target.value);
              }}
            >
              <option value="all">All profiles</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          <div className="table">
            <table>
              <thead>
                <tr>
                  <th>Brand</th>
                  <th>Website</th>
                  <th>Instagram</th>
                  <th>Profile</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((brand) => (
                  // Names can repeat and the tool sends no ID, so key on the place in the full list.
                  <tr key={brands.indexOf(brand)}>
                    <td>{brand.name}</td>
                    <td>
                      {/^https?:\/\//i.test(brand.brand_url ?? "") ? (
                        <a href={brand.brand_url as string}>
                          {brand.brand_url}
                        </a>
                      ) : (
                        brand.brand_url
                      )}
                    </td>
                    <td>{brand.instagram_handle}</td>
                    <td>
                      {brand.approved_profile_at ? "Approved" : "Pending"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {brands.length > 0 && shown.length === 0 && <p>No brands match.</p>}
        </>
      )}
    </main>
  );
}

createRoot(
  document.getElementById("root") ??
    document.body.appendChild(document.createElement("div")),
).render(<Overview />);
