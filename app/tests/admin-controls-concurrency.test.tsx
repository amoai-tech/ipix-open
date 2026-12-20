import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { MutationObserver, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { useEnterpriseWrites } from "@/components/admin/controls/controls-section";
import { setEnterpriseSettingMutationOptions } from "@/lib/enterprise/mutations";
import {
  type EnterpriseOverview,
  enterpriseKeys,
} from "@/lib/enterprise/queries";
import { setCurrentOrganization } from "@/lib/organizations/current";
import { queryClient } from "@/query-client";
import { settingsBody } from "./admin-settings-api";
import { settleReactWork } from "./settle-react-work";

const originalFetch = global.fetch;
const pending: { path: string; respond: (response: Response) => void }[] = [];

function seed() {
  queryClient.setQueryData<EnterpriseOverview>(enterpriseKeys.overview(), {
    settings: settingsBody({}),
    capabilities: [],
    groups: [],
    network: [],
    defaultDestinations: [],
    mcpServers: [],
    builtInModel: null,
    scim: {
      configured: false,
      connectionId: "scim",
      baseUrl: null,
      rotating: false,
    },
    otel: { configured: false },
    actionRecordRetentionDays: 90,
  });
}
function settings() {
  return queryClient.getQueryData<EnterpriseOverview>(enterpriseKeys.overview())
    ?.settings;
}
function write(key: "actionRecording" | "skillSharing" | "ssoRequired") {
  return new MutationObserver(
    queryClient,
    setEnterpriseSettingMutationOptions(queryClient),
  ).mutate({ key, value: true });
}
beforeAll(() => GlobalRegistrator.register());
beforeEach(() => {
  setCurrentOrganization("default");
  queryClient.clear();
  seed();
  pending.length = 0;
  global.fetch = (async (input: RequestInfo | URL) =>
    new Promise<Response>((respond) =>
      pending.push({ path: String(input), respond }),
    )) as typeof fetch;
});
afterEach(() => {
  cleanup();
  queryClient.clear();
  global.fetch = originalFetch;
  setCurrentOrganization("default");
});
afterAll(async () => {
  await settleReactWork();
  GlobalRegistrator.unregister();
});

test("two refused settings roll back only their own fields, in completion order", async () => {
  const a = write("actionRecording").catch(() => undefined);
  await waitFor(() => expect(pending).toHaveLength(1));
  const b = write("skillSharing").catch(() => undefined);
  await waitFor(() => expect(pending).toHaveLength(2));
  expect(settings()?.actionRecording).toBe(true);
  expect(settings()?.skillSharing).toBe(true);
  pending[0]?.respond(Response.json({ error: "refused" }, { status: 403 }));
  await a;
  expect(settings()?.actionRecording).toBe(false);
  expect(settings()?.skillSharing).toBe(true);
  pending[1]?.respond(Response.json({ error: "refused" }, { status: 403 }));
  await b;
  expect(settings()?.actionRecording).toBe(false);
  expect(settings()?.skillSharing).toBe(false);
});

function Pressed() {
  const writes = useEnterpriseWrites();
  return <output>{String(writes.pressed("ssoRequired"))}</output>;
}

test("switching organizations hides the old pending press and ignores its late answer", async () => {
  const view = render(
    <QueryClientProvider client={queryClient}>
      <Pressed />
    </QueryClientProvider>,
  );
  const done = write("ssoRequired");
  await waitFor(() => expect(pending).toHaveLength(1));
  await waitFor(() =>
    expect(view.getByRole("status").textContent).toBe("true"),
  );
  expect(pending[0]?.path).toContain("/organizations/default/");
  act(() => {
    setCurrentOrganization("other");
    seed();
  });
  await waitFor(() =>
    expect(view.getByRole("status").textContent).toBe("undefined"),
  );
  await act(async () => {
    pending[0]?.respond(
      Response.json(settingsBody({ settings: { ssoRequired: true } })),
    );
    await done;
  });
  expect(settings()?.ssoRequired).toBe(false);
});
