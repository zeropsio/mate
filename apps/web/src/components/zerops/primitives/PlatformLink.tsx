import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

/**
 * Opens a place's or a Mate's project on Zerops: its words where there is room, its ↗ alone on a
 * phone or on a card (`compact`). It stands over a row or card that opens a page of its own.
 */
export function PlatformLink({
  href,
  compact = false,
}: {
  readonly href: string;
  readonly compact?: boolean;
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
      {compact ? null : <span className="max-sm:hidden">Open in Platform</span>}
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
