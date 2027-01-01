// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import appBarFlow from "~/design/app-bar.flow";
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

/** Each stretch of the path's line that is filled, as the stops it joins. */
const filled = (card: Element) => {
  const stops = [...(card.querySelector('[data-slot="path"]')?.children ?? [])].filter(
    (piece) => piece.querySelector("[aria-label]") !== null,
  );
  const name = (stop: Element | undefined) =>
    stop?.querySelector("[aria-label]")?.getAttribute("aria-label") ?? "";
  return stops.flatMap((stop, index) =>
    stop.querySelector("[data-walked]") === null
      ? []
      : [`${name(stop)} → ${name(stops[index + 1])}`],
  );
};

// witness: apps/web/src/components/zerops/process/WorkTrack.tsx | stop < here || (toward !== undefined && stop < toward) ? "" : undefined → stop < here ? "" : undefined
it("MN545: A pointer on a ready Draft's Accept moves nothing on its card: the card keeps every element, class and word it had without the pointer, while the path's line fills from Draft to Pull request; breaks: the hover lays the path out anew, so the presses under it can move from under the pointer and the hover ends and starts again", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(changeCardFlow, "ready")));
    const card = container.querySelector("[data-change-card]");
    if (card === null) throw new Error("the ready state draws no card");
    const accept = [...card.querySelectorAll("button")].find(
      (press) => press.textContent.trim() === "Accept",
    );
    const resting = { layout: layout(card), filled: filled(card) };
    await act(() => accept?.focus());
    const hovered = { layout: layout(card), filled: filled(card) };
    expect({
      resting: resting.filled,
      hovered: hovered.filled,
      moved: hovered.layout.filter((line, index) => line !== resting.layout[index]),
      elements: hovered.layout.length - resting.layout.length,
    }).toEqual({
      resting: [],
      hovered: ["Draft → Pull request"],
      moved: [],
      elements: 0,
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx |   const held = leads ? undefined : heldWhy(presses, standingOf); →   const held = undefined;
it("MN-HELDWHY: A card whose presses are held says why beside them, its ▾ held with its Accept, while its folded row keeps every element, class and word it has when they can be sent, its press only drawn held; breaks: a held Accept reads as a press that does nothing until pressed, or the folded row grows a line", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const drawn = async (state: string) => {
    await act(() => root.render(stateElement(changeCardFlow, state)));
    const card = container.querySelector("[data-change-card]");
    if (card === null) throw new Error(`the ${state} state draws no card`);
    return {
      layout: layout(card),
      seat: card.querySelector("[data-change-seat]")?.textContent ?? "",
      held: [...card.querySelectorAll("button")]
        .filter((press) => press.getAttribute("aria-disabled") === "true" && !press.disabled)
        .map((press) => press.getAttribute("aria-label") ?? press.textContent.trim()),
    };
  };
  try {
    const open = await drawn("ready-held");
    const folded = { sent: await drawn("minimised-ready"), held: await drawn("minimised-held") };
    expect({
      open: [
        open.seat.includes("Reconnecting…"),
        open.held.some((label) => label.endsWith("options")),
      ],
      folded: [folded.held.layout, folded.sent.held, folded.held.held],
    }).toEqual({
      open: [true, true],
      folded: [folded.sent.layout, [], ["Accept"]],
    });
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});

// witness: apps/web/src/components/zerops/process/ChangeSeat.tsx | status?.reason === undefined ? status?.wrong : undefined → status?.wrong
it("MN-WRONGONCE: A card whose check failed for a reason longer than a line says it after one cross, whole under its path, and nowhere else: not beside its presses, not on Open's corner, and with no list of Open's where its one part did not build; breaks: one failed check is told four times on one card", () => {
  const told = (state: "try-fixing-why" | "try-fixing") => {
    const card = document.createElement("div");
    card.innerHTML = renderToStaticMarkup(stateElement(changeCardFlow, state));
    return {
      crossed: [...card.querySelectorAll("svg.text-status-failed")].map(
        (cross) => cross.closest("p") !== null,
      ),
      dots: card.querySelectorAll('[data-open-app] [data-slot="dot"]').length,
      presses: card.querySelectorAll("[data-open-app] button").length,
    };
  };
  const { dots, presses } = told("try-fixing");
  expect({ long: told("try-fixing-why"), short: { dots, presses } }).toEqual({
    long: { crossed: [true], dots: 0, presses: 1 },
    short: { dots: 0, presses: 2 },
  });
});

// witness: apps/web/src/components/chat/appBar/TasksPanel.tsx | said === undefined ? null : <PressAnswer className={PRESS_SAID} said={said} /> → null
it("MN-ROWSAID: A row of the tasks list whose held press is pressed says why on a line of the row, and a row nobody pressed says nothing; breaks: a finger's press on a held Merge does nothing it can see, its reason only in a tooltip", async () => {
  // Nothing turns: happy-dom rejects a cancelled animation's `finished`, which nobody here awaits.
  const { device } = (
    window as unknown as { happyDOM: { settings: { device: { prefersReducedMotion: string } } } }
  ).happyDOM.settings;
  device.prefersReducedMotion = "reduce";
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(appBarFlow, "p148-held-list")));
    const said = () =>
      [...document.querySelectorAll("li")]
        .filter((row) => row.querySelector('button[aria-disabled="true"]') !== null)
        .map((row) => row.textContent.includes("Reconnecting…"));
    const before = said();
    const merge = [...document.querySelectorAll("button")].find(
      (press) => press.textContent.trim() === "Merge",
    );
    await act(() => merge?.click());
    expect({ before, after: said() }).toEqual({
      before: [false, false, false],
      after: [false, false, true],
    });
  } finally {
    device.prefersReducedMotion = "no-preference";
    await act(() => root.unmount());
    container.remove();
  }
});

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx | <ChangeCardBox at={model.stop} minimised={props.minimised} picked={props.picked === true}> → <ChangeCardBox at={model.stop} key={String(props.minimised)} minimised={props.minimised} picked={props.picked === true}>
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
