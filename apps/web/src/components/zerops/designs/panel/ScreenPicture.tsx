/**
 * A screen drawn small: the page `composeScreen` makes of its file, in a sandboxed frame scaled to
 * the room it is given. The same page the canvas and the agent's picture draw, so the picture is the
 * screen. A wide screen fills the width from its top; a narrow one (a phone) stands whole.
 */
import {
  composeScreen,
  type ComposeLibrary,
  type DesignPageFiles,
} from "@t3tools/shared/design/compose";
import { readScreen } from "@t3tools/shared/design/tree";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { cn } from "~/lib/utils";

import { useDesignTailwind } from "./designTailwind";
import { hasKept, keepFrame, takeKept } from "./keptFrames";

/**
 * Run in the page (`fadesFoot`): once it is laid out and wherever its frame is resized, a page
 * taller than its frame gets a fade over its foot into its own ground, read from its body. Only
 * the page knows how long it is and what it stands on; the picture cannot read into its frame.
 */
const FOOT_FADE = `<script>(()=>{const fade=()=>{const root=document.documentElement,body=document.body;if(!body)return;let foot=document.getElementById("picture-foot");if(root.scrollHeight<=innerHeight+8){if(foot)foot.remove();return}if(!foot){foot=document.createElement("div");foot.id="picture-foot";foot.style.cssText="position:fixed;left:0;right:0;bottom:0;height:9%;pointer-events:none;z-index:2147483647";body.append(foot)}let ground=getComputedStyle(body).backgroundColor;if(!ground||ground==="rgba(0, 0, 0, 0)"||ground==="transparent")ground=getComputedStyle(root).backgroundColor;if(!ground||ground==="rgba(0, 0, 0, 0)"||ground==="transparent")ground="#fff";foot.style.background="linear-gradient(to bottom, transparent, "+ground+")"};addEventListener("load",fade);addEventListener("resize",fade);setTimeout(fade,250);setTimeout(fade,1200)})()</script>`;

/** How long a loaded page is given to draw its styles before it takes the one before's place. */
const STYLES_SETTLE_MS = 120;
/** How long it then fades in (`duration-200` on its frame), over the one before. */
const FADE_IN_MS = 200;

/** Below this width a screen is a phone's or a tablet's, and stands whole. */
const NARROW_SCREEN = 900;

export interface ScreenPictureProps {
  readonly text: string;
  /** Its design's theme, components and code: `pageFilesOf` / `stylePageFiles`. */
  readonly design: DesignPageFiles;
  /** Its design's library, whose components draw what its own parts lack. */
  readonly library?: ComposeLibrary | null | undefined;
  readonly assetUrl: (file: string) => string | null;
  /** Its name, for a screen reader. */
  readonly title: string;
  readonly className?: string;
  /** Stands on the room's width from its top, however narrow its page: the room cuts its foot. */
  readonly fromTop?: boolean;
  /** Once its page has loaded and it shows. */
  readonly onDrawn?: () => void;
  /**
   * Drawn at once, not when it nears the view: for a picture that stands where the reader looks
   * (a conversation's row is mounted only near the view), so a frame kept from the picture before
   * it is taken over in its first paint.
   */
  readonly eager?: boolean;
  /**
   * Where the page goes on under the picture's foot, its foot fades into the page's own ground: a
   * cut that says more follows. A page that ends in the picture is left as it is.
   */
  readonly fadesFoot?: boolean;
}

export function ScreenPicture(props: ScreenPictureProps) {
  const { text, design, assetUrl, library } = props;
  const fadesFoot = props.fadesFoot === true;
  // Drawn only once near the view: a list of designs or styles pays for the pictures it shows, and
  // composes none of the others (a long page takes a tenth of a second to compose).
  const { ref: box, near: nearView } = useNearViewport<HTMLDivElement>();
  const near = nearView || props.eager === true;
  const tailwind = useDesignTailwind();
  const page = useMemo(() => {
    if (!near || tailwind === null) return null;
    const head = readScreen(text).head;
    const document = composeScreen({
      text,
      design,
      library: library ?? null,
      assetUrl,
      tailwind,
      marked: false,
    }).document;
    return {
      document: fadesFoot ? `${document}${FOOT_FADE}` : document,
      width: head.width,
      height: head.height,
    };
  }, [assetUrl, design, fadesFoot, library, near, tailwind, text]);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  // A screen that changes (an agent writing it) loads its new page over the one standing, unseen
  // until it has drawn, and the one standing goes only once the new one has faded in over it: the
  // room never shows between them.
  const [frames, setFrames] = useState<ReadonlyArray<{ key: number; document: string }>>([]);
  const [drawnKey, setDrawnKey] = useState(-1);
  const latest = frames.at(-1);
  if (page !== null && latest?.document !== page.document) {
    setFrames([
      ...frames.filter((frame) => frame.key <= drawnKey),
      { key: (latest?.key ?? -1) + 1, document: page.document },
    ]);
  }
  const drawn = (key: number) => {
    // Tailwind's browser build writes the page's styles just after it loads.
    setTimeout(() => {
      setDrawnKey((before) => Math.max(before, key));
      setTimeout(() => {
        setFrames((all) => all.filter((frame) => frame.key >= key));
      }, FADE_IN_MS);
    }, STYLES_SETTLE_MS);
  };
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box]);

  const width = page?.width ?? 0;
  const narrow = width < NARROW_SCREEN && props.fromTop !== true;
  const frameHeight = page?.height ?? Math.round(width * (narrow ? 2.16 : 0.625));
  const scale =
    room === null || page === null
      ? 0
      : narrow
        ? Math.min(room.width / width, room.height / frameHeight)
        : room.width / width;
  const left = room === null ? 0 : (room.width - width * scale) / 2;

  return (
    <div
      aria-label={props.title}
      className={cn("relative overflow-hidden", props.className)}
      ref={box}
      role="img"
    >
      {room === null || page === null
        ? null
        : frames.map((frame) => (
            <PageFrame
              className={cn(
                "pointer-events-none absolute top-0 origin-top-left transition-opacity duration-200 ease-out motion-reduce:transition-none",
                frame.key <= drawnKey || hasKept(frame.document) ? "opacity-100" : "opacity-0",
              )}
              height={narrow ? frameHeight : Math.ceil(room.height / scale)}
              key={frame.key}
              onDrawn={(taken) => {
                if (taken) {
                  // Taken over as it stood: it shows from its first paint, nothing to wait for.
                  setDrawnKey((before) => Math.max(before, frame.key));
                  setFrames((all) => all.filter((each) => each.key >= frame.key));
                } else drawn(frame.key);
                props.onDrawn?.();
              }}
              page={frame.document}
              style={{ left, transform: `scale(${String(scale)})` }}
              title={props.title}
              width={page.width}
            />
          ))}
    </div>
  );
}

/**
 * One page in its frame, at the page's own size under the picture's scale. The frame is made here,
 * or taken over from a picture of the same page that just went (`keptFrames`), and kept for the
 * next one when this picture goes.
 */
function PageFrame(props: {
  /** The page whole, as `composeScreen` made it. */
  readonly page: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly className: string;
  readonly style: CSSProperties;
  /** Its page has loaded, or (`taken`) its frame was taken over already drawn. */
  readonly onDrawn: (taken: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const told = useRef(props.onDrawn);
  useLayoutEffect(() => {
    told.current = props.onDrawn;
  });
  const { page, title } = props;
  useLayoutEffect(() => {
    const element = host.current;
    if (element === null) return;
    let own = takeKept(page, element);
    if (own === null) {
      own = document.createElement("iframe");
      own.setAttribute("sandbox", "allow-scripts");
      own.setAttribute("aria-hidden", "true");
      own.tabIndex = -1;
      own.title = title;
      own.style.cssText = "display:block;border:0;background:transparent";
      own.addEventListener("load", () => told.current(false), { once: true });
      own.srcdoc = page;
      element.append(own);
    } else told.current(true);
    frame.current = own;
    const made = own;
    return () => {
      frame.current = null;
      keepFrame(page, made);
    };
  }, [page, title]);
  // Its size is the frame's own, so a frame at rest keeps it and its page is not laid out anew.
  useLayoutEffect(() => {
    const own = frame.current;
    if (own === null) return;
    own.style.width = `${String(props.width)}px`;
    own.style.height = `${String(props.height)}px`;
  }, [page, props.height, props.width]);
  return <div className={props.className} ref={host} style={props.style} />;
}
