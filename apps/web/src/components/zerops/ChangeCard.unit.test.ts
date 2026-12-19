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

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx |               walked={tip.stop <= at} →               walked={tip.stop <= (to ?? at)}
it("MN545: A pointer on a ready Draft's Accept moves nothing on its card: the card keeps every element, class and word it had without the pointer, while an arrow draws from In progress to In review and lights In review; breaks: the hover lays the path out anew, so the presses under it can move from under the pointer and the hover ends and starts again", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(changeCardFlow, "ready")));
    const card = container.querySelector("[data-change-card]");
    if (card === null) throw new Error("the ready state draws no card");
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

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx |   const line = said; →   const line = said ?? (standing === "held" ? { line: "Reading it from HQ…", failed: false } : undefined);
it("MN-HELDQUIET: A card whose presses are held while HQ is read, reconnected or moves on keeps every element, class and word it has when they can be sent, open or folded, its presses only drawn held, still taking the press that says why; breaks: a card grows a line about a press nobody pressed and shrinks again a moment later, the folded row 50 to 70 px", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const drawn = async (state: string) => {
    await act(() => root.render(stateElement(changeCardFlow, state)));
    const card = container.querySelector("[data-change-card]");
    if (card === null) throw new Error(`the ${state} state draws no card`);
    return {
      layout: layout(card),
      held: [...card.querySelectorAll("button")]
        .filter((press) => press.textContent.trim() === "Accept")
        .map((press) => press.getAttribute("aria-disabled") === "true" && !press.disabled),
    };
  };
  try {
    const open = { sent: await drawn("ready"), held: await drawn("ready-held") };
    const folded = { sent: await drawn("minimised-ready"), held: await drawn("minimised-held") };
    expect({
      open: [open.held.layout, open.sent.held, open.held.held],
      folded: [folded.held.layout, folded.sent.held, folded.held.held],
    }).toEqual({
      open: [open.sent.layout, [false], [true]],
      folded: [folded.sent.layout, [false], [true]],
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx |     <ChangeCardBox at={model.at} minimised={props.minimised} picked={props.picked === true}> →     <ChangeCardBox at={model.at} key={String(props.minimised)} minimised={props.minimised} picked={props.picked === true}>
it("MN-ONEBOX: A card that folds, as a request sent after it folds it, and opens again stays one box, so its height moves between its two forms; breaks: the fold draws a new box and cuts the card from 212 to 50 px in one frame", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const box = async (state: string) => {
      await act(() => root.render(stateElement(changeCardFlow, state)));
      const card = container.querySelector("[data-change-card]");
      return { card, form: card?.getAttribute("data-change-card") };
    };
    const open = await box("ready");
    const folded = await box("minimised-ready");
    const reopened = await box("ready");
    expect({
      forms: [open.form, folded.form],
      folds: folded.card === open.card,
      opens: reopened.card === open.card,
    }).toEqual({ forms: ["0", "minimised"], folds: true, opens: true });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});
