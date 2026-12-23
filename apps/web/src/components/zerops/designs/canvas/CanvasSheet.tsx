/**
 * On a canvas too narrow for a column beside the screens (a phone, a tablet's strip, a zoomed
 * window), the inspector and the layers stand one at a time in a sheet at the canvas's foot. It is
 * folded to one line, what is selected and its most used values, until a press or a finger pulls it
 * up; up it takes half the canvas's height at most, and the selection glides to stand above it
 * (`insetBottom`). It is the canvas's chrome: the canvas's hands never take a press on it.
 */
import { formatColor, parseColor } from "~/components/ui/color.logic";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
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
  const setInsetBottom = useDesignSession((s) => s.setInsetBottom);
  // Where the sheet comes to stand, never where a finger holds it: the view moves once.
  useEffect(() => setInsetBottom(up ? height : SHEET_LINE), [up, height, setInsetBottom]);
  useEffect(() => () => setInsetBottom(0), [setInsetBottom]);
  const folded = height - SHEET_LINE;
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    readonly startY: number;
    readonly startAt: number;
    readonly from: number;
    offset: number;
    moved: boolean;
  } | null>(null);
  const place = (offset: number, glide: boolean) => {
    const element = sheet.current;
    if (!element) return;
    element.style.transition = glide ? "" : "none";
    element.style.translate = `0 ${String(offset)}px`;
  };
  const settle = (next: boolean) => {
    place(next ? 0 : folded, true);
    if (next !== up) onUp(next);
  };
  return (
    <div
      aria-label={label}
      className="absolute inset-x-2 flex flex-col transition-transform duration-200 ease-out-strong motion-reduce:transition-none"
      data-canvas-chrome
      data-layers={layers || undefined}
      ref={sheet}
      role="region"
      style={{
        bottom: -UNDER,
        height: height + UNDER,
        translate: `0 ${String(up ? 0 : folded)}px`,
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
              from: up ? 0 : folded,
              offset: up ? 0 : folded,
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            const held = drag.current;
            if (held === null) return;
            const dy = event.clientY - held.startY;
            if (Math.abs(dy) > SLOP_PX) held.moved = true;
            if (!held.moved) return;
            held.offset = Math.min(folded, Math.max(0, held.from + dy));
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
                : held.offset < folded / 2,
            );
          }}
        >
          <span
            aria-hidden
            className="absolute top-1.5 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-foreground/18"
          />
          <span className="flex min-w-0 flex-1 items-center gap-3">{line}</span>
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
        </div>
        {/* Folded, what lies under the canvas's edge takes no keys and no reader. */}
        <div className="flex min-h-0 flex-1 flex-col border-t border-rule" inert={!up}>
          {children}
        </div>
      </Card>
    </div>
  );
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
  // The inspector's own press for that colour, once the sheet stands open and takes presses.
  const openColour = () => {
    onUp();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const press = own.current
          ?.closest('[role="application"]')
          ?.querySelector<HTMLElement>(`button[aria-label="${field}, pick a colour"]`);
        press?.scrollIntoView({ block: "center" });
        press?.click();
      }),
    );
  };
  return (
    <span className="flex shrink-0 items-center gap-3" ref={own}>
      <Text variant="meta">{size}</Text>
      {colour === "" ? null : (
        <Button
          aria-label={`${field} ${colour.slice(1, 7)}`}
          onClick={openColour}
          size="xs"
          variant="ghost"
        >
          <ColorSwatch value={colour} />
          <Text variant="meta">{colour.slice(1, 7).toUpperCase()}</Text>
        </Button>
      )}
    </span>
  );
}
