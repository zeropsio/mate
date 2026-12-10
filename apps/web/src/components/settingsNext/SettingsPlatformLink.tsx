import { ArrowUpRightIcon } from "lucide-react";

import { Button } from "~/components/ui/button";

export function SettingsPlatformLink({ href }: { readonly href: string }) {
  return (
    <Button
      render={<a href={href} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="ghost-muted"
    >
      Open in Platform <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
