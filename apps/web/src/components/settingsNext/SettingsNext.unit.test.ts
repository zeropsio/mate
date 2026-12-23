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
async function drawn<T>(state: string, read: (page: HTMLElement) => T | Promise<T>): Promise<T> {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(home, state)));
    return await read(container);
  } finally {
    await act(() => root.unmount());
    container.remove();
  }
}

/** The pill's Mate part's name and the part lit as where the person stands, by its accessible name. */
function pill(page: HTMLElement) {
  const bar = page.querySelector<HTMLElement>("[data-app-bar]");
  return {
    mate: bar?.querySelector("[data-app-bar-mate]")?.textContent ?? null,
    here: bar?.querySelector('[aria-current="page"]')?.getAttribute("aria-label") ?? null,
  };
}

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | page="project" → page="place"
it("SNP3: The project page stands the project's pill over its page, the project lit and the project's current Mate in it.", async () => {
  for (const state of ["overview-kettle", "mates-kettle", "code-kettle"]) {
    expect(await drawn(state, pill)).toEqual({
      mate: expect.stringContaining("Amos"),
      here: expect.stringContaining("Kettle"),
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
  expect(finch.here).toContain("Harbor shop");
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | data-zerops-surface="project-back" → data-zerops-surface="project-gone"
it("SNP5: The project page is a signpost with no title row: no title, no Board press, no trail, no tab row and no way back; a part opened from it carries one press back to the project.", async () => {
  const head = (container: HTMLElement) => {
    const surface = container.querySelector('[data-zerops-surface="project-settings-next"]');
    return {
      titles: [...(surface?.querySelectorAll("h1") ?? [])].map((title) => title.textContent),
      trails: surface?.querySelectorAll('[aria-label="Breadcrumb"]').length,
      boardLinks: surface?.querySelectorAll('a[href$="/board"]').length,
      tabRows: surface?.querySelectorAll('[aria-label="Project tabs"]').length,
      back: [...(surface?.querySelectorAll('[data-zerops-surface="project-back"]') ?? [])].map(
        (press) => press.getAttribute("href"),
      ),
    };
  };
  expect(await drawn("overview-kettle", head)).toEqual({
    titles: [],
    trails: 0,
    boardLinks: 0,
    tabRows: 0,
    back: [],
  });
  expect((await drawn("code-kettle", head)).back).toEqual([
    expect.stringMatching(/^\/group\/[^/]+\/settings$/),
  ]);
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | {tab === "mates" && search.mate !== undefined ? ( → {tab === "mates" && search.mate !== undefined && search.mate === "" ? (
it("SNP6: A Mate's page stands under the project's pill with its way back to the project, and its sub-pages open in that column with a trail back to the Mate.", async () => {
  const tabs = (container: HTMLElement) => ({
    head: pill(container).here,
    back: container.querySelector('[data-zerops-surface="project-back"]')?.textContent,
  });
  const mate = await drawn("mate-harbor", (container) => ({
    ...tabs(container),
    finch: container
      .querySelector('[data-zerops-surface="project-settings-next"]')
      ?.textContent?.includes("Finch"),
  }));
  expect(mate).toEqual({
    head: expect.stringContaining("Harbor shop"),
    back: "Harbor shop",
    finch: true,
  });
  const tools = await drawn("mate-harbor-tools", (container) => ({
    ...tabs(container),
    trail: [
      ...container.querySelectorAll(
        '[data-settings-sub-page] [aria-label="Breadcrumb"] li:not([aria-hidden])',
      ),
    ].map((step) => step.textContent),
  }));
  expect(tools).toEqual({
    head: expect.stringContaining("Harbor shop"),
    back: "Harbor shop",
    trail: ["Finch", "Tools"],
  });
});

/** The overview's presses, under its project settings, as drawn now. */
function generalPresses(page: HTMLElement) {
  const body = page.querySelector<HTMLElement>("[data-settings-general]");
  return [...(body?.querySelectorAll("button, a") ?? [])].map((press) => press.textContent);
}

/** Opens the overview's Advanced fold, as a person's press on its heading. */
async function openAdvanced(page: HTMLElement) {
  const fold = [...page.querySelectorAll<HTMLElement>("[data-settings-general] button")].find(
    (press) => press.textContent === "Advanced",
  );
  await act(async () => fold?.click());
}

/** The overview's project settings as drawn: its presses with Advanced shut, then its name and last presses opened. */
async function general(page: HTMLElement) {
  const shut = generalPresses(page);
  await openAdvanced(page);
  return {
    shut,
    named: page.querySelector("[data-settings-general]")?.textContent?.includes("Kettle") ?? false,
    last: generalPresses(page).slice(-2),
  };
}

// witness: apps/web/src/components/zerops/FollowSettings.tsx | {children} → {null}
it("SNP7: The overview folds the project's name, its Rename… press and Delete project… shut under Advanced, after the rules After Accept and After Merge.", async () => {
  const drawnGeneral = await drawn("overview-kettle", general);
  expect(drawnGeneral).toEqual({
    shut: ["Advanced"],
    named: true,
    last: ["Rename…", "Delete project…"],
  });
});

// witness: apps/web/src/components/settingsNext/GeneralSection.tsx | to="/projects/$projectKey/delete" → to="/projects/$projectKey"
it("SNP8: The overview's Delete project… opens the project's delete page.", async () => {
  const href = await drawn("overview-kettle", async (page) => {
    await openAdvanced(page);
    return [...page.querySelectorAll("[data-settings-general] a")]
      .find((press) => press.textContent === "Delete project…")
      ?.getAttribute("href");
  });
  expect(href).toBe("/projects/kettle/delete");
});
