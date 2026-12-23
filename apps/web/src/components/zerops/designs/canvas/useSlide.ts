/**
 * A column that slides in from the canvas's edge and out to it again, and everything that makes
 * room for it (the corner beside it, the tools at the foot), on one curve and one time: 220 ms in,
 * 160 ms out, on the strong ease-out. It moves by transform alone; a second press on the way turns
 * it round from where it is, since both ways are one transition. With reduced motion it stands or
 * is gone at once.
 */
import { MOTION } from "@t3tools/shared/brand";
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

const SLIDE_IN_MS = 220;
const SLIDE_OUT_MS = 160;

/** How what stands beside a column follows it: the same time and curve, for the properties named. */
export const slideWith = (shown: boolean, properties: ReadonlyArray<string>): CSSProperties =>
  prefersReducedMotion()
    ? {}
    : {
        transition: properties
          .map(
            (property) =>
              `${property} ${String(shown ? SLIDE_IN_MS : SLIDE_OUT_MS)}ms ${MOTION.easing.out}`,
          )
          .join(", "),
      };

/**
 * `mounted`: the column is in the page, also while it leaves. `style` holds it at its edge or in
 * its place; `ref` and `onTransitionEnd` go on its element.
 */
export function useSlide(
  shown: boolean,
  edge: "left" | "right",
): {
  readonly mounted: boolean;
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly style: CSSProperties;
  readonly onTransitionEnd: (event: {
    readonly target: unknown;
    readonly currentTarget: unknown;
  }) => void;
} {
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(shown);
  const [inPlace, setInPlace] = useState(shown);
  const still = prefersReducedMotion();
  if (shown && !mounted) setMounted(true);
  if (!shown && still && mounted) setMounted(false);
  useLayoutEffect(() => {
    if (!shown) {
      setInPlace(false);
      return;
    }
    // It stands at its edge for one layout before it moves, so the way in is a transition.
    ref.current?.getBoundingClientRect();
    setInPlace(true);
  }, [shown, mounted]);
  const away = edge === "left" ? "-100%" : "100%";
  return {
    mounted: still ? shown : mounted,
    ref,
    style: still
      ? {}
      : {
          transform: `translateX(${inPlace ? "0" : away})`,
          ...slideWith(shown, ["transform"]),
        },
    onTransitionEnd: (event) => {
      if (event.target === event.currentTarget && !shown) setMounted(false);
    },
  };
}
