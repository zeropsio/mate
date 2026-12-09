import { addressOpenTarget } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon, GlobeIcon } from "lucide-react";

import { Button, InlineButton } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useOpenAddressBeside, type AddressToOpen } from "~/zerops/openInMatePanel";

/** What the address's two presses say, the same on every surface. */
export const ADDRESS_LINK_WORDS = {
  beside: "Open in the Mate browser",
  window: "Open in a new window",
} as const;

/**
 * An address a person opens, drawn the same wherever one stands: a globe and its host in link ink
 * (underlined on hover) open it beside the conversation in the Mate browser (`useOpenAddressBeside`),
 * and one quiet ↗ right after the host opens it in a new window instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in.
 */
export function AddressLink({
  address,
  host,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly host: string;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const openBeside = useOpenAddressBeside();
  const arrow = addressOpenTarget(address.url, null, "arrow");
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-0.5" {...data}>
      <Tooltip>
        <TooltipTrigger
          render={<InlineButton className="min-w-0 shrink" onClick={() => openBeside(address)} />}
        >
          <GlobeIcon aria-hidden="true" className="me-0.5" />
          <span className="truncate">{host}</span>
        </TooltipTrigger>
        <TooltipPopup>{ADDRESS_LINK_WORDS.beside}</TooltipPopup>
      </Tooltip>
      {arrow?.kind !== "new-tab" ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={`${ADDRESS_LINK_WORDS.window}: ${host}`}
                render={<a href={arrow.url} rel="noopener noreferrer" target="_blank" />}
                size="icon-2xs"
                variant="ghost-muted"
              />
            }
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}
