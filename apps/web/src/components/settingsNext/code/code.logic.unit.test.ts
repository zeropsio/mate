// @vitest-environment happy-dom

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { GitStorageFigure } from "~/components/zerops/gitBrowser/GitStorageFigure";
import { mirrorAuthorityLine } from "~/zerops/gitAuthority";
import { RepositoryUpkeepView } from "~/components/zerops/github/RepositoryUpkeep";
import { stateElement } from "~/design/mount";
import { weather } from "~/design/project-code.fixtures";
import projectCode from "~/design/project-code.flow";
import { NOW } from "~/design/time.fixtures";

import { codeRepositories, codeRowOpens } from "./code.logic";

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | if (detailFailed) return { kind: "unavailable" }; → if (!detailFailed) return { kind: "unavailable" };
it("PCO2: Code distinguishes a pending repository read from a failed first read and keeps the repositories HQ already listed.", () => {
  expect(codeRepositories(undefined)).toEqual({ kind: "reading" });
  expect(codeRepositories(undefined, true)).toEqual({ kind: "unavailable" });
  expect(codeRepositories([])).toEqual({ kind: "rows", entries: [] });
  const shown = { ...weather, role: "project", github: null } as const;
  expect(codeRepositories([shown], true)).toEqual({
    kind: "rows",
    entries: [shown],
  });
});

// witness: packages/client-runtime/src/zerops/repoState.ts | const pushed = age === undefined ? undefined : `pushed ${age}`; → const pushed = undefined;
it("PCO4: A connected Code row shows the age of its recorded push.", async () => {
  const container = await renderCode();
  try {
    const rows = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')];
    expect(rows.find((row) => row.textContent?.includes("harbor-web"))?.textContent).toContain(
      "4 minutes ago",
    );
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | query: { view: "changes" }, → query: {},
it("PCO5: Every Code row leads to its repository in our Git, on Changes while the Mates' changes are open there, and its line counts them by standing.", async () => {
  expect(codeRowOpens(undefined)).toEqual({ query: {}, changes: undefined });
  expect(codeRowOpens({ open: 1, words: "Waiting for review" })).toEqual({
    query: { view: "changes" },
    changes: "1 open change · Waiting for review",
  });
  expect(codeRowOpens({ open: 3, words: "2 Waiting for review, 1 Failed" })).toEqual({
    query: { view: "changes" },
    changes: "3 open changes · 2 Waiting for review, 1 Failed",
  });
  const container = await renderCode();
  try {
    const links = [
      ...container.querySelectorAll<HTMLAnchorElement>(
        '[data-zerops-surface="project-code"] li a:not([target="_blank"])',
      ),
    ];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const url = new URL(link.href, "http://localhost");
      expect(url.searchParams.get("tab")).toBe("code");
      expect(link.textContent?.startsWith(url.searchParams.get("repo") ?? "∅")).toBe(true);
      expect(link.target).not.toBe("_blank");
    }
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/settingsNext/code/CodeSection.tsx | render={<RepositoryPageLink groupId={groupId} query={opens.query} repo={entry.name} />} → render={<span />}
it("PCO7: The Code list draws no press outside a row: each repository row is one press opening its repository's page, beside only the link to where its code goes, which leaves Mate.", async () => {
  const container = await renderCode();
  try {
    const rows = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')];
    // In sync, connected with a token, token refused, and kept in Mate: one row for each state.
    expect(rows.length).toBe(4);
    for (const row of rows) {
      const presses = [...row.querySelectorAll<HTMLElement>("a, button")];
      const inside = presses.filter((press) => press.getAttribute("target") !== "_blank");
      expect(inside.length).toBe(1);
      expect(inside[0]?.tagName).toBe("A");
      for (const out of presses.filter((press) => !inside.includes(press))) {
        expect(out.tagName).toBe("A");
      }
    }
  } finally {
    await unmountCode(container);
  }
});

// witness: packages/client-runtime/src/data/projections/project/repositoryLines.ts | const destinationHref = state.destination?.href; → const destinationHref = undefined;
it("PCO12: A Code row whose code also lives on GitHub links that repository's page there, opened beside Mate; breaks: from Code a person cannot reach the GitHub repository its code goes to.", async () => {
  const container = await renderCode();
  try {
    const rows = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')];
    const synced = rows.find((row) => row.textContent?.includes("harbor-web"));
    const out = synced?.querySelector<HTMLAnchorElement>('a[target="_blank"]');
    expect(out?.href).toBe("https://github.com/acme/harbor-web");
    const kept = rows.find((row) => row.textContent?.includes("Kept in Mate"));
    expect(kept?.querySelector('a[target="_blank"]')).toBeNull();
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | return input.writes ? press("Connect to GitHub", input.onConnect) : null; → return press("Connect to GitHub", input.onConnect);
it("PCO8: A repository kept in Mate offers Connect to GitHub… in its page head to who may change remotes, and tells anyone else who can.", async () => {
  for (const writes of [true, false]) {
    const container = await renderHead(writes);
    try {
      const head = container.querySelector("[data-head]")!;
      const trigger = head.querySelector<HTMLButtonElement>(
        `[aria-label="More for ${weather.name}"]`,
      );
      if (trigger !== null) await act(async () => trigger.click());
      const offered = [
        ...head.querySelectorAll("button"),
        ...document.querySelectorAll('[data-slot="menu-item"]'),
      ]
        .map((press) => press.textContent)
        .filter((words) => words?.startsWith("Connect to GitHub"));
      expect(offered, String(writes)).toEqual(
        writes ? ["Connect to GitHub", "Connect to GitHub…"] : [],
      );
      // Who can stands where the press would.
      expect(head.textContent?.includes("Only an Owner or Admin"), String(writes)).toBe(!writes);
    } finally {
      await unmountCode(container);
    }
  }
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | text: [storage.attention ?? undefined, changes, together ? undefined : line?.line, readersLine] → text: [changes, together ? undefined : line?.line, readersLine]
it('PCO9: A Code row shows its repository\'s size, and from 90 % of its limit its line leads with "Storage almost full" and how much of the limit it holds; breaks: a repository nearly at its limit reads like any other until its push is refused.', async () => {
  const container = await mount(stateElement(projectCode, "almost-full"));
  try {
    const lines = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')].map(
      (row) => row.textContent ?? "",
    );
    const rows = Object.fromEntries(
      ["harbor-web", "harbor-infra", "harbor-media"].map((name) => [
        name,
        lines.find((line) => line.startsWith(name)),
      ]),
    );
    expect(rows["harbor-web"]).toContain("1.68 GiB");
    expect(rows["harbor-infra"]).toContain("0 B");
    expect(rows["harbor-media"]).toContain("Storage almost full: 4.71 GiB of 5 GiB");
    expect(rows["harbor-web"]).not.toContain("Storage almost full");
    expect(rows["harbor-infra"]).not.toContain("Storage almost full");
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | const limitOffered = storage.offer.kind === "allowed" && storage.set !== undefined; → const limitOffered = storage.set !== undefined;
it("PCO10: A repository's About offers Change limit… beside its storage figure, with what Zerops bills for it per 30 days, to who may set its limit and to nobody else, and its dialog says the price and, once, that a push at the limit is refused while reading works; breaks: a reader is offered a limit HQ refuses them, who sets the limit does it without its price, or a nearly full repository's dialog says the limit's rule twice.", async () => {
  for (const sets of [true, false]) {
    const container = await renderAbout(sets);
    try {
      const about = container.querySelector("[data-about]")!;
      const press = [...about.querySelectorAll("button")].find(
        (each) => each.textContent === "Change limit…",
      );
      expect(press !== undefined, String(sets)).toBe(sets);
      expect(about.textContent?.includes("$0.10 per 30 days"), String(sets)).toBe(sets);
      const menu = container.querySelector<HTMLButtonElement>(
        `[aria-label="More for ${weather.name}"]`,
      );
      if (menu !== null) await act(async () => menu.click());
      expect(
        [...document.querySelectorAll('[data-slot="menu-item"]')].some((item) =>
          item.textContent?.includes("limit"),
        ),
      ).toBe(false);
      if (press === undefined) continue;
      await act(async () => press.click());
      const dialog = document.querySelector('[role="dialog"]')?.textContent ?? "";
      expect(dialog).toContain("$0.10 per 30 days");
      expect(dialog.split("At the limit a push is refused; reading still works.").length).toBe(2);
    } finally {
      await unmountCode(container);
    }
  }
});

const roots = new WeakMap<
  HTMLElement,
  { unmount: () => void; flag: PropertyDescriptor | undefined }
>();

async function renderCode() {
  return mount(stateElement(projectCode, "harbor-code"));
}

async function mount(element: ReactNode) {
  const flag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  roots.set(container, { unmount: () => root.unmount(), flag });
  await act(() => root.render(element));
  return container;
}

/** The repository page's head as the frame places its upkeep: the ⋯ menu beside the title, then the state line. */
async function renderHead(writes: boolean) {
  return mount(
    createElement(RepositoryUpkeepView, {
      actions: {},
      admin: writes,
      authority: writes
        ? null
        : mirrorAuthorityLine({ kind: "refused", reason: "not_structure_writer" }),
      apps: null,
      dependencies: [],
      entry: weather,
      now: NOW,
      onSetUpGithub: () => {},
      orgId: "org",
      orgName: "Org",
      pressState: { kind: "none" },
      project: "kettle",
      projectName: "Kettle",
      storage: {
        view: { state: "withheld" },
        offer: { kind: "refused", reason: "role" },
        set: undefined,
      },
      writes,
      children: ({ menu, status }) => createElement("div", { "data-head": "" }, menu, status),
    }),
  );
}

/** The repository page's About as the frame places it: the figure with the upkeep's limit press. */
async function renderAbout(sets: boolean) {
  const GiB = 2 ** 30;
  // 4.71 GiB of 5: near the limit, where the figure says the limit's rule.
  const usedBytes = 5_057_323_827;
  return mount(
    createElement(RepositoryUpkeepView, {
      actions: {},
      admin: sets,
      apps: null,
      dependencies: [],
      entry: weather,
      now: NOW,
      onSetUpGithub: () => {},
      orgId: "org",
      orgName: "Org",
      pressState: { kind: "none" },
      project: "kettle",
      projectName: "Kettle",
      homeStorage: { usedBytes, limitBytes: 5 * GiB, large: true, routeBodyLimitBytes: null },
      storage: {
        view: {
          state: "known",
          answer: {
            capGiB: 5,
            usedBytes,
            limitBytes: 5 * GiB,
            billedGiB: 5,
            priceUsdPer30Days: 0.1,
          },
          busy: false,
          failed: false,
        },
        offer: sets ? { kind: "allowed" } : { kind: "refused", reason: "role" },
        set: async () => {},
      },
      writes: sets,
      children: ({ menu, storage, limit }) =>
        createElement(
          "div",
          null,
          menu,
          createElement(
            "div",
            { "data-about": "" },
            createElement(GitStorageFigure, {
              limit,
              storage: { usedBytes, limitBytes: 5 * GiB, large: true, routeBodyLimitBytes: null },
              view: storage,
            }),
          ),
        ),
    }),
  );
}

async function unmountCode(container: HTMLElement) {
  const held = roots.get(container);
  await act(() => held?.unmount());
  container.remove();
  if (held?.flag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", held.flag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
}
