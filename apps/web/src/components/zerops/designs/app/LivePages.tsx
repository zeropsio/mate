/**
 * The pages on the canvas, as `design.json`'s `live` names them: a page of the running app, a frame
 * of the copy this conversation works in under the screen it was built from, or a page of any other
 * site by its address; each at the width it is tried at. A page is a look until it is used: a
 * double press (or Use the page) lets presses and scrolling into it, and Escape, Done or a press
 * elsewhere gives them back to the canvas. Its head holds its address line (any address, typed
 * again at any time), back and forward through the addresses typed there, reload, widths, the
 * browser tab, and Compare or Draw as screen. Those tools show only while the pointer is over the
 * page or after a press on it; otherwise the page wears its name alone, as a screen does.
 */
import type { LiveScreen } from "@t3tools/shared/design/model";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  ColumnsIcon,
  GlobeIcon,
  MonitorIcon,
  MousePointerClickIcon,
  ShapesIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";
import { memo, useEffect, useRef, useState, type PointerEvent } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

import { FramedPage } from "../../mateBrowser/FramedPage";
import { PreviewWake } from "../../mateBrowser/PreviewWake";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { useDesignApp, type DesignApp } from "./DesignApp";
import {
  LIVE_SIZES,
  liveAt,
  liveCopyWords,
  liveSizeOf,
  serviceOf,
  typedPlace,
  webPageWords,
  type LiveSize,
} from "./livePage.logic";

const SIZE_ICONS = { desktop: MonitorIcon, tablet: TabletIcon, phone: SmartphoneIcon } as const;
const SIZE_WORDS = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" } as const;

export const LivePages = memo(function LivePages() {
  const app = useDesignApp();
  const pages = useDesignSession((s) => s.manifest.live);
  if (app === null) return null;
  return (
    <>
      {pages.map((page) => (
        <LivePage app={app} key={page.id} page={page} />
      ))}
    </>
  );
});

/** Whether a pointer stands over any of the elements. */
const within = (event: globalThis.MouseEvent, elements: ReadonlyArray<Element | null>) =>
  elements.some((element) => {
    const rect = element?.getBoundingClientRect();
    return (
      rect !== undefined &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  });

function LivePage({ app, page }: { readonly app: DesignApp; readonly page: LiveScreen }) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const changeManifest = useDesignSession((s) => s.changeManifest);
  const store = useDesignSessionStore();
  const [revision, setRevision] = useState(0);
  const [by, setBy] = useState<{ x: number; y: number } | null>(null);
  const dragged = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [picked, setPicked] = useState(false);
  // Used: presses and scrolling go into the page instead of to the canvas.
  const [used, setUsed] = useState(false);
  const placed = useDesignSession((s) => s.livePlaces.get(page.id)) ?? page;
  const box = by === null ? placed : { ...placed, x: placed.x + by.x, y: placed.y + by.y };
  const at = page.url === null ? liveAt(app.addresses, app.from, page.service, page.path) : null;
  const url = page.url ?? (at?.kind === "open" ? at.url : null);
  const size = liveSizeOf(page);
  const name =
    page.title ??
    (page.url === null
      ? `${page.service}${page.path === "/" ? "" : page.path}`
      : webPageWords(page.url));
  // The page's frame takes no pointer while it is a look (the canvas's own hands pass over it), so
  // the page reads where the pointer is from the window: over the page or its head, where it was
  // pressed, and a double press on the page itself.
  const usable = url !== null;
  useEffect(() => {
    const onMove = (event: globalThis.PointerEvent) =>
      setNear(within(event, [shell.current, head.current]));
    const onDown = (event: globalThis.PointerEvent) => {
      const inside = within(event, [shell.current, head.current]);
      setPicked(inside);
      if (!inside) setUsed(false);
    };
    const onDouble = (event: globalThis.MouseEvent) => {
      if (usable && within(event, [shell.current])) setUsed(true);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setUsed(false);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("dblclick", onDouble, { capture: true });
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("dblclick", onDouble, { capture: true });
      window.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [usable]);
  const active = near || picked || used || by !== null;

  const change = (next: Partial<LiveScreen>) =>
    changeManifest((manifest) => ({
      ...manifest,
      live: manifest.live.map((each) => (each.id === page.id ? { ...each, ...next } : each)),
    }));

  // The addresses typed in its line, this visit: back and forward go only through these, the
  // pages a site's own links lead to being out of the canvas's sight.
  const [trail, setTrail] = useState<{ readonly list: ReadonlyArray<string>; readonly at: number }>(
    () => ({ list: url === null ? [] : [url], at: 0 }),
  );
  const appOrigin = at?.kind === "open" ? new URL(at.url).origin : null;
  const goTo = (address: string) => {
    const place = typedPlace(address, url, appOrigin);
    if (place === null) return false;
    if (place.kind === "path") change({ path: place.path, url: null });
    else change({ url: place.url, service: "", path: "" });
    return true;
  };
  const type = (text: string) => {
    const place = typedPlace(text, url, appOrigin);
    if (place === null || !goTo(text)) return false;
    const href =
      place.kind === "web" ? place.url : new URL(place.path, appOrigin ?? undefined).href;
    setTrail((now) => ({ list: [...now.list.slice(0, now.at + 1), href], at: now.at + 1 }));
    return true;
  };
  const step = (by: -1 | 1) => {
    const next = trail.list[trail.at + by];
    if (next === undefined) return;
    goTo(next);
    setTrail((now) => ({ ...now, at: now.at + by }));
  };

  // An unpaired page moves by its head, and then stands at a place of its own; one built from a
  // screen stands at its right.
  const movable = mayEdit && page.screen === null;
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!movable || event.button !== 0) return;
    if ((event.target as Element).closest("button, a, input")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = { x: event.clientX, y: event.clientY, zoom: store.getState().view.zoom };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = dragged.current;
    if (from === null) return;
    setBy({ x: (event.clientX - from.x) / from.zoom, y: (event.clientY - from.y) / from.zoom });
  };
  const onPointerUp = () => {
    dragged.current = null;
    if (by === null) return;
    setBy(null);
    if (by.x !== 0 || by.y !== 0)
      change({ x: Math.round(placed.x + by.x), y: Math.round(placed.y + by.y), placed: true });
  };

  return (
    <div
      className={`absolute top-0 left-0 ${active ? "z-10" : ""}`}
      data-canvas-chrome
      data-live-page={page.id}
      data-live-page-used={used ? "true" : undefined}
      ref={shell}
      style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width }}
    >
      {/* The head keeps its size at every zoom, as a screen's name does. */}
      <div
        className={`absolute bottom-full left-0 flex h-8.5 origin-bottom-left items-center gap-1 pb-1.5 text-muted-foreground ${active ? "w-max" : ""}`}
        onPointerCancel={onPointerUp}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={head}
        style={{
          transform: "scale(calc(1 / var(--vz, 1)))",
          // Its name keeps to the page's width; its tools, when they show, may stand wider.
          [active ? "minWidth" : "width"]: `calc(${String(box.width)}px * var(--vz, 1))`,
          cursor: movable ? "grab" : undefined,
        }}
      >
        <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0" />
        {active && mayEdit ? (
          <AddressLine key={url ?? ""} label={`Address of ${name}`} onType={type} url={url ?? ""} />
        ) : (
          <span className="min-w-0 flex-1 truncate text-caption">
            {name}
            {at?.kind === "open" ? (
              <span className="opacity-70">{` · ${liveCopyWords(at.address)}`}</span>
            ) : null}
          </span>
        )}
        {active && trail.at > 0 ? (
          <Button
            aria-label="Back"
            onClick={() => step(-1)}
            size="icon-xs"
            title={`Back to ${trail.list[trail.at - 1] ?? ""}`}
            variant="ghost"
          >
            <ArrowLeftIcon />
          </Button>
        ) : null}
        {active && trail.at < trail.list.length - 1 ? (
          <Button
            aria-label="Forward"
            onClick={() => step(1)}
            size="icon-xs"
            title={`Forward to ${trail.list[trail.at + 1] ?? ""}`}
            variant="ghost"
          >
            <ArrowRightIcon />
          </Button>
        ) : null}
        {!active || url === null ? null : (
          <Button
            aria-label="Reload"
            onClick={() => setRevision((count) => count + 1)}
            size="icon-xs"
            title="Reload"
            variant="ghost"
          >
            <RotateCwIcon />
          </Button>
        )}
        {active && mayEdit ? (
          <ToggleGroup
            aria-label="Width"
            onValueChange={([value]) => {
              const picked = (Object.keys(LIVE_SIZES) as LiveSize[]).find((each) => each === value);
              if (picked !== undefined && picked !== size) change(LIVE_SIZES[picked]);
            }}
            value={[size]}
          >
            {(Object.keys(LIVE_SIZES) as LiveSize[]).map((each) => {
              const Icon = SIZE_ICONS[each];
              return (
                <Toggle
                  aria-label={SIZE_WORDS[each]}
                  key={each}
                  title={SIZE_WORDS[each]}
                  value={each}
                >
                  <Icon className="size-3.5" />
                </Toggle>
              );
            })}
          </ToggleGroup>
        ) : null}
        {!active || url === null ? null : used ? (
          <Button onClick={() => setUsed(false)} size="2xs" variant="secondary">
            Done
          </Button>
        ) : (
          <Button
            onClick={() => setUsed(true)}
            size="2xs"
            title="Presses and scrolling go into the page until Escape or Done. A double press on the page does it too."
            variant="ghost"
          >
            <MousePointerClickIcon />
            Use it
          </Button>
        )}
        {!active || page.url !== null ? null : page.screen === null ? (
          <Button
            onClick={() => app.drawAsScreen(page)}
            size="2xs"
            title="Ask for this page as a screen of the design"
            variant="ghost"
          >
            <ShapesIcon />
            Draw as screen
          </Button>
        ) : (
          <Button onClick={() => app.compare(page)} size="2xs" variant="ghost">
            <ColumnsIcon />
            Compare
          </Button>
        )}
        {!active || url === null ? null : (
          <Button
            aria-label="Open in the browser tab"
            onClick={() => app.openSite(url)}
            size="icon-xs"
            title="Open in the browser tab. A sign-in here does not stick: it needs a tab."
            variant="ghost"
          >
            <ArrowUpRightIcon />
          </Button>
        )}
        {active && mayEdit ? (
          <Button
            aria-label="Take it off the canvas"
            onClick={() =>
              changeManifest((manifest) => ({
                ...manifest,
                live: manifest.live.filter((each) => each.id !== page.id),
              }))
            }
            size="icon-xs"
            title="Take it off the canvas"
            variant="ghost"
          >
            <XIcon />
          </Button>
        ) : null}
      </div>
      <div
        className={`flex flex-col overflow-hidden bg-background ${used ? "pointer-events-auto ring-2 ring-primary" : "pointer-events-none ring-1 ring-foreground/10"}`}
        style={{ height: box.height }}
      >
        {page.url !== null ? (
          <FramedPage
            address={undefined}
            asker={app.environmentId}
            refused={NotLive}
            revision={revision}
            title={name}
            url={page.url}
          />
        ) : at?.kind === "open" ? (
          <FramedPage address={at.address} revision={revision} title={name} url={at.url} />
        ) : at?.kind === "asleep" ? (
          <div className="pointer-events-auto flex flex-1">
            <PreviewWake address={at.address} appId={app.groupId} />
          </div>
        ) : (
          <EmptyState
            size="page"
            title={
              at?.kind === "stopped"
                ? `${at.mate} is stopped`
                : at?.kind === "unknown"
                  ? `No part of the app is called ${page.service}`
                  : `${serviceOf(page.service)} isn't running`
            }
          >
            {at?.kind === "stopped"
              ? "Start it to see this page."
              : at?.kind === "unknown"
                ? "Ask the Mate which part this page is of."
                : "Neither this conversation's Draft nor the merged app runs it now."}
          </EmptyState>
        )}
      </div>
    </div>
  );
}

/** The page's address, typed again at any time: Enter goes there, Escape puts back what stood. */
function AddressLine(props: {
  readonly url: string;
  readonly label: string;
  readonly onType: (text: string) => boolean;
}) {
  const [text, setText] = useState(props.url);
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="w-72 min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        setWrong(!props.onType(text));
      }}
    >
      <Input
        aria-invalid={wrong || undefined}
        aria-label={props.label}
        onChange={(event) => {
          setText(event.target.value);
          setWrong(false);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            setText(props.url);
            setWrong(false);
          }
        }}
        placeholder="https://"
        size="sm"
        spellCheck={false}
        value={text}
      />
    </form>
  );
}

/**
 * A site that refuses to be framed by another site's page: said plainly, why behind a press, and the
 * site in a new tab.
 */
function NotLive(props: { readonly header: string; readonly url: string }) {
  const [why, setWhy] = useState(false);
  return (
    <div className="pointer-events-auto flex flex-1" data-framed-page="refused">
      <EmptyState size="page" title="This site can't be shown live here">
        {why ? (
          <Text render={<p />} variant="description">
            {`It answers with “${props.header}”, which keeps it out of other sites' pages.`}
          </Text>
        ) : (
          <InlineButton onClick={() => setWhy(true)}>Why?</InlineButton>
        )}{" "}
        <InlineButton render={<a href={props.url} rel="noreferrer" target="_blank" />}>
          Open it in a new tab
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
      </EmptyState>
    </div>
  );
}
