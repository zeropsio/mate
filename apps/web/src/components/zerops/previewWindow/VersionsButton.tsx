import { Link } from "@tanstack/react-router";
import { AppWindowIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";
import type { AddressConversation } from "~/zerops/useAppAddresses";

/** Opens the application's Mate bar in a new tab. A conversation can supply its own starting point. */
export function VersionsButton({
  groupId,
  conversation,
  place,
}: {
  /** While the application is unknown, the header holds the button's room. */
  readonly groupId: string | null;
  readonly conversation?: AddressConversation | undefined;
  readonly place: "page" | "header";
}) {
  const link =
    groupId === null ? undefined : (
      <Link
        {...previewWindowLocation(
          groupId,
          undefined,
          conversation === undefined ? undefined : { from: "conversation", ...conversation },
        )}
        rel="noreferrer"
        target="_blank"
      />
    );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label="Versions"
            data-zerops-surface="header-versions"
            render={link}
            size="sm"
            variant={place === "page" ? "secondary" : "sidebar"}
          />
        }
      >
        <AppWindowIcon aria-hidden="true" />
        <span
          className={place === "page" ? undefined : "hidden text-line @3xl/header-actions:inline"}
        >
          Versions
        </span>
      </TooltipTrigger>
      <TooltipPopup side="bottom">Open with Mate bar</TooltipPopup>
    </Tooltip>
  );
}
