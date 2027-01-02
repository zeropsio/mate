import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon } from "lucide-react";
import { useContext, type ComponentProps, type MouseEvent, type ReactNode } from "react";

import { ServiceBrowserLinkContext } from "~/components/ServiceBrowserLink";
import { Button, InlineButton } from "~/components/ui/button";
import { RealName } from "~/components/ui/real-name";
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

/** A plain press: a modified one is the browser's own (a new tab, a new window). */
const plain = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * An address as a press of its own look: a link to it, which a plain press opens beside the chat
 * where it can (`useAddressOpening`), so any other click still gives a tab. Named by `label`, or by
 * what it does to its `host`.
 */
export function AddressPress({
  address,
  label,
  host,
  ...button
}: {
  readonly address: AddressToOpen;
} & (
  | { readonly label: string; readonly host?: never }
  | { readonly host: string; readonly label?: never }
) &
  Omit<ComponentProps<typeof Button>, "render" | "aria-label">) {
  const beside = useAddressOpening(address);
  return (
    <Button
      {...button}
      aria-label={
        label ??
        `${beside === null ? ADDRESS_LINK_WORDS.window : ADDRESS_LINK_WORDS.beside}: ${host}`
      }
      onClick={(event) => {
        button.onClick?.(event);
        if (beside === null || !plain(event)) return;
        event.preventDefault();
        beside();
      }}
      render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
    />
  );
}

/** The new tab beside an address that opens beside the chat; nothing where opening it is one already. */
export function AddressNewTab({
  address,
  host,
  size = "icon-xs",
  otherwise = null,
}: {
  readonly address: AddressToOpen;
  readonly host: string;
  readonly size?: "icon-xs" | "icon-2xs";
  /** What stands there where the address's own press is that new tab. */
  readonly otherwise?: ReactNode;
}) {
  if (useAddressOpening(address) === null) return otherwise;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`${ADDRESS_LINK_WORDS.window}: ${host}`}
            render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
            size={size}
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
  );
}

/** A new tab's tip: what the press does, and the exact address it opens (`TipAddress`). */
function NewTabTip({ url }: { readonly url: string }) {
  return (
    <span className="grid gap-0.5">
      <span>{ADDRESS_LINK_WORDS.window}</span>
      <TipAddress url={url} />
    </span>
  );
}

/**
 * An address a person opens, drawn the same wherever one stands: its host in mono and link ink
 * (underlined on hover) opens it beside the conversation in the Mate browser (`useOpenAddress`),
 * and one quiet ↗ right after the host opens it in a new tab instead. The two presses are the
 * address's only ones, so neither competes with the row it stands in. A host wraps on a phone,
 * never cut. It takes the size of the text it stands in.
 *
 * Where hosts would be plumbing (a running copy's parts, each on a long generated host), one button
 * opens it instead (`OpenApp`).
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
      <AddressNewTab address={address} host={host} size="icon-2xs" />
    </span>
  );
}
