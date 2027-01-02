/**
 * One place's addresses: its domains, per-service Zerops links, direct connections and IPs.
 * Its container (`PlaceAddressesPage`) supplies the place's evidence and owns its writes.
 */
import { IpHelp } from "../project/projectHelp";
import { dayWords } from "@t3tools/shared/dateWords";
import type { PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  CreditCardIcon,
  PlugIcon,
  PlusIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { PageBody } from "~/components/ui/page";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { PageTop, type PageTopProps } from "~/components/settingsNext/PageTop";
import { PageRow, PageRows } from "~/components/settingsNext/pageRows";
import type { AddressesPlaceKind } from "./addresses.logic";

import { ZeropsMark } from "../../ZeropsMark";
import { possessive } from "../MatePanelPlaces.logic";
import { placeRunsNothing, priceWords, type AddressWrite } from "./addresses.logic";
import { AddressesDirect, type DirectMode } from "./AddressesDirect";
import { AddressesDomains, EMPTY_DRAFT, type DomainDraft, type WebMode } from "./AddressesDomains";
import { Confirm, Face, AddressesSection, type AddressesContext } from "./AddressesBits";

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

export interface AddressesPageProps {
  readonly placeName: string;
  readonly placeKind: AddressesPlaceKind;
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
  /** Domains removed, until the person lets go of them (`forget` by control). */
  readonly removed: ReadonlyArray<{ readonly control: string; readonly domainName: string }>;
  /** The link asked for the add form: it opens, and stays the person's to close. */
  readonly startAdding: boolean;
  readonly zeropsUrl: string;
  readonly onWrite: AddressesContext["onWrite"];
  readonly nowMs: number;
  /** The page's own line over it, its name and its way back: *Add a domain* is its press. */
  readonly top?: (Pick<PageTopProps, "back" | "help"> & { readonly name: string }) | undefined;
}

type IpMode = { readonly kind: "list" } | { readonly kind: "ipv4" };

/** One confirmation asked at a time, wherever in the page it is; the domain form is apart. */
type Mode = WebMode | DirectMode | IpMode;

/** Trouble said at the control that pressed it (the form, a domain's row), not in the footer. */
const saidAtControl = (control: string) =>
  control === "add-domain" || control.startsWith("remove:") || control.startsWith("check:");

const LIST = { kind: "list" } as const;

const isWeb = (mode: Mode): mode is WebMode =>
  mode.kind === "remove" || mode.kind === "close-zerops";

const isDirect = (mode: Mode): mode is DirectMode =>
  mode.kind === "open-port" || mode.kind === "change-port" || mode.kind === "close-port";

/**
 * One place's addresses as a page in the column (rule A); keyed by its place. What the person
 * holds (the domain form and its draft, the domains open, the confirmation asked) lives here,
 * above every branch the reads choose, so no read, refusal or answer takes it away.
 */
export function AddressesPage({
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
  removed,
  startAdding,
  trouble,
  unsure,
  zeropsUrl,
  top,
}: AddressesPageProps) {
  const [mode, setMode] = useState<Mode>(LIST);
  const [adding, setAdding] = useState(startAdding);
  const [draft, setDraft] = useState<DomainDraft>(EMPTY_DRAFT);
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(domain === undefined ? [] : [domain]),
  );
  // The link seeds them: a later link opens the form or the domain it names, and nothing else does.
  const [seeded, setSeeded] = useState({ startAdding, domain });
  if (seeded.startAdding !== startAdding || seeded.domain !== domain) {
    setSeeded({ startAdding, domain });
    if (startAdding) setAdding(true);
    if (domain !== undefined && !opened.has(domain)) setOpened(new Set([...opened, domain]));
  }
  const setOpen = (name: string, open: boolean) =>
    setOpened((rows) => {
      if (rows.has(name) === open) return rows;
      const next = new Set(rows);
      if (open) next.add(name);
      else next.delete(name);
      return next;
    });
  const title = possessive(placeName, "addresses");
  const ctx: AddressesContext = {
    projectId,
    placeName,
    busy,
    trouble,
    forget,
    onWrite,
    settle: (asked) => setMode((current) => (current === asked ? LIST : current)),
    canWrite,
    hold: !canWrite || place.state !== "ready",
    nowMs,
  };
  const lastFailure = [...trouble.entries()].findLast(([control]) => !saidAtControl(control));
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

  const serves = place.webTargets.length > 0;
  const add =
    !canWrite || !serves ? undefined : (
      <Button
        disabled={ctx.hold || adding}
        onClick={() => setAdding(true)}
        size="sm"
        variant="secondary"
      >
        <PlusIcon aria-hidden="true" />
        Add a domain
      </Button>
    );
  const content = (
    <>
      {readingFailed ? (
        <Failure action={tryAgain} cause={`You can't see ${title}`} size="line" />
      ) : firstRead ? (
        <Loading count={3} label={`Reading ${title}`} shape="rows" />
      ) : placeRunsNothing(place, placeKind) ? (
        <PageRows>
          <PageRow title="Nothing runs here yet" />
        </PageRows>
      ) : (
        <>
          <AddressesDomains
            adding={adding}
            ctx={ctx}
            domain={domain}
            draft={draft}
            inviting={placeKind === "production"}
            mode={isWeb(mode) ? mode : LIST}
            opened={opened}
            removed={removed}
            setAdding={setAdding}
            setDraft={setDraft}
            setOpen={setOpen}
            onOwnIpv4={
              canBuyIpv4 && place.ips.ownV4 === undefined
                ? () => setMode({ kind: "ipv4" })
                : undefined
            }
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
      {footer === undefined ? null : (
        <div className="flex min-w-0 items-center justify-between gap-3">
          <Text role="alert" truncate variant="error">
            {footer.cause}
          </Text>
          {footer.action}
        </div>
      )}
    </>
  );
  return (
    <PageBody data-addresses-page={projectId}>
      {top !== undefined ? (
        <PageTop back={top.back} help={top.help} name={top.name} press={add} />
      ) : add === undefined ? null : (
        // Under a page whose own line is not this one's, the press heads what it adds to.
        <span className="flex justify-end">{add}</span>
      )}
      {content}
    </PageBody>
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
    <PageRows data-addresses-more="">
      <PageRow
        below={open ? <div className="grid gap-4 pt-1">{children}</div> : undefined}
        end={
          <ChevronDownIcon
            aria-hidden="true"
            className={
              open ? "size-4 rotate-180 text-muted-foreground" : "size-4 text-muted-foreground"
            }
          />
        }
        lead={
          <LogoTile>
            <PlugIcon />
          </LogoTile>
        }
        line={open ? undefined : "For database tools and DNS records"}
        onPress={() => setOpened(!open)}
        title="Direct connections and IPs"
      />
    </PageRows>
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
  readonly ctx: AddressesContext;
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
    <AddressesSection help={<IpHelp />} part="ip" title="IP addresses">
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
          lineWraps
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
    </AddressesSection>
  );
}

const paidUntil = (validTill: string | undefined) => {
  if (validTill === undefined) return "";
  const day = dayWords(validTill, "day");
  return day === "" ? "" : ` · paid until ${day}`;
};

function OpenInZerops({ url }: { readonly url: string }): ReactNode {
  return (
    <Button render={<a href={url} rel="noreferrer" target="_blank" />} size="sm" variant="link">
      <ZeropsMark className="size-3.25" />
      Open in Platform
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}
