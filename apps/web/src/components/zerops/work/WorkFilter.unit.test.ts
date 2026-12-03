// @vitest-environment happy-dom
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { mineWorkFixture, workFixture } from "~/design/work/fixtures";
import pageStates from "~/design/work/page.states";
import { useRightPanelStore, type WorkTab } from "~/rightPanelStore";

import { WorkBubble } from "./WorkBubble";
import { WorkPage } from "./WorkPage";

const store = useRightPanelStore;
const actEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean | undefined;
};
const previousActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  store.setState(store.getInitialState(), true);
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
});

function render(element: ReactElement) {
  act(() => root.render(element));
}

function press(selector: string) {
  act(() => host.querySelector<HTMLButtonElement>(selector)!.click());
}

const everyone = '[data-slot="toggle-group"] button:first-child';
const mine = '[data-slot="toggle-group"] button:last-child';
const rows = () => host.querySelectorAll('[data-slot="row"]').length;
const bubbleCounts = () =>
  Array.from(host.querySelectorAll('[data-work-bubble] button [data-slot="badge"]'), (badge) =>
    Number(badge.textContent),
  );

// witness: apps/web/src/components/zerops/work/WorkFilter.tsx | if (!hasOthers) return null; → if (!hasOthers && mine) return null;
it("WK39: The Work filter is absent when the application only lists the reader's work", () => {
  render(pageStates["page-counts"]);
  expect(rows()).toBe(6);
  expect(host.querySelector(everyone)).toBeNull();
});

// witness: apps/web/src/components/zerops/work/WorkFilter.tsx | choice === "mine" → choice === "everyone"
it("WK40: Choosing Mine scopes personal Work counts and keeps the full HQ offer in the tab and bubble", () => {
  const { app, evidence } = mineWorkFixture;
  const groupId = app.id;
  const threadRef = {
    environmentId: EnvironmentId.make("work-design"),
    threadId: ThreadId.make("switch-filter"),
  };
  store.getState().setWorkMine("another-app", true);
  render(
    legacyStateElement(
      createElement(
        Fragment,
        null,
        createElement(WorkPage, { target: { groupId, tab: "draft" }, threadRef }),
        createElement(WorkBubble, { app: app.name, groupId, onOpen: () => {} }),
      ),
      evidence,
    ),
  );
  expect(host.querySelector(everyone)?.getAttribute("aria-pressed")).toBe("true");
  expect(rows()).toBe(8);
  expect(bubbleCounts()).toEqual([8, 6, 6]);

  press(mine);
  expect(bubbleCounts()).toEqual([4, 2, 6]);
  const tabs: ReadonlyArray<WorkTab> = ["draft", "preview", "stage", "production"];
  const visible = tabs.map((tab) => {
    press(`[data-tab-id="${tab}"] button`);
    expect(host.querySelector(mine)?.getAttribute("aria-pressed")).toBe("true");
    return rows();
  });
  expect(visible).toEqual([4, 2, 6, 2]);

  const colleague = mineWorkFixture.changes.find(({ number }) => number === 13)!;
  const work = { repository: colleague.repo, number: colleague.number };
  act(() => store.getState().openWork(threadRef, { groupId, tab: "draft", work }));
  expect(host.querySelector(mine)).toBeNull();
  expect(host.textContent).toContain(colleague.title);
  act(() => store.getState().openWork(threadRef, { groupId, tab: "draft" }));

  press(everyone);
  expect(rows()).toBe(8);
  expect(bubbleCounts()).toEqual([8, 6, 6]);
  expect(store.getState().workByGroupId["another-app"]?.mine).toBe(true);
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | phase.count !== 1 → phase.count <= 1
it("WK62: The tab and bubble both open a phase's only active work directly", () => {
  const { app, changes, evidence } = workFixture({ draft: 1, queued: 1 });
  const groupId = app.id;
  const threadRef = {
    environmentId: EnvironmentId.make("work-design"),
    threadId: ThreadId.make("work-press"),
  };
  const list = { groupId, tab: "draft" } as const;
  render(
    legacyStateElement(
      createElement(
        Fragment,
        null,
        createElement(WorkPage, { target: list, threadRef }),
        createElement(WorkBubble, {
          app: app.name,
          groupId,
          onOpen: (tab, work) =>
            store
              .getState()
              .openWork(threadRef, { groupId, tab, ...(work === undefined ? {} : { work }) }),
        }),
      ),
      evidence,
    ),
  );

  for (const selector of [
    '[data-tab-id="draft"] button',
    '[data-work-bubble] button[aria-label^="Working on 1"]',
  ]) {
    expect(rows()).toBe(2);
    press(selector);
    expect(host.querySelector('section[aria-label="Work"] h2')?.textContent).toContain(
      changes[0]!.title,
    );
    act(() => store.getState().openWork(threadRef, list));
  }
});
