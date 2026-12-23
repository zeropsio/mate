/**
 * A design drawn on an endless canvas: every screen in its own frame, placed as `design.json` says,
 * with the layers beside it, the inspector a host hands in, and the tools at the bottom. The canvas
 * holds no copy of the files: its session (`designSession.ts`) shows the source's, with the
 * person's own edits laid over until they are written.
 */
import bundledTailwind from "@tailwindcss/browser?url";
import { ChevronLeftIcon, LayersIcon } from "lucide-react";
import type { ReactNode } from "react";
import { memo, useEffect, useMemo, useRef, useState } from "react";

import { composeScreen } from "@t3tools/shared/design/compose";
import type { Box } from "@t3tools/shared/design/model";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import {
  createDesignSession,
  DesignSessionContext,
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSessionStore,
} from "../designSession";
import { FRAME_RUNTIME } from "../frame/runtime";
import { ScreenFrame } from "../frame/ScreenFrame";
import { SelectionName } from "../layers/SelectionName";
import { SystemColumn } from "../system/SystemColumn";
import type { PointedDesign } from "../pointed";
import type { DesignHand, DesignSource } from "../source";
import { CanvasNotes } from "./CanvasNotes";
import { CanvasMenus } from "./CanvasMenus";
import { CanvasOverlay } from "./CanvasOverlay";
import { CanvasToolbar, Tip } from "./CanvasToolbar";
import { TextEditor } from "./TextEditor";
import { useCanvasHands } from "./useCanvasHands";
import { HandMarks } from "../versions/HandMarks";
import { NamedMark } from "../versions/NamedMark";
import { VersionBar } from "../versions/VersionBar";
import { MakePicture } from "../pictures/MakePicture";
import type { PictureAct } from "../pictures/pictures.logic";
import { VersionsAsk } from "../versions/VersionsAsk";

export interface DesignCanvasProps {
  readonly source: DesignSource;
  /**
   * Tailwind's browser build as the frames load it; the web client's own copy by default, the
   * version the Mate's server carries, so a screen looks as an agent's picture of it does.
   */
  readonly tailwindUrl?: string;
  /** The column at the right: the inspector, reading the same session. */
  readonly inspector?: ReactNode;
  /**
   * ⌘K: ask the Mate about what is selected. With `words`, they follow the chip in the composer
   * (an ask for versions): put there for the person to read and send, never sent. With `about`,
   * the chip is that instead of the selection (a note and what it is pinned to).
   */
  readonly onAsk?: (words?: string, about?: PointedDesign) => void;
  /** Stops a hand's turn (its subagents with it); what it wrote stays. */
  readonly onStopHand?: ((hand: DesignHand) => void) | undefined;
  /** The person at the canvas by name: the notes they write are signed with it. */
  readonly person?: string | null | undefined;
  /** The Mate the canvas asks, by name, for its presses ("Ask Juno"). */
  readonly mate?: string | undefined;
  /** What the coding agent behind the composer can do with pictures; none: no picture asks. */
  readonly pictures?: ReadonlySet<PictureAct> | undefined;
  /** Leaves this design for the list of them. */
  readonly onBack?: () => void;
  /** A press among the drawing tools that puts a page of the app on the canvas. */
  readonly pageTool?: ReactNode;
  /** What may be done with the selection as a whole, above its properties. */
  readonly acts?: ReactNode;
  /** Hands the host the session, for what it shows beside the canvas (the composer's chip). */
  readonly onSession?: (session: DesignSessionStore) => void;
  /** Drawn in the canvas's world beside the screens, reading the same session: the app's pages. */
  readonly beside?: ReactNode;
}

export function DesignCanvas({
  source,
  tailwindUrl = bundledTailwind,
  inspector,
  onAsk,
  onBack,
  pageTool,
  acts,
  onSession,
  beside,
  mate,
  person,
  onStopHand,
  pictures,
}: DesignCanvasProps) {
  const [store] = useState(() => createDesignSession(source));
  useEffect(() => {
    store.getState().setPerson(person ?? null);
  }, [person, store]);
  useEffect(() => {
    store.getState().sync(source);
  }, [source, store]);
  useEffect(() => {
    onSession?.(store);
  }, [onSession, store]);
  return (
    <DesignSessionContext value={store}>
      <div className="flex size-full min-h-0 min-w-0 bg-background">
        <CanvasStage
          acts={acts}
          beside={beside}
          pageTool={pageTool}
          inspector={inspector}
          mate={mate}
          onAsk={onAsk}
          onBack={onBack}
          onStopHand={onStopHand}
          pictures={pictures}
          source={source}
          tailwindUrl={tailwindUrl}
        />
      </div>
    </DesignSessionContext>
  );
}

// ── The stage ──────────────────────────────────────────────────────────────────────────────────

const CURSORS: Readonly<Record<string, string>> = {
  hand: "cursor-grab active:cursor-grabbing",
  rectangle: "cursor-crosshair",
  ellipse: "cursor-crosshair",
  frame: "cursor-crosshair",
  text: "cursor-text",
  note: "cursor-copy",
  pen: "cursor-crosshair",
  zoom: "cursor-zoom-in",
};

function CanvasStage({
  source,
  tailwindUrl,
  inspector,
  onAsk,
  beside,
  mate,
  onBack,
  pageTool,
  acts,
  onStopHand,
  pictures,
}: {
  readonly onStopHand: DesignCanvasProps["onStopHand"];
  readonly pictures: DesignCanvasProps["pictures"];
  readonly source: DesignSource;
  readonly tailwindUrl: string;
  readonly inspector: ReactNode;
  readonly onAsk: DesignCanvasProps["onAsk"];
  readonly mate: string | undefined;
  readonly beside: ReactNode;
  readonly onBack: (() => void) | undefined;
  readonly pageTool: ReactNode;
  readonly acts: ReactNode;
}) {
  const store = useDesignSessionStore();
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const world = useRef<HTMLDivElement>(null);
  const tool = useDesignSession((s) => s.heldTool ?? s.tool);
  const sourceState = useDesignSession((s) => s.sourceState);
  const hasScreens = useDesignSession((s) => s.screens.length > 0);
  const setLayersOpen = useDesignSession((s) => s.setLayersOpen);
  const layersOpen = useDesignSession((s) => s.layersOpen);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  // A design that is gone or refused keeps only the way back: nothing on it can be used.
  const open = sourceState !== "gone" && sourceState !== "refused";

  useCanvasHands(stage, store, {
    onAsk,
    onFind: () => setLayersOpen(true),
    onCommands: () => store.getState().setMenu({ kind: "commands" }),
  });

  // The view moves the world and the overlay's variables directly: a pan renders nothing.
  useEffect(() => {
    if (!stage) return;
    const apply = () => {
      const { view } = store.getState();
      if (world.current) {
        world.current.style.transform = `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.zoom})`;
      }
      stage.style.setProperty("--vx", `${view.x}`);
      stage.style.setProperty("--vy", `${view.y}`);
      stage.style.setProperty("--vz", `${view.zoom}`);
    };
    apply();
    let last = store.getState().view;
    return store.subscribe((state) => {
      if (state.view === last) return;
      last = state.view;
      apply();
    });
  }, [stage, store]);

  // The stage's size, for fitting; the first time there are screens, they fit.
  useEffect(() => {
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      store
        .getState()
        .setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage, store]);
  // The first time there are screens, they fit: once all are measured, or after a moment.
  const fitted = useRef(false);
  const measured = useDesignSession(
    (s) => s.screens.length > 0 && s.screens.every((f) => s.heights.has(f)),
  );
  const someScreens = useDesignSession((s) => s.screens.length > 0);
  useEffect(() => {
    if (fitted.current || !someScreens || !stage) return;
    const fit = () => {
      if (fitted.current) return;
      fitted.current = true;
      store.getState().openView();
    };
    if (measured) {
      fit();
      return;
    }
    const timer = setTimeout(fit, 1200);
    return () => clearTimeout(timer);
  }, [measured, someScreens, stage, store]);

  useFrameWatching(store);
  useFollowingFit(store);
  useFrameSleep(store);
  useSelectionLooks(store);

  return (
    <div
      aria-label="Design canvas"
      className={`@container relative min-w-0 flex-1 touch-none overflow-hidden contain-strict bg-muted outline-none select-none ${CURSORS[tool] ?? "cursor-default"}`}
      ref={setStage}
      role="application"
      tabIndex={0}
    >
      <div className="absolute top-0 left-0 origin-top-left will-change-transform" ref={world}>
        <ScreenFrames source={source} tailwindUrl={tailwindUrl} />
        {beside}
      </div>
      <CanvasOverlay />
      <HandMarks onStop={onStopHand} />
      <NamedMark />
      <div className="pointer-events-none absolute inset-0 overflow-hidden *:pointer-events-auto">
        <CanvasNotes assets={source.assets} mate={mate} onAsk={onAsk} />
      </div>
      <VersionBar />
      <TextEditor />
      <CanvasMenus host={{ ask: onAsk, find: () => setLayersOpen(true), pictures }} stage={stage} />
      {sourceState === "reading" ? (
        <div className="absolute inset-0 grid place-items-center">
          <Spinner aria-label="Reading the design" size="md" />
        </div>
      ) : sourceState === "gone" ? (
        <Standing title="This design is gone">
          Its folder is not in the Mate's workspace any more. A branch without it may be checked
          out.
        </Standing>
      ) : sourceState === "refused" ? (
        <Standing title="This design cannot be opened">You may not see this Mate's files.</Standing>
      ) : !hasScreens ? (
        <Standing
          action={
            onAsk && mate !== undefined && mayEdit ? (
              <Button onClick={() => onAsk()} size="sm" variant="secondary">
                Ask {mate}
              </Button>
            ) : undefined
          }
          title="No screens yet"
        >
          {mayEdit ? "Ask for one, or press F and draw a frame." : "Nothing is drawn here yet."}
        </Standing>
      ) : null}
      <div className="absolute top-3 left-3 empty:hidden">
        {onBack || open ? (
          <Toolbar aria-label="Design" data-canvas-chrome size="stage">
            {onBack ? (
              <Tip label="All designs" side="bottom">
                <Button aria-label="All designs" onClick={onBack} size="icon-sm" variant="ghost">
                  <ChevronLeftIcon aria-hidden />
                </Button>
              </Tip>
            ) : null}
            {open ? (
              <Tip label="Layers, components and variables" side="bottom">
                <Button
                  aria-label="Layers"
                  aria-pressed={layersOpen}
                  data-pressed={layersOpen || undefined}
                  onClick={() => setLayersOpen(!layersOpen)}
                  size="icon-sm"
                  variant="ghost"
                >
                  <LayersIcon aria-hidden />
                </Button>
              </Tip>
            ) : null}
          </Toolbar>
        ) : null}
      </div>
      {open ? <FloatingLayers /> : null}
      {open ? <StandingLine mate={mate} /> : null}
      {inspector ? (
        <FloatingInspector
          acts={
            <>
              {onAsk ? <MakePicture host={{ ask: onAsk, pictures }} /> : null}
              {onAsk ? <VersionsAsk onAsk={onAsk} /> : null}
              {acts}
            </>
          }
        >
          {inspector}
        </FloatingInspector>
      ) : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2">
        <Notice />
        {open ? (
          <div className="pointer-events-auto">
            <CanvasToolbar
              askLabel={mate === undefined ? undefined : `Ask ${mate}`}
              onAsk={onAsk}
              pageTool={pageTool}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * What the canvas says in place of a design: nothing drawn yet, gone, refused. A card on the
 * ground, so the words stand on something.
 */
function Standing({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
      <div className="pointer-events-auto w-90 max-w-full" data-canvas-chrome>
        <Card size="md">
          <EmptyState action={action} size="list" title={title}>
            {children}
          </EmptyState>
        </Card>
      </div>
    </div>
  );
}

/**
 * The layers, components and variables float over the canvas's left edge under the corner bar:
 * the canvas keeps its width, so no screen moves when they come or go, and a fit keeps clear of
 * them.
 */
const LAYERS_ROOM = 264;

function FloatingLayers() {
  const shown = useDesignSession((s) => s.layersOpen);
  const setInsetLeft = useDesignSession((s) => s.setInsetLeft);
  useEffect(() => {
    setInsetLeft(shown ? LAYERS_ROOM : 0);
  }, [shown, setInsetLeft]);
  useEffect(() => () => setInsetLeft(0), [setInsetLeft]);
  if (!shown) return null;
  return (
    <div
      className="absolute top-14 bottom-14 left-3 grid w-60 animate-arrive motion-reduce:animate-none"
      data-canvas-chrome
      style={ONE_ROW}
    >
      <Card variant="float">
        <SystemColumn />
      </Card>
    </div>
  );
}

/** One row the height of the room: a long float scrolls inside its card. */
const ONE_ROW = { gridTemplateRows: "minmax(0, 1fr)" } as const;

/**
 * The inspector floats over the canvas's right edge while something is selected: the canvas keeps
 * its width, so nothing moves when it comes or goes, and a fit keeps clear of it. Its head names
 * the selection and holds what may be done with it as a whole.
 */
const INSPECTOR_ROOM = 272;

function FloatingInspector({
  acts,
  children,
}: {
  readonly acts: ReactNode;
  readonly children: ReactNode;
}) {
  const shown = useDesignSession((s) => s.selection.kind !== "none");
  const setInsetRight = useDesignSession((s) => s.setInsetRight);
  useEffect(() => {
    setInsetRight(shown ? INSPECTOR_ROOM : 0);
  }, [shown, setInsetRight]);
  useEffect(() => () => setInsetRight(0), [setInsetRight]);
  if (!shown) return null;
  return (
    // As tall as what it holds, up to the room: a short inspector leaves the canvas in sight.
    <div className="pointer-events-none absolute top-3 right-3 bottom-14 flex w-65 animate-arrive flex-col motion-reduce:animate-none">
      <Card className="pointer-events-auto max-h-full min-h-0" data-canvas-chrome variant="float">
        <header className="flex h-10 shrink-0 items-center gap-2 border-b border-rule ps-3 pe-1.5">
          <SelectionName />
          <span className="flex shrink-0 items-center gap-1">{acts}</span>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </Card>
    </div>
  );
}

/** What stands true of the whole design right now: away, look only, following someone. */
function StandingLine({ mate }: { readonly mate: string | undefined }) {
  const state = useDesignSession((s) => s.sourceState);
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const following = useDesignSession((s) => s.hands.find((h) => h.id === s.following) ?? null);
  const follow = useDesignSession((s) => s.follow);
  const standing =
    state === "away"
      ? {
          words: `Look only while ${mate ?? "the Mate"} is away`,
          more: "You see the files it last sent.",
        }
      : !mayEdit && state === "live"
        ? { words: "Look only", more: "Only this Mate's people change its designs." }
        : null;
  if (!standing && !following) return null;
  return (
    <div
      className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2"
      data-canvas-chrome
    >
      {standing ? (
        <Tooltip>
          <TooltipTrigger render={<Toolbar aria-label="How this design stands" size="stage" />}>
            <span className="flex h-7 items-center px-2 whitespace-nowrap">
              <Text variant="note">{standing.words}</Text>
            </span>
          </TooltipTrigger>
          <TooltipPopup side="bottom">{standing.more}</TooltipPopup>
        </Tooltip>
      ) : null}
      {following ? (
        <Toolbar aria-label="Following" size="stage">
          <span className="ps-2 pe-1 text-caption whitespace-nowrap text-foreground">
            Following {following.name}
          </span>
          <Button onClick={() => follow(null)} size="sm" variant="ghost-muted">
            Stop
          </Button>
        </Toolbar>
      ) : null}
    </div>
  );
}

const NOTICE_MS = 6000;

function Notice() {
  const notice = useDesignSession((s) => s.notice);
  const dismiss = useDesignSession((s) => s.dismissNotice);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);
  if (!notice) return null;
  return (
    <div
      className="pointer-events-auto max-w-120 animate-arrive motion-reduce:animate-none"
      data-canvas-chrome
      role="status"
    >
      <Card variant="float">
        <span className="px-3 py-2 text-caption text-foreground">{notice.text}</span>
      </Card>
    </div>
  );
}

// ── Screens ────────────────────────────────────────────────────────────────────────────────────

/**
 * The design's shared inputs to every page: theme, parts and pictures. Each keeps its identity until
 * its own files change, so one screen's change recomposes that screen alone.
 */
function useComposeInputs(source: DesignSource) {
  const theme = useDesignSession((s) => s.files.get("theme.css")?.text ?? null);
  const partsKey = useDesignSession((s) =>
    [...s.files.values()]
      .filter((f) => f.file.startsWith("parts/"))
      .map((f) => `${f.file}@${f.revision}`)
      .join("\n"),
  );
  const store = useDesignSessionStore();
  const parts = useMemo(() => {
    const map = new Map<string, string>();
    for (const file of store.getState().files.values()) {
      if (file.file.startsWith("parts/")) map.set(file.file, file.text);
    }
    return map;
    // Rebuilt only when a part's revision changes.
  }, [partsKey, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // A picture keeps the address it first loaded from while its revision stands: the Mate renews
  // addresses, and a new one would load it again.
  const kept = useRef(new Map<string, { revision: string; url: string }>());
  const assetsKey = useMemo(() => {
    const next = new Map<string, { revision: string; url: string }>();
    for (const [file, asset] of source.assets) {
      const before = kept.current.get(file);
      next.set(file, before && before.revision === asset.revision ? before : asset);
    }
    kept.current = next;
    return [...next].map(([file, a]) => `${file}@${a.revision}`).join("\n");
  }, [source.assets]);
  const assetUrl = useMemo(() => {
    const assets = kept.current;
    return (reference: string) => {
      const file = reference.replace(/^\.\//u, "");
      return assets.get(file)?.url ?? null;
    };
    // The addresses as kept when the revisions last changed.
  }, [assetsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return { theme, parts, assetUrl };
}

function ScreenFrames({
  source,
  tailwindUrl,
}: {
  readonly source: DesignSource;
  readonly tailwindUrl: string;
}) {
  const screens = useDesignSession((s) => s.screens);
  const inputs = useComposeInputs(source);
  return (
    <>
      {screens.map((screen) => (
        <CanvasScreen inputs={inputs} key={screen} screen={screen} tailwindUrl={tailwindUrl} />
      ))}
    </>
  );
}

const CanvasScreen = memo(function CanvasScreen({
  screen,
  inputs,
  tailwindUrl,
}: {
  readonly screen: string;
  readonly inputs: ReturnType<typeof useComposeInputs>;
  readonly tailwindUrl: string;
}) {
  const text = useDesignSession((s) => s.files.get(screen)?.text ?? "");
  const own = useDesignSession((s) => s.ownTexts.get(screen) === s.files.get(screen)?.text);
  const place = useDesignSession((s) => s.places.get(screen));
  const height = useDesignSession((s) => s.heights.get(screen));
  const by = useDesignSession((s) =>
    s.drag?.kind === "screens" && s.drag.screens.includes(screen) ? s.drag.by : null,
  );
  const theme = useDesignSession((s) => s.screenTheme);
  const title = useDesignSession((s) => s.tree(screen)?.head.title ?? screen);
  const { theme: themeText, parts, assetUrl } = inputs;
  const composed = useMemo(
    () =>
      composeScreen({
        text,
        theme: themeText,
        parts,
        assetUrl,
        tailwindUrl,
        marked: true,
        script: FRAME_RUNTIME,
        showTheme: theme,
      }),
    // The page loads once with the theme shown then; a later theme goes to the frame by message.
    [text, themeText, parts, assetUrl, tailwindUrl], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!place) return null;
  const at: Box = by ? { ...place, x: place.x + by.x, y: place.y + by.y } : place;
  return (
    <ScreenFrame
      animate={!own && !prefersReducedMotion()}
      composed={composed}
      height={height ?? place.height}
      place={at}
      screen={screen}
      text={text}
      theme={theme}
      title={title}
    />
  );
});

// ── Talking to the frames ──────────────────────────────────────────────────────────────────────

/** Each frame measures the elements the canvas draws over: selected, hovered, typed in, dragged. */
function useFrameWatching(store: DesignSessionStore) {
  useEffect(() => {
    const sent = new Map<string, string>();
    const update = () => {
      const state = store.getState();
      const wanted = new Map<string, Set<string>>();
      const add = (screen: string, node: string | null | undefined) => {
        if (!node) return;
        const set = wanted.get(screen) ?? new Set();
        set.add(node);
        wanted.set(screen, set);
      };
      if (state.selection.kind === "nodes")
        for (const node of state.selection.nodes) add(state.selection.screen, node);
      if (state.hover?.node) add(state.hover.screen, state.hover.node);
      if (state.editingText) add(state.editingText.screen, state.editingText.node);
      if (state.drag?.kind === "move" || state.drag?.kind === "resize") {
        for (const node of state.drag.nodes) add(state.drag.screen, node);
      }
      for (const screen of new Set([...sent.keys(), ...wanted.keys()])) {
        const nodes = [...(wanted.get(screen) ?? [])].toSorted();
        const key = nodes.join(",");
        if ((sent.get(screen) ?? "") === key) continue;
        const port = state.frame(screen);
        if (!port) continue;
        port.post({ kind: "watch", nodes });
        if (key === "") sent.delete(screen);
        else sent.set(screen, key);
      }
    };
    update();
    return store.subscribe((state, previous) => {
      if (
        state.selection !== previous.selection ||
        state.hover !== previous.hover ||
        state.editingText !== previous.editingText ||
        state.drag !== previous.drag ||
        state.heights !== previous.heights
      ) {
        update();
      }
    });
  }, [store]);
}

/** Screens well out of view stop their motion; they keep their picture and wake before they show. */
function useFrameSleep(store: DesignSessionStore) {
  useEffect(() => {
    const asleep = new Set<string>();
    let queued = false;
    const update = () => {
      queued = false;
      const state = store.getState();
      const { view, viewport } = state;
      // One viewport of margin on every side: a screen wakes before it comes into view.
      const area: Box = {
        x: -view.x / view.zoom - viewport.width / view.zoom,
        y: -view.y / view.zoom - viewport.height / view.zoom,
        width: (viewport.width * 3) / view.zoom,
        height: (viewport.height * 3) / view.zoom,
      };
      for (const screen of state.screens) {
        const box = screenBox(state, screen);
        if (!box) continue;
        // The screen holding the selection stays awake: the inspector reads it as it changes.
        const held = state.selection.kind === "nodes" && state.selection.screen === screen;
        const out =
          !held &&
          (box.x > area.x + area.width ||
            box.x + box.width < area.x ||
            box.y > area.y + area.height ||
            box.y + box.height < area.y);
        if (out === asleep.has(screen)) continue;
        const port = state.frame(screen);
        if (!port) continue;
        port.post({ kind: "sleep", asleep: out });
        if (out) asleep.add(screen);
        else asleep.delete(screen);
      }
    };
    return store.subscribe((state, previous) => {
      if (
        state.view === previous.view &&
        state.places === previous.places &&
        state.viewport === previous.viewport &&
        state.selection === previous.selection
      ) {
        return;
      }
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    });
  }, [store]);
}

/**
 * The selected elements' looks, for the inspector; a screen alone selected answers its body's.
 * Asked again when the selection, its screen's words or its boxes change.
 */
/** How long the design must hold still before a following view refits it. */
const REFIT_SETTLE_MS = 400;

/**
 * While the view follows the whole design (`fitting`), screens that come, go or grow and pages
 * of the app placed beside them refit it, once they have held still a moment: never on every
 * change an agent writes. A pan or zoom of the person's own stops it; Zoom to fit starts it again.
 */
function useFollowingFit(store: DesignSessionStore) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      if (!state.fitting) return;
      if (
        state.screens === previous.screens &&
        state.places === previous.places &&
        state.heights === previous.heights &&
        state.manifest.live === previous.manifest.live
      ) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => store.getState().refit(), REFIT_SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [store]);
}

/** How often, and how long apart, looks that missed part of the selection are asked again. */
const LOOKS_RETRIES = 20;
const LOOKS_RETRY_MS = 150;

function useSelectionLooks(store: DesignSessionStore) {
  useEffect(() => {
    let asked = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const target = (state: ReturnType<DesignSessionStore["getState"]>) => {
      const selection = state.selection;
      if (selection.kind === "nodes") return { screen: selection.screen, nodes: selection.nodes };
      if (selection.kind === "screens" && selection.screens.length === 1) {
        const screen = selection.screens[0]!;
        const tree = state.tree(screen);
        return tree ? { screen, nodes: [tree.body] } : null;
      }
      return null;
    };
    const ask = () => {
      const state = store.getState();
      const token = ++asked;
      const wanted = target(state);
      if (!wanted) {
        if (state.looks.length > 0) state.setLooks([]);
        return;
      }
      const port = state.frame(wanted.screen);
      if (!port) {
        again();
        return;
      }
      void port.looks(wanted.nodes).then((looks) => {
        if (token !== asked) return;
        // Looks that miss an element of the selection are never final: the frame has not drawn
        // today's text yet (a drop just landed). The ones shown stay; it asks again.
        if (looks.length < wanted.nodes.length) {
          again();
          return;
        }
        retries = 0;
        store.getState().setLooks(looks);
      });
    };
    let retries = 0;
    const again = () => {
      if (retries >= LOOKS_RETRIES) return;
      retries += 1;
      clearTimeout(timer);
      timer = setTimeout(ask, LOOKS_RETRY_MS);
    };
    ask();
    return store.subscribe((state, previous) => {
      const screen = target(state)?.screen ?? null;
      // A change its frame has drawn is measured at once: the looks are the new text's.
      if (screen !== null && state.drawn.get(screen) !== previous.drawn.get(screen)) {
        retries = 0;
        clearTimeout(timer);
        ask();
        return;
      }
      const changed =
        state.selection !== previous.selection ||
        (screen !== null && state.files.get(screen) !== previous.files.get(screen)) ||
        (screen !== null && state.boxes.get(screen) !== previous.boxes.get(screen));
      if (!changed) return;
      retries = 0;
      clearTimeout(timer);
      // Boxes move each frame while something eases: the looks wait for it to settle.
      timer = setTimeout(ask, state.selection !== previous.selection ? 0 : 120);
    });
  }, [store]);
}
