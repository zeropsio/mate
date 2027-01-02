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
  for (const state of ["overview-kettle", "code-kettle"]) {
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

// witness: apps/web/src/components/settingsNext/PageTop.tsx | <PageHeader actions={press} back={back} help={help} tag={by} title={name} /> → <PageHeader actions={press} help={help} tag={by} title={name} />
it("SNP5: The project page is a signpost with no title row: no title, one way to its Board, no trail, no tab row and no way back; a page opened from it carries one press back to the project, on its own line.", async () => {
  const head = (container: HTMLElement) => {
    const surface = container.querySelector('[data-zerops-surface="project-settings-next"]');
    return {
      titles: [...(surface?.querySelectorAll("h1") ?? [])].map((title) => title.textContent),
      trails: surface?.querySelectorAll('[aria-label="Breadcrumb"]').length,
      boardLinks: surface?.querySelectorAll('a[href$="/board"]').length,
      tabRows: surface?.querySelectorAll('[aria-label="Project tabs"]').length,
      back: [...(surface?.querySelectorAll('[data-slot="page-header-back"]') ?? [])].map((press) =>
        press.getAttribute("href"),
      ),
    };
  };
  expect(await drawn("overview-kettle", head)).toEqual({
    titles: [],
    trails: 0,
    boardLinks: 1,
    tabRows: 0,
    back: [],
  });
  expect((await drawn("place-kettle", head)).back).toEqual([
    expect.stringMatching(/^\/group\/[^/]+\/settings$/),
  ]);
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | {tab === "mates" && search.mate !== undefined ? ( → {tab === "mates" && search.mate !== undefined && search.mate === "" ? (
it("SNP6: A Mate's page stands under the project's pill, and its pages below it open in that column on their own line, their name and a way back that leads to the Mate.", async () => {
  const tabs = (container: HTMLElement) => ({
    head: pill(container).here,
  });
  const mate = await drawn("mate-harbor", (container) => ({
    ...tabs(container),
    finch: container
      .querySelector('[data-zerops-surface="project-settings-next"]')
      ?.textContent?.includes("Finch"),
  }));
  expect(mate).toEqual({
    head: expect.stringContaining("Harbor shop"),
    finch: true,
  });
  const tools = await drawn("mate-harbor-tools", (container) => ({
    ...tabs(container),
    title: container.querySelector('[data-mate-page="agents"] h1')?.textContent,
    back: container
      .querySelector('[data-mate-page="agents"] [data-slot="page-header-back"]')
      ?.getAttribute("href"),
  }));
  expect(tools).toEqual({
    head: expect.stringContaining("Harbor shop"),
    title: "Finch’s agents",
    back: expect.stringMatching(/tab=mates&mate=harbor-finch$/u),
  });
});

// witness: apps/web/src/components/zerops/automation/AutomationSection.tsx | {automation.standing.kind === "none" ? ( → {automation.standing.kind === "none" ? null : automation.standing.kind === "none" ? (
it("SNP-AUTOMATION: Every project's page has its Automation: set up, it names what feeds it, and without any it offers who may to set it up; breaks: nothing on the page says that the project can take tasks by itself.", async () => {
  const automation = (page: HTMLElement) => {
    const section = page.querySelector('[data-zerops-surface="project-automation-section"]');
    return {
      feeds: ["The Board", "weather-requests"].filter((name) =>
        section?.textContent?.includes(name),
      ),
      setUp: [...(section?.querySelectorAll("a") ?? [])]
        .filter(({ textContent }) => textContent === "Set up")
        .map((press) => press.getAttribute("href")),
    };
  };
  const setUp = ["/group/kettle/settings?tab=automation"];
  expect(await drawn("overview-none", automation)).toEqual({ feeds: [], setUp });
  expect(await drawn("overview-member-none", automation)).toEqual({ feeds: [], setUp: [] });
  expect(await drawn("overview-running", automation)).toEqual({
    feeds: ["The Board", "weather-requests"],
    setUp: [],
  });
});

// witness: apps/web/src/components/zerops/project/ProjectPageBody.tsx | (member.automated ? [member.projectId ?? member.key] : [])), → (rows[member.projectId ?? member.key]?.automated ? [member.projectId ?? member.key] : [])),
it("SNP-AUTOMATED-COMING: An automated Mate still being made stands among the automated ones from its first row; breaks: it shows among the people's Mates and jumps to another section once HQ has placed it.", async () => {
  const where = (page: HTMLElement) => {
    const names = (rows: Element | null | undefined) =>
      ["Amos", "Kit", "Nova"].filter((name) => rows?.textContent?.includes(name));
    return {
      people: names(page.querySelector('[data-zerops-step="mates"]')),
      automated: names(page.querySelector('[data-zerops-surface="project-automation-section"]')),
    };
  };
  expect(await drawn("overview-partly", where)).toEqual({
    people: ["Amos"],
    automated: ["Kit", "Nova"],
  });
});

// witness: apps/web/src/components/settingsNext/code/SettingsRepositoryPage.tsx | const { all: repos } = useProjection( → const { shown: repos } = useProjection(
it("SNP-SETUP-FILES: The head of the project page's Code leads to the project's setup files, which open under the project as its code does; breaks: their page says they were deleted or the person's access was removed.", async () => {
  const links = await drawn("overview-kettle", (page) =>
    [...page.querySelectorAll('[data-zerops-surface="project-repositories"] a')]
      .map((link) => link.getAttribute("href"))
      .filter((href) => href?.endsWith("repo=group")),
  );
  expect(links).toEqual([
    expect.stringMatching(/^\/group\/[^/]+\/settings\?tab=code&repo=group$/u),
  ]);
  const clonable = (page: HTMLElement) =>
    [...page.querySelectorAll('[data-zerops-surface="repository-browser"] button')].some(
      (press) => press.textContent === "Clone",
    );
  for (const state of ["code-kettle", "setup-kettle"])
    expect([state, await drawn(state, clonable)]).toEqual([state, true]);
});

// witness: apps/web/src/components/settingsNext/ProjectSettingsPage.tsx | to="/projects/$projectKey/delete" → to="/projects/$projectKey"
it("SNP8: The project settings page's Delete… opens the project's delete page.", async () => {
  const href = await drawn("settings-kettle", (page) =>
    [...page.querySelectorAll('[data-zerops-surface="project-settings-page"] a')]
      .find((press) => press.textContent === "Delete…")
      ?.getAttribute("href"),
  );
  expect(href).toBe("/projects/kettle/delete");
});
