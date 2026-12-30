import { expect, setDefaultTimeout, test } from "bun:test";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

setDefaultTimeout(30_000);

test("the app build consumes the selected tenant theme and clears it when disabled", async () => {
  const root = await mkdtemp(join(tmpdir(), "openbot-brand-"));
  try {
    await cp(import.meta.dir, join(root, "scripts"), { recursive: true });
    await symlink(
      resolve(import.meta.dir, "../node_modules"),
      join(root, "node_modules"),
    );
    await symlink(resolve(import.meta.dir, "../tokens"), join(root, "tokens"));
    const tenant = join(root, "tenant");
    await mkdir(tenant);
    const brand = "tenant:\n  id: loadsmart\n  product_name: Loadsmart AI\n";
    const css =
      ":root { --primary: #123456; }\n.dark { --primary: #abcdef; }\n";
    await writeFile(
      join(tenant, "brand.yaml"),
      `${brand}skin:\n  stylesheet: colors.css\n`,
    );
    await writeFile(join(tenant, "colors.css"), css);
    const run = async () => {
      const result = Bun.spawn(
        [process.execPath, join(root, "scripts/generate-app-config.ts")],
        {
          env: { ...process.env, TENANT_PACKAGE_DIR: tenant },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const error = await new Response(result.stderr).text();
      return { code: await result.exited, error };
    };
    expect(await run()).toEqual({ code: 0, error: "" });
    const output = join(root, "app/src/lib/generated/tenant-theme.css");
    expect(await readFile(output, "utf8")).toContain(css);
    await writeFile(
      join(tenant, "colors.css"),
      ":root { --primary: #654321; }",
    );
    expect((await run()).code).toBe(0);
    expect(await readFile(output, "utf8")).toContain("#654321");
    await writeFile(
      join(tenant, "colors.css"),
      ":root { --primary: url(https://example.com); }",
    );
    expect((await run()).code).not.toBe(0);
    await rm(join(tenant, "colors.css"));
    expect((await run()).code).not.toBe(0);
    await writeFile(join(tenant, "brand.yaml"), brand);
    expect((await run()).code).toBe(0);
    expect(await readFile(output, "utf8")).not.toContain("--primary");
    expect(
      await readFile(
        join(root, "app/src/lib/generated/application-config.ts"),
        "utf8",
      ),
    ).not.toContain('"registrationUrl":');
    await writeFile(
      join(tenant, "registration-url.txt"),
      "https://consent.example.com/oauth/register-brand",
    );
    expect((await run()).code).toBe(0);
    expect(
      await readFile(
        join(root, "app/src/lib/generated/application-config.ts"),
        "utf8",
      ),
    ).toContain(
      '"registrationUrl": "https://consent.example.com/oauth/register-brand"',
    );
    for (const invalid of [
      "http://consent.example.com/oauth/register-brand",
      "https://user:pass@consent.example.com/oauth/register-brand",
      "https://consent.example.com/oauth/register-brand?return=evil",
      "https://consent.example.com/other",
    ]) {
      await writeFile(join(tenant, "registration-url.txt"), invalid);
      expect((await run()).code).not.toBe(0);
    }
    await rm(join(tenant, "registration-url.txt"));
    expect((await run()).code).toBe(0);
    expect(
      await readFile(
        join(root, "app/src/lib/generated/application-config.ts"),
        "utf8",
      ),
    ).not.toContain('"registrationUrl":');
    const styles = await readFile(
      resolve(import.meta.dir, "../app/src/styles.css"),
      "utf8",
    );
    expect(
      styles.indexOf('@import "./lib/generated/tenant-theme.css"'),
    ).toBeGreaterThan(styles.indexOf('@import "./theme.css"'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
