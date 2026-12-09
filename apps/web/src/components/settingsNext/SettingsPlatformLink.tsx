import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

/** Opens the place's project on Zerops: its words where there is room, its ↗ alone on a phone. */
export function SettingsPlatformLink({ href }: { readonly href: string }) {
  return (
    <Button
      aria-label="Open in Platform"
      render={<a href={href} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="ghost-muted"
    >
      <span className="max-sm:hidden">Open in Platform</span>
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
