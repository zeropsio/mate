import { RefreshCwIcon } from "lucide-react";

import { NEW_VERSION_WORDS, useNewVersionOut } from "~/lib/newVersion";

import { Button } from "../ui/button";

/**
 * A newer build than the page's is live: one quiet row at the menu's foot, standing until the
 * person reloads (`hearLiveBuild`). A standing fact, not an event: as a toast that never ended it
 * stood over whatever was under it, the conversation's top included.
 */
export function SidebarNewVersionPill() {
  const out = useNewVersionOut();
  if (!out) return null;
  return (
    <Button
      className="w-full justify-start"
      onClick={() => window.location.reload()}
      size="sm"
      variant="sidebar"
    >
      <RefreshCwIcon aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-start">{NEW_VERSION_WORDS.title}</span>
      <span className="text-foreground">{NEW_VERSION_WORDS.press}</span>
    </Button>
  );
}
