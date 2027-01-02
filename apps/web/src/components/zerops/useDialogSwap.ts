/**
 * A dialog that turns from one pane into another as one move. Its room eases from the height it
 * stood at to the new pane's, which stands at its own height under that edge from the first frame.
 * The Mate's face and the pane's presses travel from where they were to where they are; the rest of
 * the old pane fades out first, and the rest of the new one in behind it. Reduced motion swaps at
 * once.
 *
 * The caller draws its panes inside a room (`roomProps`), each with `paneProps`. A pane marks its face
 * (`data-mate-hero`), its presses (`data-swap-foot`), what fades in (`data-swap-in`, `late` for
 * what stands in the face's way) and the press the focus lands on (`data-swap-focus`).
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

const GLIDE = { duration: 260, easing: "cubic-bezier(0.65, 0, 0.35, 1)" } as const;
const GOES = { duration: 150, easing: "ease-out", fill: "forwards" } as const;
const COMES = {
  duration: 200,
  delay: 100,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
  fill: "backwards",
} as const;

/** A double press by its time and its place: a touch screen counts no taps for us. */
const SECOND_PRESS_MS = 600;
const SAME_PLACE_PX = { mouse: 16, touch: 40 } as const;
interface Spot {
  readonly x: number;
  readonly y: number;
  readonly by: keyof typeof SAME_PLACE_PX;
}

const PANE = {
  shown: "flex min-h-0 flex-auto flex-col",
  // Over the one that comes, at the height it stood at, until it has faded.
  leaving: "absolute inset-x-0 top-0 flex min-h-0 flex-col",
  away: "hidden",
} as const;

export function useDialogSwap(pane: string) {
  // A dialog's room comes with its popup, after the hook's own first effects.
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  // The room's height as last drawn: where the next swap starts from, a swap under way included.
  const height = useRef<number | null>(null);
  const [shown, setShown] = useState(pane);
  const [leaving, setLeaving] = useState<string | null>(null);
  if (pane !== shown) {
    setShown(pane);
    setLeaving(prefersReducedMotion() ? null : shown);
  }

  useEffect(() => {
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      height.current = element.getBoundingClientRect().height;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  useLayoutEffect(() => {
    if (leaving === null) return;
    const from = height.current;
    const goes = element?.querySelector<HTMLElement>("[data-swap-pane=leaving]");
    const comes = element?.querySelector<HTMLElement>("[data-swap-pane=shown]");
    if (from === null || !element || !goes || !comes) {
      setLeaving(null);
      return;
    }
    goes.style.height = `${String(from)}px`;
    // The new pane stands at its own height from the first frame; the room's edge glides over it.
    const to = element.getBoundingClientRect().height;
    comes.style.height = `${String(to)}px`;
    comes.style.flex = "none";
    comes.dataset.swapMoving = "";
    element.style.overflow = "hidden";
    const moves = [
      element.animate([{ height: `${String(from)}px` }, { height: `${String(to)}px` }], GLIDE),
      goes.animate([{ opacity: 1 }, { opacity: 0 }], GOES),
    ];
    for (const part of comes.querySelectorAll<HTMLElement>("[data-swap-in]"))
      moves.push(
        part.animate(
          [{ opacity: 0 }, { opacity: 1 }],
          part.dataset.swapIn === "late" ? { ...COMES, delay: 160 } : COMES,
        ),
      );
    // What stands in both panes travels from the one's place to the other's, the old one gone.
    const gone: Array<HTMLElement> = [];
    const travels = (mark: string, scales: boolean) => {
      const was = goes.querySelector<HTMLElement>(mark);
      const is = comes.querySelector<HTMLElement>(mark);
      if (was !== null) {
        was.style.visibility = "hidden";
        gone.push(was);
      }
      if (is === null) return;
      // The presses go from button to button, whatever room each foot keeps over its own.
      const at = (part: HTMLElement) =>
        (part.querySelector("button[type=submit]") ?? part).getBoundingClientRect();
      const start = was === null ? undefined : at(was);
      const end = at(is);
      const room = element.getBoundingClientRect();
      if (start === undefined || start.bottom <= room.top || start.top >= room.top + from) {
        moves.push(is.animate([{ opacity: 0 }, { opacity: 1 }], COMES));
        return;
      }
      const transform = scales
        ? `translate(${String(start.x + start.width / 2 - end.x - end.width / 2)}px, ${String(start.y + start.height / 2 - end.y - end.height / 2)}px) scale(${String(start.width / end.width)})`
        : `translateY(${String(start.y - end.y)}px)`;
      moves.push(is.animate([{ transform }, { transform: "none" }], GLIDE));
    };
    travels("[data-mate-hero]", true);
    travels("[data-swap-foot]", false);
    Promise.all(moves.map(({ finished }) => finished)).then(
      () => setLeaving(null),
      // Cancelled: another swap took over, or the dialog closed.
      () => undefined,
    );
    return () => {
      for (const move of moves) move.cancel();
      element.style.overflow = "";
      goes.style.height = "";
      comes.style.height = "";
      comes.style.flex = "";
      delete comes.dataset.swapMoving;
      for (const part of gone) part.style.visibility = "";
    };
  }, [element, leaving]);

  // What had the focus went with its pane. It lands on a press that adds nothing, so a repeated
  // Enter never does.
  const landed = useRef(shown);
  useLayoutEffect(() => {
    if (landed.current === shown) return;
    landed.current = shown;
    // A frame later: a control of several presses (the count) has numbered them by then, and its
    // arrows step on from the one in focus.
    const frame = requestAnimationFrame(() => {
      element
        ?.querySelector<HTMLElement>("[data-swap-pane=shown] [data-swap-focus]")
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [element, shown]);

  // The second press of a double one means what stood there before, never what took its place: an
  // Add under the same finger would start a billed Mate. So for as long as a slow double press
  // lasts, a press where the one that turned the dialog was is not taken; any other is, at once.
  const pressed = useRef<Spot | null>(null);
  const guarded = useRef<Spot | null>(null);
  const turned = useRef(shown);
  useLayoutEffect(() => {
    if (turned.current === shown) return;
    turned.current = shown;
    guarded.current = pressed.current;
    const timer = setTimeout(() => {
      guarded.current = null;
    }, SECOND_PRESS_MS);
    return () => {
      clearTimeout(timer);
      guarded.current = null;
    };
  }, [shown]);

  const paneProps = (name: string) => {
    const stands = name === shown ? "shown" : name === leaving ? "leaving" : "away";
    return {
      className: PANE[stands],
      "data-swap-pane": stands,
      inert: stands !== "shown",
    };
  };
  /** Out of sight: neither on show nor still on its way out. */
  const isAway = (name: string) => name !== shown && name !== leaving;
  const roomProps = {
    ref: setElement,
    onPointerDownCapture: (event: PointerEvent) => {
      const by = event.pointerType === "touch" ? "touch" : "mouse";
      pressed.current = { x: event.clientX, y: event.clientY, by };
    },
    // Turned by a key, no spot is guarded: where the focus lands covers a repeated one.
    onKeyDownCapture: () => {
      pressed.current = null;
    },
    onClickCapture: (event: MouseEvent) => {
      const spot = guarded.current;
      if (spot === null || event.detail === 0) return;
      const away = Math.hypot(event.clientX - spot.x, event.clientY - spot.y);
      if (away > SAME_PLACE_PX[spot.by]) return;
      event.preventDefault();
      event.stopPropagation();
    },
  };
  return { roomProps, paneProps, isAway };
}
