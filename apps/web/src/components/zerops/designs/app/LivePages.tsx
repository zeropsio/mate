/**
 * The running app's pages on the canvas, as `design.json`'s `live` names them: each a frame of the
 * copy this conversation works in, at the width it is tried at, under the screen it was built from.
 * A frame is a look, never a place to click through: its head reloads it, tries another width,
 * opens it in the browser tab, compares it with its screen or asks for it to be drawn. Those tools
 * show only while the pointer is over the page or after a press on it, above the screens beside it;
 * otherwise the page wears its name alone, as a screen does.
 */
import type { LiveScreen } from "@t3tools/shared/design/model";
import {
  ArrowUpRightIcon,
  ColumnsIcon,
  GlobeIcon,
  MonitorIcon,
  ShapesIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";
import { memo, useEffect, useRef, useState, type PointerEvent } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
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
  // The page's frame takes no pointer (the canvas's own hands pass over it), so the page reads
  // where the pointer is from the window: over the page or its head, and where it was pressed.
  useEffect(() => {
    const over = (event: globalThis.PointerEvent) =>
      [shell.current, head.current].some((element) => {
        const rect = element?.getBoundingClientRect();
        return (
          rect !== undefined &&
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        );
      });
    const onMove = (event: globalThis.PointerEvent) => setNear(over(event));
    const onDown = (event: globalThis.PointerEvent) => setPicked(over(event));
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown, { capture: true });
    };
  }, []);
  const active = near || picked || by !== null;
  const placed = useDesignSession((s) => s.livePlaces.get(page.id)) ?? page;
  const box = by === null ? placed : { ...placed, x: placed.x + by.x, y: placed.y + by.y };
  const at = liveAt(app.addresses, app.from, page.service, page.path);
  const url = at.kind === "open" ? at.url : null;
  const size = liveSizeOf(page);
  const name = page.title ?? `${page.service}${page.path === "/" ? "" : page.path}`;

  const change = (next: Partial<LiveScreen>) =>
    changeManifest((manifest) => ({
      ...manifest,
      live: manifest.live.map((each) => (each.id === page.id ? { ...each, ...next } : each)),
    }));

  // An unpaired page moves by its head, and then stands at a place of its own; one built from a
  // screen stands at its right.
  const movable = mayEdit && page.screen === null;
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!movable || event.button !== 0) return;
    if ((event.target as Element).closest("button, a")) return;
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
        <span className="min-w-0 flex-1 truncate text-caption">
          {name}
          {at.kind === "open" ? (
            <span className="opacity-70">{` · ${liveCopyWords(at.address)}`}</span>
          ) : null}
        </span>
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
        {!active ? null : page.screen === null ? (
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
        className="pointer-events-none flex flex-col overflow-hidden bg-background ring-1 ring-foreground/10"
        style={{ height: box.height }}
      >
        {at.kind === "open" ? (
          <FramedPage address={at.address} revision={revision} title={name} url={at.url} />
        ) : at.kind === "asleep" ? (
          <div className="pointer-events-auto flex flex-1">
            <PreviewWake address={at.address} appId={app.groupId} />
          </div>
        ) : (
          <EmptyState
            size="page"
            title={
              at.kind === "stopped"
                ? `${at.mate} is stopped`
                : at.kind === "unknown"
                  ? `No part of the app is called ${page.service}`
                  : `${serviceOf(page.service)} isn't running`
            }
          >
            {at.kind === "stopped"
              ? "Start it to see this page."
              : at.kind === "unknown"
                ? "Ask the Mate which part this page is of."
                : "Neither this conversation's Draft nor the merged app runs it now."}
          </EmptyState>
        )}
      </div>
    </div>
  );
}
