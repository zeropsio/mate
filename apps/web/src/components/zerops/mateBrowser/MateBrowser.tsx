/**
 * The browser of an application's versions, headed by its Mate bar: the versions side by side
 * (each Mate's Draft and Preview, Stage, Production), the shown one lit with its phase's mark and
 * ink, the version's other addresses, the width to try it at, reload, its link and a new tab.
 *
 * It stands in a conversation's side panel or full screen over the app, in this window. Full
 * screen is the same element raised over the app, so its frame never reloads; there What changed
 * opens beside the site where the shown version is a change.
 *
 * The cookie note is true of every frame: a `*.zerops.app` host is its own site (the public suffix
 * list), so the frame is cross-site wherever Mate runs and a browser keeps out the cookies a site
 * sets without `SameSite=None` (measured in Chrome 2026-09-29); sign-ins and carts need a new tab.
 * It is said on the way out, *Open in new tab*'s hover.
 */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/zerops";
import { PLACE_STOP } from "@t3tools/client-runtime/zerops/phaseWords";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileDiffIcon,
  Maximize2Icon,
  Minimize2Icon,
  MonitorIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";
import { useLocation } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PanelBar } from "~/components/ui/panel-bar";
import { StopGlyph, stopInk } from "~/components/ui/stops";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useBrowserOverApp, type BrowserOverApp } from "~/zerops/browserOverApp";
import { Tab, TabLabel, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { previewFrameNavigation, previewFrameSandbox } from "~/zerops/previewFrame";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";
import { AddressVersionWords } from "../YourAppVersionWords";
import {
  browserVersions,
  browserView,
  DEVICE_WIDTHS,
  versionOf,
  type BrowserView,
  type DeviceWidth,
} from "./mateBrowser.logic";

const WhatChanged = lazy(() =>
  import("../review/ZeropsChangeReview").then((module) => ({
    default: module.ZeropsChangeReview,
  })),
);

const DEVICE_ICONS = {
  phone: SmartphoneIcon,
  tablet: TabletIcon,
  web: MonitorIcon,
} as const;

const DEVICE_WORDS = { phone: "Phone", tablet: "Tablet", web: "Web" } as const;

const hostOf = (url: string | undefined) =>
  url !== undefined && isBrowsableUrl(url) ? new URL(url).hostname : undefined;

export interface MateBrowserProps {
  /** The application's addresses, crew copies after them. */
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
}

export function MateBrowser({
  addresses,
  read,
  from,
  url,
  onShow,
  groupId,
  onClose,
}: MateBrowserProps) {
  const overApp = onClose !== undefined;
  const [raised, setRaised] = useState(false);
  const full = overApp || raised;
  const [changedOpen, setChangedOpen] = useState(false);
  const [device, setDevice] = useState<DeviceWidth>("web");
  const [revision, setRevision] = useState(0);
  const view = browserView(addresses, hostOf(url), read, from);
  const target = view.kind === "target" ? view.target : undefined;
  // A link to a page of the address keeps its page; a switch opens the address itself.
  const shownUrl =
    target !== undefined && url !== undefined && hostOf(url) === target.host ? url : target?.url;
  const versions = browserVersions(addresses);
  const version = target === undefined ? undefined : versionOf(versions, target);
  const stop = target === undefined ? undefined : PLACE_STOP[target.place];
  const change =
    target?.change !== undefined && target.mate !== undefined && groupId !== undefined
      ? { groupId, repository: target.change.repo, number: target.change.number }
      : undefined;
  const whatChanged = full && changedOpen && change !== undefined;
  const leave = overApp ? onClose : () => setRaised(false);
  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full, leave]);
  const frame =
    target === undefined || shownUrl === undefined
      ? undefined
      : previewFrameNavigation({ ...target, url: shownUrl }, revision);
  const width = DEVICE_WIDTHS[device];
  return (
    <section
      aria-label={version?.label ?? "Browser"}
      className={cn(
        "flex min-h-0 min-w-0 flex-col bg-background",
        // The whole window over the app; the same element, so its frame keeps its page.
        full ? "fixed inset-0 z-50" : "h-full",
      )}
      data-mate-browser={full ? "full" : "panel"}
    >
      {/* The bar's rule in the ink of the shown version's phase. */}
      <div
        aria-hidden="true"
        className={cn(
          "h-0.5 shrink-0",
          stop === undefined ? "bg-transparent" : cn("bg-current", stopInk(stop)),
        )}
        data-mate-bar-phase={target?.place}
      />
      <PanelBar data-mate-bar="" edge="none" size="lg">
        <div className="min-w-0 flex-1">
          {versions.length === 0 ? null : (
            <TabStrip
              activeId={version?.key ?? null}
              fold="menu"
              items={versions.map(({ key, label }) => ({ id: key, label }))}
              onSelect={(key) => {
                const picked = versions.find((each) => each.key === key)?.addresses[0];
                if (picked !== undefined) onShow(picked.url);
              }}
            >
              {versions.map((each) => {
                const active = each.key === version?.key;
                const [first] = each.addresses;
                return (
                  <Tab
                    active={active}
                    data-mate-bar-version={each.place}
                    key={each.key}
                    size="sm"
                    tabId={each.key}
                  >
                    <TabPress
                      aria-current={active ? "true" : undefined}
                      onClick={() => {
                        if (first !== undefined && !active) onShow(first.url);
                      }}
                      title={first?.line.join(" · ")}
                    >
                      <StopGlyph label={each.place} stop={PLACE_STOP[each.place]} />
                      <TabLabel>{each.label}</TabLabel>
                    </TabPress>
                  </Tab>
                );
              })}
            </TabStrip>
          )}
        </div>
        {full && change !== undefined ? (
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
        {overApp ? (
          <Button aria-label="Close browser" onClick={onClose} size="icon-sm" variant="ghost">
            <XIcon />
          </Button>
        ) : (
          <Button
            aria-label={full ? "Leave full screen" : "Full screen"}
            className="max-sm:hidden"
            data-mate-bar-full=""
            onClick={() => setRaised((value) => !value)}
            size="icon-sm"
            title={full ? "Leave full screen" : "Full screen"}
            variant="ghost"
          >
            {full ? <Minimize2Icon /> : <Maximize2Icon />}
          </Button>
        )}
      </PanelBar>
      {target === undefined ? null : (
        <PanelBar data-site-address-row="">
          <AddressMenu
            addresses={version?.addresses ?? [target]}
            className={full ? "max-w-1/3 shrink-0" : "min-w-0 flex-1"}
            onShow={onShow}
            shown={target}
          />
          {/* Beside a conversation the row holds the host and its controls; the tab names the version. */}
          {full ? <AddressVersionWords line={target.line} /> : null}
          <div className="flex shrink-0 items-center">
            <ToggleGroup
              aria-label="Width"
              className="me-1 max-sm:hidden"
              onValueChange={([value]) => {
                if (value === "phone" || value === "tablet" || value === "web") setDevice(value);
              }}
              value={[device]}
            >
              {(Object.keys(DEVICE_ICONS) as DeviceWidth[]).map((each) => {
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
            <Button
              aria-label="Reload"
              onClick={() => setRevision((value) => value + 1)}
              size="icon-sm"
              title="Reload"
              variant="ghost"
            >
              <RotateCwIcon />
            </Button>
            {shownUrl === undefined ? null : <CopyLink url={shownUrl} />}
            {/* The one control that survives a frame the site refused to draw, so it says what
                  it is rather than making a person hover an icon over a blank page. */}
            <Button
              className="shrink-0 text-muted-foreground"
              render={<a href={shownUrl} rel="noreferrer" target="_blank" />}
              size="sm"
              title="Browsers block most cookies here, so sign-ins and carts need a new tab."
              variant="ghost"
            >
              <ExternalLinkIcon />
              <span className="max-sm:sr-only">Open in new tab</span>
            </Button>
          </div>
        </PanelBar>
      )}
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 justify-center",
            width !== undefined && "bg-muted/40 py-3",
          )}
        >
          {frame !== undefined ? (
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

/** The shown address, and where its version answers at several, the others to switch to. */
function AddressMenu({
  className,
  addresses,
  shown,
  onShow,
}: {
  readonly className: string;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly shown: AppAddress;
  readonly onShow: (url: string) => void;
}) {
  if (addresses.length < 2)
    return (
      <span className={cn("truncate text-meta text-foreground", className)}>{shown.host}</span>
    );
  return (
    <Menu>
      <MenuTrigger
        render={<Button className={cn("justify-start", className)} size="sm" variant="ghost" />}
      >
        <span className="truncate">{shown.host}</span>
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuPopup align="start">
        {addresses.map((address) => (
          <MenuItem
            data-mate-bar-address={address.host}
            key={address.key}
            onClick={() => onShow(address.url)}
          >
            {address.host}
            {address.host === shown.host ? <CheckIcon className="ms-auto" /> : null}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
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

function BrowserEmpty({
  view,
  url,
}: {
  readonly view: BrowserView;
  readonly url: string | undefined;
}) {
  if (view.kind === "reading") return <Loading label="The application's addresses" shape="room" />;
  return (
    <EmptyState data-mate-browser-state={view.kind} role="status" size="page">
      {view.kind === "closed-address"
        ? view.message
        : view.kind === "unknown-host"
          ? "This address isn't one of this application's."
          : view.kind === "unavailable"
            ? "This application isn't available."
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

function OverApp({ shown }: { readonly shown: BrowserOverApp }) {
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

/**
 * The browser full screen over the app, where a page without a side panel opened an address. It
 * covers the page it was opened over: a press that opens another page (What changed's Draft, its
 * base) ends it.
 */
export function BrowserOverAppHost() {
  const shown = useBrowserOverApp((state) => state.shown);
  const pathname = useLocation({ select: (location) => location.pathname });
  useEffect(() => useBrowserOverApp.getState().close(), [pathname]);
  return shown === null ? null : <OverApp key={shown.groupId} shown={shown} />;
}
