import { useEffect, useRef, useState } from "react";

import { watchIntersections, type RestingIntersections } from "../lib/restingIntersections";

/** How far outside the view a box counts as near: about a card's height, read before it shows. */
const NEAR = "256px";

const told = new Map<Element, (near: boolean) => void>();
let observer: RestingIntersections | undefined;

/**
 * Whether a box is in or near the view now, both ways (`useNearViewport` says it once): what it
 * reads is held only while it may be seen. A box out of the layout (an ancestor `display: none`:
 * a panel stepped aside) or kept out of sight with its layout (an `inert` ancestor: a list kept
 * behind what comes) is not seen, wherever its geometry stands.
 */
export function useInNearView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    observer ??= watchIntersections(
      (entries) => {
        for (const entry of entries) {
          told.get(entry.target)?.(
            entry.isIntersecting && entry.target.closest("[inert]") === null,
          );
        }
      },
      { rootMargin: NEAR },
    );
    if (observer === undefined) return;
    told.set(element, setNear);
    observer.observe(element);
    return () => {
      told.delete(element);
      observer?.unobserve(element);
      if (told.size === 0) {
        observer?.disconnect();
        observer = undefined;
      }
    };
  }, []);
  return { ref, near };
}
