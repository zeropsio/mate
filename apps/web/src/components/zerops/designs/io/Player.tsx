/**
 * The design played over the canvas: its screens are the real pages, so they scroll, hover, press
 * and take words; a press that leads to another screen goes there, with the motion its link names
 * (`play.ts`), and a screen opened over another stands over it with the page dimmed beneath. A
 * deck (Present) steps through the slides with the arrows. Escape closes what stands over, then
 * leaves; the corner bar goes back, starts again, fills the screen and closes.
 */
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MaximizeIcon,
  PresentationIcon,
  RotateCcwIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";

import { composeScreen } from "@t3tools/shared/design/compose";
import {
  playedScreen,
  playStep,
  pressOf,
  startPlay,
  type PlayMotion,
} from "@t3tools/shared/design/io/play";
import { screenNotes } from "@t3tools/shared/design/io/slides";

import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";

import { useSecondsNowMs } from "~/zerops/useNowMs";

import { Tip } from "../canvas/Tip";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { composeLibraryOf, pageFilesOf } from "../panel/designFiles";
import { ScreenPicture } from "../panel/ScreenPicture";
import { designTailwindUrl } from "../panel/designTailwind";
import { PLAY_RUNTIME, readPlayed } from "./playRuntime";
import { setPlaying, usePlaying, type Playing } from "./playing";
import { SlideSorter } from "./SlideSorter";

/** How long a screen takes to come in. */
const MOTION_MS = 260;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
/** Room around a played screen. */
const MARGIN = 32;
/** A screen opened over another names its height; one that does not stands this tall. */
const OVER_HEIGHT = 480;

export const Player = memo(function Player() {
  const playing = usePlaying();
  if (playing === null) return null;
  return playing.kind === "slides" ? <SlideSorter /> : <PlayerView playing={playing} />;
});

/** A screen's page as the player loads it. */
function usePlayedPage() {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const theme = useDesignSession((s) => s.screenTheme);
  return useCallback(
    (screen: string) => {
      const text = files.get(screen)?.text;
      if (text === undefined) return null;
      return composeScreen({
        text,
        design: pageFilesOf(files),
        // Play shows the design as it will be: its shaders move.
        moving: true,
        library: composeLibraryOf(store.getState().library),
        assetUrl: store.getState().assetUrl,
        tailwindUrl: designTailwindUrl(),
        marked: false,
        showTheme: theme,
        script: PLAY_RUNTIME,
      }).document;
    },
    [files, store, theme],
  );
}

interface Layer {
  readonly id: number;
  readonly screen: string;
  /** How it came in, and whether by going back (then the one above it leaves instead). */
  readonly motion: PlayMotion;
  readonly back: boolean;
  readonly ready: boolean;
}

/** Where an entering screen starts, or a leaving one ends, for its motion. */
const away = (motion: PlayMotion): Keyframe => {
  switch (motion) {
    case "slide":
      return { transform: "translateX(100%)" };
    case "up":
      return { transform: "translateY(100%)" };
    case "fade":
      return { opacity: 0 };
    case "none":
      return {};
  }
};

function PlayerView({ playing }: { readonly playing: Exclude<Playing, { kind: "slides" }> }) {
  const store = useDesignSessionStore();
  const pageOf = usePlayedPage();
  const screens = useDesignSession((s) => s.screens);
  const root = useRef<HTMLDivElement | null>(null);
  /** Where the screen stands: the whole player, or the presenter's left side. */
  const stage = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  /** The page at its own size, scrolled, rather than fitted: a desktop page read on a phone. */
  const [actual, setActual] = useState(false);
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
    element
      .querySelector<HTMLElement>("button:not([aria-disabled])")
      ?.focus({ preventScroll: true });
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
      ? { motion: playing.state.motion, back: playing.state.back }
      : { motion: "slide" as PlayMotion, back: false };
  const over = playing.kind === "play" ? playing.state.over : [];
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

  // The base screens drawn: the one shown, and the one it replaces while it comes in.
  const next = useRef(0);
  const [layers, setLayers] = useState<ReadonlyArray<Layer>>([]);
  useEffect(() => {
    if (base === null) return;
    setLayers((now) => {
      if (now.at(-1)?.screen === base && now.length === 1) return now;
      const kept = now.filter((layer) => layer.ready).slice(-1);
      return [
        ...kept,
        { id: ++next.current, screen: base, motion: step.motion, back: step.back, ready: false },
      ];
    });
    // A new step is told by the screen shown: its motion goes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, playing]);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setRoom({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** Once a step has come in, only its screen stays drawn. */
  const settle = useCallback(() => setLayers((now) => (now.length > 1 ? now.slice(-1) : now)), []);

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
      } else if (message.kind === "key") onKey(message.key);
      else if (playing.kind === "play") {
        const press = pressOf(message.tag, new Map(Object.entries(message.attributes)), screens);
        if (press !== null) setPlaying({ ...playing, state: playStep(playing.state, press) });
      }
    };
    const onWindowKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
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
  }, [onKey, playing, screens]);

  const tree = useDesignSession((s) => (base === null ? null : s.tree(base)));
  const head = tree?.head;
  const width = head?.width ?? 1440;
  // A screen that names its height (a phone's, a slide's) is shown whole at it; one without
  // fills the room and scrolls.
  const fitHeight = head?.height ?? (playing.kind === "present" ? (width * 9) / 16 : null);
  const fitted =
    room.width === 0
      ? 1
      : Math.min(
          1,
          (room.width - MARGIN * 2) / width,
          fitHeight === null ? 1 : (room.height - MARGIN * 2) / fitHeight,
        );
  const scale = actual ? 1 : fitted;
  const shownHeight = fitHeight ?? Math.max(1, (room.height - MARGIN * 2) / Math.max(scale, 0.01));

  const register = (id: number) => (element: HTMLIFrameElement | null) => {
    const window_ = element?.contentWindow;
    if (window_) frames.current.set(window_, id);
  };

  const name = head?.title || base || "";
  const atStart =
    playing.kind === "play"
      ? playing.state.path.length <= 1 && playing.state.over.length === 0
      : playing.index === 0;

  const bar = (
    <Toolbar aria-label="Player" size="stage">
      <Tip label={playing.kind === "play" ? "Back" : "Previous slide"} side="bottom">
        <Button
          aria-disabled={atStart || undefined}
          aria-label={playing.kind === "play" ? "Back" : "Previous slide"}
          onClick={atStart ? undefined : back}
          size="icon-sm"
          variant="ghost"
        >
          <ChevronLeftIcon aria-hidden />
        </Button>
      </Tip>
      {playing.kind === "present" ? (
        <Tip label="Next slide" side="bottom">
          <Button
            aria-disabled={playing.index >= playing.slides.length - 1 || undefined}
            aria-label="Next slide"
            onClick={forward}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      {/* The name gives way, cut at its end: the bar's presses, Close last, stay on the screen. */}
      <span className="min-w-0 px-2">
        <Text truncate variant="meta">
          {playing.kind === "present"
            ? `${playing.index + 1} / ${playing.slides.length} · ${name}`
            : name}
        </Text>
      </span>
      {playing.kind === "play" ? (
        <Tip label="Start again" side="bottom">
          <Button
            aria-label="Start again"
            onClick={() =>
              setPlaying({ kind: "play", state: startPlay(playing.state.path[0]!.screen) })
            }
            size="icon-sm"
            variant="ghost"
          >
            <RotateCcwIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      {playing.kind === "present" ? (
        <Tip keys="P" label="Presenter view" side="bottom">
          <Button
            aria-label="Presenter view"
            aria-pressed={presenter}
            data-pressed={presenter || undefined}
            onClick={() => setPlaying({ ...playing, presenter: !presenter })}
            size="icon-sm"
            variant="ghost"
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
            data-pressed={actual || undefined}
            onClick={() => setActual((now) => !now)}
            size="icon-sm"
            variant="ghost"
          >
            {actual ? <ZoomOutIcon aria-hidden /> : <ZoomInIcon aria-hidden />}
          </Button>
        </Tip>
      ) : null}
      {typeof document !== "undefined" && document.fullscreenEnabled ? (
        <Tip label="Full screen" side="bottom">
          <Button
            aria-label="Full screen"
            onClick={() => void root.current?.requestFullscreen?.()}
            size="icon-sm"
            variant="ghost"
          >
            <MaximizeIcon aria-hidden />
          </Button>
        </Tip>
      ) : null}
      <Tip keys="Esc" label="Close" side="bottom">
        <Button aria-label="Close" onClick={close} size="icon-sm" variant="ghost">
          <XIcon aria-hidden />
        </Button>
      </Tip>
    </Toolbar>
  );

  return (
    <div
      aria-label={playing.kind === "play" ? "Playing the design" : "Presenting the design"}
      aria-modal
      className="absolute inset-0 z-50 flex flex-col bg-muted"
      data-canvas-chrome
      ref={root}
      role="dialog"
    >
      <div className="flex shrink-0 p-3">{bar}</div>
      <div className="flex min-h-0 flex-1">
        <div
          className={cn("relative min-w-0 flex-1", actual ? "overflow-auto" : "overflow-hidden")}
          ref={stage}
        >
          <div
            className={actual ? "relative mx-auto" : "absolute top-1/2 left-1/2"}
            style={{
              width: width * scale,
              height: shownHeight * scale,
              ...(actual ? {} : { transform: "translate(-50%, -50%)" }),
            }}
          >
            <PictureFrame className="size-full" render={<div />}>
              {layers.map((layer, index) => {
                const page = pageOf(layer.screen);
                return page === null ? null : (
                  <PlayedLayer
                    height={shownHeight}
                    key={layer.id}
                    layer={layer}
                    leaving={index < layers.length - 1}
                    onDone={settle}
                    page={page}
                    register={register(layer.id)}
                    scale={scale}
                    top={layers.at(-1)?.id === layer.id}
                    width={width}
                    incoming={layers.at(-1)!}
                  />
                );
              })}
            </PictureFrame>
          </div>
          {[...over, ...(closing && closing.index === over.length ? [closing.entry] : [])].map(
            (entry, index) => (
              <OverScreen
                key={`${index}:${entry.screen}`}
                leaving={index >= over.length}
                motion={entry.motion}
                onClose={() => back()}
                onGone={closed}
                page={pageOf(entry.screen)}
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
        {presenter && playing.kind === "present" ? (
          <PresenterSide
            began={began}
            next={playing.slides[playing.index + 1] ?? null}
            slide={base}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * One base screen. The newest comes in once it has drawn, by its motion; going back, the one it
 * replaces leaves the same way instead, and the newest stands beneath it.
 */
function PlayedLayer(props: {
  readonly layer: Layer;
  readonly incoming: Layer;
  readonly page: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly top: boolean;
  readonly leaving: boolean;
  readonly register: (element: HTMLIFrameElement | null) => void;
  readonly onDone: () => void;
}) {
  const { layer, incoming, top, leaving, onDone } = props;
  const name = useDesignSession((s) => s.screenName(layer.screen));
  const element = useRef<HTMLDivElement | null>(null);
  // The page loads once: later changes of the design play on the next step.
  const [page] = useState(props.page);
  useEffect(() => {
    if (!top || !layer.ready || !element.current) return;
    const quiet = layer.motion === "none" || prefersReducedMotion();
    if (quiet || layer.back) {
      if (quiet) onDone();
      return;
    }
    const animation = element.current.animate(
      [away(layer.motion), { transform: "none", opacity: 1 }],
      {
        duration: MOTION_MS,
        easing: EASE,
      },
    );
    void animation.finished.then(onDone, onDone);
    return () => animation.cancel();
  }, [layer, top, onDone]);
  // Going back: the screen above leaves once the one beneath has drawn.
  useEffect(() => {
    if (!leaving || !incoming.back || !incoming.ready || !element.current) return;
    if (incoming.motion === "none" || prefersReducedMotion()) return;
    const animation = element.current.animate(
      [{ transform: "none", opacity: 1 }, away(incoming.motion)],
      {
        duration: MOTION_MS,
        easing: EASE,
        fill: "forwards",
      },
    );
    void animation.finished.then(onDone, onDone);
    return () => animation.cancel();
  }, [incoming, leaving, onDone]);
  return (
    <div
      className="absolute inset-0"
      ref={element}
      style={{
        visibility: layer.ready || leaving ? "visible" : "hidden",
        zIndex: incoming.back ? (leaving ? 1 : 0) : top ? 1 : 0,
      }}
    >
      <iframe
        className="block origin-top-left border-0"
        ref={props.register}
        sandbox="allow-scripts"
        srcDoc={page}
        style={{ width: props.width, height: props.height, transform: `scale(${props.scale})` }}
        title={name}
      />
    </div>
  );
}

/** A screen opened over the others: centred at its own size, the rest dimmed; a press beside it closes it. */
function OverScreen(props: {
  readonly page: string | null;
  readonly motion: PlayMotion;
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
  const scale = Math.min(
    1,
    (props.room.width - MARGIN * 2) / width,
    (props.room.height - MARGIN * 2) / height,
  );
  const motion = props.motion;
  const { leaving, onGone } = props;
  // It comes in by its motion over a ground that darkens with it; none still fades the ground.
  useEffect(() => {
    if (!panel.current || !ground.current || prefersReducedMotion()) return;
    const timing = { duration: MOTION_MS, easing: EASE };
    const animations = [
      ground.current.animate([{ opacity: 0 }, { opacity: 1 }], timing),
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
    if (!panel.current || !ground.current || prefersReducedMotion()) {
      onGone();
      return;
    }
    const timing = { duration: MOTION_MS * 0.75, easing: EASE, fill: "forwards" as const };
    const out = panel.current.animate(
      [{ transform: "none", opacity: 1 }, motion === "none" ? { opacity: 0 } : away(motion)],
      timing,
    );
    ground.current.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    void out.finished.then(onGone, onGone);
  }, [leaving, motion, onGone]);
  if (page === null) return null;
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div aria-hidden className="dialog-backdrop-plain absolute inset-0" ref={ground} />
      <Button
        aria-label="Close"
        className="absolute inset-0"
        onClick={props.onClose}
        variant="scrim"
      />
      <div
        className="relative"
        ref={panel}
        style={{ width: width * scale, height: height * scale }}
      >
        <PictureFrame className="size-full" render={<div />}>
          <iframe
            className="block origin-top-left border-0"
            ref={props.register}
            sandbox="allow-scripts"
            srcDoc={page}
            style={{ width, height, transform: `scale(${scale})` }}
            title="Opened over"
          />
        </PictureFrame>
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
