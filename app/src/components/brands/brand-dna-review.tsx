import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { PageShell } from "@/components/layout/page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress";
import {
  type BrandDnaClaim,
  type BrandDnaDecision,
  type BrandDnaEvidence,
  type BrandDnaProfile,
  BrandDnaRefusal,
  type BrandDnaScoreRow,
  brandIdPattern,
  confidenceText,
  createBrandDnaReviewClient,
  useBrandDnaTransport,
} from "@/lib/brand-dna/review";
import { brandKeys } from "@/lib/brands/queries";

/**
 * The native review screen for one Brand DNA draft (IPI-1587).
 *
 * It shows the exact stored revision the database returned: claims with their citations, the scores
 * and any confidence recorded with them, and explicit missing required claims. Approve and reject
 * send the exact draft hash to the trusted first-party consent-service path; nothing is decided or
 * persisted in the browser. Editing and generating new revisions need a trusted staging workflow
 * that does not exist on this screen, so it is not offered or faked.
 *
 * The first-party session transport is injected (see `BrandDnaTransportContext`). Without one the
 * screen shows that no secure session bridge is configured and sends no request.
 */

const CLAIMS = [
  ["tagline", "Tagline"],
  ["category", "Category"],
  ["targetAudience", "Target audience"],
  ["overview", "Overview"],
  ["brandVoice", "Brand voice"],
  ["mission", "Mission"],
  ["vision", "Vision"],
  ["uvp", "Unique value proposition"],
  ["positioning", "Positioning"],
  ["brandPersonality", "Brand personality"],
] as const;

const SCORE_LABELS: Record<string, string> = {
  visual: "Visual",
  audience: "Audience",
  consistency: "Consistency",
  commerce_readiness: "Commerce readiness",
  brand_clarity: "Brand clarity",
  content_strength: "Content strength",
  social_presence: "Social presence",
  digital_experience: "Digital experience",
  sustainability_signal: "Sustainability signal",
  photography_readiness: "Photography readiness",
};

const SCORE_ORDER = [
  "visual",
  "audience",
  "consistency",
  "commerce_readiness",
  "brand_clarity",
  "content_strength",
  "social_presence",
  "digital_experience",
  "sustainability_signal",
  "photography_readiness",
];

const isWeb = (url: string) => /^https?:\/\//i.test(url);
const isHexColor = (value: string) =>
  /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value);
const claimLabel = (key: string) =>
  CLAIMS.find(([name]) => name === key)?.[1] ?? key.replaceAll("_", " ");
const scoreLabel = (type: string) =>
  SCORE_LABELS[type] ?? type.replaceAll("_", " ");

function orderedScores(scores: BrandDnaScoreRow[]): BrandDnaScoreRow[] {
  const rank = (type: string) => {
    const at = SCORE_ORDER.indexOf(type);
    return at === -1 ? SCORE_ORDER.length : at;
  };
  return [...scores].sort(
    (left, right) => rank(left.score_type) - rank(right.score_type),
  );
}

function claimConfidence(claim: BrandDnaClaim | undefined) {
  if (!claim) return undefined;
  const direct = confidenceText(claim.confidence);
  if (direct) return direct;
  for (const item of claim.evidence) {
    const text = confidenceText(item.confidence);
    if (text) return text;
  }
  return undefined;
}

function scoreConfidence(row: BrandDnaScoreRow) {
  const direct = confidenceText(row.details.confidence);
  if (direct) return direct;
  for (const item of row.details.evidence) {
    const text = confidenceText(item.confidence);
    if (text) return text;
  }
  return undefined;
}

/** A React key that stays stable when the same citation or colour is stored twice. */
function keyed<T>(items: readonly T[], base: (item: T) => string) {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const name = base(item);
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return { item, key: `${name}:${count}` };
  });
}

function Citations({ evidence }: { evidence: BrandDnaEvidence[] }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {keyed(evidence, (item) => `${item.sourceUrl}\n${item.quote}`).map(
        ({ item, key }) => (
          <li className="flex flex-col gap-0.5 text-muted-foreground" key={key}>
            {isWeb(item.sourceUrl) ? (
              <a
                className="wrap-anywhere underline"
                href={item.sourceUrl}
                rel="noreferrer"
                target="_blank"
              >
                {item.sourceUrl}
              </a>
            ) : (
              <span className="wrap-anywhere">{item.sourceUrl}</span>
            )}
            <span className="wrap-anywhere">“{item.quote}”</span>
            {confidenceText(item.confidence) ? (
              <span>Confidence: {confidenceText(item.confidence)}</span>
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}

function DraftDetails({
  draft,
  hash,
  revision,
}: {
  draft: BrandDnaProfile;
  hash: string;
  revision: number;
}) {
  const presentClaims = CLAIMS.flatMap(([key, label]) => {
    const claim = draft[key];
    return claim ? [{ key, label, claim }] : [];
  });
  const missing = draft.missingClaims ?? [];
  const hasConfidence =
    presentClaims.some(({ claim }) => claimConfidence(claim) !== undefined) ||
    draft._draft_scores.some((row) => scoreConfidence(row) !== undefined);
  const colors = draft.visualIdentity.colors;
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold wrap-anywhere">{draft.name}</h2>
          <Badge variant="warning">AI draft — not approved</Badge>
        </div>
        <Card>
          <CardContent className="p-4">
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Draft revision</dt>
              <dd>{revision}</dd>
              <dt className="text-muted-foreground">Draft hash</dt>
              <dd className="wrap-anywhere font-mono text-xs">{hash}</dd>
              <dt className="text-muted-foreground">Website</dt>
              <dd className="wrap-anywhere">
                {isWeb(draft.sourceUrl) ? (
                  <a
                    className="underline"
                    href={draft.sourceUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {draft.sourceUrl}
                  </a>
                ) : (
                  draft.sourceUrl || "Not set"
                )}
              </dd>
              <dt className="text-muted-foreground">Visual identity</dt>
              <dd className="flex flex-col gap-1">
                <span className="wrap-anywhere">
                  {draft.visualIdentity.mood}
                </span>
                {colors.length ? (
                  <span className="flex flex-wrap items-center gap-2">
                    {keyed(colors, (color) => color).map(
                      ({ item: color, key }) =>
                        isHexColor(color) ? (
                          <span
                            className="inline-flex items-center gap-1"
                            key={key}
                          >
                            <span
                              aria-hidden="true"
                              className="size-4 rounded-full border border-border"
                              style={{ backgroundColor: color }}
                            />
                            <span>{color}</span>
                          </span>
                        ) : (
                          <span className="wrap-anywhere" key={key}>
                            {color}
                          </span>
                        ),
                    )}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    No colours recorded
                  </span>
                )}
              </dd>
            </dl>
          </CardContent>
        </Card>
        {missing.length > 0 ? (
          <Alert variant="warning">
            <AlertTitle>Missing required claims</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-5">
                {missing.map((item) => (
                  <li key={item.claim}>
                    <span className="font-medium text-foreground">
                      {claimLabel(item.claim)}
                    </span>
                    : {item.reason}
                  </li>
                ))}
              </ul>
              <p>
                Approval is unavailable until these claims are present.
                Rejecting this draft closes it without approving anything.
              </p>
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Claims and citations</h2>
        {hasConfidence ? null : (
          <p className="text-sm text-muted-foreground">
            Confidence: not recorded in this revision.
          </p>
        )}
        {presentClaims.map(({ key, label, claim }) => {
          const confidence = claimConfidence(claim);
          return (
            <Card key={key}>
              <CardContent className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-medium">{label}</h3>
                  {confidence ? (
                    <Badge variant="outline">Confidence: {confidence}</Badge>
                  ) : null}
                </div>
                <p className="wrap-anywhere text-sm">{claim.value}</p>
                <Citations evidence={claim.evidence} />
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Scores</h2>
        {orderedScores(draft._draft_scores).map((row) => {
          const confidence = scoreConfidence(row);
          return (
            <Card key={row.score_type}>
              <CardContent className="flex flex-col gap-2 p-4">
                <Progress value={Math.min(Math.max(row.score, 0), 100)}>
                  <ProgressLabel>{scoreLabel(row.score_type)}</ProgressLabel>
                  <ProgressValue>{() => row.score}</ProgressValue>
                </Progress>
                <p className="text-xs text-muted-foreground">
                  Source: {row.source} · Version {row.score_version}
                  {confidence ? ` · Confidence: ${confidence}` : ""}
                </p>
                <Citations evidence={row.details.evidence} />
              </CardContent>
            </Card>
          );
        })}
      </section>

      <p className="text-sm text-muted-foreground">
        This is the exact stored revision. Editing claims or generating a new
        revision needs the trusted staging workflow, which is not part of this
        screen; nothing can be edited or saved here.
      </p>
    </>
  );
}

function outcomeCopy(outcome: BrandDnaDecision) {
  const approved =
    outcome.code === "APPROVED" || outcome.code === "ALREADY_APPROVED";
  const already = outcome.code.startsWith("ALREADY_");
  if (approved) {
    return {
      approved,
      title: already ? "Brand DNA already approved" : "Brand DNA approved",
      description: already
        ? `This exact revision (${outcome.revision}, ${outcome.draftHash}) was already approved; no second decision was written. Approval ID ${outcome.approvalId}.`
        : `Revision ${outcome.revision} (${outcome.draftHash}) is now this brand's approved Brand DNA. Approval ID ${outcome.approvalId}.`,
    };
  }
  return {
    approved,
    title: already
      ? "Brand DNA draft already rejected"
      : "Brand DNA draft rejected",
    description: already
      ? `This exact revision (${outcome.revision}, ${outcome.draftHash}) was already rejected; no approved Brand DNA was changed.`
      : `Revision ${outcome.revision} (${outcome.draftHash}) was rejected. Nothing was approved or changed in this brand's approved Brand DNA.`,
  };
}

export function BrandDnaReviewScreen({ brandId }: { brandId: string }) {
  const transport = useBrandDnaTransport();
  const queryClient = useQueryClient();
  const validBrand = brandIdPattern.test(brandId);
  const snapshotQuery = useQuery({
    queryKey: ["brand-dna-review", brandId, transport?.serviceOrigin ?? null],
    queryFn: () => {
      if (!transport) throw new BrandDnaRefusal("INVALID_SERVICE_ORIGIN", 404);
      return createBrandDnaReviewClient(transport).readSnapshot(brandId);
    },
    enabled: !!transport && validBrand,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [outcome, setOutcome] = useState<BrandDnaDecision | null>(null);
  const [actionError, setActionError] = useState<BrandDnaRefusal | null>(null);

  const snapshot = snapshotQuery.data;
  const draft = snapshot?.draft ?? null;
  const missing = draft?.missingClaims ?? [];
  const incomplete = missing.length > 0;
  const shown =
    snapshot &&
    snapshot.draft !== null &&
    snapshot.hash !== null &&
    snapshot.revision !== null
      ? snapshot
      : null;

  async function decide(decision: "approved" | "rejected") {
    if (!transport || !shown) return;
    setBusy(decision);
    setActionError(null);
    try {
      const result = await createBrandDnaReviewClient(transport).decide({
        brandId,
        expectedDraftHash: shown.hash,
        decision,
      });
      setOutcome(result);
      void queryClient.invalidateQueries({ queryKey: brandKeys.all });
    } catch (error) {
      const refusal =
        error instanceof BrandDnaRefusal
          ? error
          : new BrandDnaRefusal("UNAVAILABLE", 503);
      setActionError(refusal);
      // A stale or already-final decision means what is on screen is no longer current. Read again
      // so the person sees the revision the database actually holds; the next click uses its hash.
      if (
        refusal.code === "STALE_DRAFT" ||
        refusal.code === "DECISION_FINALIZED" ||
        refusal.code === "INCOMPLETE_DRAFT"
      ) {
        void snapshotQuery.refetch();
      }
    } finally {
      setBusy(null);
    }
  }

  function checkAgain() {
    setOutcome(null);
    setActionError(null);
    void snapshotQuery.refetch();
  }

  const page = (content: ReactNode) => (
    <PageShell
      backButton={{ label: "Brands", linkProps: { to: "/brands" } }}
      description="Check the exact stored draft before it becomes the brand's approved Brand DNA."
      title="Review Brand DNA"
    >
      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Decision not recorded</AlertTitle>
          <AlertDescription>{actionError.message}</AlertDescription>
        </Alert>
      ) : null}
      {content}
    </PageShell>
  );

  if (!transport) {
    return page(
      <Alert variant="warning">
        <AlertTitle>
          Secure first-party session bridge not configured
        </AlertTitle>
        <AlertDescription>
          Reviewing or deciding Brand DNA needs a verified first-party Supabase
          session and the consent service's trusted review path. This deployment
          has no secure bridge, so nothing was read or sent and no draft was
          approved or rejected.
        </AlertDescription>
      </Alert>,
    );
  }

  if (!validBrand) {
    return page(
      <Alert variant="destructive">
        <AlertTitle>This review address does not name a brand</AlertTitle>
        <AlertDescription>
          Open Brand DNA review from a brand on Brands. No request was sent.
        </AlertDescription>
      </Alert>,
    );
  }

  if (outcome) {
    const copy = outcomeCopy(outcome);
    return page(
      <>
        <Alert variant={copy.approved ? "success" : "default"}>
          <AlertTitle>{copy.title}</AlertTitle>
          <AlertDescription>{copy.description}</AlertDescription>
        </Alert>
        {shown ? (
          <DraftDetails
            draft={shown.draft}
            hash={shown.hash}
            revision={shown.revision}
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={checkAgain} variant="outline">
            Check for a newer draft
          </Button>
        </div>
      </>,
    );
  }

  if (snapshotQuery.isError) {
    const refusal =
      snapshotQuery.error instanceof BrandDnaRefusal
        ? snapshotQuery.error
        : new BrandDnaRefusal("UNAVAILABLE", 503);
    return page(
      <Alert variant="destructive">
        <AlertTitle>Could not load the Brand DNA draft</AlertTitle>
        <AlertDescription>
          {refusal.message}
          <Button
            className="mt-3"
            onClick={() => {
              void snapshotQuery.refetch();
            }}
            size="sm"
            variant="outline"
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>,
    );
  }

  if (snapshotQuery.isPending) {
    return page(<p role="status">Loading the Brand DNA draft…</p>);
  }

  if (!shown) {
    return page(
      <Alert>
        <AlertTitle>No Brand DNA draft is awaiting review</AlertTitle>
        <AlertDescription>
          Nothing is pending for this brand. Its approved Brand DNA stays as it
          is.
        </AlertDescription>
      </Alert>,
    );
  }

  return page(
    <>
      <DraftDetails
        draft={shown.draft}
        hash={shown.hash}
        revision={shown.revision}
      />
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <h2 className="text-lg font-semibold">Decision</h2>
          <p className="text-sm text-muted-foreground">
            Approving makes this exact revision the brand's approved Brand DNA.
            Rejecting records your decision and leaves the brand's approved
            Brand DNA unchanged.
          </p>
          {incomplete ? (
            <p className="text-sm text-muted-foreground">
              Approval is unavailable while required claims are missing. You can
              still reject this draft.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy !== null || incomplete}
              onClick={() => {
                void decide("approved");
              }}
            >
              Approve this revision
            </Button>
            <Button
              disabled={busy !== null}
              onClick={() => {
                void decide("rejected");
              }}
              variant="outline"
            >
              Reject this revision
            </Button>
          </div>
          {busy ? (
            <p role="status">
              {busy === "approved" ? "Approving…" : "Rejecting…"}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </>,
  );
}
