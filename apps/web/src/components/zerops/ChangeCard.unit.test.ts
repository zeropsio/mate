// @vitest-environment happy-dom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { sentences } from "@t3tools/client-runtime/zerops/work/__fixtures__/cardSentences";
import {
  type ExampleWork,
  exampleProcess,
} from "@t3tools/client-runtime/zerops/work/__fixtures__/exampleWork";
import { changeCard } from "@t3tools/client-runtime/zerops/work/changeCard";

import { ChangeCard, ChangeCardExpanded } from "~/components/zerops/process/ChangeCard";
import { seatLeaves, seatSaysWork } from "~/components/zerops/process/ChangeSeat";
import { WorkSheetDockProvider } from "~/components/zerops/review/workSheetDock";
import appBarFlow from "~/design/app-bar.flow";
import changeCardFlow from "~/design/change-card.flow";
import changeWayFlow from "~/design/change-way.flow";
import changeWayStates from "~/design/change-way.states";
import { stateElement } from "~/design/mount";
import reviewFlow from "~/design/review.flow";

// Nothing turns: happy-dom rejects a cancelled animation's `finished`, which nobody here awaits.
const { device } = (
  window as unknown as { happyDOM: { settings: { device: { prefersReducedMotion: string } } } }
).happyDOM.settings;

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
  const told = (state: "try-fixing-why" | "failed-why" | "failed-told" | "try-fixing") => {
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
  expect({
    long: told("try-fixing-why"),
    asked: told("failed-why"),
    short: told("failed-told"),
    listed: told("try-fixing").presses,
  }).toEqual({
    long: { crossed: [true], dots: 0, presses: 1 },
    asked: { crossed: [true], dots: 0, presses: 1 },
    short: { crossed: [], dots: 0, presses: 1 },
    listed: 2,
  });
});

// witness: apps/web/src/components/chat/appBar/TasksPanel.tsx | said === undefined ? null : <PressAnswer className={PRESS_SAID} said={said} /> → null
it("MN-ROWSAID: A row of the tasks list whose held press is pressed says why on a line of the row, and a row nobody pressed says nothing; breaks: a finger's press on a held Merge does nothing it can see, its reason only in a tooltip", async () => {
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

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx | (model.press !== undefined || mergeAskPresses(model.mergeAsking, false).length > 0) → model.press !== undefined
it("MN-SETUPASK: The open sheet of a setup change whose reader may not merge it offers at its foot to ask for its merge, and to take back what they asked; breaks: with no press of their own the foot stays empty and the sheet offers no way on, while the card beside it does", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const dock = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const ada = { id: "ada", name: "Ada Lind" };
  const jana = {
    id: "jana",
    name: "Jana Dvorak",
    picture: null,
    last: false,
    declined: false,
  };
  const foot = async (asked: boolean) => {
    const process = exampleProcess({
      process: "work",
      mate: { id: "wren", name: "Wren", tint: "violet" },
      owner: ada,
      step: { state: "checked", word: "", tone: "quiet", waits: false },
      at: "setup",
      by: "merger",
      merger: { kind: "person", person: jana },
      mergeAsking: asked
        ? { choices: [], asked: [jana], mine: true }
        : { choices: [jana], asked: [] },
    });
    await act(() =>
      root.render(
        createElement(
          WorkSheetDockProvider,
          { value: dock },
          createElement(ChangeCardExpanded, {
            process,
            reader: { person: ada, now: 0, clock: () => "15:19" },
            number: 2,
            onPress: () => undefined,
            steps: null,
          }),
        ),
      ),
    );
    return [...dock.querySelectorAll("button")]
      .filter((press) => press.closest("[inert]") === null)
      .map((press) => press.textContent.trim());
  };
  try {
    expect([await foot(false), await foot(true)]).toEqual([["Ask Jana to merge"], ["Take back"]]);
  } finally {
    await act(() => root.unmount());
    container.remove();
    dock.remove();
  }
});

const ada = { id: "ada", name: "Ada Lind" };
const wren = { id: "wren", name: "Wren", tint: "violet" } as const;
const quietStep = { state: "checked", word: "", tone: "quiet", waits: false } as const;
const adas = { process: "work", mate: wren, owner: ada, step: quietStep } as const;
const aDraft: ExampleWork = { ...adas, at: "draft", draft: 2 };
const accepted: ExampleWork = {
  ...adas,
  at: "checked",
  accepted: { by: ada, at: "2026-12-06T16:31:00Z" },
  merger: { kind: "person", person: ada },
};

// witness: apps/web/src/components/zerops/process/ChangeSeat.tsx | onClick={() => onRelated?.(number)} → onClick={() => undefined}
it("MN-NAMEDOPENS: The change a card's sentence names is a press that opens it, once; breaks: a card that waits for #7 says so and nothing leads to #7", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const opened: number[] = [];
  try {
    await act(() =>
      root.render(
        createElement(ChangeCard, {
          process: exampleProcess({ ...accepted, waitsOn: { number: 7 } }),
          reader: { person: ada, now: 0, clock: () => "15:19" },
          nowMs: 0,
          number: 2,
          title: "Opening hours",
          minimised: false,
          onMinimised: () => undefined,
          onOpen: () => undefined,
          onPress: () => undefined,
          onRelated: (number: number) => void opened.push(number),
        }),
      ),
    );
    const named = [...document.querySelectorAll("button")].filter((press) =>
      press.textContent.includes("#7"),
    );
    await act(() => named[0]?.click());
    expect({ presses: named.length > 0, opened }).toEqual({ presses: true, opened: [7] });
    expect(document.body.textContent).toContain("Waits for");
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
});

// witness: apps/web/src/components/zerops/process/ChangeSeat.tsx | : aimed === "takes-back" → : aimed !== undefined
it("MN-TAKESBACK: A change's card says that sending takes its Accept back only where the press asked for that, never for an ask to fix what failed; breaks: asked to fix a failed check, the card warns of losing an Accept that stays", () => {
  const says = (aimed: "asks" | "takes-back") =>
    renderToStaticMarkup(
      createElement(ChangeCard, {
        process: exampleProcess({
          ...accepted,
          checkNotPassed: true,
          hold: {
            word: "Check failed",
            failed: true,
            who: { kind: "mate" },
            told: true,
          },
        }),
        reader: { person: ada, now: 0, clock: () => "15:19" },
        nowMs: 0,
        number: 2,
        title: "Opening hours",
        minimised: false,
        onMinimised: () => undefined,
        onOpen: () => undefined,
        onPress: () => undefined,
        aimed,
      }),
    ).includes("takes its Accept back");
  expect([says("takes-back"), says("asks")]).toEqual([true, false]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | label === undefined ? rest : pastLabel(label, rest) → rest
it("MN-SAIDONCE: No card says beside its seat or its cross what the seat or the cross already says; breaks: the seat reads Lark is changing it and the line beside it begins with the same words", () => {
  const twice = sentences(aDraft, accepted).flatMap((process) => {
    const card = changeCard(process, { person: ada, now: 0, clock: () => "15:19" });
    const runs = card.press && "runs" in card.press ? card.press.runs : undefined;
    const label = card.status?.wrong ?? runs ?? seatSaysWork(card, []);
    const left = (seatLeaves(card, []) ?? card.status?.says ?? "").toLowerCase();
    return label !== undefined && left.startsWith(label.toLowerCase()) ? [[label, left]] : [];
  });
  expect(twice).toEqual([]);
});

// witness: apps/web/src/components/zerops/process/ChangeCard.tsx | const dock = foot ?? row; → const dock = foot;
it("MN-ONEWAY: At every step of a change's way its card, its sheet and its own page lead with the same words in the same seat, Ask to change and Open after it, where a failure waits for the reader its one other way on in the ask's place, and its row presses the same; breaks: a failed check leads with Ask Lark to fix it on the card and Check again in the sheet, its reader finds no way to try it again, or a press leaves its place and the next one slides into it", async () => {
  device.prefersReducedMotion = "reduce";
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const presses = (surface: Element) =>
    [...surface.querySelectorAll("button")]
      .filter((press) => press.closest("[inert]") === null)
      .map((press) => press.getAttribute("aria-label") ?? press.textContent.trim());
  const way: Record<string, ReadonlyArray<string>> = {};
  try {
    for (const { id } of changeWayStates.states) {
      // Each step drawn anew: a press that turns into the next one is the seat's own case.
      await act(() =>
        root.render(createElement("div", { key: id }, stateElement(changeWayFlow, id))),
      );
      const at = (name: string) => container.querySelector(`[data-way="${name}"]`);
      const seat = (name: string) =>
        [...(at(name)?.querySelectorAll("[data-change-seat]") ?? [])].map((one) =>
          presses(one).filter(
            (press) => press !== "Places it runs" && !press.startsWith("How far"),
          ),
        );
      const [card = []] = seat("card");
      way[id] = card;
      // Merged, nothing is left to press but where it runs: a sheet opens that under its path.
      if (id === "merged") continue;
      expect.soft(seat("sheet"), id).toEqual([card]);
      if (at("page") !== null) expect.soft(seat("page"), id).toEqual(seat("sheet"));
      const row = at("row");
      const pressed = row === null ? [] : presses(row);
      if (
        /^(?:Accept|Merge|Ask .*)$/u.test(card[0] ?? "") &&
        id !== "waits-base" &&
        id !== "asked-merger"
      )
        expect.soft(pressed, id).toContain(card[0]);
    }
  } finally {
    device.prefersReducedMotion = "no-preference";
    await act(() => root.unmount());
    container.remove();
  }
  const ask = ["Ask Lark to change it", "Every app and address"];
  const mend = (again: string) => ["Ask Lark to fix it", again, "Every app and address"];
  expect(way).toEqual({
    making: ["Lark is making it", "Ask Lark to change it"],
    checking: ["Checking", ...ask],
    failed: mend("Check again"),
    fixing: ["Lark is fixing it", ...ask],
    "checking-again": ["Checking", ...ask],
    ready: ["Accept", ...ask],
    "ready-again": ["Accept", ...ask],
    clash: mend("Accept"),
    "clash-fixing": ["Lark is fixing a clash", ...ask],
    "waits-base": ["Merge", ...ask],
    "waits-merger": ["Ask for a merge…", ...ask],
    "asked-merger": ["Merge", ...ask],
    mergeable: ["Merge", ...ask],
    merging: ["Merging…", ...ask],
    merged: ["Every app and address"],
  });
});

// witness: apps/web/src/components/zerops/process/ChangeSeat.tsx | run === undefined ? lead?.does : undefined → undefined
it("MN-MERGETELLS: A page's Merge tells what it does in HQ's words, Stage's build with them", async () => {
  device.prefersReducedMotion = "reduce";
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(reviewFlow, "B-mergeable")));
    const press = [...document.querySelectorAll("button")].find(
      ({ textContent }) => textContent.trim() === "Merge",
    );
    const told = document.getElementById(press?.getAttribute("aria-describedby") ?? "");
    expect(told?.textContent).toBe(
      "Adds this change to the merged code; Stage then builds it by itself.",
    );
  } finally {
    device.prefersReducedMotion = "no-preference";
    await act(() => root.unmount());
    container.remove();
  }
});
