/**
 * The browser of an application's versions, headed by its Mate bar: one row of the shown version's
 * phase mark and address, then its controls. The address switches to every version side by side
 * (each Mate's Draft and Preview, Stage) and to a version's other addresses, and opens Production
 * at its own address in a new tab, never in the frame (`framedPlace`); its hover
 * says the version's words. The controls are the widths the frame can show at their real size,
 * reload, the link and a new tab.
 *
 * It stands in a conversation's side panel, whose tab names the version and whose own control
 * widens it, or full screen over the app, where the row names the version and What changed opens
 * beside the site; a panel wide enough offers What changed too.
 *
 * The cookie note is true of every frame: a `*.zerops.app` host is its own site (the public suffix
 * list), so the frame is cross-site wherever Mate runs and a browser keeps out the cookies a site
 * sets without `SameSite=None` (measured in Chrome 2026-09-29); sign-ins and carts need a new tab.
 * It is said on the way out, *Open in new tab*'s hover.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { PLACE_STOP } from "@t3tools/client-runtime/zerops/phaseWords";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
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

import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PanelBar } from "~/components/ui/panel-bar";
import { StopGlyph } from "~/components/ui/stops";
import { ChangeName } from "~/components/zerops/ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useBrowserOverApp, type BrowserOverApp } from "~/zerops/browserOverApp";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import { useFrameRefusal } from "~/zerops/useFrameRefusal";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import {
  browserVersions,
  browserView,
  DEVICE_WIDTHS,
  deviceWidthsFor,
  versionOf,
  type BrowserVersion,
  type BrowserView,
  type DeviceWidth,
} from "./mateBrowser.logic";
import { PreviewWake } from "./PreviewWake";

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
  /** Shows another address: the bar's switch, its address menu. */
  readonly onShow: (url: string) => void;
  /** The application whose changes What changed reads. */
  readonly groupId: string | undefined;
  /** Over the app with nothing to go back to: its close ends it. */
  readonly onClose?: (() => void) | undefined;
  /** The header a design's page refuses framing by; a real page's own Mate is asked. */
  readonly frameRefusal?: string | undefined;
}

export function MateBrowser({
  addresses,
  read,
  from,
  url,
  onShow,
  groupId,
  onClose,
  frameRefusal,
}: MateBrowserProps) {
  const overApp = onClose !== undefined;
  const [changedOpen, setChangedOpen] = useState(false);
  const [device, setDevice] = useState<DeviceWidth | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [browserWidth, browserRef] = useWidth();
  const [room, roomRef] = useWidth();
  const view = browserView(addresses, hostOf(url), read, from);
  // An asleep preview stands in the bar as an open one does; only its page waits for it to wake.
  const target = view.kind === "target" || view.kind === "asleep" ? view.target : undefined;
  // A link to a page of the address keeps its page; a switch opens the address itself.
  const shownUrl =
    target !== undefined && url !== undefined && hostOf(url) === target.host ? url : target?.url;
  const versions = browserVersions(addresses);
  const version = target === undefined ? undefined : versionOf(versions, target);
  const change =
    target?.change !== undefined && target.mate !== undefined && groupId !== undefined
      ? { groupId, number: target.change.number }
      : undefined;
  // What changed opens beside the site where the browser has a desktop's width for both.
  const changedOffered = change !== undefined && browserWidth >= DEVICE_WIDTHS.desktop;
  const whatChanged = changedOffered && changedOpen;
  useEffect(() => {
    if (onClose === undefined) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const frame =
    view.kind !== "target" || shownUrl === undefined
      ? undefined
      : previewFrameNavigation({ ...view.target, url: shownUrl }, revision);
  // A Draft or Preview whose page refuses to be framed says so instead of Chrome's broken page.
  const asked = useFrameRefusal(
    // Asked only of the page the pane frames.
    frame !== undefined && view.kind === "target" ? view.target : undefined,
    shownUrl,
    revision,
  );
  const refusal = frameRefusal ?? asked;
  // The widest width the frame shows is its whole room; a narrower one stands at its real size.
  const widths = deviceWidthsFor(room);
  const widest = widths.at(-1);
  const tried = device !== undefined && widths.includes(device) ? device : widest;
  const width = tried === undefined || tried === widest ? undefined : DEVICE_WIDTHS[tried];
  return (
    <section
      aria-label={version?.label ?? "Browser"}
      className={cn(
        "flex min-h-0 min-w-0 flex-col bg-background",
        overApp ? "fixed inset-0 z-50" : "h-full",
      )}
      data-mate-browser={overApp ? "full" : "panel"}
      ref={browserRef}
    >
      <PanelBar data-mate-bar="" edge="frame">
        <div className="flex min-w-0 flex-1">
          {target === undefined && view.kind !== "pick" && view.kind !== "own-tab" ? null : (
            <AddressMenu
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
              onClick={() => setRevision((value) => value + 1)}
              size="icon-sm"
              title="Reload"
              variant="ghost"
            >
              <RotateCwIcon />
            </Button>
            <CopyLink url={shownUrl} />
            <Button
              aria-label="Open in new tab"
              render={<a href={shownUrl} rel="noreferrer" target="_blank" />}
              size="icon-sm"
              title="Open in new tab: browsers block most cookies here, so sign-ins and carts need one."
              variant="ghost"
            >
              <ExternalLinkIcon />
            </Button>
          </div>
        )}
        {overApp ? (
          <Button aria-label="Close browser" onClick={onClose} size="icon-sm" variant="ghost">
            <XIcon />
          </Button>
        ) : null}
      </PanelBar>
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 justify-center",
            width !== undefined && "bg-muted/40 py-3",
          )}
          ref={roomRef}
        >
          {frame !== undefined && refusal !== undefined && shownUrl !== undefined ? (
            <FrameRefused header={refusal} url={shownUrl} />
          ) : frame !== undefined ? (
            <iframe
              className={cn(
                "min-h-0 border-0 bg-background",
                width === undefined ? "w-full" : "max-w-full ring-1 ring-rule",
              )}
              key={frame.key}
              referrerPolicy="no-referrer"
              sandbox={`${previewFrameSandbox(frame.src)} allow-modals allow-storage-access-by-user-activation`}
              src={frame.src}
              style={width === undefined ? undefined : { width }}
              title={version?.label ?? target?.tab}
            />
          ) : view.kind === "asleep" ? (
            <PreviewWake address={view.target} appId={groupId} key={view.target.host} />
          ) : (
            <BrowserEmpty url={url} view={view} />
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
  groupId,
  named,
  shown,
  version,
  versions,
  onShow,
}: {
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
      <span className="truncate text-muted-foreground">Pick an address</span>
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

/** The conversation's own change a Draft's address serves: the bar names it by its token. */
function draftOf(address: AppAddress, groupId: string | undefined) {
  return address.kind !== "draft" || address.change === undefined || groupId === undefined
    ? undefined
    : { groupId, number: address.change.number };
}

function DraftName({ change }: { readonly change: NonNullable<ReturnType<typeof draftOf>> }) {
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

/**
 * The page refuses to be shown inside Mate (`X-Frame-Options`, or a `frame-ancestors` naming no
 * Mate origin): the words Karel chose (12-17 #904) and the way out, the page in a new tab. The header
 * that refuses stays on the element for a look to read.
 */
function FrameRefused({ header, url }: { readonly header: string; readonly url: string }) {
  return (
    <EmptyState
      data-frame-refusal={header}
      data-mate-browser-state="frame-refused"
      role="status"
      size="page"
    >
      This page does not allow being shown inside Mate.{" "}
      <InlineButton render={<a href={url} rel="noreferrer" target="_blank" />}>
        Open it in a new tab.
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    </EmptyState>
  );
}

function BrowserEmpty({
  view,
  url,
}: {
  readonly view: BrowserView;
  readonly url: string | undefined;
}) {
  if (view.kind === "reading") return <Loading label="The application's addresses" shape="room" />;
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
        : view.kind === "unknown-host"
          ? "This address opens only in a new tab."
          : view.kind === "unavailable"
            ? "This application isn't available."
            : view.kind === "pick"
              ? "Pick an address above to open it."
              : "Nothing of this application runs at an address yet."}
      {view.kind === "unknown-host" && url !== undefined && isBrowsableUrl(url) ? (
        <>
          {" "}
          <InlineButton render={<a href={url} rel="noreferrer" target="_blank" />}>
            Open in new tab
          </InlineButton>
        </>
      ) : null}
    </EmptyState>
  );
}

export function OverApp({ shown }: { readonly shown: BrowserOverApp }) {
  const application = useApplicationPlaces(shown.groupId);
  const { addresses, read, from } = useApplicationAddresses(shown.groupId, application);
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
