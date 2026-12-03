/**
 * One place's addresses: every way the internet reaches one Zerops project — production, a stage
 * or a Mate's own — by what a person wants from it. *Your domains* and *Zerops addresses* are
 * where its pages open; *Direct connections* is for what is not a web page; *IP addresses* holds
 * the numbers behind them all. Each change is asked or filled in inline. The switch at its top
 * moves between the application's places.
 *
 * Presentational: the place as the `addresses` projection reads it, with our writes in flight
 * already shown on it (`withOwnWrites`), and one callback that writes. The container holds the
 * reads and the operations (`AddressesSheetHost`).
 */
import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import { ChevronDownIcon, CreditCardIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../../ui/collapsible";
import { Dialog, DialogPopup } from "../../ui/dialog";
import { EmptyState } from "../../ui/empty";
import { List } from "../../ui/list";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Section } from "../../ui/section";
import { Spinner } from "../../ui/spinner";
import { ZeropsMark } from "../../ZeropsMark";
import {
  addressesByService,
  placeRunsNothing,
  priceWords,
  type AddressWrite,
  type PlaceChoice,
} from "./addresses.logic";
import {
  AddressesDirect,
  openPortControls,
  portKey,
  PortRow,
  PortsReadNotice,
  type DirectMode,
} from "./AddressesDirect";
import { AddressesDomains, RoutingGroup, useAddDomain, type WebMode } from "./AddressesDomains";
import { Confirm, Face, Tile, Trouble, type SheetContext } from "./AddressesSheetBits";
import { CopyButton } from "~/components/ui/copy-button";
import { AddressesZerops, ZeropsRow } from "./AddressesZerops";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";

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
  /** The application's name, or the place's own outside one: "Shop". */
  readonly projectName: string;
  readonly placeName: string;
  readonly projectId: string;
  /** The application's places; one or none, and there is no switch. */
  readonly places: ReadonlyArray<PlaceChoice>;
  readonly onPlace: (projectId: string) => void;
  readonly place: PlaceAddresses;
  readonly ipv4: OwnIpv4Offer;
  readonly busy: ReadonlyMap<string, AddressWrite["kind"]>;
  readonly trouble: ReadonlyMap<string, string>;
  /** Lets go of why a key's last write failed. */
  readonly forget: (key: string) => void;
  /** Writes whose answer was lost, by `writeKey`: they may have landed. */
  readonly unsure: ReadonlySet<string>;
  /** Opened to add a domain: the sheet starts in its field. */
  readonly startAdding: boolean;
  /** The place in Zerops, where what Mate cannot do here is done. */
  readonly zeropsUrl: string;
  /** `quiet`: asked by the sheet itself, so a refusal is not said under the control. */
  readonly onWrite: (write: AddressWrite, how?: { readonly quiet: boolean }) => Promise<boolean>;
  readonly readOnly?: boolean;
  readonly byService?: boolean;
  readonly onClose?: (() => void) | undefined;
  readonly nowMs: number;
}

type IpMode = { readonly kind: "list" } | { readonly kind: "ipv4" };

/** One change asked or filled in at a time, wherever in the sheet it is. */
type Mode = WebMode | DirectMode | IpMode;

/** The retained dialog belongs to the sheet. Its keyed popup resets when the place or intent changes. */
export function AddressesSheet({
  contents,
  onClose,
  onClosed,
  open,
}: {
  readonly contents: {
    readonly key: string;
    readonly body: Omit<AddressesSheetBodyProps, "onClose">;
  } | null;
  readonly onClose: () => void;
  readonly onClosed: () => void;
  readonly open: boolean;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed();
      }}
      open={open}
    >
      {contents === null ? null : (
        <DialogPopup
          aria-label={`${contents.body.projectName}'s addresses`}
          // As tall as what it holds, up to the window, with even margins above and below.
          className="max-h-[min(55.5rem,calc(100dvh-3rem))] max-w-[48.75rem]"
          data-zerops-surface="addresses-sheet"
          key={contents.key}
          placement="center"
          showCloseButton={false}
        >
          <AddressesSheetBody {...contents.body} onClose={onClose} />
        </DialogPopup>
      )}
    </Dialog>
  );
}

export function AddressesSheetBody(props: AddressesSheetBodyProps) {
  const [mode, setMode] = useState<Mode>(
    props.startAdding ? { kind: "add-domain" } : { kind: "list" },
  );
  const ctx: SheetContext = {
    canWrite: props.readOnly !== true,
    projectId: props.projectId,
    placeName: props.placeName,
    projectName: props.projectName,
    busy: props.busy,
    trouble: props.trouble,
    forget: props.forget,
    onWrite: props.onWrite,
    settle: (asked) => setMode((current) => (current === asked ? LIST : current)),
    hold: props.place.state !== "ready",
    nowMs: props.nowMs,
  };
  const web = isWeb(mode) ? mode : LIST;
  const direct = isDirect(mode) ? mode : LIST;
  // Production or a stage that runs nothing deployed and holds no address yet has none to manage:
  // no own IPv4 to buy, no port to open (`placeRunsNothing`).
  const kind = props.places.find((place) => place.projectId === props.projectId)?.kind;
  const runsNothing = placeRunsNothing(props.place, kind);
  const onOwnIpv4 =
    ctx.canWrite && props.place.ips.ownV4 === undefined
      ? () => setMode({ kind: "ipv4" })
      : undefined;
  const ipAddresses = (
    <IpSection
      ctx={ctx}
      ipv4={props.ipv4}
      mode={mode}
      place={props.place}
      setMode={setMode}
      unsure={props.unsure.has("request-ipv4")}
      zeropsUrl={props.zeropsUrl}
    />
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-addresses-sheet={props.projectId}>
      {props.onClose === undefined ? null : <SheetHeader {...props} />}
      <div
        className={
          props.onClose === undefined
            ? "min-w-0"
            : "min-h-0 flex-1 overflow-y-auto px-6 pt-1.5 pb-10"
        }
      >
        {props.place.state === "failed" ? (
          <Text className="py-6" render={<p />} variant="description">
            You can't see {props.placeName}'s addresses.
          </Text>
        ) : runsNothing ? (
          <Text className="py-6" render={<p />} variant="description">
            Nothing runs in {props.placeName} yet.
          </Text>
        ) : props.place.state === "reading" && props.place.domains.length === 0 ? (
          <Text className="flex items-center gap-2 py-6" render={<p />} variant="description">
            <Spinner aria-hidden="true" size="sm" tone="muted" />
            Reading {props.placeName}'s addresses…
          </Text>
        ) : (
          <div className="grid gap-8">
            {ctx.hold ? (
              <Text className="flex items-center gap-2" render={<p />} variant="description">
                <Spinner aria-hidden="true" size="sm" tone="muted" />
                Still reading {props.placeName}'s addresses. Changes wait until it's read.
              </Text>
            ) : null}
            {props.byService ? (
              <>
                <AddressesByService
                  ctx={ctx}
                  direct={direct}
                  onOwnIpv4={onOwnIpv4}
                  place={props.place}
                  setMode={setMode}
                  web={web}
                />
                {ipAddresses}
              </>
            ) : (
              <>
                <AddressesDomains
                  ctx={ctx}
                  // Production is what a domain is for; a stage or a Mate's own workspace only offers it.
                  inviting={kind === undefined || kind === "production"}
                  mode={web}
                  onOwnIpv4={onOwnIpv4}
                  place={props.place}
                  setMode={setMode}
                />
                <AddressesZerops ctx={ctx} mode={web} place={props.place} setMode={setMode} />
                <MoreAddresses
                  // What is there, asked for or gone wrong is never folded away.
                  shown={
                    props.place.ports.length > 0 ||
                    props.place.ips.ownV4 !== undefined ||
                    !ctx.canWrite ||
                    isDirect(mode) ||
                    mode.kind === "ipv4" ||
                    props.busy.has("request-ipv4") ||
                    props.unsure.has("request-ipv4") ||
                    props.trouble.has("request-ipv4") ||
                    props.trouble.has("open-port") ||
                    (props.ipv4.state !== "reading" && props.ipv4.enabled === true)
                  }
                >
                  <AddressesDirect ctx={ctx} mode={direct} place={props.place} setMode={setMode} />
                  {ipAddresses}
                </MoreAddresses>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function AddressesByService({
  ctx,
  place,
  web,
  direct,
  setMode,
  onOwnIpv4,
}: {
  readonly ctx: SheetContext;
  readonly place: PlaceAddresses;
  readonly web: WebMode;
  readonly direct: DirectMode;
  readonly setMode: (mode: Mode) => void;
  readonly onOwnIpv4: (() => void) | undefined;
}) {
  const domain = useAddDomain({
    ctx,
    place,
    mode: web,
    setMode,
    inviting: false,
    actionLabel: "Add a domain",
  });
  const port = openPortControls({ ctx, place, mode: direct, setMode });
  const services = addressesByService(place);
  return (
    <div className="grid gap-4">
      {domain.action === null && port.action === null ? null : (
        <div className="flex flex-wrap gap-2">
          {domain.action}
          {port.action}
        </div>
      )}
      {domain.lead}
      {port.lead}
      <PortsReadNotice placeName={ctx.placeName} state={place.portsState} />
      {services.length === 0 && place.portsState === "ready" && !domain.adding && !port.opening ? (
        <EmptyState size="row">No addresses are configured here.</EmptyState>
      ) : null}
      {services.map((service) => (
        <Section
          data-address-service={service.id ?? ""}
          key={service.id ?? "unassigned"}
          level={3}
          title={service.name}
        >
          <Card className="min-w-0" size="rows">
            <List>
              {service.routings.map((routing) => (
                <RoutingGroup
                  adding={domain.adding}
                  ctx={ctx}
                  group={routing}
                  ips={place.ips}
                  key={routing[0]!.domainName}
                  mode={web}
                  onOwnIpv4={onOwnIpv4}
                  serviceId={service.id}
                  setMode={setMode}
                  targets={place.webTargets}
                />
              ))}
              {service.zerops.map((address) => (
                <ZeropsRow
                  address={address}
                  byService
                  ctx={ctx}
                  domains={place.domains}
                  key={address.serviceId}
                  mode={web}
                  setMode={setMode}
                />
              ))}
              {service.ports.map((port) => (
                <PortRow
                  byService
                  ctx={ctx}
                  key={portKey(port)}
                  mode={direct}
                  place={place}
                  port={port}
                  setMode={setMode}
                />
              ))}
            </List>
          </Card>
        </Section>
      ))}
    </div>
  );
}

/**
 * What few people need of a place's addresses: its open ports and the numbers behind it all. One
 * line at the sheet's foot until asked for; in the open as soon as it holds something (a port, an
 * IPv4 of the place's own, a change under way), which is never folded away.
 */
function MoreAddresses({
  shown,
  children,
}: {
  readonly shown: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (shown) return <>{children}</>;
  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      {/* A press, not a title: it says what it shows or hides, on the edge the sections' titles
          share, so the sections it opens keep their own names without saying one twice. */}
      <CollapsibleTrigger
        className="group flex min-h-7 w-full min-w-0 items-center gap-2 rounded-control text-left text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        data-addresses-more=""
      >
        <span className="shrink-0 font-medium text-body">
          {open ? "Hide" : "Show"} direct connections and IP addresses
        </span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform duration-150 group-data-panel-open:rotate-180"
        />
        {/* A phone has room for the press alone, which says it. */}
        {open ? null : (
          <span className="min-w-0 flex-1 truncate text-end text-caption max-sm:invisible">
            For database tools and DNS records
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="grid gap-8 pt-6">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

const LIST = { kind: "list" } as const;

const isWeb = (mode: Mode): mode is WebMode =>
  mode.kind === "add-domain" || mode.kind === "remove" || mode.kind === "close-zerops";

const isDirect = (mode: Mode): mode is DirectMode =>
  mode.kind === "open-port" || mode.kind === "change-port" || mode.kind === "close-port";

function SheetHeader({
  projectName,
  placeName,
  projectId,
  places,
  onPlace,
  onClose,
}: AddressesSheetBodyProps) {
  const current = places.find((place) => place.projectId === projectId)?.label ?? placeName;
  return (
    <div className="flex shrink-0 items-center gap-2.5 py-4 ps-6 pe-4">
      {/* A phone reads the title whole, on two lines where one cuts it. */}
      <h2 className="truncate font-semibold text-title max-sm:line-clamp-2 max-sm:whitespace-normal">
        {projectName}'s addresses
      </h2>
      {places.length > 1 ? (
        <Menu>
          <MenuTrigger
            render={<Button aria-label={`Place: ${current}`} size="sm" variant="secondary" />}
          >
            {current}
            <ChevronDownIcon />
          </MenuTrigger>
          <MenuPopup align="start">
            {places.map((place) => (
              <MenuItem
                disabled={place.projectId === projectId}
                key={place.projectId}
                onClick={() => onPlace(place.projectId)}
              >
                {place.label}
                {place.owner === undefined ? null : <Text variant="note">· {place.owner}'s</Text>}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : current === projectName ? null : (
        <Text truncate variant="description">
          {current}
        </Text>
      )}
      <span className="grow" />
      <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost">
        <XIcon />
      </Button>
    </div>
  );
}

function IpSection({
  ctx,
  place,
  ipv4,
  mode,
  setMode,
  unsure,
  zeropsUrl,
}: {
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
  const asking = ctx.canWrite && mode.kind === "ipv4";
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
  const trouble = ctx.trouble.get("request-ipv4");
  const confirming = asking && ips.ownV4 === undefined && !assigning && !maybe;
  return (
    <Section
      className="@container/ip-addresses"
      data-addresses-part="ip"
      level={3}
      title="IP addresses"
    >
      {/* The IPv6 is the long one: its tile takes the room it needs to read whole. */}
      <div className="grid gap-2 @min-[34rem]/ip-addresses:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        {ips.v6 === undefined ? null : (
          <Tile
            action={<CopyButton label={ips.v6} value={ips.v6} />}
            caption="Yours, included"
            data="ipv6"
            label="IPv6"
            value={<Text variant="code">{ips.v6}</Text>}
          />
        )}
        {ips.ownV4 === undefined ? null : (
          <Tile
            action={<CopyButton label={ips.ownV4} value={ips.ownV4} />}
            caption={own}
            data="own-ipv4"
            label="Your own IPv4"
            value={<Text variant="code">{ips.ownV4}</Text>}
          />
        )}
        {ips.sharedV4 === undefined ? null : (
          <Tile
            action={<CopyButton label={ips.sharedV4} value={ips.sharedV4} />}
            caption={SHARED_WORDS}
            data="shared-ipv4"
            label="Shared IPv4"
            value={<Text variant="code">{ips.sharedV4}</Text>}
          />
        )}
        {ips.ownV4 !== undefined || (!ctx.canWrite && !assigning) ? null : (
          <Tile
            action={
              assigning ? (
                <Face tone="busy" word="Assigning" />
              ) : maybe ? (
                <OpenInZerops url={zeropsUrl} />
              ) : asking ? null : (
                <Button
                  disabled={ctx.hold}
                  onClick={() => setMode({ kind: "ipv4" })}
                  size="sm"
                  variant="secondary"
                >
                  Get one
                </Button>
              )
            }
            caption={getOne}
            data="get-ipv4"
            label="Your own IPv4"
            value={
              assigning || maybe || price === undefined ? (
                <span className="text-muted-foreground">Not yet</span>
              ) : (
                `${price} / 30 days`
              )
            }
          />
        )}
      </div>
      <Trouble text={trouble} />
      {confirming ? (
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
      ) : null}
      {ips.ownV4 === undefined ? null : (
        <Text className="flex flex-wrap items-center gap-x-2" render={<p />} variant="note">
          Your own IPv4 renews on its own; turn it off in Platform to stop it.
          <OpenInZerops url={zeropsUrl} />
        </Text>
      )}
    </Section>
  );
}

/** What the region's shared IPv4 is, said of its row. */
const SHARED_WORDS = "Shared, for websites only";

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
