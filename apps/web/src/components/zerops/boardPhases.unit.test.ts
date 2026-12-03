// @vitest-environment happy-dom
import { PHASE_WORDS, workDeliveryLine, workWords } from "@t3tools/client-runtime/zerops";
import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { legacyStateElement, stateElement } from "../../design/mount";
import { overviewFixtures } from "../../design/overview.fixtures";
import overview from "../../design/overview.flow";
import projectBoard from "../../design/project-board.flow";
import { workDeliveryFixtures } from "../../design/work-delivery.fixtures";
import workDetails from "../../design/work/detail.states";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
import { BoardPage } from "./projectAutomation/BoardPage";
import { BoardWaitingList } from "./SidebarWaiting";

async function lookAt(view: ReactElement, inspect: (host: HTMLElement) => void) {
  const actEnvironment = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  // Happy DOM never reports card intersections. Use the card's no-observer path.
  const observer = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  Object.defineProperty(globalThis, "IntersectionObserver", {
    configurable: true,
    value: undefined,
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(() => root.render(view));
    inspect(host);
  } finally {
    await act(() => root.unmount());
    host.remove();
    if (actEnvironment === undefined)
      Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    else Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
    if (observer === undefined) Reflect.deleteProperty(globalThis, "IntersectionObserver");
    else Object.defineProperty(globalThis, "IntersectionObserver", observer);
  }
}

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | <WorkRow {...row} option={option === undefined ? undefined : { ...option, picked }} /> → <><WorkRow {...row} option={option === undefined ? undefined : { ...option, picked }} /><span data-slot="stops" aria-hidden="true">● ─ ● ─ ● ─ ● ─ ●</span></>
it("MN399: Board rows show their work in the six phase groups without a phase stepper.", async () => {
  await lookAt(stateElement(projectBoard, "all-phases"), (host) => {
    const lanes = Array.from(host.querySelectorAll("section[data-zerops-board]")).filter((lane) =>
      lane.querySelector("[data-zerops-row]"),
    );
    expect(lanes).toHaveLength(6);
    expect(new Set(lanes.map((lane) => lane.getAttribute("data-zerops-board")))).toEqual(
      new Set(["Not started", "Working on", "Checked", "Merged", "Live", "Done"]),
    );
    expect(host.querySelector('[data-zerops-row] [data-slot="stops"]')).toBeNull();
    const header = host.querySelector('header[data-slot="page-header"]');
    expect(header?.querySelectorAll('a[href$="/flow"]')).toHaveLength(1);
    expect(
      Array.from(header?.querySelectorAll("button") ?? [], (button) => button.textContent),
    ).not.toContain("New task");
  });
});

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | const placeholders = overview ? 0 : box.placeholders; → const placeholders = overview ? 0 : box.placeholders + Number(board.release?.offered === true);
it("MN406: A release offer alone opens from Merged and leaves the Board waiting box empty", async () => {
  await lookAt(stateElement(projectBoard, "release-offered"), (host) => {
    const box = host.querySelector('[data-zerops-surface="board-box"]');
    expect(box?.querySelector('[data-slot="empty"]')?.textContent).toBe("Nothing waits for you");
    expect(box?.querySelectorAll("[data-zerops-row]")).toHaveLength(0);
    const press = host.querySelector<HTMLButtonElement>(
      '[data-zerops-board="Merged"] [data-zerops-row="release"] button[data-zerops-primary-action]',
    );
    expect(press?.disabled).toBe(false);
  });
});

function NeedsYou() {
  const { items } = useBoardWaits();
  return createElement(BoardWaitingList, { items, onClose: () => {} });
}

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | asks: board.asks, → asks: board.asks?.slice(0, 2),
it("MN410: An Overview card lists every ask in its application's Board box and Needs you group", async () => {
  const { evidence } = overviewFixtures.waiting;
  const cases = [
    { app: "tea", name: "Tea", keys: ["c:web:3"] },
    { app: "postcards", name: "Postcards", keys: ["t:choose-paper", "c:web:7", "release:v1.2.0"] },
  ];
  const rows = (parent: Element | null) =>
    Array.from(parent?.querySelectorAll("[data-zerops-row]") ?? [], (row) => ({
      key: row.getAttribute("data-zerops-row"),
      words: row.textContent,
      answer: row.querySelector("textarea") !== null,
    }));

  const cards = new Map<string, ReturnType<typeof rows>>();
  await lookAt(stateElement(overview, "waiting"), (host) => {
    for (const { app, keys } of cases) {
      const card = rows(
        host.querySelector(`[data-zerops-group="${app}"] [data-zerops-surface="card-waits"]`),
      );
      expect(
        card.map(({ key }) => key),
        `Overview ${app}`,
      ).toEqual(keys);
      cards.set(app, card);
    }
  });
  for (const { app } of cases) {
    const board = legacyStateElement(
      createElement(BoardPage, {
        domainOpen: false,
        groupId: app,
        onDomain: () => {},
        task: null,
        onTask: () => {},
      }),
      evidence,
      { path: "/group/$groupId/board", entry: `/group/${app}/board` },
    );
    await lookAt(board, (host) => {
      expect(rows(host.querySelector('[data-zerops-surface="board-box"]'))).toEqual(cards.get(app));
    });
  }
  await lookAt(legacyStateElement(createElement(NeedsYou), evidence), (host) => {
    const menu = Array.from(host.querySelectorAll("[data-waiting-kind]"));
    expect(menu).toHaveLength(4);
    for (const { app, name, keys } of cases) {
      const group = menu.filter(
        (row) => row.querySelector('[data-slot="row-meta"]')?.textContent === name,
      );
      expect(group).toHaveLength(keys.length);
      group.forEach((row, index) => {
        const title = row.querySelector('[data-slot="row-title"]')?.textContent;
        expect(title).toBeTruthy();
        const words = cards.get(app)?.[index]?.words;
        if (row.getAttribute("data-waiting-kind") === "release-failed") {
          expect(row.textContent).toContain("v1.2.0");
          expect(words).toContain("v1.2.0 didn’t go live");
        } else {
          expect(words).toContain(title);
        }
        expect(row.querySelector("textarea") !== null).toBe(cards.get(app)?.[index]?.answer);
      });
    }
  });
});

type DeliveryState = keyof typeof workDeliveryFixtures;

async function lookAtDelivery(
  state: DeliveryState,
  inspect: (read: {
    readonly lane: Element | null;
    readonly row: Element | null | undefined;
    readonly boardWords: string | null | undefined;
    readonly detail: string | null | undefined;
  }) => void,
) {
  const { change } = workDeliveryFixtures[state];
  const phase = change.work.state === "live" ? PHASE_WORDS.production : PHASE_WORDS.stage;
  await lookAt(
    createElement(
      Fragment,
      null,
      stateElement(projectBoard, state),
      workDetails[`detail-${state}`],
    ),
    (host) => {
      const lane = host.querySelector(`[data-zerops-board="${phase}"]`);
      const row = lane?.querySelector(`[data-zerops-row="${change.repo}#${change.number}"]`);
      inspect({
        lane,
        row,
        boardWords: row?.querySelector('[data-slot="row-line"] [data-slot="text"]')?.textContent,
        detail: host.querySelector('[data-slot="work-bar"] [role="status"]')?.textContent,
      });
    },
  );
}

// witness: packages/client-runtime/src/zerops/phaseWords.ts | const tag = release?.inFlight ?? release?.tag; → const tag = release?.tag;
it("MN415: Board and Work detail name the accepted release that an outside-candidate merge follows", async () => {
  const { change, release } = workDeliveryFixtures["outside-candidate"];
  const words = workDeliveryLine(change.work, release)?.words;
  await lookAtDelivery("outside-candidate", ({ boardWords, detail }) => {
    expect(detail).toContain(release.inFlight);
    expect(detail).toBe(words);
    expect(boardWords).toBe(detail);
  });
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return { kind: "not-production" }; → return { kind: "outside-candidate", words: "merged · goes live with a later release" };
it("MN416: A merged change for a non-Production repository has no release line and leaves the Board release count alone", async () => {
  const { change, release } = workDeliveryFixtures["not-production"];
  await lookAtDelivery("not-production", ({ lane, row, boardWords, detail }) => {
    expect(row?.querySelector('[data-slot="row-title"]')?.textContent).toBe(change.title);
    expect(boardWords).toBeUndefined();
    expect(lane?.querySelector("h3")?.textContent).toMatch(
      new RegExp(` · ${release.carries.length}$`),
    );
    expect(detail).toBe(workWords({ state: "merged" }).bar);
  });
});

// witness: apps/web/src/components/zerops/work/workActivity.logic.ts | if (delivery?.words !== undefined) return { words: delivery.words }; → if (delivery?.words !== undefined && delivery.kind !== "history-unknown") return { words: delivery.words };
it("MN417: Board and Work detail show unknown Production history for a merge with pending membership", async () => {
  const { change, release } = workDeliveryFixtures["history-unknown"];
  const words = workDeliveryLine(change.work, release)?.words;
  await lookAtDelivery("history-unknown", ({ boardWords, detail }) => {
    expect(words).toBeDefined();
    expect(boardWords).toBe(words);
    expect(detail).toBe(words);
    expect(detail).not.toContain(release.inFlight);
  });
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | if (work?.state === "live" && work.stands?.liveIn === null) → if (work?.state === "live" && work.stands?.liveIn === undefined)
it("MN418: Board and Work detail show live work without a release tag when HQ supplies none", async () => {
  const live = PHASE_WORDS.production.toLowerCase();
  await lookAtDelivery("live-untagged", ({ boardWords, detail }) => {
    expect(boardWords).toBe(live);
    expect(detail).toBe(live);
  });
});
