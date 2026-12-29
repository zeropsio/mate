"use client";

import { type ReactNode, use, useEffect, useLayoutEffect, useRef, useState } from "react";

import { flushSync } from "react-dom";

import { TimelineRowKeyCtx } from "./chat/keptOpens";

const HEIGHT_TRANSITION_FALLBACK_MS = 250;

/** Nothing stands in the box: no words, and no element but empty ones (a place filled from elsewhere). */
const holdsNothing = (box: HTMLElement) =>
  box.textContent === "" && [...box.children].every((child) => child.childElementCount === 0);

/**
 * A box whose height eases to its content's. In a conversation's row it eases nothing of its own:
 * the list counts a height a CSS transition moves a frame late, so the card's foot sank under the
 * composer and came back as it eased (an unfolded Done, 103 px, 2026-12-24); there the card around
 * it steps its height with the list (`useRowHeightSteps`), and this stands at its content's height.
 */
export function AnimatedHeight({ children }: { readonly children: ReactNode }) {
  return use(TimelineRowKeyCtx) === null ? (
    <EasedHeight>{children}</EasedHeight>
  ) : (
    <div data-slot="animated-height">{children}</div>
  );
}

function EasedHeight({ children }: { readonly children: ReactNode }) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [heightState, setHeightState] = useState<{
    readonly height: number | null;
    readonly isClipping: boolean;
  }>({ height: null, isClipping: false });

  useEffect(() => {
    if (!heightState.isClipping) return;
    const timeoutId = window.setTimeout(() => {
      setHeightState((currentState) =>
        currentState.isClipping ? { ...currentState, isClipping: false } : currentState,
      );
    }, HEIGHT_TRANSITION_FALLBACK_MS);
    return () => window.clearTimeout(timeoutId);
  }, [heightState.height, heightState.isClipping]);

  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    let firstFrameId: number | null = null;
    let secondFrameId: number | null = null;

    const updateHeight = (settled = false) => {
      const nextHeight = element.offsetHeight;
      setHeightState((currentState) => {
        if (currentState.height === nextHeight) return currentState;
        // Nothing in it as it is drawn: what it holds first is simply there. Still holding nothing
        // once it is, it stands empty, and what comes later grows from there; one only hidden holds
        // what it has, and shows it whole.
        if (currentState.height === null && nextHeight === 0 && !(settled && holdsNothing(element)))
          return currentState;
        return {
          height: nextHeight,
          isClipping: currentState.height !== null,
        };
      });
    };
    const cancelPendingFrames = () => {
      if (firstFrameId !== null) {
        window.cancelAnimationFrame(firstFrameId);
        firstFrameId = null;
      }
      if (secondFrameId !== null) {
        window.cancelAnimationFrame(secondFrameId);
        secondFrameId = null;
      }
    };
    const updateHeightAfterPaint = () => {
      cancelPendingFrames();
      updateHeight();
      firstFrameId = window.requestAnimationFrame(() => {
        firstFrameId = null;
        updateHeight();
        secondFrameId = window.requestAnimationFrame(() => {
          secondFrameId = null;
          updateHeight(true);
        });
      });
    };

    updateHeightAfterPaint();
    // Heard before the page is painted, and drawn before it too: what came never shows past the box.
    const resizeObserver = new ResizeObserver(() => flushSync(updateHeightAfterPaint));
    resizeObserver.observe(element);
    return () => {
      resizeObserver.disconnect();
      cancelPendingFrames();
    };
  }, []);

  return (
    <div
      data-slot="animated-height"
      className="transition-[height] duration-200 ease-out-strong motion-reduce:transition-none"
      style={
        heightState.height === null
          ? undefined
          : { height: heightState.height, overflow: heightState.isClipping ? "hidden" : "visible" }
      }
      onTransitionEnd={(event) => {
        if (event.target !== event.currentTarget || event.propertyName !== "height") return;
        setHeightState((currentState) =>
          currentState.isClipping ? { ...currentState, isClipping: false } : currentState,
        );
      }}
    >
      {/* Its own box, margins in: a press's touch area reaching past it is no height. */}
      <div className="flow-root" ref={contentRef}>
        {children}
      </div>
    </div>
  );
}
