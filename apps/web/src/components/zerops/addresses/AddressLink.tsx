import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";

import { Button, InlineButton } from "~/components/ui/button";
import { RealName } from "~/components/ui/real-name";
import { StatusMark, type StatusState } from "~/components/ui/status-mark";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useOpenAddress, type AddressToOpen } from "~/zerops/openInMatePanel";

/** What the address's two presses say, the same on every surface: beside as the change card says it. */
export const ADDRESS_LINK_WORDS = {
  beside: CHANGE_CARD_WORDS.openBeside,
  window: "Opens in a new window",
} as const;

/**
 * An address a person opens, drawn the same wherever one stands: its host in mono and link ink
 * (underlined on hover) opens it beside the conversation in the Mate browser (`useOpenAddress`),
 * and one quiet ↗ right after the host opens it in a new window instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in. A host wraps on a phone,
 * never cut. Its state is said only while it does not work yet (`state`).
 */
export function AddressLink({
  address,
  host,
  state,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly host: string;
  /** Said beside it while it does not work yet: a domain waiting for its DNS. */
  readonly state?: StatusState | undefined;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const openBeside = useOpenAddress();
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-0.5" {...data}>
      <Tooltip>
        <TooltipTrigger
          render={
            <InlineButton
              className="min-w-0 shrink whitespace-normal text-start"
              onClick={() => openBeside(address)}
            />
          }
        >
          <RealName className="min-w-0 [overflow-wrap:anywhere]">{host}</RealName>
        </TooltipTrigger>
        <TooltipPopup>{ADDRESS_LINK_WORDS.beside}</TooltipPopup>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={`${ADDRESS_LINK_WORDS.window}: ${host}`}
              render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
              size="icon-2xs"
              variant="ghost-muted"
            />
          }
        >
          <ArrowUpRightIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
      </Tooltip>
      {state === undefined ? null : <StatusMark className="ms-1.5" state={state} />}
    </span>
  );
}
