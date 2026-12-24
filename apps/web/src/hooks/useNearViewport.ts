import { useEffect, useRef, useState } from "react";

import { watchIntersections, type RestingIntersections } from "../lib/restingIntersections";

const waiting = new Map<Element, () => void>();
let observer: RestingIntersections | undefined;

/** Defer image processing and blob reads until their reserved box is near the viewport. */
export function useNearViewport<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const element = ref.current;
    if (near || element === null) return;
    observer ??= watchIntersections(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) waiting.get(entry.target)?.();
        }
      },
      { rootMargin: "128px" },
    );
    waiting.set(element, () => setNear(true));
    // A list kept out of sight keeps its layout (`KeptTimelines`), so geometry alone is not being
    // seen: it waits until its list shows again.
    const hiddenTimeline = element.closest("[data-kept-timeline]");
    const shows =
      hiddenTimeline === null
        ? undefined
        : new MutationObserver(() => {
            if (hiddenTimeline.hasAttribute("data-kept-timeline")) return;
            observer?.observe(element);
            shows?.disconnect();
          });
    if (hiddenTimeline === null) observer?.observe(element);
    else
      shows?.observe(hiddenTimeline, { attributes: true, attributeFilter: ["data-kept-timeline"] });
    return () => {
      shows?.disconnect();
      waiting.delete(element);
      observer?.unobserve(element);
      if (waiting.size === 0) {
        observer?.disconnect();
        observer = undefined;
      }
    };
  }, [near]);
  return { ref, near };
}
