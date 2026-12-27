// @vitest-environment happy-dom

import {
  harbor,
  otherProject,
  waiting,
} from "@t3tools/client-runtime/data/projections/project/__fixtures__/projectAccess";
import { projectAccessOf } from "@t3tools/client-runtime/data/projectAccess";
import { act, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { AccessView } from "./AccessView";
import { stateElement } from "~/design/mount";
import access from "~/design/project-access.flow";
import { accessRecovery, MERGING_CHOICES } from "~/design/project-access.fixtures";

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | panel={access.merging.canChange ? merging : undefined} → panel={undefined}
it("SNX12: Who merges and releases unfolds its choices in place under its row for those who may change them, opening no dialog.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(access, "mateweb-access")));
    const change = [...container.querySelectorAll<HTMLElement>("[aria-expanded]")].find(
      (element) => element.textContent === "Change…",
    );
    expect(change?.getAttribute("aria-expanded")).toBe("false");
    await act(() => change?.click());
    expect(change?.getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain(MERGING_CHOICES);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/zerops/projects/ProjectAccessChips.tsx | busy={activeChanges?.has(person.userId) === true} → busy={rows && activeChanges?.has(person.userId) === true}
it("SNX-ACCESS-WAIT: While a person's Production grant waits, only their Stage menu is held.", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(stateElement(access, "recovery"));
  const { people, changes } = accessRecovery.access;
  const stage =
    people.kind === "ready" && people.places.find(({ projectId }) => projectId === "stage")?.view;
  if (!stage || stage.kind !== "people") throw new Error("Missing Stage members");
  const target = changes[0]?.operation.userId;
  expect(stage.people.some((p) => p.userId === target && p.change !== null)).toBe(true);
  for (const person of stage.people) {
    if (person.change === null) continue;
    const menu = page.querySelector<HTMLButtonElement>(
      `#access-stage [aria-label="Change ${person.name}'s access"]`,
    );
    expect(menu?.disabled).toBe(person.userId === target);
  }
});

// witness: apps/web/src/components/settingsNext/access/AccessView.tsx | disabled={grantHeld || sending} → disabled={granting || sending}
it("SNX-ACCESS-GRANT: Another project's change holds a read grant but leaves Decline available.", () => {
  for (const [change, decline, grant] of [
    [otherProject, false, true],
    [waiting, true, true],
    [{ ...waiting, state: "failed" }, false, false],
  ] as const) {
    const page = document.createElement("div");
    const element = createElement(AccessView, {
      ...accessRecovery,
      access: projectAccessOf(
        { ...harbor, changes: [change] },
        { grants: true, requests: true, merging: true, invite: true },
      ),
    });
    page.innerHTML = renderToStaticMarkup(
      stateElement({ ...access, viewFor: () => ({ element, route: undefined }) }, "recovery"),
    );
    const buttons = [...page.querySelectorAll("button")];
    expect(buttons.find((button) => button.textContent === "Let them read")?.disabled).toBe(grant);
    expect(buttons.find((button) => button.textContent === "Decline")?.disabled).toBe(decline);
  }
});
