import { createFileRoute, useLocation } from "@tanstack/react-router";
import { PageShell } from "@/components/layout/page-shell";
import { ReviewFrame } from "@/components/shoots/review-frame";

export const Route = createFileRoute("/_authed/_app/shoots/plan")({
  component: ShootRoute,
});

function ShootRoute() {
  // Another link to this screen changes the address without remounting it.
  useLocation({ select: (location) => location.href });
  // Taken from the window, untouched by the router: a draft travels after "#".
  const path = `/oauth/plan${window.location.search}${window.location.hash}`;
  return (
    <PageShell
      title="Shoot plan"
      backButton={{ label: "Home", linkProps: { to: "/" } }}
      width="wide"
    >
      <ReviewFrame
        base={import.meta.env?.VITE_IPIX_REVIEW_URL}
        path={path}
        title="Shoot plan"
      />
    </PageShell>
  );
}
