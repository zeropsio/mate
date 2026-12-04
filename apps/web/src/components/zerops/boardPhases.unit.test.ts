// @vitest-environment happy-dom
import { act, createElement, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { legacyStateElement, stateElement } from "../../design/mount";
import mainView from "../../design/main-view.flow";
import { overviewFixtures } from "../../design/overview.fixtures";
import overview from "../../design/overview.flow";
import projectBoard from "../../design/project-board.flow";
import { boardStageEvidence, projectBoardFixtures } from "../../design/project-board.fixtures";
import type { WorkSelection } from "~/rightPanelStore";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
import { BoardPage } from "./projectAutomation/BoardPage";
import { BoardWaitingList } from "./SidebarWaiting";

async function lookAt(view: ReactElement, inspect: (host: HTMLElement) => void | Promise<void>) {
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
    await inspect(host);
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
it("MN399: The Board orders its six lanes under Production and Stage, with Done folded and Work in the right pane", async () => {
  const { props, evidence, route } = projectBoardFixtures["all-phases"];
  function InteractiveBoard() {
    const [selection, onSelect] = useState<WorkSelection | null>(null);
    return createElement(BoardPage, { ...props, selection, onSelect });
  }
  await lookAt(
    legacyStateElement(createElement(InteractiveBoard), evidence, route),
    async (host) => {
      const lanes = Array.from(host.querySelectorAll("section[data-zerops-board]"));
      expect(lanes).toHaveLength(6);
      expect(lanes.map((lane) => lane.getAttribute("data-zerops-board"))).toEqual([
        "Working on",
        "Checked",
        "Merged",
        "Live",
        "Not started",
        "Done",
      ]);
      expect(lanes[5]?.querySelector("[data-zerops-row]")).toBeNull();
      expect(host.querySelector('[data-zerops-surface="board-box"] h2')?.textContent).toBe(
        "Waits for you",
      );
      expect(host.querySelector('[data-zerops-row] [data-slot="stops"]')).toBeNull();
      const header = host.querySelector('header[data-slot="page-header"]');
      const places = Array.from(header?.querySelectorAll("[data-zerops-place]") ?? []);
      expect(places.map((place) => place.getAttribute("data-zerops-place"))).toEqual([
        "production",
        "stage",
      ]);
      expect(places[0]?.textContent).toContain("Production · runs v1.2.0 · since ");
      expect(places[0]?.querySelector("a")?.textContent?.trim()).toBe("Places");
      const stage = boardStageEvidence.environments.find(({ tier }) => tier === "stage");
      const stageLink = places[1]?.querySelector<HTMLAnchorElement>("a");
      expect(new URLSearchParams(stageLink?.search).get("place")).toBe(stage?.id);
      expect(header?.querySelectorAll('a[href$="/flow"]')).toHaveLength(1);
      expect(
        Array.from(header?.querySelectorAll("button") ?? [], (button) => button.textContent),
      ).not.toContain("New task");
      const panel = () =>
        host.querySelector('[data-preview-panel-mode="inline"] [data-slot="work-detail"]');
      const option = (number: number) =>
        host.querySelector<HTMLElement>(`[data-zerops-row="web#${number}"] [role="option"]`);
      const first = option(32);
      const second = option(31);
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      await act(() => first?.click());
      expect(panel()?.querySelector("h2")?.textContent).toContain("#32");
      await act(() => second?.click());
      expect(panel()?.querySelector("h2")?.textContent).toContain("#31");
      await act(() => panel()?.querySelector<HTMLElement>('[aria-label="Close Work"]')?.click());
      expect(panel()).toBeNull();
    },
  );
});

// witness: apps/web/src/components/zerops/projectAutomation/boardPage.logic.ts | const next = release.offered ? "release" : undefined; → const next = undefined;
it("MN406: A release offer opens from Production and leaves the Board waiting box empty", async () => {
  await lookAt(stateElement(projectBoard, "release-offered"), (host) => {
    const box = host.querySelector('[data-zerops-surface="board-box"]');
    expect(box?.querySelector('[data-slot="empty"]')?.textContent).toBe("Nothing waits for you");
    expect(box?.querySelectorAll("[data-zerops-row]")).toHaveLength(0);
    const press = host.querySelector<HTMLButtonElement>(
      '[data-zerops-place="production"] button[data-zerops-primary-action]',
    );
    expect(press?.disabled).toBe(false);
    expect(press?.textContent).toBe("Release v1.2.1…");
  });
});

// witness: apps/web/src/components/zerops/work/stageLine.logic.ts | reason: job?.reason?.trim() || undefined, → reason: undefined,
it("MN322: The Board names a Stage build failure in its Stage line, with no failure on the merged row", async () => {
  const stage = boardStageEvidence.environments.find(({ tier }) => tier === "stage");
  const job = stage?.jobs.find(({ state }) => state === "failed");
  await lookAt(stateElement(projectBoard, "O-stage"), (host) => {
    const line = host.querySelector('[data-zerops-place="stage"]');
    expect(typeof job?.reason).toBe("string");
    expect(line?.textContent).toContain(job?.reason);
    const failed = host.querySelector('[data-zerops-row="web#34"]');
    expect(failed?.textContent).toContain("Show delivery estimates");
    expect(failed?.textContent).not.toContain(job?.reason);
  });
});

function NeedsYou() {
  const { items } = useBoardWaits();
  return createElement(BoardWaitingList, { items, onClose: () => {} });
}

// witness: apps/web/src/components/zerops/projects/ProjectCards.tsx | asks: boardBoxAsks(board.asks, release.releasing), → asks: boardBoxAsks(board.asks?.slice(0, 2), release.releasing),
it("MN410: Overview, Needs you and the Board show the same asks while Production holds the release recovery action", async () => {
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
  const askOf = ({ key, answer }: ReturnType<typeof rows>[number]) => ({ key, answer });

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
        selection: null,
        onSelect: () => {},
      }),
      evidence,
      { path: "/group/$groupId/board", entry: `/group/${app}/board` },
    );
    await lookAt(board, (host) => {
      const box = host.querySelector('[data-zerops-surface="board-box"]');
      expect(rows(box).map(askOf)).toEqual(cards.get(app)?.map(askOf));
      expect(
        box?.querySelector('[data-zerops-row^="release:"] [data-zerops-primary-action]'),
      ).toBeNull();
      if (app === "postcards") {
        const production = host.querySelector('[data-zerops-place="production"]');
        expect(production?.textContent).toContain("v1.2.0 didn't go live");
        expect(production?.id).toBe("board-ask-release:v1.2.0");
        expect(production?.querySelector("[data-zerops-primary-action]")).not.toBeNull();
      }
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

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | waiting.add(ask.key); → if (row !== undefined) waiting.add(ask.key);
it("MN420: The Chat switch counts boxed asks outside its Mate, including a failed release", async () => {
  for (const [state, count] of [
    ["all-in-chat", 0],
    ["more-on-board", 2],
  ] as const) {
    await lookAt(stateElement(mainView, state), async (host) => {
      if (state === "more-on-board") {
        await act(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            }),
        );
      }
      const board = host.querySelector('[aria-label="Main view"] button[aria-pressed="false"]');
      expect(board, state).not.toBeNull();
      expect(board?.textContent?.match(/\d+$/u)?.[0], state).toBe(
        count === 0 ? undefined : String(count),
      );
    });
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/BoardList.tsx | const end = onOpen === undefined ? null : CHEVRON; → const end = onOpen === undefined ? null : <Button onClick={(event) => onOpen?.(event.currentTarget)}>Review</Button>;
it("MN426: Board work rows open their details without action buttons and the Ready head opens batch confirmation", async () => {
  const { props, evidence, route } = projectBoardFixtures["ready-batch"];
  function InteractiveBoard() {
    const [selection, onSelect] = useState<WorkSelection | null>(null);
    return createElement(BoardPage, { ...props, selection, onSelect });
  }
  await lookAt(
    legacyStateElement(createElement(InteractiveBoard), evidence, route),
    async (host) => {
      const box = host.querySelector('[data-zerops-surface="board-box"]')!;
      const rows = [...box.querySelectorAll("li[data-zerops-row]")];
      expect(rows).toHaveLength(3);
      expect(box.querySelectorAll("li[data-zerops-row] button")).toHaveLength(0);
      const first = rows[0]!.querySelector<HTMLElement>('[role="option"]');
      const title = first?.querySelector('[data-slot="row-title"]')?.textContent;
      expect(title).toBeTruthy();
      await act(() => first?.click());
      expect(host.querySelector('[data-slot="work-detail"] h2')?.textContent).toContain(title);
      const batch = box.querySelector<HTMLButtonElement>("button");
      expect(batch).not.toBeNull();
      await act(() => batch?.click());
      const step = document.querySelector('[data-slot="sheet-popup"]');
      expect(step?.querySelectorAll('ul[aria-label="Works in this batch"] li')).toHaveLength(3);
    },
  );
});

// witness: apps/web/src/components/zerops/projectAutomation/taskBoard.logic.ts | if (first === undefined || rest.length === 0) continue; → if (first === undefined || rest.length < 2) continue;
it("MN428: The Board folds two disconnected works from one repository into one reconnect step with both titles", async () => {
  for (const [fixture, parent, mayReconnect] of [
    ["github-disconnected", '[data-zerops-surface="board-box"]', true],
    ["github-disconnected-reader", 'section[data-zerops-board="Checked"]', false],
  ] as const) {
    await lookAt(stateElement(projectBoard, fixture), async (host) => {
      const rows = host.querySelectorAll(`${parent} [data-zerops-row]`);
      expect(rows).toHaveLength(2);
      const opener = host.querySelector<HTMLElement>(
        `${parent} [data-state="C13"] [role="option"]`,
      );
      expect(opener).not.toBeNull();
      await act(() => opener?.click());
      const step = document.querySelector('[data-slot="sheet-popup"]');
      const titles = Array.from(
        step?.querySelectorAll('li [data-slot="row-title"]') ?? [],
        (row) => row.textContent,
      );
      expect(titles.toSorted()).toEqual([
        "Keep unsent postcard drafts",
        "Search the postcard archive",
      ]);
      const reconnect =
        step?.querySelector<HTMLAnchorElement>('[data-slot="sheet-footer"] a') ?? null;
      if (mayReconnect) expect(new URLSearchParams(reconnect?.search).get("repo")).toBe("web");
      else expect(reconnect).toBeNull();
    });
  }
});
