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
  type BrandDnaEvidence,
  type BrandDnaMissingClaim,
  type BrandDnaProfile,
  BrandDnaRefusal,
  type BrandDnaScoreRow,
  brandIdPattern,
  confidenceText,
  createBrandDnaReviewClient,
  useBrandDnaTransport,
} from "@/lib/brand-dna/review";
import { brandKeys } from "@/lib/brands/queries";
import { failureSaid } from "@/lib/load-failure";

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

type ShownSnapshot = {
  draft: BrandDnaProfile;
  hash: string;
  revision: number;
};

/** What the snapshot on screen is: still awaiting a decision, or the decided revision in an outcome. */
type DraftState = "pending" | "approved" | "rejected";

type Transport = {
  serviceOrigin: string;
  getToken: () => string | null;
};

type FailureLike = { readonly message: string };

type DecisionOutcome = {
  readonly code:
    | "APPROVED"
    | "REJECTED"
    | "ALREADY_APPROVED"
    | "ALREADY_REJECTED";
  readonly approvalId: string;
  readonly revision: number;
  readonly draftHash: string;
};

const SCORE_LABELS = new Map<string, string>([
  ["visual", "Visual"],
  ["audience", "Audience"],
  ["consistency", "Consistency"],
  ["commerce_readiness", "Commerce readiness"],
  ["brand_clarity", "Brand clarity"],
  ["content_strength", "Content strength"],
  ["social_presence", "Social presence"],
  ["digital_experience", "Digital experience"],
  ["sustainability_signal", "Sustainability signal"],
  ["photography_readiness", "Photography readiness"],
]);

const CLAIM_LABELS = new Map<string, string>([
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
]);

const SCORE_ORDER = [...SCORE_LABELS.keys()];
const HEX_DIGITS = "0123456789abcdefABCDEF";

const isWeb = (url: string) => /^https?:\/\//i.test(url);
const claimLabel = (key: string) =>
  CLAIM_LABELS.get(key) ?? key.replaceAll("_", " ");
const scoreLabel = (type: string) =>
  SCORE_LABELS.get(type) ?? type.replaceAll("_", " ");

function isHexColor(value: string): boolean {
  if (!value.startsWith("#") || (value.length !== 4 && value.length !== 7)) {
    return false;
  }
  return [...value.slice(1)].every((digit) => HEX_DIGITS.includes(digit));
}

function orderedScores(scores: BrandDnaScoreRow[]): BrandDnaScoreRow[] {
  const rank = (type: string) => {
    const at = SCORE_ORDER.indexOf(type);
    return at === -1 ? SCORE_ORDER.length : at;
  };
  return [...scores].sort(
    (left, right) => rank(left.score_type) - rank(right.score_type),
  );
}

function evidenceConfidence(evidence: BrandDnaEvidence[]) {
  for (const item of evidence) {
    const text = confidenceText(item.confidence);
    if (text) return text;
  }
  return undefined;
}

function claimConfidence(claim: BrandDnaClaim) {
  return confidenceText(claim.confidence) ?? evidenceConfidence(claim.evidence);
}

function scoreConfidence(row: BrandDnaScoreRow) {
  return (
    confidenceText(row.details.confidence) ??
    evidenceConfidence(row.details.evidence)
  );
}

function presentClaims(draft: BrandDnaProfile) {
  const entries = [
    { key: "tagline", label: "Tagline", claim: draft.tagline },
    { key: "category", label: "Category", claim: draft.category },
    {
      key: "targetAudience",
      label: "Target audience",
      claim: draft.targetAudience,
    },
    { key: "overview", label: "Overview", claim: draft.overview },
    { key: "brandVoice", label: "Brand voice", claim: draft.brandVoice },
    { key: "mission", label: "Mission", claim: draft.mission },
    { key: "vision", label: "Vision", claim: draft.vision },
    { key: "uvp", label: "Unique value proposition", claim: draft.uvp },
    { key: "positioning", label: "Positioning", claim: draft.positioning },
    {
      key: "brandPersonality",
      label: "Brand personality",
      claim: draft.brandPersonality,
    },
  ];
  return entries.filter(
    (entry): entry is { key: string; label: string; claim: BrandDnaClaim } =>
      entry.claim !== undefined,
  );
}

/** Stable keys for values that may be stored twice, without using an array index as the key. */
function keyedStrings<T>(items: readonly T[], names: readonly string[]) {
  const seen = new Map<string, number>();
  return items.map((value, at) => {
    const name = names[at] ?? "";
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    return { value, key: `${name}:${count}` };
  });
}

function Citations({ evidence }: { evidence: BrandDnaEvidence[] }) {
  const keyed = keyedStrings(
    evidence,
    evidence.map((item) => `${item.sourceUrl}\n${item.quote}`),
  );
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {keyed.map(({ value: item, key }) => (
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
      ))}
    </ul>
  );
}

function VisualIdentity({ draft }: { draft: BrandDnaProfile }) {
  const colors = draft.visualIdentity.colors;
  return (
    <dd className="flex flex-col gap-1">
      <span className="wrap-anywhere">{draft.visualIdentity.mood}</span>
      {colors.length ? (
        <span className="flex flex-wrap items-center gap-2">
          {keyedStrings(colors, colors).map(({ value: color, key }) =>
            isHexColor(color) ? (
              <span className="inline-flex items-center gap-1" key={key}>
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
        <span className="text-muted-foreground">No colours recorded</span>
      )}
    </dd>
  );
}

function DraftMeta({ draft, hash, revision }: ShownSnapshot) {
  return (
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
          <VisualIdentity draft={draft} />
        </dl>
      </CardContent>
    </Card>
  );
}

function MissingClaims({ missing }: { missing: BrandDnaMissingClaim[] }) {
  return (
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
          Approval is unavailable until these claims are present. Rejecting this
          draft closes it without approving anything.
        </p>
      </AlertDescription>
    </Alert>
  );
}

function DraftSummary(props: ShownSnapshot & { state?: DraftState }) {
  const missing = props.draft.missingClaims ?? [];
  const state = props.state ?? "pending";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold wrap-anywhere">
          {props.draft.name}
        </h2>
        {state === "approved" ? (
          <Badge variant="success">Approved Brand DNA</Badge>
        ) : state === "rejected" ? (
          <Badge variant="outline">AI draft — rejected</Badge>
        ) : (
          <Badge variant="warning">AI draft — not approved</Badge>
        )}
      </div>
      <DraftMeta {...props} />
      {missing.length > 0 ? <MissingClaims missing={missing} /> : null}
    </div>
  );
}

function ClaimCard({ label, claim }: { label: string; claim: BrandDnaClaim }) {
  const confidence = claimConfidence(claim);
  return (
    <Card>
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
}

function ClaimsSection({ draft }: { draft: BrandDnaProfile }) {
  const claims = presentClaims(draft);
  const hasConfidence =
    claims.some(({ claim }) => claimConfidence(claim) !== undefined) ||
    draft._draft_scores.some((row) => scoreConfidence(row) !== undefined);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Claims and citations</h2>
      {hasConfidence ? null : (
        <p className="text-sm text-muted-foreground">
          Confidence: not recorded in this revision.
        </p>
      )}
      {claims.map(({ key, label, claim }) => (
        <ClaimCard claim={claim} key={key} label={label} />
      ))}
    </section>
  );
}

function ScoreCard({ row }: { row: BrandDnaScoreRow }) {
  const confidence = scoreConfidence(row);
  return (
    <Card>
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
}

function ScoresSection({ draft }: { draft: BrandDnaProfile }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Scores</h2>
      {orderedScores(draft._draft_scores).map((row) => (
        <ScoreCard key={row.score_type} row={row} />
      ))}
    </section>
  );
}

function DraftDetails(props: ShownSnapshot & { state?: DraftState }) {
  return (
    <>
      <DraftSummary {...props} />
      <ClaimsSection draft={props.draft} />
      <ScoresSection draft={props.draft} />
      <p className="text-sm text-muted-foreground">
        This is the exact stored revision. Editing claims or generating a new
        revision needs the trusted staging workflow, which is not part of this
        screen; nothing can be edited or saved here.
      </p>
    </>
  );
}

function outcomeCopy(outcome: DecisionOutcome) {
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

function OutcomeView({
  outcome,
  snapshot,
  onCheckAgain,
}: {
  outcome: DecisionOutcome;
  snapshot: ShownSnapshot | null;
  onCheckAgain: () => void;
}) {
  const copy = outcomeCopy(outcome);
  return (
    <>
      <Alert variant={copy.approved ? "success" : "default"}>
        <AlertTitle>{copy.title}</AlertTitle>
        <AlertDescription>{copy.description}</AlertDescription>
      </Alert>
      {snapshot ? (
        <DraftDetails
          {...snapshot}
          state={copy.approved ? "approved" : "rejected"}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onCheckAgain} variant="outline">
          Check for a newer draft
        </Button>
      </div>
    </>
  );
}

function ReviewPage({
  actionError,
  children,
}: {
  actionError: FailureLike | null;
  children: ReactNode;
}) {
  return (
    <PageShell
      backButton={{ label: "Brands", linkProps: { to: "/brands" } }}
      description="Check the exact stored draft before it becomes the brand's approved Brand DNA."
      title="Review Brand DNA"
    >
      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Decision not recorded</AlertTitle>
          <AlertDescription>{failureSaid(actionError)}</AlertDescription>
        </Alert>
      ) : null}
      {children}
    </PageShell>
  );
}

function BridgeNotConfigured() {
  return (
    <Alert variant="warning">
      <AlertTitle>Secure first-party session bridge not configured</AlertTitle>
      <AlertDescription>
        Reviewing or deciding Brand DNA needs a verified first-party Supabase
        session and the consent service's trusted review path. This deployment
        has no secure bridge, so nothing was read or sent and no draft was
        approved or rejected.
      </AlertDescription>
    </Alert>
  );
}

function InvalidBrand() {
  return (
    <Alert variant="destructive">
      <AlertTitle>This review address does not name a brand</AlertTitle>
      <AlertDescription>
        Open Brand DNA review from a brand on Brands. No request was sent.
      </AlertDescription>
    </Alert>
  );
}

function SnapshotError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>Could not load the Brand DNA draft</AlertTitle>
      <AlertDescription>
        {failureSaid(refusalFrom(error))}
        <Button className="mt-3" onClick={onRetry} size="sm" variant="outline">
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function NoDraft() {
  return (
    <Alert>
      <AlertTitle>No Brand DNA draft is awaiting review</AlertTitle>
      <AlertDescription>
        Nothing is pending for this brand. Its approved Brand DNA stays as it
        is.
      </AlertDescription>
    </Alert>
  );
}

function DecisionCard({
  busy,
  incomplete,
  onApprove,
  onReject,
}: {
  busy: "approved" | "rejected" | null;
  incomplete: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <h2 className="text-lg font-semibold">Decision</h2>
        <p className="text-sm text-muted-foreground">
          Approving makes this exact revision the brand's approved Brand DNA.
          Rejecting records your decision and leaves the brand's approved Brand
          DNA unchanged.
        </p>
        {incomplete ? (
          <p className="text-sm text-muted-foreground">
            Approval is unavailable while required claims are missing. You can
            still reject this draft.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy !== null || incomplete} onClick={onApprove}>
            Approve this revision
          </Button>
          <Button disabled={busy !== null} onClick={onReject} variant="outline">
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
  );
}

function reviewQueryKey(brandId: string, serviceOrigin: string | null) {
  return ["brand-dna-review", brandId, serviceOrigin] as const;
}

function useBrandDnaSnapshot(
  transport: Transport | null,
  brandId: string,
  validBrand: boolean,
) {
  return useQuery({
    queryKey: reviewQueryKey(brandId, transport?.serviceOrigin ?? null),
    queryFn: () => {
      if (!transport) throw new BrandDnaRefusal("INVALID_SERVICE_ORIGIN", 404);
      return createBrandDnaReviewClient(transport).readSnapshot(brandId);
    },
    enabled: !!transport && validBrand,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

function refusalFrom(error: unknown): BrandDnaRefusal {
  return error instanceof BrandDnaRefusal
    ? error
    : new BrandDnaRefusal("UNAVAILABLE", 503);
}

const RELOAD_CODES = new Set([
  "STALE_DRAFT",
  "DECISION_FINALIZED",
  "INCOMPLETE_DRAFT",
]);

async function submitDecision(
  transport: Transport,
  brandId: string,
  expectedDraftHash: string,
  decision: "approved" | "rejected",
) {
  return createBrandDnaReviewClient(transport).decide({
    brandId,
    expectedDraftHash,
    decision,
  });
}

function useBrandDnaDecision(
  transport: Transport | null,
  brandId: string,
  snapshot: ShownSnapshot | null,
  refetch: () => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [outcome, setOutcome] = useState<DecisionOutcome | null>(null);
  const [decidedSnapshot, setDecidedSnapshot] = useState<ShownSnapshot | null>(
    null,
  );
  const [actionError, setActionError] = useState<FailureLike | null>(null);

  async function decide(decision: "approved" | "rejected") {
    if (!transport || !snapshot) return;
    setBusy(decision);
    setActionError(null);
    try {
      const result = await submitDecision(
        transport,
        brandId,
        snapshot.hash,
        decision,
      );
      setOutcome(result);
      setDecidedSnapshot(snapshot);
      // The decided draft must not stay in the review cache: revisiting the screen must read the
      // database's current snapshot, never render the decided draft with its Approve/Reject buttons
      // while that read is in flight.
      queryClient.removeQueries({
        queryKey: reviewQueryKey(brandId, transport.serviceOrigin),
      });
      void queryClient.invalidateQueries({ queryKey: brandKeys.all });
    } catch (error) {
      const refusal = refusalFrom(error);
      setActionError(refusal);
      // A stale or already-final decision means what is on screen is no longer current. Read again
      // so the person sees the revision the database holds; the next click uses its hash.
      if (RELOAD_CODES.has(refusal.code)) void refetch();
    } finally {
      setBusy(null);
    }
  }

  function checkAgain() {
    setOutcome(null);
    setDecidedSnapshot(null);
    setActionError(null);
    void refetch();
  }

  return { busy, outcome, decidedSnapshot, actionError, decide, checkAgain };
}

function ReadyView({
  snapshot,
  busy,
  onApprove,
  onReject,
}: {
  snapshot: ShownSnapshot;
  busy: "approved" | "rejected" | null;
  onApprove: () => void;
  onReject: () => void;
}) {
  const incomplete = (snapshot.draft.missingClaims ?? []).length > 0;
  return (
    <>
      <DraftDetails {...snapshot} />
      <DecisionCard
        busy={busy}
        incomplete={incomplete}
        onApprove={onApprove}
        onReject={onReject}
      />
    </>
  );
}

type ReviewStatusProps = {
  transport: Transport | null;
  validBrand: boolean;
  snapshotQuery: ReturnType<typeof useBrandDnaSnapshot>;
  shown: ShownSnapshot | null;
  decision: ReturnType<typeof useBrandDnaDecision>;
};

function ReviewStatus({
  transport,
  validBrand,
  snapshotQuery,
  shown,
  decision,
}: ReviewStatusProps) {
  if (!transport) return <BridgeNotConfigured />;
  if (!validBrand) return <InvalidBrand />;
  if (decision.outcome) {
    return (
      <OutcomeView
        onCheckAgain={decision.checkAgain}
        outcome={decision.outcome}
        snapshot={decision.decidedSnapshot}
      />
    );
  }
  if (snapshotQuery.isError) {
    return (
      <SnapshotError
        error={snapshotQuery.error}
        onRetry={() => {
          void snapshotQuery.refetch();
        }}
      />
    );
  }
  if (!shown) {
    return snapshotQuery.isPending ? (
      <p role="status">Loading the Brand DNA draft…</p>
    ) : (
      <NoDraft />
    );
  }
  return (
    <ReadyView
      busy={decision.busy}
      onApprove={() => {
        void decision.decide("approved");
      }}
      onReject={() => {
        void decision.decide("rejected");
      }}
      snapshot={shown}
    />
  );
}

export function BrandDnaReviewScreen({ brandId }: { brandId: string }) {
  const transport = useBrandDnaTransport();
  const validBrand = brandIdPattern.test(brandId);
  const snapshotQuery = useBrandDnaSnapshot(transport, brandId, validBrand);
  const data = snapshotQuery.data;
  const shown: ShownSnapshot | null =
    data && data.draft !== null && data.hash !== null && data.revision !== null
      ? { draft: data.draft, hash: data.hash, revision: data.revision }
      : null;
  const decision = useBrandDnaDecision(
    transport,
    brandId,
    shown,
    snapshotQuery.refetch,
  );
  return (
    <ReviewPage actionError={decision.actionError}>
      <ReviewStatus
        decision={decision}
        shown={shown}
        snapshotQuery={snapshotQuery}
        transport={transport}
        validBrand={validBrand}
      />
    </ReviewPage>
  );
}
