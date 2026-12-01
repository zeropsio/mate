/**
 * A Mate's public addresses as a person picks them: in the conversation's top
 * bar (`ChatHeaderLinks`) and in the panel's Browser view. A pick opens the
 * address as its own tab in the panel; the arrow, or a new-tab gesture, opens
 * it in a new browser tab.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ExternalLinkIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { Button } from "~/components/ui/button";
import { addressOpenTarget, type AppAddress } from "@t3tools/client-runtime/zerops";
import { useRightPanelStore } from "../../rightPanelStore";
import { mateAddressOpenTarget } from "./MateAddresses.logic";

/** Opens the address where the gesture asks; a click on the row's own arrow is the arrow's. */
export function openMateAddress(
  threadRef: ScopedThreadRef,
  address: AppAddress,
  event?: MouseEvent<HTMLElement>,
): void {
  if (event?.target instanceof Element && event.target.closest("[data-mate-address-external]"))
    return;
  const gesture = mateAddressOpenTarget(event);
  if (gesture === "none") return;
  const target = addressOpenTarget(
    address.url,
    threadRef,
    gesture === "new-tab" ? "arrow" : "open",
  );
  if (target?.kind === "new-tab") {
    window.open(target.url, "_blank", "noopener,noreferrer");
  } else if (target?.kind === "panel") {
    useRightPanelStore.getState().openService(target.conversation, address.key, target.url);
  }
}

/** The row's second action: the address in a new browser tab. */
export function MateAddressExternalLink({
  address,
  className,
}: {
  readonly address: AppAddress;
  readonly className?: string;
}) {
  return (
    <Button
      aria-label={`Open ${address.tab} in a new tab`}
      className={className}
      data-mate-address-external
      render={<a href={address.url} rel="noreferrer" target="_blank" />}
      size="icon-xs"
      variant="ghost-muted"
    >
      <ExternalLinkIcon aria-hidden="true" />
    </Button>
  );
}
