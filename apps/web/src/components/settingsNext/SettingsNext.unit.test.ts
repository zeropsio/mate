// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { stateElement } from "~/design/mount";
import home from "~/design/project-home.flow";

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

/** The project page's state as drawn, read by `read` before it unmounts. */
async function drawn<T>(state: string, read: (page: HTMLElement) => T): Promise<T> {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(home, state)));
    return read(container);
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
}

/** The pill's Mate part's name and the part lit as where the person stands. */
function pill(page: HTMLElement) {
  const bar = page.querySelector<HTMLElement>("[data-app-bar]");
  return {
    mate: bar?.querySelector("[data-app-bar-mate]")?.textContent ?? null,
    here: bar?.querySelector('[aria-current="page"]')?.getAttribute("aria-label") ?? null,
  };
}

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | page="project" → page="place"
it("SNP3: The project page stands the project's pill over its tabs, the project lit and the project's current Mate in it.", async () => {
  for (const state of ["overview-wizzard", "mates-wizzard", "code-wizzard"]) {
    expect(await drawn(state, pill)).toEqual({
      mate: expect.stringContaining("Amos"),
      here: "Wizzard",
    });
  }
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | mateRoute={search.mate} → mateRoute={undefined}
it("SNP4: On a Mate's settings page the pill names that Mate, not the project's otherwise current one.", async () => {
  const overview = await drawn("overview-harbor", pill);
  const finch = await drawn("mate-harbor", pill);
  expect(overview.mate).toContain("Juno");
  expect(finch.mate).toContain("Finch");
  expect(finch.mate).not.toContain("Juno");
  expect(finch.here).toBe("Harbor shop");
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | <nav aria-label="Project tabs" className="min-w-0"> → <h1>{groupName}</h1><nav aria-label="Project tabs" className="min-w-0">
it("SNP5: The project page starts with its tabs and repeats nothing the pill holds: no project title, no trail and no Board press, its actions at the tab row's end.", async () => {
  const page = await drawn("overview-wizzard", (container) => {
    const surface = container.querySelector('[data-zerops-surface="project-settings-next"]');
    return {
      first: surface?.firstElementChild?.getAttribute("aria-label"),
      titles: surface?.querySelectorAll("h1").length,
      trails: surface?.querySelectorAll('[aria-label="Breadcrumb"]').length,
      boardLinks: surface?.querySelectorAll('a[href$="/board"]').length,
      actions: surface?.querySelector('[aria-label="Project tabs"] [aria-label="Project actions"]')
        ?.tagName,
    };
  });
  expect(page).toEqual({
    first: "Project tabs",
    titles: 0,
    trails: 0,
    boardLinks: 0,
    actions: "BUTTON",
  });
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | {tab === "mates" && search.mate !== undefined ? ( → {tab === "mates" && search.mate !== undefined && search.mate === "" ? (
it("SNP6: A Mate's page stands under the project's pill and tabs, Mates active, and its sub-pages open in that column with a trail back to the Mate.", async () => {
  const tabs = (container: HTMLElement) => ({
    head: pill(container).here,
    active: container.querySelector('[aria-label="Project tabs"] [data-active-tab="true"]')
      ?.textContent,
  });
  const mate = await drawn("mate-harbor", (container) => ({
    ...tabs(container),
    finch: container
      .querySelector('[data-zerops-surface="project-settings-next"]')
      ?.textContent?.includes("Finch"),
  }));
  expect(mate).toEqual({ head: "Harbor shop", active: "Mates", finch: true });
  const tools = await drawn("mate-harbor-tools", (container) => ({
    ...tabs(container),
    trail: [
      ...container.querySelectorAll(
        '[data-settings-sub-page] [aria-label="Breadcrumb"] li:not([aria-hidden])',
      ),
    ].map((step) => step.textContent),
  }));
  expect(tools).toEqual({ head: "Harbor shop", active: "Mates", trail: ["Finch", "Tools"] });
});
