/**
 * Asking a screen's page what its paint runtime drew. The page runs in a sandboxed frame: the
 * question goes by `postMessage` to the frame that shows the screen, the answer comes back the same
 * way, checked for its source window.
 */
import type { PaintDrawn, ToPaint } from "@t3tools/shared/design/shaders/runtime";
import { useCallback } from "react";

/** How long a frame may take to answer before the question counts as unanswered. */
const ANSWER_WAIT_MS = 1500;

let asked = 0;

/**
 * What the paint runtime of `screen`'s page drew for `node`: a script's drawing, or the mask a mask
 * group stands under, as markup; null when nothing stands drawn or the page does not answer.
 */
export function askDrawn(screen: string | null, node: string | null): Promise<string | null> {
  const frame =
    screen === null
      ? null
      : document.querySelector<HTMLIFrameElement>(`iframe[data-screen="${CSS.escape(screen)}"]`);
  const target = frame?.contentWindow;
  if (!target || node === null) return Promise.resolve(null);
  const id = ++asked;
  return new Promise((resolve) => {
    const done = (html: string | null) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(html);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Partial<PaintDrawn> | null;
      if (event.source !== target || data?.paint !== "drawn" || data.id !== id) return;
      done(typeof data.html === "string" ? data.html : null);
    };
    const timer = setTimeout(() => done(null), ANSWER_WAIT_MS);
    window.addEventListener("message", onMessage);
    const question: ToPaint = { paint: "drawn", id, node };
    target.postMessage(question, "*");
  });
}

/** What the script on `node` of `screen` drew, as HTML; null when nothing stands drawn. */
export function useScriptDrawn(screen: string | null, node: string | null) {
  return useCallback(() => askDrawn(screen, node), [screen, node]);
}

/**
 * Shows a value on an element of `screen` while it is scrubbed, by telling its page's paint
 * runtime; nothing is written. A null value puts the file's own back.
 */
export function usePaintPreview(screen: string | null) {
  return useCallback(
    (node: string, attribute: string, value: string | null) => {
      const frame =
        screen === null
          ? null
          : document.querySelector<HTMLIFrameElement>(
              `iframe[data-screen="${CSS.escape(screen)}"]`,
            );
      const message: ToPaint = { paint: "preview", node, attribute, value };
      frame?.contentWindow?.postMessage(message, "*");
    },
    [screen],
  );
}
