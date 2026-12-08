// @vitest-environment happy-dom

import { runDialog, type RunDialog } from "@t3tools/client-runtime/zerops";
import { ZeropsUserId, type ZeropsVersionRun } from "@t3tools/contracts";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { assert, expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { runVersionFixtures } from "~/design/run-version.fixtures";
import { RunVersionDialog } from "./RunVersionDialog";
import { fullRunOffer, runVersionStartSteps } from "./RunVersionDialog.logic.ts";

// witness: apps/web/src/components/zerops/RunVersionDialog.logic.ts | const current = phase === undefined ? -1 : RUN_PHASES.indexOf(phase); → const current = RUN_PHASES.indexOf(phase ?? "place");
it("MN270: Version start marks the dev-pool reservation running only after the Mate reports that phase", () => {
  const states = (phase: Parameters<typeof runVersionStartSteps>[0]) =>
    runVersionStartSteps(phase).map(({ id, state }) => [id, state]);
  expect(states(undefined).find(([, state]) => state === "running")).toBeUndefined();
  expect(states("place").find(([, state]) => state === "running")).toEqual(["place", "running"]);
  expect(states("checkout").slice(0, 2)).toEqual([
    ["place", "done"],
    ["checkout", "running"],
  ]);
});

// witness: apps/web/src/components/zerops/RunVersionDialog.logic.ts | const footer = state.placeFreed ? → const footer = !state.placeFreed ?
it("MN225: The full dialog names holders by title and offers Run it again only after a place is free", () => {
  const viewer = ZeropsUserId.make("ada");
  const dana = ZeropsUserId.make("dana");
  const layout = {
    id: "layout-run",
    person: viewer,
    change: 8,
    version: 2,
    commit: "layout-tree",
    origin: "layout-chat",
    state: "running",
    phase: "start",
    parts: [{ pool: "dev", alias: "dev-2", address: "https://layout.example.com" }],
  } satisfies ZeropsVersionRun;
  const colours = {
    ...layout,
    id: "colours-run",
    person: dana,
    change: 9,
    commit: "colours-tree",
    parts: [{ pool: "dev", alias: "dev-1", address: "https://colours.example.com" }],
  } satisfies ZeropsVersionRun;
  const cases = [
    {
      holder: { kind: "draft", alias: "dev-1", branch: "draft/footer" },
      label: { kind: "title", title: "Footer" },
      heldBy: { kind: "viewer" },
    },
    {
      holder: { kind: "draft", alias: "dev-1", branch: "work-in-progress" },
      label: { kind: "unsaved", mateName: "Wren" },
      heldBy: undefined,
    },
    {
      holder: { kind: "run", alias: "dev-1", run: colours.id },
      label: { kind: "title", title: "Colours" },
      heldBy: { kind: "colleague", name: "Dana" },
    },
  ];
  const namedDraft = {
    appId: "app",
    repo: "web",
    branch: "draft/footer",
    title: "Footer",
    authorUserId: viewer,
  };
  const reads = {
    runTitles: { [layout.id]: "Layout", [colours.id]: "Colours" },
    drafts: [{ ...namedDraft, repo: "api", title: "Other footer" }, namedDraft],
    leases: [
      {
        pool: "dev",
        alias: "dev-1",
        branch: "draft/footer",
        repo: "https://hq.example/git/app/web",
      },
    ],
    nameOf: (person: string) => (person === dana ? "Dana" : undefined),
  };

  for (const { holder, label, heldBy } of cases) {
    const blocked = {
      kind: "full",
      pools: [
        {
          pool: "dev",
          capacity: 2,
          free: 0,
          holders: [holder, { kind: "run", alias: "dev-2", run: layout.id }],
        },
      ],
    } satisfies RunDialog;
    for (const freed of [false, true]) {
      const state = runDialog(blocked, {
        kind: "stopped",
        runId: freed ? layout.id : "unrelated-run",
      });
      assert(state.kind === "full");
      const offer = fullRunOffer(state, "Wren", viewer, [layout, colours], reads);
      expect(offer.footer).toEqual(freed ? ["close", "again"] : ["close"]);
      expect(offer.rows).toEqual([
        { key: "dev/dev-1", label, heldBy, stop: undefined },
        ...(freed
          ? []
          : [
              {
                key: "dev/dev-2",
                label: { kind: "title", title: "Layout" },
                heldBy: undefined,
                stop: layout.id,
              },
            ]),
      ]);
      expect(runDialog(state, { kind: "again" })).toEqual(freed ? { kind: "confirm" } : blocked);
    }
  }
});

// witness: apps/web/src/components/zerops/RunVersionDialog.tsx | onOpenAddress(url); → onClose?.();
it("MN538: A running version's Open closes the run dialog and opens its address where the dialog's holder opens addresses", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const opened: string[] = [];
  let closed = 0;
  try {
    await act(() => {
      root.render(
        legacyStateElement(
          createElement(RunVersionDialog, {
            ...runVersionFixtures["H-running"],
            onClose: () => {
              closed += 1;
            },
            onOpenAddress: (url) => opened.push(url),
          }),
          { viewer: { user: null, activeOrganization: null } },
        ),
      );
    });
    const open = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Open",
    );
    assert(open !== undefined, "the running version offers Open");
    const address = open.parentElement?.querySelector("a")?.getAttribute("href");
    await act(() => open.click());
    expect(closed).toBe(1);
    expect(opened).toEqual([address]);
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
