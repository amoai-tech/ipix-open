import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { CopilotKitProvider, useCopilotKit } from "@copilotkit/react-core/v2";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrandsScreen } from "@/components/brands/brands-screen";
import { SidebarProvider } from "@/components/ui/sidebar";
import { agentKeys } from "@/lib/agents/queries";
import { brandKeys } from "@/lib/brands/queries";
import { setCurrentOrganization } from "@/lib/organizations/current";
import { queryClient } from "@/query-client";
import { settleReactWork } from "./settle-react-work";

const originalFetch = globalThis.fetch;
const clients: QueryClient[] = [];
const sent: string[] = [];

beforeAll(() => {
  GlobalRegistrator.register({ url: "http://localhost/" });
});
afterEach(async () => {
  cleanup();
  await settleReactWork();
  for (const client of clients.splice(0)) client.clear();
});
afterAll(async () => {
  globalThis.fetch = originalFetch;
  await GlobalRegistrator.unregister();
});

let context: string[] = [];
function ReadContext() {
  const { copilotkit } = useCopilotKit();
  return (
    <button
      onClick={() => {
        context = Object.values(copilotkit.context).map((c) => c.value);
      }}
      type="button"
    >
      read context
    </button>
  );
}

const ACTION = "ipix-brands/show_brand_profile";
// As the live tool answers: an empty field is left out, never null.
const MAAJI = {
  name: "Maaji",
  brand_url: "javascript:alert(1)",
  intake_status: "ready",
};

function open({
  brands = [MAAJI] as object[],
  granted = true,
  refusal = "",
  unreadableBot = "",
  reply = undefined as object | undefined,
  page = "",
  held = undefined as Promise<void> | undefined,
} = {}) {
  sent.length = 0;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      sent.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
      if (unreadableBot && url.includes(`/${unreadableBot}/grants`)) {
        return Response.json({ error: "Broken" }, { status: 500 });
      }
      if (url.includes("/grants")) {
        return Response.json({
          grants: granted
            ? [
                {
                  id: "g1",
                  kind: "action",
                  ref: ACTION,
                  action: { description: "", destructive: false, read: true },
                },
              ]
            : [],
          nextCursor: null,
        });
      }
      if (url.endsWith("/api/plugins/call")) {
        if (held) await held;
        if (page) return new Response(page);
        if (reply) return Response.json(reply);
        return refusal
          ? Response.json({ error: refusal }, { status: 403 })
          : Response.json({
              text: JSON.stringify({ brands }),
              isError: false,
            });
      }
      return Response.json({ error: "not served" }, { status: 404 });
    },
    { preconnect: originalFetch.preconnect },
  );
  const client = queryClient;
  clients.push(client);
  client.setQueryData(agentKeys.list(false, "caller"), [
    // Listed out of ID order: the screen still picks bot-1.
    { id: "bot-2", name: "Production Assistant" },
    { id: "bot-1", name: "Chief of Staff" },
  ]);
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <SidebarProvider>
          <BrandsScreen chat={undefined} onChat={() => {}} />
          <ReadContext />
        </SidebarProvider>
      ),
    }),
  });
  return render(
    <QueryClientProvider client={client}>
      <CopilotKitProvider>
        <RouterProvider router={router} />
      </CopilotKitProvider>
    </QueryClientProvider>,
  );
}

test("reads brands with the Bot that has them, and tells the chat which one is open", async () => {
  const view = open();
  const user = userEvent.setup({ document });
  await user.click(await view.findByRole("button", { name: "View Maaji" }));
  // The request carries the Bot and no company.
  expect(sent.join()).toContain(
    `{"ref":"${ACTION}","agentId":"bot-1","args":{}}`,
  );
  // An address that is not a web address is never a link.
  expect(view.queryByRole("link")).toBeNull();
  await waitFor(async () => {
    await user.click(view.getByRole("button", { name: "read context" }));
    expect(context.join()).toContain("Maaji");
  });

  await user.click(view.getByRole("button", { name: "All brands" }));
  await user.click(view.getByRole("button", { name: "read context" }));
  expect(context.join()).not.toContain("Maaji");
});

test("keeps the same brand open when the list comes back in another order", async () => {
  const brands: object[] = [MAAJI];
  const view = open({ brands });
  const user = userEvent.setup({ document });
  await user.click(await view.findByRole("button", { name: "View Maaji" }));
  brands.unshift({ name: "Aerie", intake_status: "ready" });
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: brandKeys.all });
    // The new list reaches the screen on a later tick.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(view.getByRole("heading", { name: "Maaji" })).toBeTruthy();
  expect(view.queryByRole("heading", { name: "Aerie" })).toBeNull();
  // The list really was read again.
  await user.click(view.getByRole("button", { name: "All brands" }));
  expect(view.getByRole("button", { name: "View Aerie" })).toBeTruthy();
});

test("says so when a brand arrives without a name, instead of crashing", async () => {
  const view = open({ brands: [{ intake_status: "ready" }] });
  await view.findByText("iPix brands sent data this screen can't read.");
});

test("shows the server's refusal", async () => {
  const view = open({ refusal: "This Bot has not been given that tool." });
  await view.findByText("This Bot has not been given that tool.");
});

test("still shows brands when another Bot's tools can't be read", async () => {
  const view = open({ unreadableBot: "bot-2" });
  await view.findByRole("button", { name: "View Maaji" });
});

test("calls no tool when none of the person's Bots has the app", async () => {
  const view = open({ granted: false });
  await view.findByText("No Bot has iPix brands");
  expect(sent.join()).not.toContain("/api/plugins/call");
});

test("says so when the server's reply is not a tool answer", async () => {
  const view = open({ reply: { isError: true } });
  await view.findByText("iPix brands sent data this screen can't read.");
});

test("drops one company's brands when the person moves to another", async () => {
  setCurrentOrganization("company-a");
  try {
    const view = open();
    await view.findByRole("button", { name: "View Maaji" });
    cleanup();
    expect(queryClient.getQueryData(brandKeys.all)).toBeDefined();
    setCurrentOrganization("company-b");
    expect(queryClient.getQueryData(brandKeys.all)).toBeUndefined();
  } finally {
    setCurrentOrganization(undefined);
  }
});

test("says so when the server's reply is not JSON", async () => {
  const view = open({ page: "<!doctype html>" });
  await view.findByText("iPix brands sent data this screen can't read.");
});

test("a reply that lands after a company switch brings nothing back", async () => {
  setCurrentOrganization("company-a");
  try {
    let land = () => {};
    const held = new Promise<void>((resolve) => {
      land = resolve;
    });
    open({ held });
    await waitFor(() => expect(sent.join()).toContain("/api/plugins/call"));
    // As the switch does it: the screen is left, then the organization changes.
    cleanup();
    setCurrentOrganization("company-b");
    await act(async () => {
      land();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(queryClient.getQueryData(brandKeys.all)).toBeUndefined();
    const next = open({ brands: [{ name: "Aerie", intake_status: "ready" }] });
    await next.findByRole("button", { name: "View Aerie" });
    expect(next.queryByRole("button", { name: "View Maaji" })).toBeNull();
  } finally {
    setCurrentOrganization(undefined);
  }
});

test("a draft-ready brand with an id opens Brand DNA review", async () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const view = open({
    brands: [{ id, name: "Maaji", intake_status: "draft_ready" }],
  });
  const user = userEvent.setup({ document });
  await user.click(await view.findByRole("button", { name: "View Maaji" }));
  const review = view.getByRole("button", { name: "Review Brand DNA" });
  expect(review.getAttribute("href")).toBe(`/brands/${id}/review`);
});

test("a brand without an id or without a draft does not offer Brand DNA review", async () => {
  for (const brand of [
    { name: "Maaji", intake_status: "draft_ready" },
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Maaji",
      intake_status: "ready",
    },
  ]) {
    const view = open({ brands: [brand] });
    const user = userEvent.setup({ document });
    await user.click(await view.findByRole("button", { name: "View Maaji" }));
    expect(view.queryByRole("button", { name: "Review Brand DNA" })).toBeNull();
    cleanup();
  }
});
