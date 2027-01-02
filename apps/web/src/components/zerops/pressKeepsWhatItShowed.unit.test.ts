// @vitest-environment happy-dom

import { OperationStopped } from "@t3tools/client-runtime/data";
import { CHANGED_SINCE_SEEN } from "@t3tools/client-runtime/zerops/hq";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";

import { GitStorageFigure } from "~/components/zerops/gitBrowser/GitStorageFigure";
import { weather } from "~/design/project-code.fixtures";
import { mirrorAuthorityLine } from "~/zerops/gitAuthority";
import { NOW } from "~/design/time.fixtures";
import { Dialog, DialogPopup } from "~/components/ui/dialog";

import { RepositoryUpkeepView } from "./github/RepositoryUpkeep";
import { GitEnvironmentForm } from "./GitEnvironmentForm";
import { KeptCodeQuestion } from "./KeptCodeQuestion";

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

async function mounted(run: (render: (element: ReactNode) => Promise<void>) => Promise<void>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await run(async (element) => act(async () => root.render(element)));
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
}
const button = (words: string) =>
  [...document.body.querySelectorAll("button")].find((each) => each.textContent?.trim() === words);
const press = (words: string) => act(async () => button(words)?.click());

// witness: packages/client-runtime/src/zerops/repoState.ts | shown.remote?.url === entry.remote?.url → shown.remote?.repositoryId === entry.remote?.repositoryId
it("MN-PANEL-SEEN: An open Disconnect panel withdraws its press when the repository address changes", async () => {
  const at = (url: string) => ({
    ...weather,
    remote: {
      url,
      repositoryId: "7",
      keptAt: "2026-11-01T00:00:00Z",
      keptBy: "Alex",
      expiresAt: null,
      invalidSince: null,
      via: "token" as const,
      githubAppId: null,
    },
  });
  const sent: Array<string | undefined> = [];
  const view = (url: string) =>
    createElement(RepositoryUpkeepView, {
      actions: {
        sendDisconnect: (shown) => {
          sent.push(shown.remote?.url);
          return { requestId: "r1", sent: Promise.resolve() };
        },
      },
      admin: true,
      apps: null,
      arrival: "disconnect",
      dependencies: [],
      entry: at(url),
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
      writes: true,
      children: ({ menu }) => createElement("div", null, menu),
    });
  await mounted(async (render) => {
    await render(view("https://github.com/o/old.git"));
    expect(button("Disconnect")).toBeDefined();
    await render(view("https://github.com/o/new.git"));
    expect(button("Disconnect")).toBeUndefined();
    await press("Disconnect");
  });
  expect(sent).toEqual([]);
});

// witness: apps/web/src/components/zerops/GitEnvironmentForm.tsx | opened.existing?.remote ?? null → repository.existing?.remote ?? null
it("MN-TESTPINNED: The environment form tests a token against the connection its token step opened on, and a refused token stays typed; breaks: a token replaces the one another admin saved meanwhile, or its person types it again", async () => {
  const at = (keptAt?: string) => ({
    ...weather,
    remote:
      keptAt === undefined
        ? null
        : {
            url: "https://github.com/acme/weather",
            repositoryId: "7",
            keptAt,
            keptBy: "Alex",
            expiresAt: null,
            invalidSince: null,
            via: "token" as const,
            githubAppId: null,
          },
  });
  const sent: Array<readonly [replace: boolean, keptAt: string | undefined]> = [];
  const answers = [
    () => Promise.reject(new Error(CHANGED_SINCE_SEEN)),
    () => Promise.resolve({ ok: false as const, reason: "The remote refused the token." }),
  ];
  const view = (keptAt?: string) =>
    createElement(Dialog, {
      open: true,
      onOpenChange: () => {},
      children: createElement(
        DialogPopup,
        null,
        createElement(GitEnvironmentForm, {
          address: "github.com/acme/weather",
          defaultName: "Kettle - production",
          groupName: "Kettle",
          offered: { add: true, connect: true, replace: true },
          onAdded: () => {},
          onBack: () => {},
          onCancel: () => {},
          repos: [at(keptAt)],
          setup: {
            connect: (_repo, _url, _token, replace, shown) => {
              sent.push([replace, shown?.keptAt]);
              return answers.shift()!();
            },
            preview: async () => [],
            add: async () => {},
          },
          takenNames: [],
          tier: "production",
        }),
      ),
    });
  const field = () => document.body.querySelector<HTMLInputElement>("input[data-secret]")!;
  await mounted(async (render) => {
    await render(view());
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        field(),
        "typed",
      );
      field().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await render(view("2026-12-01T00:00:00Z"));
    await press("Test");
    expect(sent).toEqual([[false, undefined]]);
    expect(document.body.textContent).toContain(CHANGED_SINCE_SEEN);
    expect(field().value).toBe("typed");
    await press("Test");
    expect(sent[1]).toEqual([true, "2026-12-01T00:00:00Z"]);
    expect(field().value).toBe("typed");
  });
});

// witness: apps/web/src/components/zerops/GitEnvironmentForm.tsx | if (connected) setStep("branch"); → void 0;
it("MN-CONNECTEDSTART: The environment form opened on a repository GitHub's app reaches starts at its branch, and never on main; breaks: a person is asked for a token nothing needs, or a production on main stops HQ bringing main to GitHub", async () => {
  // witness: apps/web/src/components/zerops/GitEnvironmentForm.logic.ts | via === "app" ? "production" : "main" → "main"
  // witness: apps/web/src/components/zerops/GitEnvironmentForm.tsx | ?.remote?.via !== "app" ? → ? true :
  const mainHead = "1".repeat(40);
  const remote = {
    url: "https://github.com/acme/weather",
    repositoryId: "7",
    keptAt: "2026-12-01T00:00:00Z",
    keptBy: "Alex",
    expiresAt: null,
    invalidSince: null,
    via: "app" as const,
    githubAppId: 4,
  };
  const read: string[] = [];
  let left = 0;
  const view = (repos: ReadonlyArray<RepoListEntry> | undefined) =>
    createElement(Dialog, {
      open: true,
      onOpenChange: () => {},
      children: createElement(
        DialogPopup,
        null,
        createElement(GitEnvironmentForm, {
          address: "github.com/acme/weather",
          defaultName: "Kettle - production",
          groupName: "Kettle",
          offered: { add: true, connect: true, replace: true },
          onAdded: () => {},
          onBack: () => {
            left += 1;
          },
          onCancel: () => {},
          repos,
          setup: {
            connect: () => Promise.reject(new Error("no token was asked for")),
            preview: async (branch) => {
              read.push(branch);
              return [
                {
                  repo: weather.name,
                  remote: { url: remote.url, repositoryId: remote.repositoryId },
                  branch,
                  mainHead,
                  remoteHead: null,
                  changedFiles: 3,
                  seed: false,
                  ci: {
                    checks: "missing" as const,
                    statuses: "missing" as const,
                    actions: "missing" as const,
                  },
                },
              ];
            },
            add: async () => {},
          },
          takenNames: [],
          tier: "production",
        }),
      ),
    });
  await mounted(async (render) => {
    await render(view(undefined));
    await render(view([{ ...weather, mainHead, remote }]));
    expect(document.body.querySelector("input[data-secret]")).toBeNull();
    expect(read).toEqual(["production"]);
    expect(document.body.textContent).toContain("The first push creates production with 3 files.");
    expect(document.body.textContent).not.toContain("Add it to the token");
    await press("Back");
    expect(left).toBe(1);
  });
});

// witness: apps/web/src/components/zerops/GitEnvironmentForm.tsx |   setToken(""); →   void 0;
it("MN-TOKENREPO: The environment form asks for a token again after its person goes back and names another repository; breaks: one host's token goes to another", async () => {
  const sent: string[] = [];
  const type = (selector: string, value: string) =>
    act(async () => {
      const input = document.body.querySelector<HTMLInputElement>(selector)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await mounted(async (render) => {
    await render(
      createElement(Dialog, {
        open: true,
        onOpenChange: () => {},
        children: createElement(
          DialogPopup,
          null,
          createElement(GitEnvironmentForm, {
            defaultName: "Kettle - production",
            groupName: "Kettle",
            offered: { add: true, connect: true, replace: true },
            onAdded: () => {},
            onCancel: () => {},
            repos: [{ ...weather, remote: null }],
            setup: {
              connect: async (_repo, url) => {
                sent.push(url);
                return { ok: false as const, reason: "The remote refused the token." };
              },
              preview: async () => [],
              add: async () => {},
            },
            takenNames: [],
            tier: "production",
          }),
        ),
      }),
    );
    await type("input[placeholder]", "github.com/acme/weather");
    await press("Continue");
    await type("input[data-secret]", "for-github");
    await press("Test");
    await press("Back");
    await type("input[placeholder]", "git.example.com/acme/weather");
    await press("Continue");
    expect(document.body.querySelector<HTMLInputElement>("input[data-secret]")!.value).toBe("");
    await press("Test");
    expect(sent).toEqual(["https://github.com/acme/weather"]);
  });
});

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | if (answer.ok) onDone(); → setToken(""); if (answer.ok) onDone();
it("MN-REPLACEPINNED: Replace token sends the connection its panel opened on, a refused token stays typed there, and none is sent to another address; breaks: a token replaces the one another admin saved meanwhile, its person types it again, or another host gets it", async () => {
  const at = (keptAt: string, url = "https://github.com/acme/weather") => ({
    ...weather,
    remote: {
      url,
      repositoryId: "7",
      keptAt,
      keptBy: "Alex",
      expiresAt: null,
      invalidSince: null,
      via: "token" as const,
      githubAppId: null,
    },
  });
  const sent: Array<readonly [keptAt: string | undefined, token: string]> = [];
  const answers = [
    () => Promise.reject(new OperationStopped(CHANGED_SINCE_SEEN, "conflict")),
    () => Promise.resolve({ ok: false as const, reason: "The remote refused the token." }),
  ];
  const view = (entry: ReturnType<typeof at>) =>
    createElement(RepositoryUpkeepView, {
      actions: {
        replaceToken: (shown, token) => {
          sent.push([shown.remote?.keptAt, token]);
          return answers.shift()!();
        },
      },
      admin: true,
      apps: null,
      dependencies: [],
      entry,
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
      writes: true,
      children: ({ menu }) => createElement("div", null, menu),
    });
  const field = () =>
    document.body.querySelector<HTMLInputElement>("input[type=password], input[data-secret]");
  const [old, newer] = ["2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z"];
  await mounted(async (render) => {
    await render(view(at(old)));
    await act(async () =>
      document.body.querySelector<HTMLElement>("[aria-label='More for weather']")!.click(),
    );
    await act(async () =>
      [...document.body.querySelectorAll<HTMLElement>("[role=menuitem]")]
        .find((each) => each.textContent === "Replace token…")!
        .click(),
    );
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        field(),
        "typed",
      );
      field()!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await render(view(at(newer)));
    await press("Verify and keep token");
    expect(sent).toEqual([[old, "typed"]]);
    expect(document.body.textContent).toContain(CHANGED_SINCE_SEEN);
    expect(field()?.value).toBe("typed");
    await press("Verify and keep token");
    expect(sent[1]).toEqual([newer, "typed"]);
    expect(document.body.textContent).toContain("The remote refused the token.");
    expect(field()?.value).toBe("typed");
    await render(view(at(newer, "https://gitlab.com/acme/weather")));
    expect(button("Verify and keep token")).toBeUndefined();
  });
});

// witness: apps/web/src/components/zerops/KeptCodeQuestion.tsx | (changed ? CHANGED_SINCE_SEEN : null) → null
it("MN-KEPT-TOLD: A confirm of Delete code that closes because the question is asked anew says that it changed, until the person presses again; breaks: the confirm, or HQ's refusal, vanishes and nobody says why", async () => {
  const view = (askedAt: string) =>
    createElement(KeptCodeQuestion, {
      view: {
        question: {
          appId: "shop",
          appName: "Shop",
          projectId: "shop-project",
          projectName: null,
          askedAt,
          repos: ["site"],
          setup: false,
          environments: [],
        },
        deletes: { repos: ["site"], setup: false, environments: [] },
        requestId: askedAt,
        pending: false,
        message: null,
      },
      answer: async () => {},
      children: ({ presses, lines }) => createElement("div", null, lines, presses),
    });
  const told = () => document.body.textContent?.includes(CHANGED_SINCE_SEEN);
  await mounted(async (render) => {
    await render(view("2026-12-01T00:00:00Z"));
    await press("Delete code…");
    expect(told()).toBe(false);
    await render(view("2026-12-02T00:00:00Z"));
    expect(told()).toBe(true);
    await press("Delete code…");
    expect(told()).toBe(false);
  });
});

// witness: apps/web/src/components/zerops/KeptCodeQuestion.tsx | const confirmDelete = confirmed === view.question.askedAt; → const confirmDelete = confirmed !== null;
it("MN-KEPT-SEEN: The confirm of Delete code closes once the question is asked anew; breaks: Delete code answers a question its person never read", async () => {
  const view = (askedAt: string) =>
    createElement(KeptCodeQuestion, {
      view: {
        question: {
          appId: "shop",
          appName: "Shop",
          projectId: "shop-project",
          projectName: null,
          askedAt,
          repos: ["site"],
          setup: false,
          environments: [],
        },
        deletes: { repos: ["site"], setup: false, environments: [] },
        requestId: askedAt,
        pending: false,
        message: null,
      },
      answer: async () => {},
      children: ({ presses, lines }) => createElement("div", null, lines, presses),
    });
  await mounted(async (render) => {
    await render(view("2026-12-01T00:00:00Z"));
    await press("Delete code…");
    expect(button("Delete code")).toBeDefined();
    await render(view("2026-12-02T00:00:00Z"));
    expect(button("Delete code")).toBeUndefined();
    expect(button("Delete code…")).toBeDefined();
  });
});

/** A repository page's upkeep as its frame places it: the ⋯ menu, then its standing's fix and note. */
function upkeepHead(writes: boolean) {
  return createElement(RepositoryUpkeepView, {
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
    children: ({ menu, standing }) =>
      createElement("div", { "data-head": "" }, menu, standing?.fix, standing?.note),
  });
}

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | return input.writes ? press("Connect to GitHub", input.onConnect) : null; → return press("Connect to GitHub", input.onConnect);
it("MN-CONNECT-OFFER: A repository kept in Mate offers Connect to GitHub… on its page to who may change remotes, and tells anyone else who can.", async () => {
  for (const writes of [true, false])
    await mounted(async (render) => {
      await render(upkeepHead(writes));
      const head = document.body.querySelector("[data-head]")!;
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
    });
});

/** A repository page's About as its frame places it: the figure with the upkeep's limit press. */
function upkeepAbout(sets: boolean) {
  const GiB = 2 ** 30;
  // 4.71 GiB of 5: near the limit, where the figure says the limit's rule.
  const usedBytes = 5_057_323_827;
  const figure = { usedBytes, limitBytes: 5 * GiB, large: true, routeBodyLimitBytes: null };
  return createElement(RepositoryUpkeepView, {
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
    homeStorage: figure,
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
          createElement(GitStorageFigure, { limit, storage: figure, view: storage }),
        ),
      ),
  });
}

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | const limitOffered = storage.offer.kind === "allowed" && storage.set !== undefined; → const limitOffered = storage.set !== undefined;
it("MN-LIMIT-OFFER: A repository's About offers Change limit… beside its storage figure, with what Zerops bills for it per 30 days, to who may set its limit and to nobody else, and its dialog says the price and, once, that a push at the limit is refused while reading works; breaks: a reader is offered a limit HQ refuses them, who sets the limit does it without its price, or a nearly full repository's dialog says the limit's rule twice.", async () => {
  for (const sets of [true, false])
    await mounted(async (render) => {
      await render(upkeepAbout(sets));
      const about = document.body.querySelector("[data-about]")!;
      const press = [...about.querySelectorAll("button")].find(
        (each) => each.textContent === "Change limit…",
      );
      expect(press !== undefined, String(sets)).toBe(sets);
      expect(about.textContent?.includes("$0.10 per 30 days"), String(sets)).toBe(sets);
      const menu = document.body.querySelector<HTMLButtonElement>(
        `[aria-label="More for ${weather.name}"]`,
      );
      if (menu !== null) await act(async () => menu.click());
      expect(
        [...document.querySelectorAll('[data-slot="menu-item"]')].some((item) =>
          item.textContent?.includes("limit"),
        ),
      ).toBe(false);
      if (press === undefined) return;
      await act(async () => press.click());
      const dialog = document.querySelector('[role="dialog"]')?.textContent ?? "";
      expect(dialog).toContain("$0.10 per 30 days");
      expect(dialog.split("At the limit a push is refused; reading still works.").length).toBe(2);
    });
});
