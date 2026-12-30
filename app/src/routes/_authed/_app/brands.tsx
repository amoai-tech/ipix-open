import { createFileRoute } from "@tanstack/react-router";
import { BrandsScreen } from "@/components/brands/brands-screen";

/** iPix Brands: the person's brands, with a conversation beside them. `chat` is the open one. */
export const Route = createFileRoute("/_authed/_app/brands")({
  validateSearch: (search: Record<string, unknown>): { chat?: string } =>
    typeof search.chat === "string" ? { chat: search.chat } : {},
  component: BrandsRoute,
});

function BrandsRoute() {
  const { chat } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BrandsScreen
      chat={chat}
      onChat={(channelId) =>
        navigate({
          search: (previous) => ({ ...previous, chat: channelId }),
        })
      }
    />
  );
}
