/**
 * One place's addresses: its domains, per-service Zerops links, direct connections and IPs.
 * The account host supplies the place's evidence and owns its writes.
 */
import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import { ChevronDownIcon, CreditCardIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { CopyButton } from "~/components/ui/copy-button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import {
  Sheet,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "~/components/ui/sheet";
import { Text } from "~/components/ui/text";
import { useIsMobile } from "~/hooks/useMediaQuery";
import type { AddressesPlaceKind } from "~/zerops/addressesSheet";

import { ZeropsMark } from "../../ZeropsMark";
import { possessive } from "../MatePanelPlaces.logic";
import { placeRunsNothing, priceWords, type AddressWrite } from "./addresses.logic";
import { AddressesDirect, type DirectMode } from "./AddressesDirect";
import { AddressesDomains, type WebMode } from "./AddressesDomains";
import { Confirm, Face, SheetSection, type SheetContext } from "./AddressesSheetBits";
import { AddressesZerops } from "./AddressesZerops";

/** The project's own IPv4 as billing offers it. */
export type OwnIpv4Offer =
  | { readonly state: "reading" }
  /** Billing refuses the viewer, or names no price for the project. */
  | { readonly state: "unavailable"; readonly enabled?: boolean }
  | {
      readonly state: "known";
      /** Its price for 30 days. */
      readonly price: number;
      /** When the period it is paid for ends. */
      readonly validTill?: string;
      /** Billing has it on: it is the project's, or on its way. */
      readonly enabled: boolean;
    };

interface AddressesSheetBodyProps {
  readonly placeName: string;
  readonly placeKind: AddressesPlaceKind | undefined;
  readonly projectId: string;
  readonly place: PlaceAddresses;
  readonly domain: string | undefined;
  readonly canWrite: boolean;
  readonly canBuyIpv4: boolean;
  readonly again: (() => void) | undefined;
  readonly ipv4: OwnIpv4Offer;
  readonly busy: ReadonlyMap<string, AddressWrite["kind"]>;
  readonly trouble: ReadonlyMap<string, string>;
  readonly forget: (key: string) => void;
  readonly unsure: ReadonlySet<string>;
  readonly startAdding: boolean;
  readonly zeropsUrl: string;
  readonly onWrite: SheetContext["onWrite"];
  readonly nowMs: number;
}

type IpMode = { readonly kind: "list" } | { readonly kind: "ipv4" };

/** One change asked or filled in at a time, wherever in the sheet it is. */
type Mode = WebMode | DirectMode | IpMode;

const LIST = { kind: "list" } as const;

const isWeb = (mode: Mode): mode is WebMode =>
  mode.kind === "add-domain" || mode.kind === "remove" || mode.kind === "close-zerops";

const isDirect = (mode: Mode): mode is DirectMode =>
  mode.kind === "open-port" || mode.kind === "change-port" || mode.kind === "close-port";

/** The keyed sheet resets when a door opens a different place or domain. */
export function AddressesSheet({
  contents,
  onClose,
  onClosed,
  open,
}: {
  readonly contents: {
    readonly key: string;
    readonly body: AddressesSheetBodyProps;
  } | null;
  readonly onClose: () => void;
  readonly onClosed: () => void;
  readonly open: boolean;
}) {
  const phone = useIsMobile();
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed();
      }}
      open={open}
    >
      {contents === null ? null : (
        <SheetPopup
          className="max-w-xl max-md:h-[calc(100dvh-3rem)] max-md:max-w-none"
          data-zerops-surface="addresses-sheet"
          key={contents.key}
          side={phone ? "bottom" : "right"}
        >
          <AddressesSheetBody {...contents.body} />
        </SheetPopup>
      )}
    </Sheet>
  );
}

function AddressesSheetBody({
  again,
  busy,
  canBuyIpv4,
  canWrite,
  domain,
  forget,
  ipv4,
  nowMs,
  onWrite,
  place,
  placeKind,
  placeName,
  projectId,
  startAdding,
  trouble,
  unsure,
  zeropsUrl,
}: AddressesSheetBodyProps) {
  const [mode, setMode] = useState<Mode>(startAdding ? { kind: "add-domain" } : LIST);
  const title = possessive(placeName, "addresses");
  const ctx: SheetContext = {
    projectId,
    placeName,
    busy,
    forget,
    onWrite,
    settle: (asked) => setMode((current) => (current === asked ? LIST : current)),
    canWrite,
    hold: !canWrite || place.state !== "ready",
    nowMs,
  };
  const lastFailure = [...trouble.entries()].at(-1);
  const portsFailed = place.portsState === "failed";
  const firstRead =
    place.state === "reading" &&
    place.domains.length === 0 &&
    place.zerops.length === 0 &&
    place.ports.length === 0;
  const readingFailed = place.state === "failed";
  const tryAgain =
    again === undefined ? undefined : (
      <Button onClick={again} size="sm" variant="secondary">
        Try again
      </Button>
    );
  const footer =
    readingFailed || firstRead
      ? undefined
      : lastFailure !== undefined
        ? {
            cause: lastFailure[1],
            action: (
              <Button onClick={() => forget(lastFailure[0])} size="sm" variant="ghost">
                Dismiss
              </Button>
            ),
          }
        : portsFailed
          ? { cause: "Couldn't read open ports", action: tryAgain }
          : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-addresses-sheet={projectId}>
      <SheetHeader className="shrink-0">
        <SheetTitle className="me-8">{title}</SheetTitle>
      </SheetHeader>
      <SheetPanel>
        {readingFailed ? (
          <Failure action={tryAgain} cause={`You can't see ${title}`} size="line" />
        ) : firstRead ? (
          <Loading count={3} label={`Reading ${title}`} shape="rows" />
        ) : placeRunsNothing(place, placeKind) ? (
          <Card size="rows" variant="slot">
            <Row size="sm" title="Nothing runs here yet" />
          </Card>
        ) : (
          <>
            <AddressesDomains
              ctx={ctx}
              domain={domain}
              inviting={placeKind === "production"}
              mode={isWeb(mode) ? mode : LIST}
              onOwnIpv4={
                canBuyIpv4 && place.ips.ownV4 === undefined
                  ? () => setMode({ kind: "ipv4" })
                  : undefined
              }
              place={place}
              setMode={setMode}
            />
            <AddressesZerops
              ctx={ctx}
              mode={isWeb(mode) ? mode : LIST}
              place={place}
              setMode={setMode}
            />
            <MoreAddresses
              requested={mode.kind === "ipv4"}
              shown={
                place.ports.length > 0 ||
                place.ips.ownV4 !== undefined ||
                isDirect(mode) ||
                busy.has("request-ipv4") ||
                unsure.has("request-ipv4") ||
                (ipv4.state !== "reading" && ipv4.enabled === true)
              }
            >
              <AddressesDirect
                ctx={ctx}
                mode={isDirect(mode) ? mode : LIST}
                place={place}
                setMode={setMode}
              />
              <IpSection
                canBuy={canBuyIpv4}
                ctx={ctx}
                ipv4={ipv4}
                mode={mode}
                place={place}
                setMode={setMode}
                unsure={unsure.has("request-ipv4")}
                zeropsUrl={zeropsUrl}
              />
            </MoreAddresses>
          </>
        )}
        {footer === undefined ? null : <div aria-hidden="true" className="h-20 sm:h-14" />}
      </SheetPanel>
      {footer === undefined ? null : (
        <SheetFooter className="absolute inset-x-0 bottom-0 items-center sm:justify-between">
          <Text role="alert" truncate variant="error">
            {footer.cause}
          </Text>
          {footer.action}
        </SheetFooter>
      )}
    </div>
  );
}

function MoreAddresses({
  requested,
  shown,
  children,
}: {
  readonly requested: boolean;
  readonly shown: boolean;
  readonly children: ReactNode;
}) {
  const [opened, setOpened] = useState<boolean>();
  const open = requested || (opened ?? shown);
  return (
    <Collapsible onOpenChange={setOpened} open={open}>
      <Card size="rows" variant="flat">
        <CollapsibleTrigger
          render={
            <Row
              data-addresses-more=""
              line={open ? undefined : "For database tools and DNS records"}
              meta={
                <ChevronDownIcon
                  aria-hidden="true"
                  className={open ? "size-4 rotate-180" : "size-4"}
                />
              }
              pressable
              render={<button type="button" />}
              size="sm"
              title="Direct connections and IPs"
            />
          }
        />
        <CollapsiblePanel>
          <div className="grid gap-4 px-3 pt-1 pb-3">{children}</div>
        </CollapsiblePanel>
      </Card>
    </Collapsible>
  );
}

function IpSection({
  canBuy,
  ctx,
  place,
  ipv4,
  mode,
  setMode,
  unsure,
  zeropsUrl,
}: {
  readonly canBuy: boolean;
  readonly ctx: SheetContext;
  readonly place: PlaceAddresses;
  readonly ipv4: OwnIpv4Offer;
  readonly mode: Mode;
  /** Our purchase's answer was lost: it may have landed. */
  readonly unsure: boolean;
  readonly setMode: (mode: Mode) => void;
  readonly zeropsUrl: string;
}) {
  const { ips } = place;
  const price = ipv4.state === "known" ? priceWords(ipv4.price) : undefined;
  const every = price === undefined ? "" : ` · ${price} every 30 days`;
  const perPeriod = price === undefined ? "" : ` · ${price} / 30 days`;
  const asking = mode.kind === "ipv4";
  // Billing has it on, or our purchase is under way: the address is on its way, never offered again.
  const assigning =
    ips.ownV4 === undefined &&
    (ctx.busy.has("request-ipv4") || (ipv4.state !== "reading" && ipv4.enabled === true));
  const maybe = ips.ownV4 === undefined && !assigning && unsure;
  const own = `Yours${perPeriod}${paidUntil(ipv4.state === "known" ? ipv4.validTill : undefined)}`;
  const getOne = assigning
    ? `On its way${perPeriod}`
    : maybe
      ? "It may be on its way: Zerops's answer was lost."
      : "For direct connections over IPv4";
  const confirming = canBuy && asking && ips.ownV4 === undefined && !assigning && !maybe;
  return (
    <SheetSection part="ip" title="IP addresses">
      {[
        { title: "IPv6", value: ips.v6 },
        { title: "Your own IPv4", value: ips.ownV4 },
        { title: "Shared IPv4", value: ips.sharedV4 },
      ].map(({ title, value }) =>
        value === undefined ? null : (
          <Row
            control={<CopyButton label={value} value={value} />}
            controlStays
            key={title}
            line={<Text variant="code">{value}</Text>}
            size="sm"
            title={title}
          />
        ),
      )}
      {canBuy && ips.ownV4 === undefined ? (
        <Row
          control={
            assigning ? (
              <Face tone="busy" word="Assigning" />
            ) : maybe ? (
              <OpenInZerops url={zeropsUrl} />
            ) : (
              <Button
                disabled={ctx.hold || asking}
                onClick={() => setMode({ kind: "ipv4" })}
                size="sm"
                variant="secondary"
              >
                Get your own IPv4…
              </Button>
            )
          }
          controlStays
          line={getOne}
          size="sm"
          title="Your own IPv4"
        />
      ) : null}
      {confirming ? (
        <div className="p-3">
          <Confirm
            busy={ctx.busy.has("request-ipv4")}
            cancel="Cancel"
            confirm={price === undefined ? "Get it" : `Get it for ${price}`}
            disabled={price === undefined || ctx.hold}
            icon={<CreditCardIcon />}
            onCancel={() => setMode({ kind: "list" })}
            onConfirm={() => {
              void ctx.onWrite({ kind: "request-ipv4", projectId: ctx.projectId }).then((taken) => {
                if (taken) ctx.settle(mode);
              });
            }}
            title={`Get your own IPv4 for ${ctx.placeName}${every}`}
            tone="default"
          >
            {ipv4.state === "reading" ? (
              <Loading label="Its price" shape="line" />
            ) : price === undefined ? (
              <p>
                Its price can't be read here. Check it in Platform before you buy.{" "}
                <OpenInZerops url={zeropsUrl} />
              </p>
            ) : (
              <p>
                It renews on its own every 30 days and can't be refunded. It's paid from purchased
                credit; promo credit doesn't count. To stop renewing it, turn it off in Platform.
              </p>
            )}
            <p className="text-caption">Only admins can buy it.</p>
          </Confirm>
        </div>
      ) : null}
      {ips.ownV4 === undefined || !canBuy ? null : (
        <Text className="flex flex-wrap items-center gap-x-2 px-3" render={<p />} variant="note">
          {own}. It renews automatically every 30 days.
          <OpenInZerops url={zeropsUrl} />
        </Text>
      )}
    </SheetSection>
  );
}

const paidUntil = (validTill: string | undefined) => {
  if (validTill === undefined) return "";
  const at = new Date(validTill);
  if (Number.isNaN(at.getTime())) return "";
  return ` · paid until ${at.toLocaleDateString("en", { month: "short", day: "numeric" })}`;
};

function OpenInZerops({ url }: { readonly url: string }): ReactNode {
  return (
    <Button render={<a href={url} rel="noreferrer" target="_blank" />} size="sm" variant="link">
      <ZeropsMark className="size-3.25" />
      Open in Platform
    </Button>
  );
}
