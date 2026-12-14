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

/** An address drawn as a tile for the part it serves: the tile opens it, its host is its tooltip's. */
export interface AddressPart {
  /** The part's name, for the presses' accessible names. */
  readonly name: string;
  /** What opening it beside the chat does, for its accessible name: opens beside, or wakes and opens. */
  readonly opens: string;
  /** What the tile shows: how the part stands and its name. */
  readonly face: ReactNode;
  /** What the tile's tooltip says: how the part stands and its host, never what its press does. */
  readonly tip: ReactNode;
}

/**
 * How a press opens an address: beside the chat, or, where the conversation's browser would not
 * show it (`ServiceBrowserScope`'s one rule), in a new tab, its only outcome. Outside a
 * conversation it opens where `useOpenAddress` says.
 */
function useAddressOpening(address: AddressToOpen): (() => void) | null {
  const conversation = useContext(ServiceBrowserLinkContext);
  const openBeside = useOpenAddress();
  const leave = useContext(LeaveDialogContext);
  const open = conversation === null ? () => openBeside(address) : conversation(address.url);
  if (open === null) return null;
  // Beside the chat is under a sheet or dialog standing over it: it leaves, so the press is seen.
  return () => {
    open();
    leave?.();
  };
}

/**
 * The frame of an address's tile, 28 px, a step under the presses beside it: what it shows, its
 * press at its end, and the press the whole tile is (`press`, a secondary button: its own ground
 * and hairline) under both. A part with no address yet stands flat in the same seat, with nothing
 * to press. It keeps to its own box, so a card's row, a sheet's list and a turn's report hold it alike.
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
    <span className="relative flex h-7 max-w-full min-w-0" {...data}>
      {press}
      <span
        className={`pointer-events-none relative flex min-w-0 flex-1 items-center ps-2.5 ${end === undefined ? "pe-2.5" : "pe-0.5"}`}
      >
        <span className="flex min-w-0 items-center gap-2">{children}</span>
        {end === undefined ? null : (
          <span className="pointer-events-auto ms-auto flex shrink-0 items-center ps-0.5">
            {end}
          </span>
        )}
      </span>
    </span>
  );
}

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
 * Where hosts would be plumbing (a change's parts, each on a long generated host), a `part` draws
 * the address as a tile instead (`AddressTile`): the whole tile opens it beside, the ↗ stays, and
 * the host is said only in the tile's tooltip. Its link is copied from the bar of the browser the
 * tile opens, where the address is on show.
 *
 * Where the conversation's browser would not show the address (`useAddressOpening`), its one press
 * opens it in a new tab and says so, and no ↗ repeats it.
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
  const beside = useAddressOpening(address);
  if (part !== undefined) {
    const does = beside === null ? ADDRESS_LINK_WORDS.window : part.opens;
    return (
      <AddressTile
        {...data}
        end={
          // Its press already opens a new tab where the browser would not show it: no second one.
          beside === null ? undefined : (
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
          )
        }
        press={
          <Tooltip>
            <TooltipTrigger
              render={
                beside === null ? (
                  <Button
                    aria-label={`${does}: ${part.name}`}
                    className="absolute inset-0 size-full"
                    render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                    size="sm"
                    variant="secondary"
                  />
                ) : (
                  <Button
                    aria-label={`${does}: ${part.name}`}
                    className="absolute inset-0 size-full"
                    onClick={beside}
                    size="sm"
                    variant="secondary"
                  />
                )
              }
            />
            <TooltipPopup>
              <span className="grid gap-0.5">{part.tip}</span>
            </TooltipPopup>
          </Tooltip>
        }
      >
        {part.face}
        {/* Opening only a new tab, the whole tile is the ↗: its mark rides on the face. */}
        {beside === null ? (
          <ArrowUpRightIcon
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        ) : null}
      </AddressTile>
    );
  }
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
