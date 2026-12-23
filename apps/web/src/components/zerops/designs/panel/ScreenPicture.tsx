/**
 * A screen drawn small: the page `composeScreen` makes of its file, in a sandboxed frame scaled to
 * the room it is given. The same page the canvas and the agent's picture draw, so the picture is the
 * screen. A wide screen fills the width from its top; a narrow one (a phone) stands whole.
 */
import { composeScreen } from "@t3tools/shared/design/compose";
import { readScreen } from "@t3tools/shared/design/tree";
import { useLayoutEffect, useMemo, useState } from "react";

import { useNearViewport } from "~/hooks/useNearViewport";

import { cn } from "~/lib/utils";

import { designTailwindUrl } from "./designTailwind";

/** Below this width a screen is a phone's or a tablet's, and stands whole. */
const NARROW_SCREEN = 900;

export interface ScreenPictureProps {
  readonly text: string;
  readonly theme: string | null;
  readonly parts: ReadonlyMap<string, string>;
  readonly assetUrl: (file: string) => string | null;
  /** Its name, for a screen reader. */
  readonly title: string;
  readonly className?: string;
}

export function ScreenPicture(props: ScreenPictureProps) {
  const { text, theme, parts, assetUrl } = props;
  const page = useMemo(() => {
    const head = readScreen(text).head;
    const document = composeScreen({
      text,
      theme,
      parts,
      assetUrl,
      tailwindUrl: designTailwindUrl(),
      marked: false,
    }).document;
    return { document, width: head.width, height: head.height };
  }, [assetUrl, parts, text, theme]);
  // Drawn only once near the view: a list of designs or styles pays for the pictures it shows.
  const { ref: box, near } = useNearViewport<HTMLDivElement>();
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const [drawn, setDrawn] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [box]);

  const narrow = page.width < NARROW_SCREEN;
  const frameHeight = page.height ?? Math.round(page.width * (narrow ? 2.16 : 0.625));
  const scale =
    room === null
      ? 0
      : narrow
        ? Math.min(room.width / page.width, room.height / frameHeight)
        : room.width / page.width;
  const left = room === null ? 0 : (room.width - page.width * scale) / 2;

  return (
    <div
      aria-label={props.title}
      className={cn("relative overflow-hidden", props.className)}
      ref={box}
      role="img"
    >
      {room === null || !near ? null : (
        <iframe
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-0 origin-top-left border-0 bg-transparent transition-opacity duration-200 ease-out motion-reduce:transition-none",
            drawn ? "opacity-100" : "opacity-0",
          )}
          onLoad={() => setDrawn(true)}
          sandbox="allow-scripts"
          srcDoc={page.document}
          style={{
            left,
            width: page.width,
            height: narrow ? frameHeight : Math.ceil(room.height / scale),
            transform: `scale(${String(scale)})`,
          }}
          tabIndex={-1}
          title={props.title}
        />
      )}
    </div>
  );
}
