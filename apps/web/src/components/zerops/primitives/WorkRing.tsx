/**
 * The one sign that work is being done: a thin ring turning around whoever does it, a step out from
 * the face. A Mate's face in the menu (its own work or its crews'), a crewmate's in the top bar, the
 * crews card and a task's card all wear this one, and nothing else turns around a face. Every ring
 * on the page turns in one step, so a menu full of them reads as one calm movement. It fades in as
 * work starts and out as it ends, its place kept, so nothing moves beside it. Transform and opacity
 * only; at rest it does not turn at all, and under reduced motion it stands still, open at one end.
 */
import { useLayoutEffect, useRef } from "react";

import { cn } from "~/lib/utils";
import { prefersReducedMotion } from "~/lib/reducedMotion";

/** One turn: slow enough to stand in the corner of the eye. */
const TURN_MS = 2400;

export function WorkRing({
  on,
  quiet = false,
}: {
  /** Whoever it is around works now. */
  readonly on: boolean;
  /** Around a colleague's grey face: the ring in the menu's grey. */
  readonly quiet?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null || !on || prefersReducedMotion()) return;
    const turn = node.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], {
      duration: TURN_MS,
      iterations: Number.POSITIVE_INFINITY,
    });
    // From the page's own start, whenever this one began: every ring stands at the same angle.
    turn.startTime = 0;
    return () => turn.cancel();
  }, [on]);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -inset-1 transition-opacity duration-200 ease-out-strong motion-reduce:transition-none",
        on ? "opacity-100" : "opacity-0",
      )}
      data-work-ring={on ? "on" : "off"}
    >
      <svg
        className={cn("size-full", quiet ? "text-status-off" : "text-status-busy")}
        fill="none"
        ref={ref}
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.5"
        viewBox="0 0 100 100"
      >
        <circle cx="50" cy="50" opacity="0.2" r="48" vectorEffect="non-scaling-stroke" />
        {/* A third of the way round, from the top. */}
        <path d="M50 2A48 48 0 0 1 91.6 74" vectorEffect="non-scaling-stroke" />
      </svg>
    </span>
  );
}
