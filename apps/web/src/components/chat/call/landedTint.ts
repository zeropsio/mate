/**
 * The tint on words that just landed in the message: it shows for a moment what is new, over the
 * editor's own text, which never changes for it.
 */
import { prefersReducedMotion } from "~/lib/reducedMotion";

const HOLD_MS = 900;
const FADE_MS = 300;

/** Where `words` stand in the drawn text, the place nearest `at` when they stand there twice. */
export function wordsPlace(text: string, words: string, at: number): number {
  let best = -1;
  for (let place = text.indexOf(words); place !== -1; place = text.indexOf(words, place + 1)) {
    if (best === -1 || Math.abs(place - at) < Math.abs(best - at)) best = place;
  }
  return best;
}

function rangeOf(field: HTMLElement, words: string, at: number): Range | null {
  const nodes: { readonly node: Text; readonly from: number }[] = [];
  let text = "";
  const walk = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
    nodes.push({ node: node as Text, from: text.length });
    text += node.textContent ?? "";
  }
  const start = wordsPlace(text, words, at);
  if (start === -1) return null;
  const spot = (offset: number) => {
    const held = nodes.findLast(({ from }) => from <= offset)!;
    return [held.node, Math.min(offset - held.from, held.node.length)] as const;
  };
  const range = document.createRange();
  range.setStart(...spot(start));
  range.setEnd(...spot(start + words.length));
  return range;
}

/** Tints `words` in `field`, drawn into `layer`; the returned function takes the tint back. */
export function tintLanded(
  field: HTMLElement,
  layer: HTMLElement,
  words: string,
  at: number,
): () => void {
  const range = rangeOf(field, words, at);
  if (range === null) return () => undefined;
  const from = layer.getBoundingClientRect();
  const seen = field.getBoundingClientRect();
  const marks = [...range.getClientRects()].flatMap((rect) => {
    if (rect.width < 1 || rect.bottom > seen.bottom + 4 || rect.top < seen.top - 4) return [];
    const mark = document.createElement("span");
    mark.className = "absolute rounded-xs bg-(--mate-tint)/28";
    mark.style.left = `${rect.left - from.left - 2}px`;
    mark.style.top = `${rect.top - from.top}px`;
    mark.style.width = `${rect.width + 4}px`;
    mark.style.height = `${rect.height}px`;
    return [mark];
  });
  layer.replaceChildren(...marks);
  const total = HOLD_MS + (prefersReducedMotion() ? 0 : FADE_MS);
  for (const mark of marks)
    mark.animate([{ opacity: 1 }, { opacity: 1, offset: HOLD_MS / total }, { opacity: 0 }], {
      duration: total,
      fill: "forwards",
      easing: "linear",
    });
  const clear = () => {
    clearTimeout(timer);
    layer.replaceChildren();
  };
  const timer = setTimeout(clear, total);
  return clear;
}
