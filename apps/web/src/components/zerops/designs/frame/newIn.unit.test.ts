// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { newIn } from "./newIn";

/** Elements as a frame's page holds them, each with the canvas's own marks. */
const made = (html: string): Element => {
  const holder = document.createElement("div");
  holder.innerHTML = html.trim();
  let n = 0;
  for (const one of [holder.firstElementChild!, ...holder.firstElementChild!.querySelectorAll("*")])
    one.setAttribute("data-node", `n${String((n += 1))}`);
  return holder.firstElementChild!;
};
const named = (elements: ReadonlyArray<Element>) =>
  elements.map(
    (one) =>
      one.getAttribute("data-name") ?? (one.textContent?.trim() || one.tagName.toLowerCase()),
  );
const nothingStood = () => false;

const far = `<polygon data-name="Far" points="0,300 120,180 240,300"></polygon>`;
const near = `<g data-name="Near"><polygon points="100,300 260,120 420,300"></polygon><polygon points="230,150 260,120 290,150"></polygon></g>`;
const lodge = `<g data-name="Lodge"><rect x="300" y="240" width="80" height="60"></rect></g>`;
const svg = (inner: string, width = 600) =>
  `<svg viewBox="0 0 ${String(width)} 300" class="absolute right-0">${inner}</svg>`;
const card = (n: number) =>
  `<div class="rounded bg-white p-2" data-name="Room ${String(n)}"><p>Room ${String(n)}</p></div>`;

// witness: apps/web/src/components/zerops/designs/frame/newIn.ts |     if (stood(element) || take(element) || holds.some(standsAgain)) { →     if (stood(element)) {
it("FRM-NEWIN: What a change puts into a page is drawn in only where it is new: a drawing that grew by a group or by a path in its middle, a box that holds one more child, a box written anew with another look and one more child, and two agents' pieces landing together each bring in their new piece alone; what stood, made again or moved in, stays; breaks: a mountain scene drawn piece by piece is taken away and drawn in again from its first piece at every save", () => {
  const grew = newIn([made(svg(far + near + lodge))], [made(svg(far + near))], nothingStood);
  expect(named(grew.fresh)).toEqual(["Lodge"]);
  expect(grew.remade.size).toBe(1);
  const middle = newIn(
    [made(svg(far + `<path data-name="Path" d="M0 0L9 9"></path>` + near))],
    [made(svg(far + near))],
    nothingStood,
  );
  expect(named(middle.fresh)).toEqual(["Path"]);
  // A box written anew, another look and one more child: what it held stays.
  const box = newIn(
    [made(`<div class="flex gap-3">${card(1) + card(2) + card(3)}</div>`)],
    [made(`<div class="flex gap-2">${card(1) + card(2)}</div>`)],
    nothingStood,
  );
  expect(named(box.fresh)).toEqual(["Room 3"]);
  // A box that stood, its children moved into its new holder: only the new one comes.
  const kept = made(card(1));
  const holder = made(`<div class="flex">${card(2)}</div>`);
  holder.prepend(kept);
  expect(named(newIn([holder], [], (one) => kept.contains(one)).fresh)).toEqual(["Room 2"]);
  // Both agents' saves in one change: the scene's lodge and the rooms' third card.
  const both = newIn(
    [
      made(svg(far + near + lodge, 640)),
      made(`<div class="flex gap-2">${card(1) + card(2) + card(3)}</div>`),
    ],
    [made(svg(far + near)), made(`<div class="flex gap-2">${card(1) + card(2)}</div>`)],
    nothingStood,
  );
  expect(named(both.fresh)).toEqual(["Lodge", "Room 3"]);
  // Something new everywhere: drawn in whole.
  expect(named(newIn([made(svg(lodge))], [], nothingStood).fresh)).toEqual(["svg"]);
});
