import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

/**
 * Opens a place's or a Mate's project on Zerops: its words where there is room, its ↗ alone on a
 * phone. It stands over a row that opens a page of its own.
 */
export function PlatformLink({ href }: { readonly href: string }) {
  return (
    <Button
      aria-label="Open in Platform"
      className="relative z-10"
      render={<a href={href} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="ghost-muted"
    >
      <span className="max-sm:hidden">Open in Platform</span>
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
