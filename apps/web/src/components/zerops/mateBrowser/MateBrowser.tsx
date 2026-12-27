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
 * A `*.zerops.app` host is its own site (the public suffix list), so the frame is cross-site
 * wherever Mate runs and a browser keeps out the cookies a site sets without `SameSite=None`
 * (measured in Chrome 2026-09-29). A Draft's dev copy has its cookies made ones the frame keeps
 * (zcp's preview forward); a Preview and Stage send the app's own, so there sign-ins and carts need
 * a new tab, and *Open in new tab*'s hover says it on them alone (`newTabHover`).
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { copyFollowOf } from "@t3tools/client-runtime/data/projections/work";
import type { CopyFollow } from "@t3tools/client-runtime/zerops/changeSites";
import {
  browserDestination,
  framedPlace,
  type BrowserDestination,
} from "@t3tools/client-runtime/zerops/addressFirst";
import { PLACE_STOP } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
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
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useBrowserOverApp, type BrowserOverApp } from "~/zerops/browserOverApp";
import { takePressedAddress } from "~/zerops/pressedAddress";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import {
  browserAddressChoices,
  browserBuilding,
  browserVersions,
  browserView,
  closedAddressRan,
  DEVICE_WIDTHS,
  DRAFT_AWAY_WORDS,
  deviceWidthsFor,
  shownPage,
  tabCopy,
  versionOf,
  type BrowserCopy,
  type BrowserVersion,
  type BrowserView,
  type DeviceWidth,
} from "./mateBrowser.logic";
import { FramedPage } from "./FramedPage";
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
  /** The URL of the page it shows. */
  readonly url: string | undefined;
  /** The Draft copy it was opened on (`linkOpening`), whose part it follows once that is gone. */
  readonly copy?: BrowserCopy | undefined;
  /** Where that Draft's part runs now (`copyFollow`); none while unread. */
  readonly follow?: CopyFollow | undefined;
  /** Shows another address: the bar's switch, its address menu. */
  readonly onShow: (destination: BrowserDestination) => void;
  /** The application whose changes What changed reads. */
  readonly groupId: string | undefined;
  /** Over the app with nothing to go back to: its close ends it. */
  readonly onClose?: (() => void) | undefined;
  /** The header a design's page refuses framing by; a real page's own Mate is asked. */
  readonly frameRefusal?: string | undefined;
}

/** What *New tab* says on hover: why a sign-in needs one, only where the frame loses its cookies. */
const newTabHover = (shown: AppAddress | undefined): string =>
  shown?.place === "draft"
    ? "Open in new tab"
    : "Open in new tab: browsers block most cookies here, so sign-ins and carts need one.";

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
}: MateBrowserProps) {
  const overApp = onClose !== undefined;
  const [changedOpen, setChangedOpen] = useState(false);
  const [device, setDevice] = useState<DeviceWidth | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [browserWidth, browserRef] = useWidth();
  const [room, roomRef] = useWidth();
  const view = browserView(addresses, url, read, from, copy, follow);
  // An asleep preview stands in the bar as an open one does; only its page waits for it to wake.
  const target = view.kind === "target" || view.kind === "asleep" ? view.target : undefined;
  const shownUrl = shownPage(view, url);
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
          <div className="flex shrink-0 items-center text-muted-foreground pointer-coarse:gap-3">
            <Button
              aria-label="Reload"
              onClick={() => setRevision((count) => count + 1)}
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
              title={newTabHover(target)}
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
      {building === undefined ? null : (
        <Alert data-mate-browser-building="" icon={<Spinner />} surface="band" variant="info">
          {building}
        </Alert>
      )}
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 justify-center",
            width !== undefined && "bg-muted/40 py-3",
          )}
          ref={roomRef}
        >
          {framed !== undefined && shownUrl !== undefined ? (
            <FramedPage
              address={framed}
              refusal={frameRefusal}
              revision={revision}
              title={version?.label ?? target?.tab}
              url={shownUrl}
              width={width}
            />
          ) : view.kind === "asleep" ? (
            <PreviewWake address={view.target} appId={groupId} key={view.target.key} />
          ) : !overApp && view.kind === "closed-address" && view.target !== undefined ? (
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
  readonly onShow: MateBrowserProps["onShow"];
}) {
  const menu = browserAddressChoices(versions, shown);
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
  if (menu.kind === "single")
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              className="flex min-w-0 items-center gap-1.5 px-2 text-body"
              data-mate-bar-address={menu.address.key}
              tabIndex={0}
            />
          }
        >
          {face}
        </TooltipTrigger>
        <TooltipPopup>{menu.address.line.join(" · ")}</TooltipPopup>
      </Tooltip>
    );
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            className="min-w-0 max-w-full justify-start"
            data-mate-bar-address={shown?.key}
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
        {menu.choices.map(({ version: each, address, current }) => {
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
                if (!current) onShow(browserDestination(address));
              }}
              title={address.line.join(" · ")}
            >
              {name}
              {current ? <CheckIcon className="ms-auto" /> : null}
            </MenuItem>
          ) : (
            <MenuItem
              aria-label={`${OWN_TAB_WORDS.open}: ${address.key}`}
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
        {several ? <span className="truncate text-muted-foreground">{address.key}</span> : null}
      </>
    );
  return (
    <>
      <StopGlyph label={address.place} stop={PLACE_STOP[address.place]} />
      {label === undefined ? null : <span className="shrink-0 text-foreground">{label}</span>}
      <span className={cn("truncate", quiet ? "text-muted-foreground" : "text-foreground")}>
        {address.key}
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
          {view.target.key}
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

const NO_FOLLOW = Atom.make<CopyFollow | undefined>(undefined);

/** If a link supplied only a URL, keep the first copy we see there without pressing it again. */
export function FollowingBrowser({
  tab,
  keepCopy,
  ...props
}: Omit<MateBrowserProps, "url" | "copy" | "follow"> & {
  readonly tab: Parameters<typeof tabCopy>[0];
  readonly keepCopy: (url: string, copy: BrowserCopy) => void;
}) {
  const { url } = tab;
  const copy = tabCopy(tab, props.addresses);
  useEffect(() => {
    if (url !== undefined && tab.copy === undefined && copy !== undefined) keepCopy(url, copy);
  }, [copy, keepCopy, tab.copy, url]);
  const orgId = useAccountOrgId();
  const appId = props.groupId;
  const follow = useProjection(
    copyFollowOf,
    orgId === null || appId === undefined || copy === undefined
      ? null
      : { orgId, appId, number: copy.number, part: copy.part },
    NO_FOLLOW,
  );
  return <MateBrowser {...props} url={url} copy={copy} follow={follow} />;
}

export function OverApp({ shown }: { readonly shown: BrowserOverApp }) {
  const { addresses, read, from } = useApplicationAddresses(shown.groupId, undefined);
  const close = useBrowserOverApp((state) => state.close);
  const open = useBrowserOverApp((state) => state.open);
  const keepCopy = useBrowserOverApp((state) => state.keepCopy);
  return (
    <FollowingBrowser
      addresses={addresses}
      from={from}
      groupId={shown.groupId}
      keepCopy={(_, copy) => keepCopy(shown, copy)}
      onClose={close}
      onShow={(destination) => open(shown.groupId, destination)}
      read={read}
      tab={shown}
    />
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
  const ran = closedAddressRan(address);
  return groupId === undefined || address.change === undefined ? (
    <AppClosedView message={message} picture={undefined} ran={ran} />
  ) : (
    <WithChangePicture change={{ appId: groupId, number: address.change.number }}>
      {(picture) => <AppClosedView message={message} picture={picture} ran={ran} />}
    </WithChangePicture>
  );
}
