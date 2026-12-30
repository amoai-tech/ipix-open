import { Alert, AlertTitle } from "@/components/ui/alert";

/**
 * iPix's plan and review pages, shown inside OpenBot (IPI-1388). The page is the consent service's
 * own, on its own address: the person signs in inside the frame, and nothing on OpenBot's side,
 * a Bot's pages included, can read that sign-in or press its buttons.
 */
export function ReviewFrame({
  base,
  path,
  title,
}: {
  /** The consent service's address; unset where the screen is not set up. */
  base: string | undefined;
  /** The page on it, with its query and the draft after "#". */
  path: string;
  title: string;
}) {
  if (!base) {
    return (
      <Alert>
        <AlertTitle>Shoot plan review isn't set up here yet.</AlertTitle>
      </Alert>
    );
  }
  return (
    <iframe
      // A new draft changes only what follows "#", which would not reload the page inside.
      key={path}
      className="h-[75vh] w-full rounded-lg border bg-white"
      // Its own origin, which is not OpenBot's: it keeps its sign-in there and submits its forms.
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
      src={new URL(path, base).href}
      title={title}
    />
  );
}
