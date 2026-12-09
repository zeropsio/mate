// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import changeCardFlow from "~/design/change-card.flow";
import { stateElement } from "~/design/mount";

const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
});
afterAll(() => {
  if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

/**
 * What lays the card out: every element in order with its classes, style and own words. A hover's
 * state lives in `data-*` and `aria-*` attributes, which only paint, so they are left out.
 */
const layout = (card: Element): string[] =>
  [card, ...card.querySelectorAll("*")].map((element) =>
    [
      element.tagName,
      element.getAttribute("class") ?? "",
      element.getAttribute("style") ?? "",
      [...element.childNodes]
        .filter((node) => node.nodeType === node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(""),
    ].join("|"),
  );

/** Each stop's name and whether it is lit, and each arrow piece as the stops it joins. */
const move = (card: Element) => {
  const path = card.querySelector('[data-slot="path"]');
  const pieces = [...(path?.children ?? [])];
  const name = (piece: Element | undefined) => piece?.textContent.trim() ?? "";
  return {
    lit: pieces.filter((piece) => piece.querySelector("[data-lit]") !== null).map(name),
    arrow: pieces.flatMap((piece, index) =>
      piece.querySelector("[data-arrow]") === null
        ? []
        : [`${name(pieces[index - 1])} → ${name(pieces[index + 1])}`],
    ),
  };
};

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx |               {destinations.map((destination) => ( →               {destinations.filter((destination) => destination.act === shown?.act).map((destination) => (
it("MN545: A pointer on a ready Draft's Accept moves nothing on its card: the card keeps every element, class and word it had without the pointer, while an arrow draws from In progress to In review and lights In review; breaks: the hover regroups the path or swaps the line under it for a longer one, moving Accept from under the pointer so the hover ends and starts again", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(changeCardFlow, "first-build")));
    const card = container.querySelector("[data-change-card]");
    if (card === null) throw new Error("the first version draws no card");
    const accept = [...card.querySelectorAll("button")].find(
      (press) => press.textContent.trim() === "Accept",
    );
    const resting = { layout: layout(card), move: move(card) };
    await act(() => accept?.focus());
    const hovered = { layout: layout(card), move: move(card) };
    expect({
      resting: resting.move,
      hovered: hovered.move,
      moved: hovered.layout.filter((line, index) => line !== resting.layout[index]),
      elements: hovered.layout.length - resting.layout.length,
    }).toEqual({
      resting: { lit: [], arrow: [] },
      hovered: { lit: ["In review"], arrow: ["In progress → In review"] },
      moved: [],
      elements: 0,
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
