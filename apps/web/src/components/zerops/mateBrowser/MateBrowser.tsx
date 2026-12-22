/**
 * The browser of an application's versions, headed by its Mate bar: one row of the shown version's
 * phase mark and address, then its controls. The address switches to every version side by side
 * (each Mate's Draft and Preview, Stage) and to a version's other addresses, and opens Production
 * at its own address in a new tab, never in the frame (`framedPlace`); its hover
 * says the version's words. The controls are the widths the frame can show at their real size,
 * reload, the link and a new tab.
 *
 * It stands in a conversation's side panel as its App, whose head names the version and switches
 * it, so its own row switches only that version's addresses, each by its host (`switches`); or full
 * screen over the app, where the row names the version and What changed opens beside the site; a
 * panel wide enough offers What changed too.
 *
 * The cookie note is true of every frame: a `*.zerops.app` host is its own site (the public suffix
 * list), so the frame is cross-site wherever Mate runs and a browser keeps out the cookies a site
 * sets without `SameSite=None` (measured in Chrome 2026-09-29); sign-ins and carts need a new tab.
 * It is said on the way out, *Open in new tab*'s hover.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { PLACE_STOP } from "@t3tools/client-runtime/zerops/phaseWords";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { partName } from "@t3tools/client-runtime/zerops";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileDiffIcon,
  MonitorIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";

import { Alert } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PanelBar } from "~/components/ui/panel-bar";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph } from "~/components/ui/stops";
import { ChangeName } from "~/components/zerops/ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import { useBrowserOverApp, type BrowserOverApp } from "~/zerops/browserOverApp";
import { takePressedAddress } from "~/zerops/pressedAddress";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import {
  browserBuilding,
  browserVersions,
  browserView,
  DEVICE_WIDTHS,
  DRAFT_AWAY_WORDS,
  deviceWidthsFor,
  versionOf,
  type BrowserCopy,
  type BrowserVersion,
  type BrowserView,
  type DeviceWidth,
} from "./mateBrowser.logic";
import { FramedPage } from "./FramedPage";
import { PanelPageBar } from "~/components/sidePanel/PanelPageParts";
import { AppClosedView, PreviewWake, WithChangePicture } from "./PreviewWake";

const WhatChanged = lazy(() =>
  import("../review/ZeropsChangeReview").then((module) => ({
    default: module.ZeropsChangeReview,
  })),
);

const DEVICE_ICONS = {
  phone: SmartphoneIcon,
  tablet: TabletIcon,
  desktop: MonitorIcon,
} as const;

const DEVICE_WORDS = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" } as const;

const hostOf = (url: string | undefined) =>
  url !== undefined && isBrowsableUrl(url) ? new URL(url).hostname : undefined;

/** A page's path, query and fragment at another address's origin. */
const pageAt = (url: string, address: string) => {
  const page = new URL(url);
  return new URL(`${page.pathname}${page.search}${page.hash}`, address).href;
};

/** An element's laid-out width, read before the first paint and whenever it is resized. */
function useWidth(): readonly [number, (element: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) return () => {};
    const read = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [width, ref];
}

export interface MateBrowserProps {
  /** The addresses it shows: a conversation's (`browserAddressList`), or the application's. */
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  /** Where it was opened from, which picks the version shown when none is asked for. */
  readonly from: VersionsFrom;
  /** The page it shows; its host names the address. */
  readonly url: string | undefined;
  /** The Draft copy it was opened on (`linkOpening`), whose part it follows once that is gone. */
  readonly copy?: BrowserCopy | undefined;
  /** Where that Draft's part runs now (`copyFollow`); none while unread. */
  readonly follow?: CopyFollow | undefined;
  /** Shows another address: the bar's switch, its address menu. */
  readonly onShow: (url: string) => void;
  /** The application whose changes What changed reads. */
  readonly groupId: string | undefined;
  /** Over the app with nothing to go back to: its close ends it. */
  readonly onClose?: (() => void) | undefined;
  /** The header a design's page refuses framing by; a real page's own Mate is asked. */
  readonly frameRefusal?: string | undefined;
  /**
   * What its address switches between: every version's addresses (over the app), or only the
   * shown version's own (beside a conversation, where the panel's head switches the version).
   */
  readonly switches?: "versions" | "addresses";
}

export function MateBrowser({
  addresses,
  read,
  from,
  url,
  copy,
  follow,
  onShow,
  groupId,
  onClose,
  frameRefusal,
  switches = "versions",
}: MateBrowserProps) {
  const overApp = onClose !== undefined;
  const [changedOpen, setChangedOpen] = useState(false);
  const [device, setDevice] = useState<DeviceWidth | undefined>(undefined);
  // Each page's Reload count, by its host: a reload loads only the page shown.
  const [revisions, setRevisions] = useState<ReadonlyMap<string, number>>(new Map());
  const [browserWidth, browserRef] = useWidth();
  const [room, roomRef] = useWidth();
  const view = browserView(addresses, hostOf(url), read, from, copy, follow);
  // An asleep preview stands in the bar as an open one does; only its page waits for it to wake.
  const target = view.kind === "target" || view.kind === "asleep" ? view.target : undefined;
  // A link to a page of the address keeps its page, as a followed Draft keeps it where it runs
  // now; a switch opens the address itself.
  const shownUrl =
    target === undefined || url === undefined
      ? target?.url
      : hostOf(url) === target.host
        ? url
        : view.kind === "target" && view.followed === true
          ? pageAt(url, target.url)
          : target.url;
  const away =
    view.kind === "draft-away" && groupId !== undefined
      ? { groupId, number: view.number }
      : undefined;
  const versions = browserVersions(addresses);
  const version = target === undefined ? undefined : versionOf(versions, target);
  const change =
    target?.change !== undefined && target.mate !== undefined && groupId !== undefined
      ? { groupId, number: target.change.number }
      : undefined;
  // What changed opens beside the site where the browser has a desktop's width for both; beside a
  // conversation the panel's Changes is what changed.
  const changedOffered =
    switches === "versions" && change !== undefined && browserWidth >= DEVICE_WIDTHS.desktop;
  const whatChanged = changedOffered && changedOpen;
  useEffect(() => {
    if (onClose === undefined) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // The page the pane frames: only an open address's, never an asleep one's.
  const framed = view.kind === "target" && shownUrl !== undefined ? view.target : undefined;
  // Opened while it runs, its press is spent: asleep later, it waits for Wake it.
  const running = framed?.host;
  useEffect(() => {
    if (running !== undefined) takePressedAddress(running);
  }, [running]);
  // The widest width the frame shows is its whole room; a narrower one stands at its real size.
  const widths = deviceWidthsFor(room);
  const widest = widths.at(-1);
  const tried = device !== undefined && widths.includes(device) ? device : widest;
  // Its place builds a newer version: the page framed is the one before, said over it.
  const building = framed === undefined ? undefined : browserBuilding(view);
  const width = tried === undefined || tried === widest ? undefined : DEVICE_WIDTHS[tried];
  const panel = switches === "addresses";
  // Beside a conversation it is one page at a phone's width or the whole room.
  const [phone, setPhone] = useState(false);
  const panelWidth = phone ? DEVICE_WIDTHS.phone : undefined;
  const shownWidth = panel ? panelWidth : width;
  const reload = () => {
    if (framed === undefined) return;
    setRevisions((current) =>
      new Map(current).set(framed.host, (current.get(framed.host) ?? 0) + 1),
    );
  };
  const kept = useKeptFrames(
    framed === undefined || shownUrl === undefined ? undefined : { address: framed, url: shownUrl },
  );
  return (
    <section
      aria-label={version?.label ?? "Browser"}
      className={cn(
        "flex min-h-0 min-w-0 flex-col bg-background",
        overApp ? "fixed inset-0 z-50 pt-safe" : "h-full",
      )}
      data-mate-browser={overApp ? "full" : "panel"}
      ref={browserRef}
    >
      {panel ? (
        // Over the page under it: a press's focus ring is drawn over the page, never under it.
        <div className="relative z-10">
          <PanelAppBar
            address={target}
            onPhone={framed === undefined ? undefined : setPhone}
            onReload={framed === undefined ? undefined : reload}
            onShow={onShow}
            phone={phone}
            url={shownUrl}
            version={version}
          />
        </div>
      ) : (
        <PanelBar data-mate-bar="" edge="frame">
          <div className="flex min-w-0 flex-1">
            {target === undefined &&
            view.kind !== "pick" &&
            view.kind !== "own-tab" &&
            view.kind !== "closed-address" &&
            view.kind !== "draft-away" ? null : (
              <AddressMenu
                away={away}
                groupId={groupId}
                named={overApp}
                onShow={onShow}
                shown={target}
                version={version}
                versions={versions}
              />
            )}
          </div>
          {changedOffered ? (
            <Button
              aria-pressed={changedOpen}
              data-mate-bar-what-changed=""
              onClick={() => setChangedOpen((open) => !open)}
              size="sm"
              variant={changedOpen ? "secondary" : "ghost"}
            >
              <FileDiffIcon />
              What changed
            </Button>
          ) : null}
          {target === undefined || widths.length === 0 ? null : (
            <ToggleGroup
              aria-label="Width"
              data-mate-bar-widths={widths.join(" ")}
              onValueChange={([value]) => {
                const picked = widths.find((each) => each === value);
                if (picked !== undefined) setDevice(picked);
              }}
              value={tried === undefined ? [] : [tried]}
            >
              {widths.map((each) => {
                const Icon = DEVICE_ICONS[each];
                return (
                  <Toggle
                    aria-label={DEVICE_WORDS[each]}
                    key={each}
                    title={DEVICE_WORDS[each]}
                    value={each}
                  >
                    <Icon className="size-3.5" />
                  </Toggle>
                );
              })}
            </ToggleGroup>
          )}
          {shownUrl === undefined ? null : (
            <div className="flex shrink-0 items-center text-muted-foreground">
              <Button
                aria-label="Reload"
                onClick={reload}
                size="icon-sm"
                title="Reload"
                variant="ghost"
              >
                <RotateCwIcon />
              </Button>
              <CopyLink url={shownUrl} />
              <Button
                render={<a href={shownUrl} rel="noreferrer" target="_blank" />}
                size="sm"
                title="Open in new tab: browsers block most cookies here, so sign-ins and carts need one."
                variant="ghost"
              >
                <ExternalLinkIcon />
                New tab
              </Button>
            </div>
          )}
          {overApp ? (
            <Button aria-label="Close browser" onClick={onClose} size="icon-sm" variant="ghost">
              <XIcon />
            </Button>
          ) : null}
        </PanelBar>
      )}
      {building === undefined ? null : (
        <Alert data-mate-browser-building="" icon={<Spinner />} surface="band" variant="info">
          {building}
        </Alert>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 justify-center" ref={roomRef}>
          {kept.map((page) => {
            const shown = framed !== undefined && page.address.host === framed.host;
            // A page shown before stays loaded while another is shown, so coming back to it
            // never loads it again (`useKeptFrames`).
            return (
              <div
                className={cn(
                  "min-h-0 min-w-0 flex-1 justify-center",
                  shown ? "flex" : "hidden",
                  shownWidth !== undefined && "bg-muted/40 py-3",
                )}
                key={page.address.host}
              >
                <FramedPage
                  address={page.address}
                  refusal={frameRefusal}
                  revision={revisions.get(page.address.host) ?? 0}
                  title={shown ? (version?.label ?? target?.tab) : page.address.tab}
                  url={page.url}
                  width={shownWidth}
                />
              </div>
            );
          })}
          {framed !== undefined && shownUrl !== undefined ? null : view.kind === "asleep" ? (
            <PreviewWake address={view.target} appId={groupId} key={view.target.host} />
          ) : panel && view.kind === "closed-address" && view.target !== undefined ? (
            <AppClosed address={view.target} groupId={groupId} message={view.message} />
          ) : (
            <BrowserEmpty away={away} view={view} />
          )}
        </div>
        {whatChanged ? (
          <aside
            aria-label="What changed"
            className="w-[min(440px,45%)] shrink-0 overflow-y-auto border-s border-rule px-5 pt-4 pb-6"
            data-mate-bar-what-changed-sheet=""
          >
            <Suspense fallback={<Loading label="What changed" shape="room" />}>
              <WhatChanged
                frame="page"
                onClose={() => setChangedOpen(false)}
                openFold="what-changed"
                target={{ kind: "change", ...change }}
                titleId={undefined}
              />
            </Suspense>
          </aside>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The shown version's phase mark and address, named by the version where nothing around the bar
 * names it (`named`); its hover says the version's words. Where the application answers at more
 * than this address, it opens the list of every version's addresses to switch to.
 */
function AddressMenu({
  away,
  groupId,
  named,
  shown,
  version,
  versions,
  onShow,
}: {
  /** The Draft it was opened on, where nothing of it runs to show (`draft-away`): its name stays. */
  readonly away: DraftChange | undefined;
  readonly groupId: string | undefined;
  readonly named: boolean;
  /** The address shown; none while the person picks one (`browserView`'s `pick`). */
  readonly shown: AppAddress | undefined;
  readonly version: BrowserVersion | undefined;
  readonly versions: ReadonlyArray<BrowserVersion>;
  readonly onShow: (url: string) => void;
}) {
  const choices = versions.flatMap((each) =>
    each.addresses.map((address) => ({ version: each, address })),
  );
  const face =
    shown === undefined ? (
      away === undefined ? (
        <span className="truncate text-muted-foreground">Pick an address</span>
      ) : (
        <DraftName change={away} />
      )
    ) : (
      <AddressName
        address={shown}
        groupId={groupId}
        label={named ? version?.label : undefined}
        quiet={named}
        several={(version?.addresses.length ?? 0) > 1}
      />
    );
  // One address shown needs no menu; while the person picks, even a lone one is offered.
  if (shown !== undefined && choices.length < 2)
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              className="flex min-w-0 items-center gap-1.5 px-2 text-body"
              data-mate-bar-address={shown.host}
              tabIndex={0}
            />
          }
        >
          {face}
        </TooltipTrigger>
        <TooltipPopup>{shown.line.join(" · ")}</TooltipPopup>
      </Tooltip>
    );
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            className="min-w-0 max-w-full justify-start"
            data-mate-bar-address={shown?.host}
            size="sm"
            title={shown?.line.join(" · ")}
            variant="ghost"
          />
        }
      >
        {face}
        <ChevronDownIcon className="text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" width="fit">
        {choices.map(({ version: each, address }) => {
          const name = (
            <AddressName
              address={address}
              groupId={groupId}
              label={each.label}
              quiet
              several={each.addresses.length > 1}
            />
          );
          // Production is a link out: its own address, in a new tab, never this frame.
          return framedPlace(address.place) ? (
            <MenuItem
              data-mate-bar-version={each.place}
              key={address.key}
              onClick={() => {
                if (address.host !== shown?.host) onShow(address.url);
              }}
              title={address.line.join(" · ")}
            >
              {name}
              {address.host === shown?.host ? <CheckIcon className="ms-auto" /> : null}
            </MenuItem>
          ) : (
            <MenuItem
              aria-label={`${OWN_TAB_WORDS.open}: ${address.host}`}
              data-mate-bar-version={each.place}
              key={address.key}
              render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
              title={OWN_TAB_WORDS.open}
            >
              {name}
              <ArrowUpRightIcon aria-hidden="true" className="ms-auto text-muted-foreground" />
            </MenuItem>
          );
        })}
      </MenuPopup>
    </Menu>
  );
}

/** A change of the conversation's application, which the bar names by its token. */
interface DraftChange {
  readonly groupId: string;
  readonly number: number;
}

/** The conversation's own change a Draft's address serves: the bar names it by its token. */
function draftOf(address: AppAddress, groupId: string | undefined): DraftChange | undefined {
  return address.kind !== "draft" || address.change === undefined || groupId === undefined
    ? undefined
    : { groupId, number: address.change.number };
}

function DraftName({ change }: { readonly change: DraftChange }) {
  const face = useChangeTokenFace(change.groupId, change);
  return <ChangeName face={face} />;
}

/**
 * An address as the bar names it: a Draft of the conversation's application by its change's token,
 * and by its host in the quiet ink only where its Draft answers at several; any other by its
 * place's mark, its version's label where given, and its host.
 */
function AddressName({
  address,
  groupId,
  label,
  quiet,
  several,
}: {
  readonly address: AppAddress;
  readonly groupId: string | undefined;
  readonly label: string | undefined;
  /** Its host in the quiet ink, after a label. */
  readonly quiet: boolean;
  /** Its version answers at more than this address: its host tells them apart. */
  readonly several: boolean;
}) {
  const drafted = draftOf(address, groupId);
  if (drafted !== undefined)
    return (
      <>
        <DraftName change={drafted} />
        {several ? <span className="truncate text-muted-foreground">{address.host}</span> : null}
      </>
    );
  return (
    <>
      <StopGlyph label={address.place} stop={PLACE_STOP[address.place]} />
      {label === undefined ? null : <span className="shrink-0 text-foreground">{label}</span>}
      <span className={cn("truncate", quiet ? "text-muted-foreground" : "text-foreground")}>
        {address.host}
      </span>
    </>
  );
}

/** The shown page's link, copied whole. */
function CopyLink({ url }: { readonly url: string }) {
  const { copyToClipboard, isCopied } = useCopyToClipboard({ target: "link" });
  return (
    <Button
      aria-label={isCopied ? "Link copied" : "Copy link"}
      onClick={() => copyToClipboard(url, undefined)}
      size="icon-sm"
      title="Copy link"
      variant="ghost"
    >
      {isCopied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

/** What the browser says of Production, which it never frames (`framedPlace`). */
const OWN_TAB_WORDS = {
  open: "Opens in a new tab",
  says: "Production opens at its own address, in a new tab.",
} as const;

function BrowserEmpty({
  view,
  away,
}: {
  readonly view: BrowserView;
  /** The Draft it was opened on, named by its token where nothing of it runs to show. */
  readonly away: DraftChange | undefined;
}) {
  if (view.kind === "reading") return <Loading label="The application's addresses" shape="room" />;
  if (view.kind === "draft-away")
    return (
      <EmptyState data-mate-browser-state={view.kind} role="status" size="page">
        {away === undefined ? `#${String(view.number)}` : <DraftName change={away} />}{" "}
        {DRAFT_AWAY_WORDS[view.where]}
      </EmptyState>
    );
  if (view.kind === "own-tab")
    return (
      <EmptyState data-mate-browser-state={view.kind} role="status" size="page">
        {OWN_TAB_WORDS.says}{" "}
        <InlineButton
          render={<a href={view.target.url} rel="noopener noreferrer" target="_blank" />}
        >
          {view.target.host}
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      </EmptyState>
    );
  return (
    <EmptyState data-mate-browser-state={view.kind} role="status" size="page">
      {view.kind === "closed-address"
        ? view.message
        : view.kind === "unavailable"
          ? "This application isn't available."
          : view.kind === "pick"
            ? "Pick an address above to open it."
            : "Nothing of this application runs at an address yet."}
    </EmptyState>
  );
}

export function OverApp({ shown }: { readonly shown: BrowserOverApp }) {
  const { addresses, read, from } = useApplicationAddresses(shown.groupId, undefined);
  return (
    <MateBrowser
      addresses={addresses}
      from={from}
      groupId={shown.groupId}
      onClose={() => useBrowserOverApp.getState().close()}
      onShow={(url) => useBrowserOverApp.getState().open(shown.groupId, url)}
      read={read}
      url={shown.url}
    />
  );
}

/** How many pages the browser keeps loaded: the one shown and the last two shown before it. */
const KEPT_FRAMES = 3;

interface KeptFrame {
  readonly address: AppAddress;
  readonly url: string;
}

/**
 * The pages the browser keeps loaded, in a stable order: the one shown, and the last few shown
 * before it, each by its host, so moving back to an address (another version, another place and
 * back) shows its page as it was, never loading it again. A page another page of its host replaces
 * loads that page; past `KEPT_FRAMES` the one shown longest ago goes.
 */
function useKeptFrames(current: KeptFrame | undefined): ReadonlyArray<KeptFrame> {
  const [kept, setKept] = useState<ReadonlyArray<KeptFrame & { readonly at: number }>>([]);
  const at = kept.find(
    (page) => current !== undefined && page.address.host === current.address.host,
  );
  if (current !== undefined && (at === undefined || at.url !== current.url)) {
    const latest = Math.max(0, ...kept.map((page) => page.at)) + 1;
    const next =
      at === undefined
        ? [...kept, { ...current, at: latest }]
        : kept.map((page) => (page === at ? { ...current, at: latest } : page));
    const oldest = next.length > KEPT_FRAMES ? Math.min(...next.map((page) => page.at)) : undefined;
    setKept(next.filter((page) => page.at !== oldest));
  }
  // The shown page answers at its address as it stands now.
  return kept.map((page) =>
    current !== undefined && page.address.host === current.address.host
      ? { address: current.address, url: page.url }
      : page,
  );
}

/**
 * A part's name as its tiles and the chat's card say it (`partName` of the part a Draft's copy
 * serves, else of the address's own part): never a pool copy's machine name, nor its host, which
 * copy and the tooltip carry.
 */
const partWord = (address: AppAddress): string => {
  const part = address.change?.part ?? address.part;
  return part === undefined ? address.host : partName(part);
};

/**
 * The App's bar beside a conversation: the part shown by its name (its host in the tooltip, or
 * beside it where the version answers at several addresses, which its menu switches between) and
 * its address to copy; at its end a phone's width, Reload, and a new tab.
 */
export function PanelAppBar({
  address,
  version,
  url,
  phone,
  onPhone,
  onReload,
  onShow,
}: {
  readonly address: AppAddress | undefined;
  readonly version: BrowserVersion | undefined;
  readonly url: string | undefined;
  readonly phone: boolean;
  /** Its page stands at a phone's width; none while no page is shown. */
  readonly onPhone: ((phone: boolean) => void) | undefined;
  readonly onReload: (() => void) | undefined;
  readonly onShow: (url: string) => void;
}) {
  const choices = version?.addresses ?? [];
  const several = choices.length > 1;
  const name =
    address === undefined ? null : (
      <span className="truncate font-medium text-foreground">{partWord(address)}</span>
    );
  return (
    <PanelPageBar
      end={
        <>
          {onPhone === undefined ? null : (
            <Toggle
              aria-label="Phone width"
              data-app-phone=""
              onPressedChange={onPhone}
              pressed={phone}
              size="sm"
              title="Phone width"
            >
              <SmartphoneIcon />
            </Toggle>
          )}
          {onReload === undefined ? null : (
            <Button
              aria-label="Reload"
              onClick={onReload}
              size="icon-sm"
              title="Reload"
              variant="ghost"
            >
              <RotateCwIcon />
            </Button>
          )}
          {url === undefined ? null : (
            <Button
              render={<a href={url} rel="noreferrer" target="_blank" />}
              size="sm"
              title="Open in new tab: browsers block most cookies here, so sign-ins and carts need one."
              variant="ghost"
            >
              <ExternalLinkIcon />
              New tab
            </Button>
          )}
        </>
      }
    >
      {address === undefined ? null : several ? (
        <Menu>
          <MenuTrigger
            render={
              <Button
                className="min-w-0 max-w-full justify-start"
                data-mate-bar-address={address.host}
                size="sm"
                variant="ghost"
              />
            }
          >
            {name}
            {partWord(address) === address.host ? null : (
              <span className="truncate text-muted-foreground">{address.host}</span>
            )}
            <ChevronDownIcon className="text-muted-foreground" />
          </MenuTrigger>
          <MenuPopup align="start" width="fit">
            {choices.map((each) => (
              <MenuItem
                key={each.key}
                onClick={() => {
                  if (each.host !== address.host) onShow(each.url);
                }}
              >
                <span className="truncate">{partWord(each)}</span>
                {partWord(each) === each.host ? null : (
                  <span className="truncate text-muted-foreground">{each.host}</span>
                )}
                {each.host === address.host ? <CheckIcon className="ms-auto" /> : null}
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : partWord(address) === address.host ? (
        // Its name is its host: said once.
        <span className="flex min-w-0 items-center text-body" data-mate-bar-address={address.host}>
          {name}
        </span>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className="flex min-w-0 items-center text-body"
                data-mate-bar-address={address.host}
                tabIndex={0}
              />
            }
          >
            {name}
          </TooltipTrigger>
          <TooltipPopup>{address.host}</TooltipPopup>
        </Tooltip>
      )}
      {url === undefined ? null : <CopyLink url={url} />}
    </PanelPageBar>
  );
}

/** An address of the version shown where nothing serves now, over its change's picture. */
function AppClosed({
  address,
  groupId,
  message,
}: {
  readonly address: AppAddress;
  readonly groupId: string | undefined;
  readonly message: string;
}) {
  return groupId === undefined || address.change === undefined ? (
    <AppClosedView message={message} picture={undefined} />
  ) : (
    <WithChangePicture change={{ appId: groupId, number: address.change.number }}>
      {(picture) => <AppClosedView message={message} picture={picture} />}
    </WithChangePicture>
  );
}
