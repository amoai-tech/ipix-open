import { createFileRoute } from "@tanstack/react-router";
import { BrandDnaReviewScreen } from "@/components/brands/brand-dna-review";

/**
 * One brand's Brand DNA draft on a page of its own, opened from the brand on Brands. The screen
 * shows the exact stored revision and sends its hash to the trusted first-party decision path.
 */
export const Route = createFileRoute("/_authed/_app/brands_/$brandId/review")({
  component: BrandDnaReviewRoute,
});

function BrandDnaReviewRoute() {
  const { brandId } = Route.useParams();
  return <BrandDnaReviewScreen brandId={brandId} key={brandId} />;
}
