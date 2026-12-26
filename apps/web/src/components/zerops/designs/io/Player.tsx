/**
 * The design played over the canvas: its screens are the real pages, so they scroll, hover, press
 * and take words; a press that leads to another screen goes there, with the motion its link names
 * (`play.ts`): the next page is drawn hidden, the one shown moves to it by the browser's own view
 * transition (`playRuntime`'s `move`), and the next then stands in its place. A screen opened over
 * another stands over it with the page dimmed beneath. A
 * deck (Present) steps through the slides with the arrows. Escape closes what stands over, then
 * leaves; the corner bar goes back, starts again, fills the screen and closes.
 */
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
  PresentationIcon,
  SmartphoneIcon,
  TabletIcon,
} from "lucide-react";
import {
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  useSyncExternalStore,
} from "react";

import { composeScreen, type ComposedScreen } from "@t3tools/shared/design/compose";
import { conditionOf, type PlayMemory } from "@t3tools/shared/design/io/conditions";
import { desktopOf } from "@t3tools/shared/design/format";
import {
  besidePress,
  MOTION_EASE,
  MOTION_MS,
  playedScreen,
  playStep,
  pressOf,
  SLIDE_FROM,
  startPlay,
  withMoves,
  type OverPlace,
  type PlayMotion,
  type PlayState,
} from "@t3tools/shared/design/io/play";
import type { Box } from "@t3tools/shared/design/model";
import { screenNotes } from "@t3tools/shared/design/io/slides";
import { hoverOver, startOf } from "@t3tools/shared/design/io/starts";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { useSecondsNowMs } from "~/zerops/useNowMs";

import { Tip } from "../canvas/Tip";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import { useDesignTailwind } from "../panel/designTailwind";
import { narrowRoom, onPlayedDevice, playedFrame, playedSiblings } from "./played.logic";
import { designFields, stayedWords } from "./conditionFields";
import { PLAY_PROTOCOL, playScript, readPlayed, toPlayed } from "./playRuntime";
import { screensInOrder, setPlaying, usePlaying, type Playing } from "./playing";
import { CanvasHandContext } from "../canvas/canvasHand";
import { sessionPages } from "../sessionPages";

/** The longest a step waits for the screen shown to say it has moved, past its motion. */
const MOVED_WAIT_MS = MOTION_MS + 1500;
/** Room beside a played screen, and in a room as narrow as a phone. */
const MARGIN = 32;
const MARGIN_NARROW = 12;
/** Room over and under it: the head's row, and as much under so the screen stands in the middle. */
const HEAD_ROOM = 56;
/** A device's body around its screen, in the page's own pixels: its edge and the screen's corner. */
const DEVICE_BODY = {
  desktop: { edge: 0, corner: 0 },
  tablet: { edge: 14, corner: 18 },
  phone: { edge: 10, corner: 40 },
} as const;
const NOTHING_REMEMBERED: PlayMemory = {};

const sameMemory = (one: PlayMemory, two: PlayMemory) =>
  JSON.stringify(one) === JSON.stringify(two);

/** A screen opened over another names its height; one that does not stands this tall. */
const OVER_HEIGHT = 480;

/** Asking the Mate about the screen shown: its name for the press, and the ask itself. */
export interface PlayerAsk {
  readonly mate: string;
  readonly about: (screen: string, title: string) => void;
}

export const Player = memo(function Player({ ask }: { readonly ask?: PlayerAsk | undefined }) {
  const playing = usePlaying();
  const { SlideSorter } = use(CanvasHandContext);
  if (playing === null) return null;
  return playing.kind === "slides" ? <SlideSorter /> : <PlayerView ask={ask} playing={playing} />;
});

/**
 * A screen's page as the player loads it, coming in with what the play remembers, and the parts a
 * page already open takes in place.
 */
function usePlayedPage() {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const theme = useDesignSession((s) => s.screenTheme);
  // Here already: Play opens from a canvas whose pages loaded it.
  const tailwind = useDesignTailwind();
  return useCallback(
    (screen: string, memory: PlayMemory, scroll?: number) => {
      const text = files.get(screen)?.text;
      if (text === undefined || tailwind === null) return null;
      const tree = store.getState().tree(screen);
      return composeScreen({
        // What may move to the next screen is marked by its name.
        text: tree ? withMoves(text, tree) : text,
        design: pageFilesOf(files),
        // Play shows the design as it will be: its shaders move.
        moving: true,
        library: composeLibraryOf(store.getState().library),
        assetUrl: store.getState().assetUrl,
        tailwind,
        marked: false,
        showTheme: theme,
        script: playScript(memory, scroll),
      });
    },
    [files, store, tailwind, theme],
  );
}

interface Layer {
  readonly id: number;
  readonly screen: string;
  /** How it comes in, and whether by going back. */
  readonly motion: PlayMotion;
  readonly back: boolean;
  /** How far its page stands scrolled: as it was left, when the play went back to it. */
  readonly scroll: number;
  /** Its page has drawn, hidden until the one before it has moved to it. */
  readonly ready: boolean;
  /** It is the screen seen. */
  readonly shown: boolean;
}

/** Where a screen opened over the others starts, or ends as it closes, for its motion. */
const away = (motion: PlayMotion): Keyframe =>
  motion === "none"
    ? {}
    : motion === "fade" || motion === "smart"
      ? { opacity: 0 }
      : { transform: SLIDE_FROM[motion] };

function PlayerView({
  playing,
  ask,
}: {
  readonly playing: Exclude<Playing, { kind: "slides" }>;
  readonly ask: PlayerAsk | undefined;
}) {
  const store = useDesignSessionStore();
  const pageOf = usePlayedPage();
  const screens = useDesignSession((s) => s.screens);
  const root = useRef<HTMLDivElement | null>(null);
  const full = useSyncExternalStore(subscribeFullScreen, isFullScreen, notFullScreen);
  /** Where the screen stands: the whole player, or the presenter's left side. */
  const stage = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  /**
   * The head's list of pages stands open. The played pages take no press meanwhile: a press on
   * them is beside the list and only closes it. A finger's tap over a page in a frame of its own
   * is otherwise given to that frame by Chrome once two fingers have pinched anywhere, and the
   * list never hears it.
   */
  const [listOpen, setListOpen] = useState(false);
  /** The page at its own size, scrolled, rather than fitted: a desktop page read on a phone. */
  const [actual, setActual] = useState(false);
  const present = playing.kind === "present";
  const presenter = playing.kind === "present" && playing.presenter === true;
  // While it plays, the player is the whole canvas for the keyboard: what stands behind it is
  // inert (Tab never walks the hidden tools), and the keys start on its bar.
  useEffect(() => {
    const element = root.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    const behind = [...parent.children].filter(
      (child): child is HTMLElement =>
        child !== element && child instanceof HTMLElement && !child.inert,
    );
    // Where the keys were, to be given back: closed, the player takes its focused press along.
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    for (const child of behind) child.inert = true;
    // The player itself takes the keys, no press of its head: Tab walks them from the first, and
    // nothing wears a ring or a tooltip the person did not ask for.
    element.focus({ preventScroll: true });
    return () => {
      for (const child of behind) child.inert = false;
      const back =
        before?.isConnected && before !== document.body
          ? before
          : parent.querySelector<HTMLElement>("[role=application]");
      back?.focus({ preventScroll: true });
    };
  }, []);
  // The talk's clock starts as the player opens.
  const now = useSecondsNowMs(presenter);
  const [began] = useState(now);

  const base =
    playing.kind === "play" ? playedScreen(playing.state) : (playing.slides[playing.index] ?? null);
  const step =
    playing.kind === "play"
      ? {
          motion: playing.state.motion,
          back: playing.state.back,
          scroll: playing.state.back ? (playing.state.path.at(-1)?.scroll ?? 0) : 0,
        }
      : { motion: "slide" as PlayMotion, back: false, scroll: 0 };
  const over = playing.kind === "play" ? playing.state.over : [];
  const memory: PlayMemory = playing.kind === "play" ? playing.state.memory : NOTHING_REMEMBERED;
  // A screen opened over the others that closes stays drawn while it leaves.
  const [closing, setClosing] = useState<{
    readonly entry: (typeof over)[number];
    readonly index: number;
  } | null>(null);
  const closed = useCallback(() => setClosing(null), []);
  const opened = useRef(over);
  useEffect(() => {
    const before = opened.current;
    opened.current = over;
    if (over.length < before.length) {
      setClosing({ entry: before[over.length]!, index: over.length });
    }
  }, [over]);

  // The base screens drawn: the one shown, and the next while it is drawn and moved to. A step
  // taken while another moves goes on from the screen shown.
  const next = useRef(0);
  const [layers, setLayers] = useState<ReadonlyArray<Layer>>([]);
  useEffect(() => {
    if (base === null) return;
    setLayers((now) => {
      if (now.at(-1)?.screen === base && now.length === 1) return now;
      const kept = now.filter((layer) => layer.shown).slice(-1);
      return [
        ...kept,
        {
          id: ++next.current,
          screen: base,
          motion: step.motion,
          back: step.back,
          scroll: step.scroll,
          ready: false,
          shown: kept.length === 0,
        },
      ];
    });
    // A new step is told by the screen shown: its motion goes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, playing]);

  // The room is known before a page is drawn in it: a page loads once, laid out for the window it
  // first finds (`WHOLE_PAGE_RUNTIME`).
  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** Once the screen shown has moved to the next, only the next stays drawn. */
  const settle = useCallback(
    (id: number) =>
      setLayers((now) => (now.at(-1)?.id === id ? [{ ...now.at(-1)!, shown: true }] : now)),
    [],
  );
  // The next page has drawn: the one shown moves to it, and says when it has; said nothing, it
  // stands anyway once the motion is long over. Less motion asked for, it stands at once.
  const windows = useRef(new Map<number, Window>());
  const nextLayer = layers.at(-1);
  const moving = nextLayer !== undefined && nextLayer.ready && !nextLayer.shown ? nextLayer : null;
  useEffect(() => {
    if (moving === null) return;
    const shown = layers.findLast((layer) => layer.shown);
    const from = shown === undefined ? undefined : windows.current.get(shown.id);
    const page = pageOf(moving.screen, memory)?.document ?? null;
    if (from === undefined || page === null || prefersReducedMotion()) {
      settle(moving.id);
      return;
    }
    from.postMessage(
      toPlayed({
        kind: "move",
        page,
        motion: moving.motion,
        back: moving.back,
        memory,
        scroll: moving.scroll,
      }),
      "*",
    );
    const bound = setTimeout(() => settle(moving.id), MOVED_WAIT_MS);
    return () => clearTimeout(bound);
    // Asked once for each next page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving?.id]);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setPlaying(null);
  }, []);

  const back = useCallback(() => {
    if (playing.kind === "play") {
      setPlaying({ ...playing, state: playStep(playing.state, { kind: "back", motion: "none" }) });
    } else if (playing.index > 0) setPlaying({ ...playing, index: playing.index - 1 });
  }, [playing]);
  const forward = useCallback(() => {
    if (playing.kind === "present" && playing.index < playing.slides.length - 1) {
      setPlaying({ ...playing, index: playing.index + 1 });
    }
  }, [playing]);

  const onKey = useCallback(
    (key: string) => {
      if (key === "Escape") {
        if (playing.kind === "play" && playing.state.over.length > 0) back();
        else close();
      } else if (playing.kind === "present") {
        if (key === "p" || key === "P") setPlaying({ ...playing, presenter: !playing.presenter });
        else if (key === "ArrowLeft" || key === "PageUp") back();
        else forward();
      }
    },
    [back, close, forward, playing],
  );

  // Why the last press stayed, while the play stands where it stayed.
  const [stayed, setStayed] = useState<{
    readonly state: PlayState;
    readonly words: string;
  } | null>(null);
  // A frame's message: drawn, pressed, or a key it does not keep for itself.
  const frames = useRef(new Map<Window, number>());
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const source = event.source as Window | null;
      const id = source ? frames.current.get(source) : undefined;
      if (id === undefined) return;
      const message = readPlayed(event.data);
      if (message === null) return;
      if (message.kind === "ready") {
        setLayers((now) =>
          now.map((layer) => (layer.id === id ? { ...layer, ready: true } : layer)),
        );
      } else if (message.kind === "moved") {
        // The screen shown has moved: the next stands in its place.
        setLayers((now) =>
          now.at(0)?.id === id && now.length > 1 ? [{ ...now.at(-1)!, shown: true }] : now,
        );
      } else if (message.kind === "key") onKey(message.key);
      else if (playing.kind !== "play") return;
      else if (message.kind === "remember") {
        if (sameMemory(message.memory, playing.state.memory)) return;
        setPlaying({ ...playing, state: { ...playing.state, memory: message.memory } });
      } else if (message.kind === "stay") {
        const state = { ...playing.state, memory: message.memory };
        setPlaying({ ...playing, state });
        // What the browser itself says nothing about, the player says: quietly, in its bar.
        const condition = conditionOf(new Map(Object.entries(message.attributes)));
        if (!message.explained && condition !== null) {
          const fields = designFields(store.getState(), playedScreen(state));
          setStayed({ state, words: stayedWords(fields, condition) });
        }
      } else {
        const press = pressOf(message.tag, new Map(Object.entries(message.attributes)), screens);
        if (press === null) return;
        // A press goes on on the device being played: a phone page's to the next phone page.
        const from = playedScreen(playing.state);
        const onDevice =
          press.kind === "go" || press.kind === "open"
            ? {
                ...press,
                screen: onPlayedDevice(from, press.screen, screens, sessionPages(store.getState())),
              }
            : press;
        // The page pressed on is left as far as it stands scrolled: going back finds it there.
        const here = playing.state;
        const left =
          id >= 0
            ? [...here.path.slice(0, -1), { ...here.path.at(-1)!, scroll: message.scroll }]
            : here.path;
        const next = playStep({ ...here, path: left, memory: message.memory }, onDevice);
        // A screen opened by an element of the screen beneath stands by it where it asks to; one
        // opened on hover stands while the pointer stays on it, or stays till a press beside it.
        const opened = onDevice.kind === "open" && id >= 0 ? next.over.at(-1) : undefined;
        const hover = hoverOver(
          startOf(new Map(Object.entries(message.attributes))),
          press.kind === "open" && press.keep,
        );
        setPlaying({
          ...playing,
          state:
            opened === undefined
              ? next
              : {
                  ...next,
                  over: [
                    ...next.over.slice(0, -1),
                    {
                      ...opened,
                      by: message.box,
                      keep: hover === null ? opened.keep : false,
                      passing: hover === "passes",
                    },
                  ],
                },
        });
      }
    };
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // A menu of the head open over the player keeps its own keys: Escape closes it, not the play.
      const target = event.target;
      if (target instanceof Element && target !== document.body && !root.current?.contains(target))
        return;
      // A key the player does not answer is the page's: a press of it may start by that key.
      if (playing.kind === "play" && event.key !== "Escape") {
        const top = -playing.state.over.length;
        for (const [window_, id] of frames.current)
          if (id === top || (top === 0 && id === layers.findLast((layer) => layer.shown)?.id))
            window_.postMessage(toPlayed({ kind: "key", key: event.key }), "*");
      }
      if (/^(Escape|ArrowLeft|ArrowRight| |PageDown|PageUp|p|P)$/u.test(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        onKey(event.key);
      }
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onWindowKey, true);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onWindowKey, true);
    };
  }, [layers, onKey, playing, screens, store]);
  // What one page remembers, every page open hears: a page beneath shows what one over it chose.
  useEffect(() => {
    for (const window_ of frames.current.keys()) {
      window_.postMessage(toPlayed({ kind: "memory", memory }), "*");
    }
  }, [memory]);

  const tree = useDesignSession((s) => (base === null ? null : s.tree(base)));
  const head = tree?.head;
  const own = head?.width ?? 1440;
  // A slide is shown whole at its own shape; a screen stands as its device shows it.
  const frame =
    playing.kind === "present"
      ? { device: "desktop" as const, height: head?.height ?? (own * 9) / 16 }
      : playedFrame({ width: own, height: head?.height ?? null });
  // In a room as narrow as a phone a phone's page is the screen itself: no body drawn around it,
  // from the head to the foot, at its own size.
  const narrow = narrowRoom(room.width);
  // There a desktop page is played in a window of the room's width, as at a link on a phone: it
  // lays itself out for it where it holds, else shows itself whole (`WHOLE_PAGE_RUNTIME`). Actual
  // size shows it at its own width, scrolled.
  const width =
    narrow && playing.kind === "play" && frame.device === "desktop" && !actual
      ? Math.min(own, room.width - MARGIN_NARROW * 2)
      : own;
  const bare = narrow && frame.device !== "desktop";
  const body = bare ? DEVICE_BODY.desktop : DEVICE_BODY[frame.device];
  const fitHeight = bare ? null : frame.height;
  const marginX = bare ? 0 : narrow ? MARGIN_NARROW : MARGIN;
  const fitted =
    room.width === 0
      ? 1
      : Math.min(
          1,
          (room.width - marginX * 2) / (width + body.edge * 2),
          fitHeight === null ? 1 : (room.height - HEAD_ROOM * 2) / (fitHeight + body.edge * 2),
        );
  const scale = actual ? 1 : fitted;
  const shownHeight =
    fitHeight ?? Math.max(1, (room.height - HEAD_ROOM * 2) / Math.max(scale, 0.01));

  // Where the screen beneath stands in the stage, and at what scale: a sheet or a popover opened
  // over it stands inside it, as in its own window.
  const outerWidth = (width + body.edge * 2) * scale;
  const outerHeight = (shownHeight + body.edge * 2) * scale;
  const screenFrame = {
    x: Math.max(0, (room.width - outerWidth) / 2) + body.edge * scale,
    y: (actual ? HEAD_ROOM : (room.height - outerHeight) / 2) + body.edge * scale,
    width: width * scale,
    height: shownHeight * scale,
    scale,
  };

  const register = (id: number) => (element: HTMLIFrameElement | null) => {
    const window_ = element?.contentWindow;
    if (window_) {
      frames.current.set(window_, id);
      windows.current.set(id, window_);
    } else windows.current.delete(id);
  };

  const layersDrawn =
    room.width === 0
      ? null
      : layers.map((layer) => {
          const page = pageOf(layer.screen, memory, layer.scroll);
          return page === null ? null : (
            <PlayedLayer
              height={shownHeight}
              key={layer.id}
              layer={layer}
              page={page}
              register={register(layer.id)}
              scale={scale}
              width={width}
            />
          );
        });

  return (
    <div
      aria-label={playing.kind === "play" ? "Playing the design" : "Presenting the design"}
      aria-modal
      // Two fingers never zoom the app around a played page: they zoom the page (`playRuntime`).
      className="@container absolute inset-0 z-50 flex animate-arrive touch-pan-x touch-pan-y bg-stage outline-none text-stage-foreground motion-reduce:animate-none [&_svg.lucide]:[stroke-width:1.5]"
      data-canvas-chrome="cover"
      ref={root}
      role="dialog"
      tabIndex={-1}
    >
      <TabRound edge="start" root={root} />
      <div className="relative min-w-0 flex-1" ref={stage}>
        {/* The page scrolls at its actual size under the head, which stays: the way out is
            always in sight. */}
        <div
          className={cn(
            "absolute inset-0",
            actual ? "overflow-auto" : "overflow-hidden",
            listOpen && "[&_iframe]:pointer-events-none",
          )}
        >
          <div
            className={actual ? "relative mx-auto" : "absolute top-1/2 left-1/2"}
            style={{
              width: (width + body.edge * 2) * scale,
              height: (shownHeight + body.edge * 2) * scale,
              ...(actual ? { marginBlock: HEAD_ROOM } : { transform: "translate(-50%, -50%)" }),
            }}
          >
            {bare ? (
              <div className="relative size-full overflow-hidden bg-background">{layersDrawn}</div>
            ) : frame.device === "desktop" ? (
              <PictureFrame className="size-full" render={<div />}>
                {layersDrawn}
              </PictureFrame>
            ) : (
              // A phone's or a tablet's page stands in its device's shape: a quiet body around a
              // screen with the device's corners, both at the page's scale.
              <div
                className="size-full bg-stage-foreground/12 inset-ring inset-ring-stage-foreground/16"
                data-device={frame.device}
                style={{
                  padding: body.edge * scale,
                  borderRadius: (body.corner + body.edge) * scale,
                }}
              >
                <div
                  className="relative size-full overflow-hidden bg-background"
                  style={{ borderRadius: body.corner * scale }}
                >
                  {layersDrawn}
                </div>
              </div>
            )}
          </div>
          {[...over, ...(closing && closing.index === over.length ? [closing.entry] : [])].map(
            (entry, index) => (
              <OverScreen
                by={entry.by}
                frame={screenFrame}
                keep={entry.keep}
                passing={entry.passing}
                key={`${index}:${entry.screen}`}
                leaving={index >= over.length}
                motion={entry.motion}
                onClose={() => back()}
                place={entry.place}
                onGone={closed}
                page={pageOf(entry.screen, memory)?.document ?? null}
                register={(element) => {
                  const window_ = element?.contentWindow;
                  if (window_) frames.current.set(window_, -1 - index);
                }}
                room={room}
                size={store.getState().tree(entry.screen)?.head ?? null}
              />
            ),
          )}
        </div>
        <PlayerHead
          actual={actual}
          back={back}
          close={close}
          // A phone's page that is the screen itself fills the room: no size to say of it.
          fitted={bare ? 1 : fitted}
          forward={forward}
          listOpen={listOpen}
          onListOpen={setListOpen}
          onActual={setActual}
          full={full}
          onFullScreen={() =>
            void (full ? document.exitFullscreen() : root.current?.requestFullscreen?.())
          }
          playing={playing}
          screen={base}
          stayed={playing.kind === "play" && stayed?.state === playing.state ? stayed.words : null}
        />
        {/* Asking keeps the seat it has on the canvas, in the stage's quiet ink: what is seen
            while it plays is said about the screen it is seen on. */}
        {ask && base !== null ? (
          <div className="absolute inset-x-0 bottom-3 flex justify-center">
            <Tip label={present ? "About this slide" : "About this page"}>
              <Button
                onClick={() => ask.about(base, store.getState().screenName(base))}
                size="xs"
                variant="scrim"
              >
                {`Ask ${ask.mate}`}
              </Button>
            </Tip>
          </div>
        ) : null}
      </div>
      {presenter && playing.kind === "present" ? (
        <PresenterSide
          began={began}
          next={playing.slides[playing.index + 1] ?? null}
          slide={base}
        />
      ) : null}
      <TabRound edge="end" root={root} />
    </div>
  );
}

/** What Tab stops at inside the player, a played page's frame among them. */
const TABBABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select, textarea, iframe, [tabindex]:not([tabindex="-1"])';

/**
 * Tab goes round inside the player: past its last press it comes to its first, before its first to
 * its last, and never into the design behind it. A stop at each end that hands the focus on.
 */
function TabRound({
  edge,
  root,
}: {
  readonly edge: "start" | "end";
  readonly root: { readonly current: HTMLDivElement | null };
}) {
  return (
    <span
      aria-hidden
      data-tab-round=""
      onFocus={() => {
        const stops = [...(root.current?.querySelectorAll<HTMLElement>(TABBABLE) ?? [])].filter(
          (each) => each.dataset.tabRound === undefined && each.checkVisibility(),
        );
        (edge === "end" ? stops[0] : stops.at(-1))?.focus();
      }}
      tabIndex={0}
    />
  );
}

const DEVICE_ICON = { desktop: MonitorIcon, tablet: TabletIcon, phone: SmartphoneIcon } as const;
const DEVICE_NAME = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" } as const;

/**
 * The player's head, on the stage itself as a picture viewer's is: at its start the way back to
 * the design and the screen shown, which opens every screen to go to; at its end how it is seen:
 * on which device, at what size, on the whole screen. Light ink on the dark stage, no ground of
 * its own, so the played page is the one lit thing.
 */
function PlayerHead(props: {
  readonly playing: Exclude<Playing, { kind: "slides" }>;
  /** The screen or slide shown. */
  readonly screen: string | null;
  readonly fitted: number;
  readonly actual: boolean;
  readonly onActual: (actual: boolean) => void;
  /** The player fills the screen: its press leaves it again. */
  readonly full: boolean;
  readonly onFullScreen: () => void;
  readonly back: () => void;
  readonly forward: () => void;
  readonly close: () => void;
  /** The list of every page to go to stands open. */
  readonly listOpen: boolean;
  readonly onListOpen: (open: boolean) => void;
  /** Why the last press stayed, where the page itself cannot say it. */
  readonly stayed: string | null;
}) {
  const { playing, screen, fitted, actual } = props;
  const store = useDesignSessionStore();
  const screens = useDesignSession((s) => s.screens);
  const present = playing.kind === "present";
  // Every screen to go to, as the canvas orders them; a phone or tablet page is reached by its
  // device beside, so the list names each page once.
  const pages = sessionPages(store.getState());
  const siblings = screen === null || present ? [] : playedSiblings(screen, screens, pages);
  const listed = present
    ? playing.slides
    : screensInOrder(store.getState()).filter((each) => desktopOf(each, pages) === null);
  // A phone page goes by its page's name: the device beside says which of them this is.
  const shown = present ? screen : (siblings[0]?.screen ?? screen);
  const name = useDesignSession((s) => (shown === null ? "" : s.screenName(shown)));
  const goTo = (to: string) => {
    if (playing.kind === "present") {
      setPlaying({ ...playing, index: Math.max(0, playing.slides.indexOf(to)) });
      return;
    }
    if (screen === null || to === shown) return;
    setPlaying({
      ...playing,
      state: playStep(playing.state, {
        kind: "go",
        screen: onPlayedDevice(screen, to, screens, pages),
        motion: "fade",
      }),
    });
  };
  const before = playing.kind === "play" ? playing.state.path.at(-2)?.screen : undefined;
  const atStart = playing.kind === "play" ? before === undefined : playing.index === 0;
  return (
    <div
      aria-label="Player"
      className="absolute inset-x-0 top-0 flex h-12 items-center gap-1 px-2 pointer-coarse:gap-4"
      role="toolbar"
    >
      <Tip keys="Esc" label="Leave the player" side="bottom">
        <Button aria-label="Back to the design" onClick={props.close} size="xs" variant="scrim">
          <ChevronLeftIcon aria-hidden />
          <span className="@max-lg:hidden">Back to the design</span>
        </Button>
      </Tip>
      {present ? (
        <Tip label="Previous slide" side="bottom">
          <Button
            aria-disabled={atStart || undefined}
            aria-label="Previous slide"
            onClick={atStart ? undefined : props.back}
            size="icon-sm"
            variant="scrim"
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      <Menu onOpenChange={props.onListOpen} open={props.listOpen}>
        <MenuTrigger
          render={
            <Button
              aria-label={`${present ? "Slide" : "Page"}: ${name}. Go to another`}
              // A long name gives way, cut short, to the presses after it.
              className="min-w-0 shrink"
              size="xs"
              variant="scrim"
            />
          }
        >
          {playing.kind === "present" ? (
            <span className="shrink-0 font-normal tabular-nums opacity-62">
              {playing.index + 1} / {playing.slides.length}
            </span>
          ) : null}
          <span className="truncate">{name}</span>
          <ChevronDownIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="start">
          <MenuRadioGroup
            onValueChange={(value) => {
              if (typeof value === "string") goTo(value);
            }}
            value={shown ?? ""}
          >
            {listed.map((each) => (
              <MenuRadioItem closeOnClick key={each} value={each}>
                {store.getState().screenName(each)}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          {playing.kind === "play" && before !== undefined ? (
            <>
              <MenuSeparator />
              <MenuItem onClick={props.back}>
                Back to {store.getState().screenName(before)}
              </MenuItem>
              <MenuItem
                onClick={() =>
                  setPlaying({ kind: "play", state: startPlay(playing.state.path[0]!.screen) })
                }
              >
                Start again
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </Menu>
      {playing.kind === "present" ? (
        <Tip label="Next slide" side="bottom">
          <Button
            aria-disabled={playing.index >= playing.slides.length - 1 || undefined}
            aria-label="Next slide"
            onClick={props.forward}
            size="icon-sm"
            variant="scrim"
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      <span aria-live="polite" className="min-w-0 flex-1 truncate px-2 opacity-62">
        {props.stayed}
      </span>
      {/* The same page as each device it is drawn for shows it. */}
      {playing.kind === "play" && siblings.length > 1 ? (
        <span
          aria-label="Device"
          className="me-2 flex items-center gap-1 pointer-coarse:gap-4"
          role="group"
        >
          {siblings.map((each) => {
            const Icon = DEVICE_ICON[each.device];
            const on = each.screen === screen;
            return (
              <Tip key={each.screen} label={`On a ${each.device}`} side="bottom">
                <Button
                  aria-label={DEVICE_NAME[each.device]}
                  aria-pressed={on}
                  data-pressed={on || undefined}
                  onClick={() => {
                    if (on) return;
                    // The same step of the way, seen on the other device: back leads where it led.
                    const state = playing.state;
                    setPlaying({
                      ...playing,
                      state: {
                        path: [
                          ...state.path.slice(0, -1),
                          { screen: each.screen, motion: state.path.at(-1)!.motion },
                        ],
                        over: [],
                        motion: "fade",
                        back: false,
                        memory: state.memory,
                      },
                    });
                  }}
                  size="icon-sm"
                  variant="scrim"
                >
                  <Icon aria-hidden />
                </Button>
              </Tip>
            );
          })}
        </span>
      ) : null}
      {playing.kind === "present" ? (
        <Tip keys="P" label="Presenter view" side="bottom">
          <Button
            aria-label="Presenter view"
            aria-pressed={playing.presenter === true}
            data-pressed={playing.presenter === true || undefined}
            onClick={() => setPlaying({ ...playing, presenter: playing.presenter !== true })}
            size="icon-sm"
            variant="scrim"
          >
            <PresentationIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      {fitted < 1 ? (
        <Tip label={actual ? "Fit the page" : "Actual size"} side="bottom">
          <Button
            aria-label={actual ? "Fit the page" : "Actual size"}
            aria-pressed={actual}
            onClick={() => props.onActual(!actual)}
            size="xs"
            variant="scrim"
          >
            <span className="min-w-9 text-center font-normal tabular-nums">
              {Math.round((actual ? 1 : fitted) * 100)}%
            </span>
          </Button>
        </Tip>
      ) : null}
      {typeof document !== "undefined" && document.fullscreenEnabled ? (
        <Tip label={props.full ? "Leave full screen" : "Full screen"} side="bottom">
          <Button
            aria-label={props.full ? "Leave full screen" : "Full screen"}
            onClick={props.onFullScreen}
            size="icon-sm"
            variant="scrim"
          >
            {props.full ? <MinimizeIcon aria-hidden /> : <MaximizeIcon aria-hidden />}
          </Button>
        </Tip>
      ) : null}
    </div>
  );
}

/** One base screen: seen once it has drawn and the one before it has moved to it. */
function PlayedLayer(props: {
  readonly layer: Layer;
  readonly page: ComposedScreen;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly register: (element: HTMLIFrameElement | null) => void;
}) {
  const { layer } = props;
  const name = useDesignSession((s) => s.screenName(layer.screen));
  const frame = useRef<HTMLIFrameElement | null>(null);
  // The page loads once; the design saved meanwhile comes into it where it stands, its scroll kept,
  // so whoever plays it sees what everybody else sees.
  const [page] = useState(props.page.document);
  const { live } = props.page;
  // Composed anew each render: what it says decides, sent once each time it says something new.
  const said = `${live.styles}\u0000${JSON.stringify(live.bodyAttributes)}\u0000${live.body}`;
  const sent = useRef(said);
  useEffect(() => {
    if (!layer.ready || sent.current === said) return;
    sent.current = said;
    frame.current?.contentWindow?.postMessage(
      {
        protocol: PLAY_PROTOCOL,
        message: {
          kind: "page",
          body: live.body,
          styles: live.styles,
          bodyAttributes: live.bodyAttributes,
        },
      },
      "*",
    );
  }, [layer.ready, said, live]);
  // Seen, its delays count from now (`starts.ts`).
  const seen = layer.shown && layer.ready;
  useEffect(() => {
    if (seen) frame.current?.contentWindow?.postMessage(toPlayed({ kind: "shown" }), "*");
  }, [seen]);
  return (
    <div
      className="absolute inset-0"
      style={{ visibility: layer.shown && layer.ready ? "visible" : "hidden" }}
    >
      <iframe
        className="block origin-top-left border-0"
        ref={(element) => {
          frame.current = element;
          props.register(element);
        }}
        sandbox="allow-scripts"
        srcDoc={page}
        style={{ width: props.width, height: props.height, transform: `scale(${props.scale})` }}
        title={name}
      />
    </div>
  );
}

/**
 * A screen opened over the others: centred at its own size, the rest dimmed; or inside the screen
 * beneath where its press places it, a sheet at a side, the top or the bottom (dimmed), or by the
 * element that opened it (undimmed, as a popover stands). A press beside it closes it, unless the
 * press that opened it keeps it.
 */
function OverScreen(props: {
  readonly page: string | null;
  readonly motion: PlayMotion;
  readonly place: OverPlace;
  readonly keep: boolean;
  /** Opened on hover: the pointer goes through it to the page beneath. */
  readonly passing: boolean;
  /** Where the element that opened it stands in its page. */
  readonly by: Box | null;
  /** The screen beneath in the stage, and its scale. */
  readonly frame: Box & { readonly scale: number };
  /** It is closing: it leaves the way it came, the ground lightening, then is gone. */
  readonly leaving: boolean;
  readonly onGone: () => void;
  readonly size: { readonly width: number; readonly height: number | null } | null;
  readonly room: { readonly width: number; readonly height: number };
  readonly register: (element: HTMLIFrameElement | null) => void;
  readonly onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement | null>(null);
  const ground = useRef<HTMLDivElement | null>(null);
  const [page] = useState(props.page);
  const width = props.size?.width ?? 480;
  const height = props.size?.height ?? OVER_HEIGHT;
  // One by its press that came from no element of the screen beneath stands in the middle.
  const place = props.place === "by" && props.by === null ? "center" : props.place;
  const { frame } = props;
  const layout = (() => {
    if (place === "center") {
      const scale = Math.min(
        1,
        (props.room.width - MARGIN_NARROW * 2) / width,
        (props.room.height - HEAD_ROOM * 2) / height,
      );
      return { scale, pageWidth: width, pageHeight: height, at: null };
    }
    const scale = frame.scale;
    // A sheet leaves room beside it to press, as the folder's does.
    const most = { width: (frame.width / scale) * 0.9, height: (frame.height / scale) * 0.9 };
    if (place === "left" || place === "right") {
      const pageWidth = Math.min(width, most.width);
      const x = place === "left" ? 0 : frame.width - pageWidth * scale;
      return { scale, pageWidth, pageHeight: frame.height / scale, at: { x, y: 0 } };
    }
    if (place === "top" || place === "bottom") {
      const pageHeight = Math.min(height, most.height);
      const y = place === "top" ? 0 : frame.height - pageHeight * scale;
      return { scale, pageWidth: frame.width / scale, pageHeight, at: { x: 0, y } };
    }
    const pageWidth = Math.min(width, most.width);
    const pageHeight = Math.min(height, most.height);
    const by = props.by!;
    const at = besidePress(
      { x: by.x * scale, y: by.y * scale, width: by.width * scale, height: by.height * scale },
      { width: pageWidth * scale, height: pageHeight * scale },
      frame,
    );
    return { scale, pageWidth, pageHeight, at };
  })();
  const dimmed = place !== "by";
  const motion = props.motion;
  const { leaving, onGone } = props;
  // It comes in by its motion over a ground that darkens with it; none still fades the ground.
  useEffect(() => {
    if (!panel.current || prefersReducedMotion()) return;
    const timing = { duration: MOTION_MS, easing: MOTION_EASE };
    const animations = [
      ...(ground.current ? [ground.current.animate([{ opacity: 0 }, { opacity: 1 }], timing)] : []),
      ...(motion === "none"
        ? []
        : [panel.current.animate([away(motion), { transform: "none", opacity: 1 }], timing)]),
    ];
    return () => {
      for (const animation of animations) animation.cancel();
    };
  }, [motion]);
  // Closing, it leaves the way it came, faster, and the ground lightens with it.
  useEffect(() => {
    if (!leaving) return;
    if (!panel.current || prefersReducedMotion()) {
      onGone();
      return;
    }
    const timing = { duration: MOTION_MS * 0.75, easing: MOTION_EASE, fill: "forwards" as const };
    const out = panel.current.animate(
      [{ transform: "none", opacity: 1 }, motion === "none" ? { opacity: 0 } : away(motion)],
      timing,
    );
    ground.current?.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    void out.finished.then(onGone, onGone);
  }, [leaving, motion, onGone]);
  if (page === null) return null;
  const drawn = (
    <PictureFrame className="size-full" render={<div />}>
      <iframe
        className="block origin-top-left border-0"
        // Seen as it loads: its delays count from then (`starts.ts`).
        onLoad={(event) =>
          event.currentTarget.contentWindow?.postMessage(toPlayed({ kind: "shown" }), "*")
        }
        ref={props.register}
        sandbox="allow-scripts"
        srcDoc={page}
        style={{
          width: layout.pageWidth,
          height: layout.pageHeight,
          transform: `scale(${layout.scale})`,
        }}
        title="Opened over"
      />
    </PictureFrame>
  );
  // The page beneath, under its ground: a press on it closes this one, unless it is kept;
  // Escape is the keys' way out.
  const beside = (
    <div
      aria-hidden
      className={cn("absolute inset-0", dimmed && "dialog-backdrop-plain")}
      onClick={props.keep ? undefined : props.onClose}
      ref={dimmed ? ground : undefined}
    />
  );
  const size = {
    width: layout.pageWidth * layout.scale,
    height: layout.pageHeight * layout.scale,
  };
  return layout.at === null ? (
    <div
      className={cn(
        "absolute inset-0 grid place-items-center",
        props.passing && "pointer-events-none",
      )}
    >
      {beside}
      <div className="relative" ref={panel} style={size}>
        {drawn}
      </div>
    </div>
  ) : (
    // Inside the screen beneath, which clips a sheet sliding in from its edge.
    <div
      className={cn("absolute overflow-hidden", props.passing && "pointer-events-none")}
      style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
    >
      {beside}
      <div
        className="absolute"
        ref={panel}
        style={{ ...size, left: layout.at.x, top: layout.at.y }}
      >
        {drawn}
      </div>
    </div>
  );
}

/** The presenter's side: the time since the talk began, the next slide, and this one's notes. */
function PresenterSide(props: {
  readonly slide: string | null;
  readonly next: string | null;
  readonly began: number;
}) {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const now = useSecondsNowMs(true);
  const seconds = Math.max(0, Math.floor((now - props.began) / 1000));
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const notes = props.slide === null ? "" : screenNotes(files.get(props.slide)?.text ?? "");
  const design = useMemo(() => pageFilesOf(files), [files]);
  const nextText = props.next === null ? undefined : files.get(props.next)?.text;
  return (
    <aside
      aria-label="Presenter"
      className="flex w-96 shrink-0 flex-col gap-4 overflow-auto border-border border-s bg-background p-5"
    >
      <Text variant="title">{clock}</Text>
      <div className="flex flex-col gap-1.5">
        <Text variant="meta">Next</Text>
        {nextText === undefined ? (
          <Text variant="remark">The last slide.</Text>
        ) : (
          <div className="aspect-video overflow-hidden rounded-control">
            <ScreenPicture
              assetUrl={store.getState().assetUrl}
              className="size-full"
              design={design}
              library={composeLibraryOf(store.getState().library)}
              text={nextText}
              title={store.getState().screenName(props.next!)}
            />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Text variant="meta">Notes</Text>
        <Text variant="description">{notes === "" ? "No notes for this slide." : notes}</Text>
      </div>
    </aside>
  );
}

/** Whether the page fills the screen, told as it changes. */
const subscribeFullScreen = (changed: () => void) => {
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
};
const isFullScreen = () => document.fullscreenElement !== null;
const notFullScreen = () => false;
