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
import { useLayoutEffect, useMemo, useState } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { cn } from "~/lib/utils";

import { designTailwindUrl } from "./designTailwind";

/** How long a loaded page is given to draw its styles before it takes the one before's place. */
const STYLES_SETTLE_MS = 120;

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
}

export function ScreenPicture(props: ScreenPictureProps) {
  const { text, design, assetUrl, library } = props;
  // Drawn only once near the view: a list of designs or styles pays for the pictures it shows, and
  // composes none of the others (a long page takes a tenth of a second to compose).
  const { ref: box, near } = useNearViewport<HTMLDivElement>();
  const page = useMemo(() => {
    if (!near) return null;
    const head = readScreen(text).head;
    const document = composeScreen({
      text,
      design,
      library: library ?? null,
      assetUrl,
      tailwindUrl: designTailwindUrl(),
      marked: false,
    }).document;
    return { document, width: head.width, height: head.height };
  }, [assetUrl, design, library, near, text]);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  // A screen that changes (an agent writing it) loads its new page behind the one standing, which
  // gives way only once the new one has drawn: the picture fills in, never blinks.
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
      setFrames((all) => all.filter((frame) => frame.key >= key));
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
            <iframe
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-0 origin-top-left border-0 bg-transparent transition-opacity duration-200 ease-out motion-reduce:transition-none",
                frame.key <= drawnKey ? "opacity-100" : "opacity-0",
              )}
              key={frame.key}
              onLoad={() => {
                drawn(frame.key);
                props.onDrawn?.();
              }}
              sandbox="allow-scripts"
              srcDoc={frame.document}
              style={{
                left,
                width: page.width,
                height: narrow ? frameHeight : Math.ceil(room.height / scale),
                transform: `scale(${String(scale)})`,
              }}
              tabIndex={-1}
              title={props.title}
            />
          ))}
    </div>
  );
}
