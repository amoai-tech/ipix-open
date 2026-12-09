import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Failure, failureInstead } from "@/lib/load-failure";
import { createClient } from "./client";
import { safeNextPath } from "./safe-next-path";

export type OAuthConsentDecision = "approve" | "deny";

export interface UseOAuthConsentOptions {
  authorizationId?: string | null;
  signInPath?: string;
}

const withNextParam = (path: string, next: string) => {
  const url = new URL(path, window.location.origin);
  const searchParams = new URLSearchParams(url.search);
  searchParams.set("next", next);
  url.search = searchParams.toString();
  return `${url.pathname}${url.search}${url.hash}`;
};

const useOAuthConsent = ({
  authorizationId,
  signInPath = "/auth/login",
}: UseOAuthConsentOptions) => {
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(
    null,
  );
  const [error, setError] = useState<Failure | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [decision, setDecision] = useState<OAuthConsentDecision | null>(null);
  // Each committed authorization has its own decision owner. Invalidate before
  // paint on change/unmount; a late completion cannot redirect or unlock a new owner.
  const decisionOwner = useRef<{
    id: typeof authorizationId;
    busy: boolean;
  } | null>(null);
  useLayoutEffect(() => {
    decisionOwner.current = { id: authorizationId, busy: false };
    return () => {
      decisionOwner.current = null;
    };
  }, [authorizationId]);

  useEffect(() => {
    let active = true;
    const owner = decisionOwner.current;
    const isCurrent = () =>
      active && owner !== null && decisionOwner.current === owner;

    const loadAuthorization = async () => {
      setIsLoading(true);
      setError(null);
      setDetails(null);
      if (!decisionOwner.current?.busy) setDecision(null);

      if (!authorizationId) {
        setError({
          message:
            "This page needs an authorization_id. Start again from your OAuth client.",
        });
        setIsLoading(false);
        return;
      }

      try {
        const supabase = createClient();
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError && !isAuthSessionMissingError(userError)) {
          if (isCurrent()) {
            setError(
              failureInstead(
                userError,
                "Unable to verify your QA session. Sign in again.",
              ),
            );
            setIsLoading(false);
          }
          return;
        }

        if (!user) {
          const next = `${window.location.pathname}${window.location.search}`;
          if (isCurrent()) {
            window.location.replace(
              withNextParam(safeNextPath(signInPath, "/auth/login"), next),
            );
          }
          return;
        }

        const { data, error } =
          await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
        if (error) {
          if (isCurrent()) {
            setError(
              failureInstead(
                error,
                "Unable to load authorization. Start again from your OAuth client.",
              ),
            );
            setIsLoading(false);
          }
          return;
        }

        if (!("authorization_id" in data)) {
          if (isCurrent()) {
            window.location.replace(data.redirect_url);
          }
          return;
        }

        if (isCurrent()) {
          setDetails(data);
          setIsLoading(false);
        }
      } catch {
        if (isCurrent()) {
          setError({
            message:
              "Unable to load authorization. Check your connection and start again.",
          });
          setIsLoading(false);
        }
      }
    };

    void loadAuthorization();
    return () => {
      active = false;
    };
  }, [authorizationId, signInPath]);

  const decide = useCallback(
    async (action: OAuthConsentDecision) => {
      const owner = decisionOwner.current;
      if (
        !authorizationId ||
        !owner ||
        owner.id !== authorizationId ||
        owner.busy ||
        details?.authorization_id !== authorizationId
      )
        return;

      owner.busy = true;
      setDecision(action);
      setError(null);
      let redirecting = false;
      try {
        const supabase = createClient();
        const result =
          action === "approve"
            ? await supabase.auth.oauth.approveAuthorization(authorizationId, {
                skipBrowserRedirect: true,
              })
            : await supabase.auth.oauth.denyAuthorization(authorizationId, {
                skipBrowserRedirect: true,
              });

        if (decisionOwner.current !== owner) return;
        if (result.error) {
          setError(
            failureInstead(
              result.error,
              "Unable to submit authorization. Check your connection and try again.",
            ),
          );
          return;
        }
        if (!result.data?.redirect_url) {
          setError({
            message:
              "The server did not return a redirect. Start again from your OAuth client.",
          });
          return;
        }
        window.location.assign(result.data.redirect_url);
        redirecting = true;
      } catch {
        if (decisionOwner.current !== owner) return;
        setError({
          message:
            "Unable to submit authorization. Check your connection and try again.",
        });
      } finally {
        if (!redirecting && decisionOwner.current === owner) {
          setDecision(null);
          owner.busy = false;
        }
      }
    },
    [authorizationId, details],
  );

  return {
    details,
    email: details?.user.email ?? null,
    error,
    isLoading,
    decision,
    approve: () => decide("approve"),
    deny: () => decide("deny"),
  };
};

type UseOAuthConsentReturn = ReturnType<typeof useOAuthConsent>;

export {
  type OAuthAuthorizationDetails,
  type UseOAuthConsentReturn,
  useOAuthConsent,
};
