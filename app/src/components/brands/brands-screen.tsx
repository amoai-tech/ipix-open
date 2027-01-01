import { useAgentContext } from "@copilotkit/react-core/v2";
import { formatDate } from "@openbot/shared/time-text";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type Dispatch, useState } from "react";
import { ConversationApprovals } from "@/components/approvals/inline-approval";
import { ChannelChat } from "@/components/channels/channel-chat";
import { IconMessage, IconSearch } from "@/components/icons";
import { DetailPanel } from "@/components/layout/detail-panel";
import { PageEmpty } from "@/components/layout/page-parts";
import { PageShell } from "@/components/layout/page-shell";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { InputGroupAddon } from "@/components/ui/input-group";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress";
import { SearchInput } from "@/components/ui/search-input";
import { type Brand, brandListQueryOptions } from "@/lib/brands/queries";
import { createChannelMutationOptions } from "@/lib/channels/mutations";
import { channelQueryOptions } from "@/lib/channels/queries";
import { useKeptTranscriptReady } from "@/lib/copilot/kept-transcripts";
import { failureSaid } from "@/lib/load-failure";
import { queryClient } from "@/query-client";

// The database's brand_intake_status values, in words and in the design's groups.
const STATUS = new Map<string, readonly [label: string, group: string]>([
  ["brand_created", ["Created", "Draft"]],
  ["crawl_running", ["Reading website", "Analyzing"]],
  ["crawl_complete", ["Website read", "Analyzing"]],
  ["analysis_running", ["Analyzing", "Analyzing"]],
  ["scores_complete", ["Scored", "Analyzing"]],
  ["draft_ready", ["Draft to review", "Draft"]],
  ["ready", ["Ready", "Active"]],
  ["failed", ["Failed", "Failed"]],
]);
const statusOf = (brand: Brand) =>
  STATUS.get(brand.intake_status)?.[0] ?? brand.intake_status;
const groupOf = (brand: Brand) =>
  STATUS.get(brand.intake_status)?.[1] ?? "Draft";

// Only web addresses become links: a javascript: address must stay text.
const isWeb = (url: string | null) => /^https?:\/\//i.test(url ?? "");

const approval = (brand: Brand) =>
  brand.approved_profile_at
    ? `Version ${brand.approved_profile_version ?? "unknown"}, approved ${formatDate(brand.approved_profile_at)}`
    : "None yet";

const identity = (brand: Brand) =>
  JSON.stringify([brand.name, brand.brand_url, brand.instagram_handle]);

/** Tells the chat's Bot which brand is open. A hint only: the Bot's tools decide what may be read. */
function OpenBrandContext({ brand }: { brand: Brand }) {
  useAgentContext({
    description: "The brand the person has open on the Brands screen",
    // Only what the screen already shows about it.
    value: {
      name: brand.name,
      status: statusOf(brand),
      website: brand.brand_url,
      instagram: brand.instagram_handle,
      approvedProfile: approval(brand),
    },
  });
  return null;
}

function Cover({ brand }: { brand: Brand }) {
  return brand.cover_url ? (
    <img
      alt=""
      className="size-full object-cover object-top"
      src={brand.cover_url}
    />
  ) : (
    <span
      aria-hidden="true"
      className="flex size-full items-center justify-center text-4xl font-semibold text-muted-foreground"
    >
      {brand.name.slice(0, 1)}
    </span>
  );
}

function Score({ label, value }: { label: string; value: number }) {
  return (
    <Progress value={Math.min(Math.max(value, 0), 100)}>
      <ProgressLabel>{label}</ProgressLabel>
      <ProgressValue>{() => value}</ProgressValue>
    </Progress>
  );
}

function BrandCard({ brand, onOpen }: { brand: Brand; onOpen: () => void }) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="relative aspect-video bg-muted">
        <Cover brand={brand} />
        <Badge className="absolute top-2 right-2" variant="secondary">
          {statusOf(brand)}
        </Badge>
      </div>
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <h2 className="font-semibold">{brand.name}</h2>
        {typeof brand.dna === "number" ? (
          <Score label="DNA" value={brand.dna} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {brand.approved_profile_at
              ? `Approved profile: ${approval(brand)}`
              : "No approved brand profile yet."}
          </p>
        )}
        <Button
          aria-label={`View ${brand.name}`}
          className="mt-auto w-full"
          onClick={onOpen}
          variant="outline"
        >
          View
        </Button>
      </CardContent>
    </Card>
  );
}

function BrandDetail({ brand, onBack }: { brand: Brand; onBack: () => void }) {
  const reviewBrandId =
    brand.id && brand.intake_status === "draft_ready" ? brand.id : null;
  return (
    <section aria-label={brand.name} className="flex flex-col gap-4">
      <Button className="self-start" onClick={onBack} size="sm" variant="ghost">
        All brands
      </Button>
      <div className="relative h-52 overflow-hidden rounded-lg bg-muted">
        <Cover brand={brand} />
      </div>
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-semibold">{brand.name}</h2>
        <Badge variant="secondary">{statusOf(brand)}</Badge>
      </div>
      {reviewBrandId ? (
        <Button
          className="self-start"
          render={(props) => (
            <Link
              {...props}
              params={{ brandId: reviewBrandId }}
              to="/brands/$brandId/review"
            />
          )}
          variant="outline"
        >
          Review Brand DNA
        </Button>
      ) : null}
      <Card>
        <CardContent className="p-4">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Website</dt>
            <dd className="wrap-anywhere">
              {isWeb(brand.brand_url) ? (
                <a
                  className="underline"
                  href={brand.brand_url as string}
                  rel="noreferrer"
                  target="_blank"
                >
                  {brand.brand_url}
                </a>
              ) : (
                brand.brand_url || "Not set"
              )}
            </dd>
            <dt className="text-muted-foreground">Instagram</dt>
            <dd>{brand.instagram_handle || "Not set"}</dd>
            <dt className="text-muted-foreground">Approved profile</dt>
            <dd>{approval(brand)}</dd>
          </dl>
        </CardContent>
      </Card>
      {brand.pillars?.length ? (
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            {brand.pillars.map((pillar) => (
              <Score
                key={pillar.name}
                label={pillar.name}
                value={pillar.score}
              />
            ))}
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}

function BrandFilters({
  groups,
  group,
  onGroup,
  search,
  onSearch,
}: {
  groups: string[];
  group: string;
  onGroup: Dispatch<string>;
  search: string;
  onSearch: Dispatch<string>;
}) {
  return (
    <>
      <SearchInput
        aria-label="Search brands"
        onChange={(event) => {
          onSearch(event.target.value);
        }}
        placeholder="Search brands…"
        value={search}
      >
        <InputGroupAddon>
          <IconSearch />
        </InputGroupAddon>
      </SearchInput>
      <div className="flex flex-wrap gap-2">
        {groups.map((name) => (
          <Button
            aria-pressed={group === name}
            key={name}
            onClick={() => {
              onGroup(name);
            }}
            size="sm"
            variant={group === name ? "default" : "outline"}
          >
            {name}
          </Button>
        ))}
      </div>
    </>
  );
}

/** The brands just read: the cards with their search, or the one that is open. */
function BrandBrowser({ brands, note }: { brands: Brand[]; note?: string }) {
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("All");
  // The tool sends no ID, and a list read again can be in another order, so the open brand is kept
  // by what it says about itself, never by its place.
  const [open, setOpen] = useState<string | null>(null);
  const selected = brands.find((brand) => identity(brand) === open);
  if (selected) {
    return (
      <>
        <OpenBrandContext brand={selected} />
        <BrandDetail
          brand={selected}
          onBack={() => {
            setOpen(null);
          }}
        />
      </>
    );
  }
  const query = search.trim().toLowerCase();
  const groups = ["All", "Active", "Analyzing", "Draft"];
  if (brands.some((brand) => groupOf(brand) === "Failed")) {
    groups.push("Failed");
  }
  const shown = brands.filter(
    (brand) =>
      brand.name.toLowerCase().includes(query) &&
      (group === "All" || groupOf(brand) === group),
  );

  return (
    <div className="flex flex-col gap-3">
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <BrandFilters
        group={group}
        groups={groups}
        onGroup={setGroup}
        onSearch={setSearch}
        search={search}
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
        {shown.map((brand) => {
          const place = brands.indexOf(brand);
          return (
            <BrandCard
              brand={brand}
              key={place}
              onOpen={() => {
                setOpen(identity(brand));
              }}
            />
          );
        })}
      </div>
      {shown.length === 0 && (
        <PageEmpty
          title={brands.length ? "No brands match" : "No brands yet"}
        />
      )}
    </div>
  );
}

function BrandList() {
  const brandsQuery = useQuery(brandListQueryOptions());
  if (brandsQuery.status === "pending") {
    return null;
  }
  if (brandsQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{failureSaid(brandsQuery.error)}</AlertTitle>
        <Button
          onClick={() => {
            void brandsQuery.refetch();
          }}
          size="sm"
          variant="outline"
        >
          Try again
        </Button>
      </Alert>
    );
  }
  const { botId, brands, note } = brandsQuery.data;
  if (!botId) {
    return (
      <PageEmpty title="No Bot has iPix brands">
        Give one of your Bots the iPix brands app, then come back.
      </PageEmpty>
    );
  }
  return <BrandBrowser brands={brands} note={note} />;
}

function BrandChat({ channelId }: { channelId: string }) {
  const channel = useQuery(channelQueryOptions(channelId));
  const ready = useKeptTranscriptReady(channel.data?.threadId);
  if (channel.isError) {
    return (
      <p className="p-4 text-sm text-destructive" role="alert">
        {failureSaid(channel.error)}
      </p>
    );
  }
  const botId = channel.data?.agentIds[0];
  if (!channel.data || !botId || !ready) return null;
  return (
    <ChannelChat
      channel={channel.data}
      key={`${channel.data.id}:${channel.data.threadId}`}
      runtimeAgentId={botId}
    />
  );
}

export function BrandsScreen({
  chat,
  onChat,
}: {
  /** The conversation open beside the screen. */
  chat: string | undefined;
  onChat: Dispatch<string | undefined>;
}) {
  const brands = useQuery(brandListQueryOptions());
  const create = useMutation(createChannelMutationOptions(queryClient));
  const botId = brands.data?.botId;
  const channel = useQuery({
    ...channelQueryOptions(chat ?? ""),
    enabled: !!chat,
  });

  return (
    <DetailPanel
      detail={chat ? <BrandChat channelId={chat} /> : null}
      detailWidth={440}
      onClose={() => {
        onChat(undefined);
      }}
      open={!!chat}
      title="Ask iPix"
      waiting={
        channel.data ? (
          <ConversationApprovals threadId={channel.data.threadId} />
        ) : null
      }
    >
      <PageShell
        action={
          botId && !chat ? (
            <Button
              disabled={create.isPending}
              onClick={() => {
                create.mutate([botId], {
                  onSuccess: (made) => {
                    onChat(made.id);
                  },
                });
              }}
            >
              <IconMessage />
              Ask iPix
            </Button>
          ) : undefined
        }
        description="Your fashion brands."
        title="Brands"
        width="wide"
      >
        {create.isError && (
          <p className="text-sm text-destructive" role="alert">
            {failureSaid(create.error)}
          </p>
        )}
        <BrandList />
      </PageShell>
    </DetailPanel>
  );
}
