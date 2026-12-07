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
it("SNP+1: The project page stands the project's pill over its tabs, the project lit and the project's current Mate in it.", async () => {
  for (const state of ["overview-wizzard", "mates-wizzard", "code-wizzard"]) {
    expect(await drawn(state, pill)).toEqual({
      mate: expect.stringContaining("Amos"),
      here: "Wizzard",
    });
  }
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | mateRoute={search.mate} → mateRoute={undefined}
it("SNP+2: On a Mate's settings page the pill names that Mate, not the project's otherwise current one.", async () => {
  const overview = await drawn("overview-harbor", pill);
  const finch = await drawn("mate-harbor", pill);
  expect(overview.mate).toContain("Juno");
  expect(finch.mate).toContain("Finch");
  expect(finch.mate).not.toContain("Juno");
  expect(finch.here).toBe("Harbor shop");
});

// witness: apps/web/src/components/settingsNext/SettingsNext.tsx | const trail = usePageTrail({}); → const trail = usePageTrail({ here: groupName });
it("SNP+3: The project page's header and trail repeat no press the pill holds: no Board press, and the trail stops at Overview.", async () => {
  const page = await drawn("overview-wizzard", (container) => {
    const surface = container.querySelector('[data-zerops-surface="project-settings-next"]');
    return {
      boardLinks: surface?.querySelectorAll('a[href$="/board"]').length,
      steps: [...(surface?.querySelectorAll('[aria-label="Breadcrumb"] li') ?? [])].length,
      projectStep: surface?.querySelector('[aria-label="Breadcrumb"] [aria-current="page"]'),
    };
  });
  expect(page).toEqual({ boardLinks: 0, steps: 1, projectStep: null });
});

// witness: apps/web/src/components/settingsNext/mates/MateSettingsPage.tsx | { label: "Overview", onClick: () => void navigate({ to: "/zerops" }) }, → { label: "Overview", onClick: () => void navigate({ to: "/zerops" }) }, { label: projectName ?? "" },
it("SNP+4: On a Mate's settings page the trail names no project: Overview, then Mates.", async () => {
  const steps = await drawn("mate-harbor", (container) =>
    [...container.querySelectorAll('[aria-label="Breadcrumb"] li:not([aria-hidden])')].map(
      (step) => step.textContent,
    ),
  );
  expect(steps).toEqual(["Overview", "Mates"]);
});
