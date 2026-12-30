/**
 * Which screens' shaders move: only on a page that may move (`pagesMoving`), and as a browser keeps
 * only so many WebGL contexts at once, at most `LIVE_SCREENS` pages, the ones largest on screen;
 * every other page shows its still. Each
 * page is also told how many device pixels a CSS pixel takes as shown, so a far-out view draws few,
 * and a page out of view draws its still small. The page under the pointer is told where it is.
 * None moves while the canvas rests (`REST_MS`).
 */
import type { ToPaint } from "@t3tools/shared/design/shaders/runtime";
import { useEffect } from "react";

import { screenBox, type DesignSessionStore } from "../designSession";
import { pagesMovePreference } from "../designPreferences";
import { pagesMoving } from "../stage/pageMoves";

/** The most pages whose shaders move at once. */
const LIVE_SCREENS = 12;
/** Device pixels per CSS pixel a page out of view draws its still at. */
const OUT_OF_VIEW_SCALE = 1 / 8;
/**
 * How long shaders keep moving once nobody works on the canvas and nothing changes: a canvas at rest
 * costs nothing (one moving hero kept half a core busy for as long as the design stood open).
 */
const REST_MS = 8000;

export function usePaintBudget(store: DesignSessionStore) {
  useEffect(() => {
    const sent = new WeakMap<HTMLIFrameElement, string>();
    // Whether a screen names a shader, kept per text: a pan asks it of every screen each frame.
    const shaded = new WeakMap<object, boolean>();
    const namesShader = (text: { readonly text: string }) => {
      let known = shaded.get(text);
      if (known === undefined) {
        known = text.text.includes("data-shader");
        shaded.set(text, known);
      }
      return known;
    };
    // At rest every page shows the frame it stood at; the next input or change moves them again.
    let resting = false;
    let restTimer: ReturnType<typeof setTimeout> | null = null;
    const rest = () => {
      resting = true;
      queue();
    };
    const stir = () => {
      if (restTimer !== null) clearTimeout(restTimer);
      restTimer = setTimeout(rest, REST_MS);
      if (!resting) return;
      resting = false;
      queue();
    };
    let queued = false;
    const update = () => {
      queued = false;
      const state = store.getState();
      const { view, viewport } = state;
      const shown: Array<{ readonly screen: string; readonly area: number }> = [];
      for (const screen of state.screens) {
        const file = state.files.get(screen);
        if (file === undefined || !namesShader(file)) continue;
        const box = screenBox(state, screen);
        if (!box) continue;
        const left = Math.max(0, box.x * view.zoom + view.x);
        const top = Math.max(0, box.y * view.zoom + view.y);
        const right = Math.min(viewport.width, (box.x + box.width) * view.zoom + view.x);
        const bottom = Math.min(viewport.height, (box.y + box.height) * view.zoom + view.y);
        shown.push({ screen, area: Math.max(0, right - left) * Math.max(0, bottom - top) });
      }
      const moves = pagesMoving(state, pagesMovePreference.read());
      const live = new Set(
        shown
          .filter((each) => each.area > 0 && moves.has(each.screen))
          .toSorted((a, b) => b.area - a.area)
          .slice(0, LIVE_SCREENS)
          .map((each) => each.screen),
      );
      // In half-octave steps, so a zoom glide does not draw every still again at each frame.
      const scale = 2 ** (Math.round(Math.log2(view.zoom * window.devicePixelRatio) * 2) / 2);
      for (const { screen, area } of shown) {
        const frame = document.querySelector<HTMLIFrameElement>(
          `iframe[data-screen="${CSS.escape(screen)}"]`,
        );
        if (!frame?.contentWindow) continue;
        // A page out of view keeps a small still: what it draws costs memory only once it shows.
        const message: ToPaint = {
          paint: "budget",
          live: !resting && live.has(screen),
          scale: area > 0 ? scale : OUT_OF_VIEW_SCALE,
        };
        const key = `${message.live}|${scale}`;
        if (sent.get(frame) === key) continue;
        sent.set(frame, key);
        frame.contentWindow.postMessage(message, "*");
      }
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };
    // A frame that (re)loaded starts still: its "ready" asks for its budget again.
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { message?: { kind?: unknown } } | null;
      if (data?.message?.kind !== "ready") return;
      for (const frame of document.querySelectorAll<HTMLIFrameElement>("iframe[data-screen]")) {
        if (frame.contentWindow === event.source) sent.delete(frame);
      }
      queue();
    };
    window.addEventListener("message", onMessage);
    // The pointer, for a shader that follows it: told to the page under it, in its own pixels.
    let pointed: HTMLIFrameElement | null = null;
    let pointer: { x: number; y: number } | null = null;
    let pointerQueued = false;
    const tellPointer = () => {
      pointerQueued = false;
      let under: HTMLIFrameElement | null = null;
      let at: { x: number; y: number } | null = null;
      if (pointer !== null) {
        for (const frame of document.querySelectorAll<HTMLIFrameElement>("iframe[data-screen]")) {
          const box = frame.getBoundingClientRect();
          if (
            pointer.x < box.left ||
            pointer.x > box.right ||
            pointer.y < box.top ||
            pointer.y > box.bottom
          )
            continue;
          const scale = frame.offsetWidth / Math.max(1, box.width);
          under = frame;
          at = { x: (pointer.x - box.left) * scale, y: (pointer.y - box.top) * scale };
          break;
        }
      }
      if (pointed !== null && pointed !== under) {
        const away: ToPaint = { paint: "pointer", x: null, y: null };
        pointed.contentWindow?.postMessage(away, "*");
      }
      pointed = under;
      if (under !== null && at !== null) {
        const message: ToPaint = { paint: "pointer", x: at.x, y: at.y };
        under.contentWindow?.postMessage(message, "*");
      }
    };
    const onPointer = (event: PointerEvent) => {
      stir();
      pointer = { x: event.clientX, y: event.clientY };
      if (pointerQueued) return;
      pointerQueued = true;
      requestAnimationFrame(tellPointer);
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", stir, { passive: true });
    window.addEventListener("keydown", stir, { passive: true });
    window.addEventListener("wheel", stir, { passive: true });
    stir();
    queue();
    const stop = store.subscribe((state, previous) => {
      if (
        state.view !== previous.view ||
        state.places !== previous.places ||
        state.viewport !== previous.viewport ||
        state.files !== previous.files ||
        state.screens !== previous.screens ||
        state.selection !== previous.selection ||
        state.hover?.screen !== previous.hover?.screen
      ) {
        if (state.files !== previous.files || state.view !== previous.view) stir();
        queue();
      }
    });
    const stopPreference = pagesMovePreference.subscribe(queue);
    return () => {
      stop();
      stopPreference();
      if (restTimer !== null) clearTimeout(restTimer);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", stir);
      window.removeEventListener("keydown", stir);
      window.removeEventListener("wheel", stir);
    };
  }, [store]);
}
