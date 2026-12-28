import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";
import { useContext, type ReactNode } from "react";

import { ServiceBrowserLinkContext } from "~/components/ServiceBrowserLink";
import { Button, InlineButton } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { RealName } from "~/components/ui/real-name";
import { Separator } from "~/components/ui/separator";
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
 * The presses of a tile whose part serves: the whole tile opens it beside, its ↗ at the tile's end
 * a new tab, how the part stands (`words`) said just before it. Where the browser would not show
 * it, the whole tile is the ↗, and no second one repeats it. What the tile said while it waited
 * (`held`) leaves its room under the words and the ↗, which folds away in one short ease, so the
 * tile narrows to them instead of jumping. A part with other addresses has its caret past the ↗,
 * behind a hairline (`more`).
 */
function TileOpening({
  address,
  name,
  opens,
  tip,
  words,
  held,
  more,
}: {
  readonly address: AddressToOpen;
  readonly name: string;
  readonly opens: string;
  readonly tip: ReactNode;
  readonly words: ReactNode;
  readonly held: ReactNode;
  readonly more: ReactNode;
}) {
  const beside = useAddressOpening(address);
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            beside === null ? (
              <Button
                aria-label={tileLabel(ADDRESS_LINK_WORDS.window, name)}
                className="absolute inset-0 size-full"
                render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                size="sm"
                variant="secondary"
              />
            ) : (
              <Button
                aria-label={tileLabel(opens, name)}
                className="absolute inset-0 size-full"
                onClick={beside}
                size="sm"
                variant="secondary"
              />
            )
          }
        />
        <TooltipPopup>
          <span className="grid gap-0.5">{tip}</span>
        </TooltipPopup>
      </Tooltip>
      {/* Its words' and ↗'s seat, over the room of what it said while it waited, which folds away;
          a press anywhere but the ↗ falls through to the tile's. */}
      <span className="pointer-events-none relative order-last grid shrink-0 items-center">
        {held === undefined ? null : (
          <span
            aria-hidden="true"
            className="col-start-1 row-start-1 grid grid-cols-[0fr] transition-[grid-template-columns] duration-200 ease-out starting:grid-cols-[1fr] motion-reduce:transition-none"
          >
            <span className="invisible min-w-0 overflow-hidden whitespace-nowrap">
              <span className="flex ps-2 pe-2.5">{held}</span>
            </span>
          </span>
        )}
        <span className="col-start-1 row-start-1 flex items-center justify-self-end">
          {words === undefined ? null : (
            <span className="flex whitespace-nowrap ps-2">{words}</span>
          )}
          {beside === null ? (
            <span className="flex items-center ps-2 pe-2.5">
              <ArrowUpRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
            </span>
          ) : (
            <span className="pointer-events-auto flex items-center px-0.5">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={tileLabel(ADDRESS_LINK_WORDS.window, name)}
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
            </span>
          )}
          {more === undefined ? null : (
            // No taller than the tile: a seat past it would push the ↗ beside it off the name's line.
            <span className="pointer-events-auto flex items-center gap-0.5 pe-0.5">
              <span className="flex h-4">
                <Separator orientation="vertical" />
              </span>
              {more}
            </span>
          )}
        </span>
      </span>
    </>
  );
}

/**
 * An address drawn as a tile for the part it serves, 28 px (36 under a finger), a step under the presses beside it:
 * the whole tile is a secondary button that opens it (`TileOpening`), how its part stands said
 * before its ↗ (`words`), and the host is said only in its tooltip; its link is copied from the
 * bar of the browser it opens. With no address yet it is the same button, disabled, with what its
 * part waits for drawn on it (`children`); as the address arrives that leaves, the words and the ↗
 * take its room (`held`) and the room folds away. A part with other addresses has its caret at
 * the end (`more`). It keeps to its own box, so a card's row, a sheet's list and a turn's report
 * hold it alike.
 */
export function AddressTile({
  address,
  name,
  opens,
  tip,
  words,
  held,
  more,
  onPress,
  comes = false,
  children,
  ...data
}: {
  /** Where the part serves; none while it has nothing to open. */
  readonly address: AddressToOpen | undefined;
  /** The part's name, for the presses' accessible names. */
  readonly name: string;
  /**
   * What opening it beside the chat does, for its accessible name: opens beside, or wakes and
   * opens; with nothing to open, how the part stands, or what its press does.
   */
  readonly opens: string;
  /** Its address is on its way: the ↗'s place stands already, so nothing beside it moves then. */
  readonly comes?: boolean;
  /** With nothing to open, its one press where it has one: a stopped part's start. */
  readonly onPress?: (() => void) | undefined;
  /** What its tooltip says while it opens: how the part stands and its host, never what a press does. */
  readonly tip: ReactNode;
  /** How its part stands, said before its ↗ while it opens. */
  readonly words?: ReactNode;
  /** What it said while it waited, once its address arrived: its room folds away under the ↗. */
  readonly held?: ReactNode;
  /** While it opens, past its ↗: the caret to its part's other addresses. */
  readonly more?: ReactNode;
  /** What the tile shows: how the part stands and its name. */
  readonly children: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  return (
    <span className="relative flex h-7 max-w-full min-w-0 pointer-coarse:h-9" {...data}>
      {address === undefined ? (
        <Button
          aria-label={tileLabel(opens, name)}
          className="absolute inset-0 size-full"
          disabled={onPress === undefined}
          onClick={onPress}
          size="sm"
          variant="secondary"
        />
      ) : (
        <TileOpening
          address={address}
          held={held}
          more={more}
          name={name}
          opens={opens}
          tip={tip}
          words={words}
        />
      )}
      <span
        className={cn(
          "pointer-events-none relative flex min-w-0 flex-1 items-center gap-2 ps-2.5",
          address === undefined && (comes ? "pe-7 pointer-coarse:pe-8.5" : "pe-2.5"),
        )}
      >
        {children}
      </span>
    </span>
  );
}

/**
 * One of a part's addresses in its caret's pop, 32 px (44 under a finger): its host in mono, the whole line opening it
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
    <div className="relative flex h-8 min-w-0 items-center gap-1 ps-1.5 pointer-coarse:h-11">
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
      <span className="relative flex items-center pointer-coarse:gap-5 pointer-coarse:pe-2.5">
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
