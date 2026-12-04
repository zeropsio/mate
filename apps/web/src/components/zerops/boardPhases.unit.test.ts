// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { legacyStateElement, stateElement } from "../../design/mount";
import { overviewFixtures } from "../../design/overview.fixtures";
import overview from "../../design/overview.flow";
import projectBoard from "../../design/project-board.flow";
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
