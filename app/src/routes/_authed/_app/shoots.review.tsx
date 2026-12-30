import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageShell } from "@/components/layout/page-shell";
import { ReviewFrame } from "@/components/shoots/review-frame";

export const Route = createFileRoute("/_authed/_app/shoots/review")({
  component: ShootRoute,
});

function ShootRoute() {
  // Read once: a draft travels after "#", and the page inside takes it from there.
  const [path] = useState(
    () => `/oauth/review${window.location.search}${window.location.hash}`,
  );
  return (
    <PageShell title="Review a shoot plan" width="wide">
      <ReviewFrame
        base={import.meta.env?.VITE_IPIX_REVIEW_URL}
        path={path}
        title="Review a shoot plan"
      />
    </PageShell>
  );
}
