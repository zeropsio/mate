/**
 * A Mate page in a pane's frame: a Draft, a Preview or the Stage. Every pane that frames one draws
 * it here, so each asks the page's own Mate whether the page refuses framing (`useFrameRefusal`)
 * before it shows Chrome's broken page, and asks again on Reload (Karel 12-17 #904).
 */
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { ComponentType } from "react";

import { InlineDoor } from "~/components/ui/opens";
import { EmptyState } from "~/components/ui/empty";
import { cn } from "~/lib/utils";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { useFrameRefusal } from "~/zerops/useFrameRefusal";

export function FramedPage({
  address,
  asker,
  url,
  revision,
  title,
  width,
  refusal: shownRefusal,
  refused,
}: {
  /** The address the page answers at; its Mate is asked. None: a page of another site. */
  readonly address: AppAddress | undefined;
  /** The Mate a page of another site is asked of: a design's canvas's own. */
  readonly asker?: string | undefined;
  /** The page of the address it frames. */
  readonly url: string;
  /** Raised by the pane's Reload: the page loads and is checked again. */
  readonly revision: number;
  readonly title: string | undefined;
  /** A device width the page stands at; the whole room when none. */
  readonly width?: number | undefined;
  /** The header a design's page refuses framing by; a real page's own Mate is asked. */
  readonly refusal?: string | undefined;
  /** What stands where the page refuses framing, by the header it refuses with; the pane's words else. */
  readonly refused?: ComponentType<{ readonly header: string; readonly url: string }>;
}) {
  const frame =
    address === undefined
      ? { src: url, key: `${url}:${String(revision)}` }
      : previewFrameNavigation({ ...address, url }, revision);
  const asked = useFrameRefusal(address, url, revision, asker);
  const refusal = shownRefusal ?? asked;
  if (refusal !== undefined) {
    const Refused = refused ?? FrameRefused;
    return <Refused header={refusal} url={url} />;
  }
  return (
    <iframe
      className={cn(
        "min-h-0 border-0 bg-background",
        width === undefined ? "w-full flex-1" : "max-w-full ring-1 ring-rule",
      )}
      key={frame.key}
      referrerPolicy="no-referrer"
      sandbox={`${previewFrameSandbox(frame.src)} allow-modals allow-storage-access-by-user-activation`}
      src={frame.src}
      style={width === undefined ? undefined : { width }}
      title={title}
    />
  );
}

/**
 * The page refuses to be shown inside Mate (`X-Frame-Options`, or a `frame-ancestors` naming no
 * Mate origin): the words Karel chose (12-17 #904) and the way out, the page in a new tab. The header
 * that refuses stays on the element for a look to read.
 */
function FrameRefused({ header, url }: { readonly header: string; readonly url: string }) {
  return (
    <EmptyState data-frame-refusal={header} data-framed-page="refused" role="status" size="page">
      This page does not allow being shown inside Mate.{" "}
      <InlineDoor render={<a href={url} rel="noreferrer" target="_blank" />} to="away">
        Open it in a new tab
      </InlineDoor>
    </EmptyState>
  );
}
