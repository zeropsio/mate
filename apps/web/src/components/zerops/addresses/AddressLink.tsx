import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";
import { useContext, type ReactNode } from "react";

import { ServiceBrowserLinkContext } from "~/components/ServiceBrowserLink";
import { Button, InlineButton } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { RealName } from "~/components/ui/real-name";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useOpenAddress, type AddressToOpen } from "~/zerops/openInMatePanel";

import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";

/** What the address's two presses say, the same on every surface: beside as the change card says it. */
export const ADDRESS_LINK_WORDS = {
  beside: CHANGE_CARD_WORDS.openBeside,
  window: "Opens in a new tab",
} as const;

/**
 * How a press opens an address: beside the chat, or, where the browser never frames its place
 * (Production, `framedPlace`) or the conversation's browser would not show it
 * (`ServiceBrowserScope`'s one rule), in a new tab, its only outcome. Outside a conversation it
 * opens where `useOpenAddress` says.
 */
function useAddressOpening(address: AddressToOpen): (() => void) | null {
  const conversation = useContext(ServiceBrowserLinkContext);
  const openBeside = useOpenAddress();
  const leave = useContext(LeaveDialogContext);
  if (!framedPlace(address.place)) return null;
  const open = conversation === null ? () => openBeside(address) : conversation(address.url);
  if (open === null) return null;
  // Beside the chat is under a sheet or dialog standing over it: it leaves, so the press is seen.
  return () => {
    open();
    leave?.();
  };
}

/**
 * An address as every tooltip prints it, under what the tooltip says first: whole, in the
 * tooltip's own ink (the mono face already sets it apart), never a fainter copy in one of them.
 */
export function TipAddress({ url }: { readonly url: string }) {
  return (
    <span className="font-normal">
      <RealName>{url}</RealName>
    </span>
  );
}

/** A new tab's tip: what the press does, and the exact address it opens (`TipAddress`). */
export function NewTabTip({ url }: { readonly url: string }) {
  return (
    <span className="grid gap-0.5">
      <span>{ADDRESS_LINK_WORDS.window}</span>
      <TipAddress url={url} />
    </span>
  );
}

/** What a tile's press says to assistive technology: what it does, and which part it does it to. */
const tileLabel = (does: string, name: string): string => `${does}: ${name}`;

/**
 * An address drawn as a tile for the part it serves, 28 px: the whole tile is one link on the
 * link's own quiet ground, its name in link ink, so it reads as an address and never as an action.
 * It opens beside the chat where its place is framed (`useAddressOpening`), a held ⌘ or a middle press
 * in a new tab as any link does; where only a new tab shows it, a ↗ at its end says so. With no
 * address it is no press: what its part waits for, plain (`children`). A part with other addresses has
 * its caret after the tile (`more`). It keeps to its own box, so a card's row, a sheet's list and a
 * turn's report hold it alike.
 */
export function AddressTile({
  address,
  name,
  opens,
  more,
  children,
  ...data
}: {
  /** Where the part serves; none while it has nothing to open. */
  readonly address: AddressToOpen | undefined;
  /** The part's name, for the link's accessible name. */
  readonly name: string;
  /** What opening it beside the chat does, for its accessible name: opens, or wakes and opens. */
  readonly opens: string;
  /** While it opens, after it: the caret to its part's other addresses. */
  readonly more?: ReactNode;
  readonly children: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  if (address === undefined)
    return (
      <span className={TILE} {...data}>
        {children}
      </span>
    );
  return (
    <span className="flex min-w-0 items-center gap-0.5">
      <OpeningTile address={address} name={name} opens={opens} {...data}>
        {children}
      </OpeningTile>
      {more}
    </span>
  );
}

const TILE = "flex h-7 max-w-full min-w-0 items-center gap-1.5 text-body";

function OpeningTile({
  address,
  name,
  opens,
  children,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly name: string;
  readonly opens: string;
  readonly children: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const beside = useAddressOpening(address);
  return (
    <a
      aria-label={tileLabel(beside === null ? ADDRESS_LINK_WORDS.window : opens, name)}
      className={cn(
        TILE,
        "relative rounded-control bg-address-surface px-2.5 outline-none transition-colors duration-150 hover:bg-address-surface-hover focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2",
      )}
      href={address.url}
      onClick={(event) => {
        if (beside === null || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        beside();
      }}
      rel="noopener noreferrer"
      target="_blank"
      {...data}
    >
      {children}
      {beside === null ? (
        <ArrowUpRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      ) : null}
    </a>
  );
}

/**
 * One of a part's addresses in its caret's pop, 32 px: its host in mono, the whole line opening it
 * as its tile does (beside the chat, or a new tab where the browser would not show it), then its ↗
 * to a new tab where the line opens it beside, and its copy.
 */
export function AddressLine({
  address,
  host,
}: {
  readonly address: AddressToOpen;
  readonly host: string;
}) {
  const beside = useAddressOpening(address);
  return (
    <div className="relative flex h-8 min-w-0 items-center gap-1 ps-1.5">
      {beside === null ? (
        <Button
          aria-label={tileLabel(ADDRESS_LINK_WORDS.window, host)}
          className="absolute inset-0 size-full"
          render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
          size="sm"
          variant="ghost"
        />
      ) : (
        <Button
          aria-label={tileLabel(ADDRESS_LINK_WORDS.beside, host)}
          className="absolute inset-0 size-full"
          onClick={beside}
          size="sm"
          variant="ghost"
        />
      )}
      <span className="pointer-events-none relative min-w-0 flex-1 truncate text-body">
        <RealName>{host}</RealName>
      </span>
      <span className="relative flex items-center">
        {beside === null ? (
          <span className="flex size-6 items-center justify-center">
            <ArrowUpRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </span>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={tileLabel(ADDRESS_LINK_WORDS.window, host)}
                  render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                  size="icon-xs"
                  variant="ghost-muted"
                />
              }
            >
              <ArrowUpRightIcon aria-hidden="true" />
            </TooltipTrigger>
            <TooltipPopup>
              <NewTabTip url={address.url} />
            </TooltipPopup>
          </Tooltip>
        )}
        <CopyButton label={host} size="icon-xs" value={address.url} />
      </span>
    </div>
  );
}

/**
 * An address a person opens, drawn the same wherever one stands: its host in mono and link ink
 * (underlined on hover) opens it beside the conversation in the Mate browser (`useOpenAddress`),
 * and one quiet ↗ right after the host opens it in a new tab instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in. A host wraps on a phone,
 * never cut. It takes the size of the text it stands in.
 *
 * Where hosts would be plumbing (a change's parts, each on a long generated host), the address is
 * drawn as a tile instead (`AddressTile`).
 *
 * Where the browser would not show the address (`useAddressOpening`: Production, or one the
 * conversation's browser does not list), its one press opens it in a new tab and its ↗ rides on the
 * host, said as a link out, with no second ↗ beside it.
 */
export function AddressLink({
  address,
  host,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly host: string;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const beside = useAddressOpening(address);
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-0.5" {...data}>
      <Tooltip>
        <TooltipTrigger
          render={
            beside === null ? (
              <InlineButton
                className="min-w-0 shrink whitespace-normal text-start"
                render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
              />
            ) : (
              <InlineButton
                className="min-w-0 shrink whitespace-normal text-start"
                onClick={beside}
              />
            )
          }
        >
          <RealName className="min-w-0 [overflow-wrap:anywhere]">{host}</RealName>
          {beside === null ? <ArrowUpRightIcon aria-hidden="true" /> : null}
        </TooltipTrigger>
        <TooltipPopup>
          {beside === null ? ADDRESS_LINK_WORDS.window : ADDRESS_LINK_WORDS.beside}
        </TooltipPopup>
      </Tooltip>
      {beside === null ? null : (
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
          <TooltipPopup>
            <NewTabTip url={address.url} />
          </TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}
