import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";
import { useContext, type ReactNode } from "react";

import { ServiceBrowserLinkContext } from "~/components/ServiceBrowserLink";
import { Button, InlineButton } from "~/components/ui/button";
import { RealName } from "~/components/ui/real-name";
import { StatusMark, type StatusState } from "~/components/ui/status-mark";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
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

/** What a tile's press says to assistive technology: what it does, and which part it does it to. */
const tileLabel = (does: string, name: string): string => `${does}: ${name}`;

/**
 * The presses of a tile whose part serves: the whole tile opens it beside, its ↗ at the tile's end
 * a new tab, how the part stands (`words`) said just before it. Where the browser would not show
 * it, the whole tile is the ↗, and no second one repeats it. What the tile said while it waited
 * (`held`) leaves its room under the words and the ↗, which folds away in one short ease, so the
 * tile narrows to them instead of jumping.
 */
function TileOpening({
  address,
  name,
  opens,
  tip,
  words,
  held,
  quiet,
}: {
  readonly address: AddressToOpen;
  readonly name: string;
  readonly opens: string;
  readonly tip: ReactNode;
  readonly words: ReactNode;
  readonly held: ReactNode;
  readonly quiet: boolean;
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
                variant={quiet ? "outline" : "secondary"}
              />
            ) : (
              <Button
                aria-label={tileLabel(opens, name)}
                className="absolute inset-0 size-full"
                onClick={beside}
                size="sm"
                variant={quiet ? "outline" : "secondary"}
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
                <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
              </Tooltip>
            </span>
          )}
        </span>
      </span>
    </>
  );
}

/**
 * An address drawn as a tile for the part it serves, 28 px, a step under the presses beside it:
 * the whole tile is a secondary button that opens it (`TileOpening`), how its part stands said
 * before its ↗ (`words`), and the host is said only in its tooltip; its link is copied from the
 * bar of the browser it opens. With no address yet it is the same button, disabled, with what its
 * part waits for drawn on it (`children`); as the address arrives that leaves, the words and the ↗
 * take its room (`held`) and the room folds away. It keeps to its own box, so a card's row, a
 * sheet's list and a turn's report hold it alike.
 */
export function AddressTile({
  address,
  name,
  opens,
  tip,
  words,
  held,
  quiet = false,
  children,
  ...data
}: {
  /** Where the part serves; none while it has nothing to open. */
  readonly address: AddressToOpen | undefined;
  /** The part's name, for the presses' accessible names. */
  readonly name: string;
  /**
   * What opening it beside the chat does, for its accessible name: opens beside, or wakes and
   * opens; with nothing to open, how the part stands.
   */
  readonly opens: string;
  /** What its tooltip says while it opens: how the part stands and its host, never what a press does. */
  readonly tip: ReactNode;
  /** How its part stands, said before its ↗ while it opens. */
  readonly words?: ReactNode;
  /** What it said while it waited, once its address arrived: its room folds away under the ↗. */
  readonly held?: ReactNode;
  /** It stands back (`outline`): a part brought along unchanged beside those a change changed. */
  readonly quiet?: boolean | undefined;
  /** What the tile shows: how the part stands and its name. */
  readonly children: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  return (
    <span className="relative flex h-7 max-w-full min-w-0" {...data}>
      {address === undefined ? (
        <Button
          aria-label={tileLabel(opens, name)}
          className="absolute inset-0 size-full"
          disabled
          size="sm"
          variant="secondary"
        />
      ) : (
        <TileOpening
          address={address}
          held={held}
          name={name}
          opens={opens}
          quiet={quiet}
          tip={tip}
          words={words}
        />
      )}
      <span
        className={`pointer-events-none relative flex min-w-0 flex-1 items-center gap-2 ps-2.5 ${address === undefined ? "pe-2.5" : ""}`}
      >
        {children}
      </span>
    </span>
  );
}

/**
 * A part as a row of a sheet's list, 40 px: what it shows (`children`: how the part stands, its
 * name, its words) and at its end the ↗ that opens it in a new tab. The whole row opens it beside
 * the chat, as its tile does; where the browser would not show it, the ↗ is its one press. With
 * nothing to open, the row only says how the part stands.
 */
export function AddressRow({
  address,
  name,
  opens,
  children,
  ...data
}: {
  /** Where the part serves; none while it has nothing to open. */
  readonly address: AddressToOpen | undefined;
  /** The part's name, for the presses' accessible names. */
  readonly name: string;
  /** What opening it beside the chat does, for its accessible name: opens beside, or wakes and opens. */
  readonly opens: string;
  readonly children: ReactNode;
} & { readonly [attribute: `data-${string}`]: string | undefined }) {
  const beside = useAddressOpening(address ?? NOWHERE);
  return (
    <div
      className="relative grid h-10 min-w-0 grid-cols-[minmax(0,1fr)_--spacing(6)] items-center gap-2.5 ps-3.5 pe-2"
      {...data}
    >
      {address === undefined || beside === null ? null : (
        <Button
          aria-label={tileLabel(opens, name)}
          className="absolute inset-0 size-full"
          onClick={beside}
          size="sm"
          variant="ghost"
        />
      )}
      <span className="pointer-events-none relative flex min-w-0 items-center gap-2.5">
        {children}
      </span>
      {address === undefined ? null : (
        <span className="relative flex">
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
            <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
          </Tooltip>
        </span>
      )}
    </div>
  );
}

/** Nothing to open: the row's hooks still run, in their order, and open nothing. */
const NOWHERE: AddressToOpen = { groupId: "", place: "production", url: "" };

/**
 * An address named by a word in a line of words (a change's part by its service's name), in link
 * ink: the word opens it beside the chat, or, where the chat's browser would not show it, in a new
 * tab, its ↗ saying so. Its tooltip says what `tip` gives (how the part stands and its host); the
 * link is copied from the bar of the browser it opens.
 */
export function AddressWord({
  address,
  name,
  opens,
  tip,
}: {
  readonly address: AddressToOpen;
  readonly name: string;
  /** What opening it beside the chat does, for its accessible name: opens beside, or wakes and opens. */
  readonly opens: string;
  readonly tip: ReactNode;
}) {
  const beside = useAddressOpening(address);
  const label = `${beside === null ? ADDRESS_LINK_WORDS.window : opens}: ${name}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          beside === null ? (
            <InlineButton
              aria-label={label}
              render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
            />
          ) : (
            <InlineButton aria-label={label} onClick={beside} />
          )
        }
      >
        {name}
        {beside === null ? <ArrowUpRightIcon aria-hidden="true" /> : null}
      </TooltipTrigger>
      <TooltipPopup>
        <span className="grid gap-0.5">{tip}</span>
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * An address a person opens, drawn the same wherever one stands: its host in mono and link ink
 * (underlined on hover) opens it beside the conversation in the Mate browser (`useOpenAddress`),
 * and one quiet ↗ right after the host opens it in a new tab instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in. A host wraps on a phone,
 * never cut. Its state is said only while it does not work yet (`state`).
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
  state,
  ...data
}: {
  readonly address: AddressToOpen;
  readonly host: string;
  /** Said beside it while it does not work yet: a domain waiting for its DNS. */
  readonly state?: StatusState | undefined;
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
          <TooltipPopup>{ADDRESS_LINK_WORDS.window}</TooltipPopup>
        </Tooltip>
      )}
      {state === undefined ? null : <StatusMark className="ms-1.5" state={state} />}
    </span>
  );
}
