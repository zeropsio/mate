import { RefreshCwIcon } from "lucide-react";

import { APP_UPDATE_WORDS, useReadyAppUpdate } from "~/lib/appUpdate";
import { NEW_VERSION_WORDS, useNewVersionOut } from "~/lib/newVersion";

import { Button } from "../ui/button";

/**
 * A newer build than the page's is live: one quiet row at the menu's foot, standing until the
 * person reloads (`hearLiveBuild`). A standing fact, not an event: as a toast that never ended it
 * stood over whatever was under it, the conversation's top included. A new version of the Mac app
 * comes first: its restart brings the newer build too.
 */
export function SidebarNewVersionPill() {
  const out = useNewVersionOut();
  const app = useReadyAppUpdate();
  if (!out && app === null) return null;
  const words = app === null ? NEW_VERSION_WORDS : APP_UPDATE_WORDS;
  return (
    <Button
      className="w-full justify-start"
      onClick={() =>
        app === null ? window.location.reload() : window.desktopBridge?.restartToUpdate()
      }
      size="sm"
      variant="sidebar"
    >
      <RefreshCwIcon aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-start">{words.title}</span>
      <span className="text-foreground">{words.press}</span>
    </Button>
  );
}
