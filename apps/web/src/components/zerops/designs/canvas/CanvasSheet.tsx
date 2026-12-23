/**
 * On a canvas too narrow for a column beside the screens (a phone, a tablet's strip, a zoomed
 * window), the inspector and the layers stand one at a time in a sheet at the canvas's foot. It is
 * folded to one line, what is selected and its most used values, until a press or a finger pulls it
 * up; up it takes half the canvas's height at most, and the selection glides to stand above it
 * (`insetBottom`). It is the canvas's chrome: the canvas's hands never take a press on it.
 *
 * It stands clear of the phone's own edge (the folded line above the home bar) and of the keys:
 * while they are up the folded line rides on them, and the sheet pulled up shows in half of what
 * the keys leave, with the field in hand in sight.
 */
import { formatColor, parseColor } from "~/components/ui/color.logic";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronUpIcon, XIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ColorSwatch } from "~/components/ui/color-picker";
import { Text } from "~/components/ui/text";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { useDesignSession } from "../designSession";

/** The folded sheet's one line: a finger's press tall, with room around its presses. */
export const SHEET_LINE = 56;
/** A finger moving less than this is a press, not a pull. */
const SLOP_PX = 4;
/** Pixels per ms: a flick this fast goes all the way, however short. */
const FLICK = 0.4;
/** The card's foot stands this far under the canvas's edge, so its lower corners never show. */
const UNDER = 12;
/** How far the sheet stands over the canvas's foot, on the canvas's stage: what rides on it reads it. */
export const SHEET_RISE = "--sheet-rise";
/** How long that takes to follow: the sheet's own glide, and no time under a finger. */
export const SHEET_GLIDE = "--sheet-glide";
/** Pulled up over the keys it keeps at least its line and two fields. */
const OVER_KEYS_AT_LEAST = SHEET_LINE + 112;
/** What carries words: its type size and ink say it, not its box. */
const WORDS: ReadonlySet<string> = new Set(["heading", "text", "link"]);

export function CanvasSheet({
  label,
  line,
  up,
  onUp,
  onClose,
  closeLabel,
  layers = false,
  children,
}: {
  /** What the sheet holds, for a reader. */
  readonly label: string;
  /** The folded line's words: the selection's name and values, or the column's page. */
  readonly line: ReactNode;
  readonly up: boolean;
  readonly onUp: (up: boolean) => void;
  readonly onClose: () => void;
  readonly closeLabel: string;
  /** It holds the layers' column: their find and drags look for it as for the floating one. */
  readonly layers?: boolean;
  readonly children: ReactNode;
}) {
  const height = useDesignSession((s) => Math.max(SHEET_LINE, Math.round(s.viewport.height / 2)));
  const canvasHeight = useDesignSession((s) => s.viewport.height);
  const setInsetBottom = useDesignSession((s) => s.setInsetBottom);
  const sheet = useRef<HTMLDivElement>(null);
  const { keys, edge } = useFootTaken(sheet);
  // Over the keys the sheet shows in half of what they leave; what is left of it lies behind them.
  const shown =
    keys === 0
      ? height + edge
      : Math.min(height, Math.max(OVER_KEYS_AT_LEAST, Math.round((canvasHeight - keys) / 2)));
  const behindKeys = keys === 0 ? 0 : height - shown;
  // The folded line stands on the phone's edge, or on the keys where they cover it.
  const lineFoot = Math.max(edge, keys);
  // How far down from its full height it rests: pulled up, and folded.
  const upAt = keys === 0 ? 0 : behindKeys + edge - keys;
  const folded = height - SHEET_LINE - (lineFoot - edge);
  const restAt = up ? upAt : folded;
  // Where the sheet comes to stand, never where a finger holds it: the view moves once.
  useEffect(
    () => setInsetBottom(up ? shown + keys : SHEET_LINE + lineFoot),
    [up, shown, keys, lineFoot, setInsetBottom],
  );
  useEffect(() => () => setInsetBottom(0), [setInsetBottom]);
  // The keys came up over the field in hand: it is brought into what still shows.
  useEffect(() => {
    const field = document.activeElement;
    if (keys > 0 && field instanceof HTMLElement && sheet.current?.contains(field)) {
      field.scrollIntoView({ block: "nearest" });
    }
  }, [keys]);
  const drag = useRef<{
    readonly startY: number;
    readonly startAt: number;
    readonly from: number;
    offset: number;
    moved: boolean;
  } | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const place = (offset: number, glide: boolean) => {
    const element = sheet.current;
    if (!element) return;
    element.style.transition = glide ? "" : "none";
    element.style.translate = `0 ${String(offset)}px`;
    // Folded, only the line shows: what it holds is not seen in the room the phone's edge takes.
    if (content.current) content.current.style.opacity = offset >= folded ? "0" : "1";
    // What rides on the sheet (the canvas's tools) goes with it, under the finger too.
    const stage = element.offsetParent;
    if (stage instanceof HTMLElement) {
      stage.style.setProperty(SHEET_RISE, `${String(height + edge - offset)}px`);
      stage.style.setProperty(SHEET_GLIDE, glide ? "200ms" : "0ms");
    }
  };
  useLayoutEffect(() => {
    const stage = sheet.current?.offsetParent;
    if (!(stage instanceof HTMLElement)) return;
    stage.style.setProperty(SHEET_RISE, `${String(height + edge - restAt)}px`);
    return () => {
      stage.style.removeProperty(SHEET_RISE);
      stage.style.removeProperty(SHEET_GLIDE);
    };
  }, [height, edge, restAt]);
  const settle = (next: boolean) => {
    place(next ? upAt : folded, true);
    if (next !== up) onUp(next);
  };
  return (
    <div
      aria-label={label}
      className="absolute inset-x-2 flex scroll-pb-[env(safe-area-inset-bottom)] flex-col transition-transform duration-200 ease-out-strong motion-reduce:transition-none"
      data-canvas-chrome
      data-layers={layers || undefined}
      ref={sheet}
      role="region"
      style={{
        bottom: -UNDER,
        height: height + edge + UNDER,
        translate: `0 ${String(restAt)}px`,
      }}
    >
      <Card className="min-h-0 flex-1" variant="float">
        <div
          className="relative flex h-14 shrink-0 cursor-grab touch-none items-center gap-2 ps-3 pe-1.5 active:cursor-grabbing"
          onPointerCancel={() => {
            drag.current = null;
            settle(up);
          }}
          onPointerDown={(event) => {
            // Its own presses (fold, close) take their press themselves.
            if (event.button !== 0 || (event.target as Element).closest("button")) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              startY: event.clientY,
              startAt: event.timeStamp,
              from: restAt,
              offset: restAt,
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            const held = drag.current;
            if (held === null) return;
            const dy = event.clientY - held.startY;
            if (Math.abs(dy) > SLOP_PX) held.moved = true;
            if (!held.moved) return;
            held.offset = Math.min(folded, Math.max(upAt, held.from + dy));
            if (!prefersReducedMotion()) place(held.offset, false);
          }}
          onPointerUp={(event) => {
            const held = drag.current;
            drag.current = null;
            if (held === null) return;
            if (!held.moved) {
              settle(!up);
              return;
            }
            const travel = held.offset - held.from;
            const speed = travel / Math.max(1, event.timeStamp - held.startAt);
            settle(
              Math.abs(speed) > FLICK && Math.abs(travel) > SLOP_PX * 4
                ? speed < 0
                : held.offset < (upAt + folded) / 2,
            );
          }}
        >
          <span
            aria-hidden
            className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-foreground/18"
          />
          <span className="flex min-w-0 flex-1 items-center gap-3">{line}</span>
          {/* Two 32 px presses a finger apart: each one's target ends where the other's begins. */}
          <span className="flex shrink-0 items-center gap-0 pointer-coarse:gap-3">
            <Button
              aria-expanded={up}
              aria-label={up ? `Fold ${label.toLowerCase()}` : `Open ${label.toLowerCase()}`}
              onClick={() => settle(!up)}
              size="icon-md"
              variant="ghost"
            >
              <ChevronUpIcon
                aria-hidden
                className={`transition-transform duration-200 motion-reduce:transition-none ${up ? "rotate-180" : ""}`}
              />
            </Button>
            <Button aria-label={closeLabel} onClick={onClose} size="icon-md" variant="ghost">
              <XIcon aria-hidden />
            </Button>
          </span>
        </div>
        {/* Folded, what lies under the canvas's edge takes no keys and no reader. */}
        <div
          className="flex min-h-0 flex-1 flex-col border-t border-rule transition-opacity duration-150 motion-reduce:transition-none"
          inert={!up}
          ref={content}
          // What lies under the canvas's edge, the phone's own edge or the keys holds nothing.
          style={{ marginBottom: UNDER + edge + behindKeys, opacity: up ? 1 : 0 }}
        >
          {children}
        </div>
      </Card>
    </div>
  );
}

/**
 * What the foot of the canvas loses to the phone: `edge`, its own edge (the home bar), and `keys`,
 * how far the keys on the glass stand over the canvas's foot (0 where the page itself shrinks for
 * them). Both are read where they change: the window's size and the visual viewport's.
 */
function useFootTaken(sheet: { readonly current: HTMLElement | null }): {
  readonly keys: number;
  readonly edge: number;
} {
  const [taken, setTaken] = useState({ keys: 0, edge: 0 });
  useEffect(() => {
    const read = () => {
      const own = sheet.current;
      const stage = own?.offsetParent;
      if (!own || !stage) return;
      const view = window.visualViewport;
      const seenTo = view ? view.offsetTop + view.height : window.innerHeight;
      const keys = Math.max(0, Math.round(stage.getBoundingClientRect().bottom - seenTo));
      // The edge as the page's own safe area says it (the sheet carries it as a scroll padding,
      // which lays nothing out), where the canvas reaches the window's foot.
      const reaches = stage.getBoundingClientRect().bottom >= window.innerHeight - 1;
      const edge = reaches
        ? Math.round(Number.parseFloat(getComputedStyle(own).scrollPaddingBottom) || 0)
        : 0;
      setTaken((before) =>
        before.keys === keys && before.edge === edge ? before : { keys, edge },
      );
    };
    read();
    const view = window.visualViewport;
    view?.addEventListener("resize", read);
    view?.addEventListener("scroll", read);
    window.addEventListener("resize", read);
    return () => {
      view?.removeEventListener("resize", read);
      view?.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [sheet]);
  return taken;
}

/**
 * What is selected, its most used values after its name: a text's size and colour, anything
 * else's size and fill, as the inspector writes them. Its colour is a press: the sheet comes up
 * (`onUp`) and that colour's picker opens.
 */
export function SheetValues({ onUp }: { readonly onUp: () => void }) {
  // One string, so the selector answers the same value while nothing it says has changed.
  const said = useDesignSession((s): string | null => {
    const selection = s.selection;
    const look = s.looks[0];
    if (look === undefined || selection.kind === "none") return null;
    if (selection.kind === "nodes" && selection.nodes.length > 1) return null;
    const node =
      selection.kind === "nodes" ? s.tree(selection.screen)?.nodes.get(look.node) : undefined;
    const text = node !== undefined && WORDS.has(node.layer.kind);
    const size = text
      ? `${String(Math.round(Number.parseFloat(look.style["font-size"] ?? "") || 0))} px`
      : `${String(Math.round(look.box.width))} × ${String(Math.round(look.box.height))}`;
    const colour = parseColor(look.style[text ? "color" : "background-color"] ?? "");
    const hex = colour === null || colour.a === 0 ? "" : formatColor(colour, "hex");
    return `${size}\u0000${hex}\u0000${text ? "Text colour" : "Fill colour"}`;
  });
  const own = useRef<HTMLSpanElement>(null);
  if (said === null) return null;
  const [size, colour, field] = said.split("\u0000") as [string, string, string];
  const text = field === "Text colour";
  // The inspector's own field or press for a value, once the sheet stands open and takes presses:
  // a size is written at once, a colour's picker opens.
  const open = (query: string) => {
    onUp();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const target = own.current
          ?.closest('[role="application"]')
          ?.querySelector<HTMLElement>(`[aria-label="Inspector"] ${query}`);
        if (!target) return;
        target.scrollIntoView({ block: "center" });
        if (target instanceof HTMLInputElement) {
          target.focus({ preventScroll: true });
          target.select();
        } else target.click();
      }),
    );
  };
  return (
    <span className="me-2 flex shrink-0 items-center gap-3" ref={own}>
      <Button
        aria-label={`${text ? "Size" : "Width and height"} ${size}`}
        onClick={() => open(`input[aria-label="${text ? "Size" : "Width"}"]`)}
        size="xs"
        variant="ghost"
      >
        <Text variant="meta">{size}</Text>
      </Button>
      {colour === "" ? null : (
        <Button
          aria-label={`${field} ${colour.slice(1, 7)}`}
          onClick={() => open(`button[aria-label="${field}, pick a colour"]`)}
          size="xs"
          variant="ghost"
        >
          <ColorSwatch value={colour} />
          {/* On a phone the colour alone: the room is the name's. */}
          <span className="contents @max-md:hidden">
            <Text variant="meta">{colour.slice(1, 7).toUpperCase()}</Text>
          </span>
        </Button>
      )}
    </span>
  );
}
