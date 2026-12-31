import { RefreshCwIcon } from "lucide-react";

import { APP_UPDATE_WORDS, useReadyAppUpdate } from "~/lib/appUpdate";
import { NEW_VERSION_WORDS, useNewVersionOut } from "~/lib/newVersion";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * A newer build than the page's is live: one pill at the end of the menu's last row, New project's,
 * standing until the person reloads (`hearLiveBuild`), so nothing moves as it comes and nothing is
 * under it. A standing fact, not an event: as a toast that never ended it stood over whatever was
 * under it, the conversation's top included. The closed menu shows its glyph alone, and so does a
 * phone's while the open browsers stand beside it, or New project would lose its name. A new version of
 * the Mac app comes first: its restart brings the newer build too.
 */
export function SidebarNewVersionPill({ glyph = false }: { readonly glyph?: boolean }) {
  const out = useNewVersionOut();
  const app = useReadyAppUpdate();
  if (!out && app === null) return null;
  const words = app === null ? NEW_VERSION_WORDS : APP_UPDATE_WORDS;
  return (
    <span className="flex flex-none motion-safe:animate-arrive">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`${words.name}. ${words.press}`}
              data-zerops-surface="sidebar-new-version"
              onClick={() =>
                app === null ? window.location.reload() : window.desktopBridge?.restartToUpdate()
              }
              shape="round"
              size={glyph ? "icon-md" : "sm"}
              variant="news"
            />
          }
        >
          <RefreshCwIcon aria-hidden="true" className="size-3.5" />
          {glyph ? null : (
            <span className="@max-sm/foot:group-has-data-[zerops-surface=sidebar-open-browsers]/foot:hidden">
              {words.name}
            </span>
          )}
        </TooltipTrigger>
        <TooltipPopup side={glyph ? "right" : "top"}>{words.press}</TooltipPopup>
      </Tooltip>
    </span>
  );
}
