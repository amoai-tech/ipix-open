import { createContext, useContext } from "react";
import { z } from "zod";

/**
 * Brand DNA review and decision, through the trusted first-party consent-service path (IPI-1587).
 *
 * The browser never talks to Supabase for this flow. A transport is injected by whatever approved
 * first-party session bridge exists; without one the screen says so and sends nothing.
 */
export type BrandDnaTransport = {
  /** Exact origin of the consent service that serves `/oauth/brand-dna` (https, or loopback http). */
  serviceOrigin: string;
  /** The signed-in person's first-party Supabase access token, or null when there is none. */
  getToken: () => string | null;
};

/**
 * Null until an approved secure first-party session bridge provides a transport. Read by the review
 * screen; a missing provider is a visible "bridge not configured" state, never a fallback identity.
 */
export const BrandDnaTransportContext = createContext<BrandDnaTransport | null>(
  null,
);

export function useBrandDnaTransport(): BrandDnaTransport | null {
  return useContext(BrandDnaTransportContext);
}

export const BRAND_DNA_PATH = "/oauth/brand-dna";
export const BRAND_DNA_DECISION_PATH = "/oauth/brand-dna/decision";

export const BRAND_DNA_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED:
    "Your first-party session has ended. Sign in again to review Brand DNA.",
  FORBIDDEN:
    "This account cannot review or decide this brand's Brand DNA. An owner or editor is required.",
  FORBIDDEN_ORIGIN: "Brand DNA review is not configured for this app address.",
  NOT_FOUND:
    "This Brand DNA draft was not found, or this brand is not in your company.",
  STALE_DRAFT:
    "There is a newer Brand DNA draft. Review the latest revision before deciding.",
  INCOMPLETE_DRAFT:
    "This draft is missing required claims, so it cannot be approved. You can reject it.",
  DECISION_FINALIZED:
    "This exact revision already has a final decision. Check the draft again.",
  INVALID_INPUT: "The review request was not valid.",
  UNAVAILABLE:
    "iPix did not answer. Try again: nothing is approved or rejected until the database confirms it.",
  UNREADABLE: "iPix sent Brand DNA data this screen can't read.",
  INVALID_SERVICE_ORIGIN:
    "Brand DNA review is not configured for this app address.",
};

export class BrandDnaRefusal extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number) {
    super(
      BRAND_DNA_MESSAGES[code] ?? `Brand DNA review was refused (${code}).`,
    );
    this.code = code;
    this.status = status;
  }
}

export const brandIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const draftHashPattern = /^[0-9a-f]{64}$/;

const evidenceSchema = z
  .object({
    sourceUrl: z.string(),
    quote: z.string(),
    confidence: z.unknown().optional(),
  })
  .passthrough();

const claimSchema = z
  .object({
    value: z.string(),
    evidence: z.array(evidenceSchema).min(1),
    confidence: z.unknown().optional(),
  })
  .passthrough();

const missingClaimSchema = z.object({
  claim: z.enum(["tagline", "category", "targetAudience"]),
  reason: z.string(),
});

const scoreRowSchema = z
  .object({
    score_type: z.string(),
    score: z.number(),
    score_version: z.number().int(),
    source: z.string(),
    details: z
      .object({
        evidence: z.array(evidenceSchema).min(1),
        confidence: z.unknown().optional(),
      })
      .passthrough(),
  })
  .passthrough();

const profileSchema = z
  .object({
    schemaVersion: z.literal(2),
    name: z.string(),
    sourceUrl: z.string(),
    tagline: claimSchema.optional(),
    category: claimSchema.optional(),
    targetAudience: claimSchema.optional(),
    overview: claimSchema.optional(),
    brandVoice: claimSchema.optional(),
    mission: claimSchema.optional(),
    vision: claimSchema.optional(),
    uvp: claimSchema.optional(),
    positioning: claimSchema.optional(),
    brandPersonality: claimSchema.optional(),
    visualIdentity: z.object({
      mood: z.string(),
      colors: z.array(z.string()),
    }),
    scores: z.record(z.string(), z.number()),
    missingClaims: z.array(missingClaimSchema).optional(),
    _draft_scores: z.array(scoreRowSchema),
    _workflow_run_id: z.string().optional(),
  })
  .passthrough();

const snapshotAnswer = z.union([
  z.object({
    ok: z.literal(true),
    draft: z.null(),
    hash: z.null(),
    revision: z.null(),
  }),
  z.object({
    ok: z.literal(true),
    draft: profileSchema,
    hash: z.string().regex(draftHashPattern),
    revision: z.number().int().positive(),
  }),
]);

const decisionAnswer = z.object({
  ok: z.literal(true),
  code: z.enum([
    "APPROVED",
    "REJECTED",
    "ALREADY_APPROVED",
    "ALREADY_REJECTED",
  ]),
  approvalId: z.string().regex(brandIdPattern),
  revision: z.number().int().positive(),
  draftHash: z.string().regex(draftHashPattern),
});

export type BrandDnaEvidence = {
  sourceUrl: string;
  quote: string;
  confidence?: unknown;
};
export type BrandDnaClaim = {
  value: string;
  evidence: BrandDnaEvidence[];
  confidence?: unknown;
};
export type BrandDnaMissingClaim = {
  claim: "tagline" | "category" | "targetAudience";
  reason: string;
};
export type BrandDnaScoreRow = {
  score_type: string;
  score: number;
  score_version: number;
  source: string;
  details: { evidence: BrandDnaEvidence[]; confidence?: unknown };
};
export type BrandDnaProfile = {
  schemaVersion: 2;
  name: string;
  sourceUrl: string;
  tagline?: BrandDnaClaim;
  category?: BrandDnaClaim;
  targetAudience?: BrandDnaClaim;
  overview?: BrandDnaClaim;
  brandVoice?: BrandDnaClaim;
  mission?: BrandDnaClaim;
  vision?: BrandDnaClaim;
  uvp?: BrandDnaClaim;
  positioning?: BrandDnaClaim;
  brandPersonality?: BrandDnaClaim;
  visualIdentity: { mood: string; colors: string[] };
  scores: Record<string, number>;
  missingClaims?: BrandDnaMissingClaim[];
  _draft_scores: BrandDnaScoreRow[];
  _workflow_run_id?: string;
};

export type BrandDnaSnapshot =
  | { draft: null; hash: null; revision: null }
  | {
      draft: BrandDnaProfile;
      hash: string;
      revision: number;
    };

export type BrandDnaDecision = {
  ok: true;
  code: "APPROVED" | "REJECTED" | "ALREADY_APPROVED" | "ALREADY_REJECTED";
  approvalId: string;
  revision: number;
  draftHash: string;
};

export type BrandDnaDecisionInput = {
  brandId: string;
  /** The exact hash of the revision the person is looking at. */
  expectedDraftHash: string;
  decision: "approved" | "rejected";
};

/** The parts of a claim or score that may carry a stored confidence, shown only when present. */
export function confidenceText(value: unknown): string | undefined {
  if (typeof value === "string") {
    const text = value.trim();
    return text ? text.slice(0, 80) : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const level = (value as Record<string, unknown>).level;
    if (typeof level === "string" && level.trim()) {
      return level.trim().slice(0, 80);
    }
  }
  return undefined;
}

function originOf(value: string): string {
  if (!URL.canParse(value)) {
    throw new BrandDnaRefusal("INVALID_SERVICE_ORIGIN", 404);
  }
  const url = new URL(value);
  const loopback =
    url.hostname === "127.0.0.1" ||
    url.hostname === "localhost" ||
    url.hostname === "[::1]";
  if (
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback)) ||
    url.origin !== value
  ) {
    throw new BrandDnaRefusal("INVALID_SERVICE_ORIGIN", 404);
  }
  return url.origin;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function codeFrom(body: unknown): string | undefined {
  return body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).code === "string"
    ? ((body as Record<string, unknown>).code as string)
    : undefined;
}

export type BrandDnaReviewClient = {
  readSnapshot: (brandId: string) => Promise<BrandDnaSnapshot>;
  decide: (input: BrandDnaDecisionInput) => Promise<BrandDnaDecision>;
};

function defaultFetch(input: RequestInfo | URL, init?: RequestInit) {
  // `input` is the service origin validated by originOf() plus a fixed path built by request(),
  // never a caller-chosen host, scheme or URL.
  // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
  return fetch(input, init);
}

/**
 * A typed client for the consent service's trusted review/decision path. It uses only the injected
 * transport: no Supabase URL/key, no direct RPC, no app token. `fetchImpl` is injectable so tests can
 * observe the exact request without reaching the network.
 */
export function createBrandDnaReviewClient(
  transport: BrandDnaTransport,
  fetchImpl: (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => Promise<Response> = defaultFetch,
): BrandDnaReviewClient {
  const serviceOrigin = originOf(transport.serviceOrigin);

  async function request(
    path: string,
    init: RequestInit,
  ): Promise<Record<string, unknown>> {
    let token: string | null;
    try {
      token = transport.getToken();
    } catch {
      throw new BrandDnaRefusal("UNAUTHENTICATED", 401);
    }
    if (!token) throw new BrandDnaRefusal("UNAUTHENTICATED", 401);
    let response: Response;
    try {
      // serviceOrigin was validated to an exact https (or loopback http) origin by originOf(), and
      // every path is a fixed constant (the brand id only fills an encoded query value). No
      // caller-supplied host, scheme or URL reaches the transport.
      // nosemgrep: rules_lgpl_javascript_ssrf_rule-node-ssrf
      response = await fetchImpl(`${serviceOrigin}${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.headers ?? {}),
          Authorization: `Bearer ${token}`,
        },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new BrandDnaRefusal("UNAVAILABLE", 503);
    }
    const body = await readJson(response);
    if (!response.ok) {
      throw new BrandDnaRefusal(
        codeFrom(body) ?? "UNAVAILABLE",
        response.status,
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new BrandDnaRefusal("UNREADABLE", response.status);
    }
    if ((body as Record<string, unknown>).ok === false) {
      throw new BrandDnaRefusal(codeFrom(body) ?? "UNAVAILABLE", 409);
    }
    return body as Record<string, unknown>;
  }

  return {
    async readSnapshot(brandId) {
      if (!brandIdPattern.test(brandId)) {
        throw new BrandDnaRefusal("INVALID_INPUT", 422);
      }
      const body = await request(
        `${BRAND_DNA_PATH}?${new URLSearchParams({ brand: brandId }).toString()}`,
        { method: "GET" },
      );
      const parsed = snapshotAnswer.safeParse(body);
      if (!parsed.success) throw new BrandDnaRefusal("UNREADABLE", 502);
      return parsed.data.draft === null
        ? { draft: null, hash: null, revision: null }
        : {
            draft: parsed.data.draft,
            hash: parsed.data.hash,
            revision: parsed.data.revision,
          };
    },

    async decide(input) {
      if (
        !brandIdPattern.test(input.brandId) ||
        !draftHashPattern.test(input.expectedDraftHash) ||
        (input.decision !== "approved" && input.decision !== "rejected")
      ) {
        throw new BrandDnaRefusal("INVALID_INPUT", 422);
      }
      const body = await request(BRAND_DNA_DECISION_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId: input.brandId,
          expectedDraftHash: input.expectedDraftHash,
          decision: input.decision,
        }),
      });
      const parsed = decisionAnswer.safeParse(body);
      if (!parsed.success) throw new BrandDnaRefusal("UNREADABLE", 502);
      return parsed.data;
    },
  };
}
