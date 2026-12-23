import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { ZeropsMark } from "~/components/ZeropsMark";

/**
 * Opens a place's or a Mate's project on Zerops: its words where there is room, its ↗ alone on a
 * phone or on a card (`compact`). It stands over a row or card that opens a page of its own.
 * `marked` leads it with the platform's Z, where it names the project a list's services live in.
 */
export function PlatformLink({
  href,
  compact = false,
  marked = false,
}: {
  readonly href: string;
  readonly compact?: boolean;
  readonly marked?: boolean;
}) {
  return (
    <Button
      aria-label="Open in Platform"
      className="relative z-10"
      render={<a href={href} rel="noreferrer" target="_blank" />}
      size={compact ? "icon-sm" : "sm"}
      title={compact ? "Open in Platform" : undefined}
      variant="ghost-muted"
    >
      {marked ? <ZeropsMark className="size-3.5 shrink-0" /> : null}
      {compact ? null : <span className="max-sm:hidden">Open in Platform</span>}
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
