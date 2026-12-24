/**
 * A card that opens from under its bar and goes back to it, and on a narrow canvas the tools that
 * make room for it, on one curve and one time: 180 ms in, 120 ms out, on the strong ease-out. It
 * moves by transform and opacity alone (standing, it ends higher as the tools need its foot); a second press on the way turns it round from where it is,
 * since both ways are one transition. With reduced motion it stands or is gone at once.
 */
import { MOTION } from "@t3tools/shared/brand";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";

const SLIDE_IN_MS = 180;
const SLIDE_OUT_MS = 120;

/** How what stands beside a card follows it: the same time and curve, for the properties named. */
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
 * `mounted`: the card is in the page, also while it leaves. `style` holds it on its way or in its
 * place; `ref` goes on its element.
 */
export function useSlide(
  shown: boolean,
  corner: "left" | "right",
): {
  readonly mounted: boolean;
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly style: CSSProperties;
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
    // It stands where it starts for one layout before it moves, so the way in is a transition.
    ref.current?.getBoundingClientRect();
    setInPlace(true);
  }, [shown, mounted]);
  // Gone once nothing on it moves any more: a card closed before it began to open has no way out
  // to wait for, and one whose way was cut short ends all the same.
  useEffect(() => {
    if (shown || inPlace || !mounted) return;
    let turned = false;
    const ways = ref.current?.getAnimations().map((way) => way.finished) ?? [];
    void Promise.allSettled(ways).then(() => {
      if (!turned) setMounted(false);
    });
    return () => {
      turned = true;
    };
  }, [shown, inPlace, mounted]);
  return {
    mounted: still ? shown : mounted,
    ref,
    style: still
      ? {}
      : {
          transformOrigin: `top ${corner}`,
          transform: inPlace ? "none" : "translateY(-6px) scale(0.98)",
          opacity: inPlace ? 1 : 0,
          ...slideWith(shown, ["transform", "opacity", "max-height"]),
        },
  };
}
