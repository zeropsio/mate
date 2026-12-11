import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CopyButton } from "~/components/ui/copy-button";
import { RealName } from "~/components/ui/real-name";
import { StatusMark, type StatusState } from "~/components/ui/status-mark";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useOpenAddress, type AddressToOpen } from "~/zerops/openInMatePanel";

/** What the address's two presses say, the same on every surface: beside as the change card says it. */
export const ADDRESS_LINK_WORDS = {
  beside: CHANGE_CARD_WORDS.openBeside,
  window: "Opens in a new window",
} as const;

/** An address drawn as a tile for the part it serves: the tile opens it, its host is its tooltip's. */
export interface AddressPart {
  /** The part's name, for the presses' accessible names. */
  readonly name: string;
  /** What opening it does, said to a screen reader: opens beside, or wakes and opens. */
  readonly opens: string;
  /** What the tile shows: how the part stands and its name. */
  readonly face: ReactNode;
  /** What the tile's tooltip says: what it does, how the part stands, its host. */
  readonly tip: ReactNode;
}

/**
 * The frame of an address's tile, set into the surface it stands on: what it shows, its presses
 * at its end, and the press the whole tile is (`press`) under both. A part with no address yet
 * stands in the same frame with nothing to press.
 */
export function AddressTile({
  children,
  press,
  end,
  ...data
}: {
  readonly children: ReactNode;
  readonly press?: ReactNode;
  readonly end?: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  return (
    <Card variant="inset" {...data}>
      {press}
      <div
        className={`pointer-events-none relative flex h-8 min-w-0 items-center gap-2 ps-2.5 ${end === undefined ? "pe-3" : "pe-1"}`}
      >
        {children}
        {end === undefined ? null : (
          <span className="pointer-events-auto ms-auto flex shrink-0 items-center">{end}</span>
        )}
      </div>
    </Card>
  );
}

/**
 * An address a person opens, drawn the same wherever one stands: its host in mono and link ink
 * (underlined on hover) opens it beside the conversation in the Mate browser (`useOpenAddress`),
 * and one quiet ↗ right after the host opens it in a new window instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in. A host wraps on a phone,
 * never cut. Its state is said only while it does not work yet (`state`).
 *
 * Where hosts would be plumbing (a change's parts, each on a long generated host), a `part` draws
 * the address as a tile instead (`AddressTile`): the whole tile opens it beside, Copy takes the
 * link, the ↗ stays, and the host is said only in the tile's tooltip.
 */
export function AddressLink({
  address,
  host,
  state,
  part,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly host: string;
  /** Said beside it while it does not work yet: a domain waiting for its DNS. */
  readonly state?: StatusState | undefined;
  readonly part?: AddressPart | undefined;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const openBeside = useOpenAddress();
  if (part !== undefined) {
    return (
      <AddressTile
        {...data}
        end={
          <>
            <CopyButton label={`${part.name}'s link`} size="icon-xs" value={address.url} />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={`${ADDRESS_LINK_WORDS.window}: ${part.name}`}
                    render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                    size="icon-xs"
                    variant="ghost-muted"
                  />
                }
              >
                <ArrowUpRightIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
            </Tooltip>
          </>
        }
        press={
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={`${part.opens}: ${part.name}`}
                  className="absolute inset-0 size-full"
                  onClick={() => openBeside(address)}
                  variant="ghost"
                />
              }
            />
            <TooltipPopup>{part.tip}</TooltipPopup>
          </Tooltip>
        }
      >
        {part.face}
      </AddressTile>
    );
  }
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
