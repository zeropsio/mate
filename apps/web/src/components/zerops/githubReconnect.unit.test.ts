// @vitest-environment happy-dom

import { act, createElement, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { repositoryLinesOf } from "@t3tools/client-runtime/data/repositoryLines";
import { repoState } from "@t3tools/client-runtime/zerops/repoState";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import {
  connectProgress,
  heldOutOfReach,
  openingAccount,
  pickerAccounts,
  pickerRepositories,
  pickerRelationship,
  pickerRepository,
} from "./github/githubConnect.logic";
import { Dialog } from "../ui/dialog";
import {
  GithubConnectPickerView,
  GithubConnectReading,
  GithubRepositoryGone,
} from "./github/GithubConnectPicker";
import { FixButton, StateWords } from "./github/RepositoryUpkeep";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const app = {
  appId: 7,
  name: "Mate",
  slug: "mate",
  owner: "tea-co",
  ownerType: "Organization",
  botLogin: "mate[bot]",
  setUpBy: "u-dana",
  setUpAt: "2026-11-01T08:00:00.000Z",
  public: true,
  installUrl: "https://github.com/apps/mate/installations/new",
  appUrl: "https://github.com/apps/mate",
  installTrip: true,
  unanswered: 0,
} as const;

const installation = (account: string, repositories: ReadonlyArray<string>) =>
  ({
    installationId: account.length,
    appId: 7,
    account,
    accountType: "Organization",
    standing: "accepted",
    addedBy: "u-dana",
    manageUrl: `https://github.com/organizations/${account}/settings/installations/1`,
    createsRepositories: false,
    repositories: repositories.map((name, id) => ({
      id,
      fullName: `${account}/${name}`,
      private: true,
      defaultBranch: "main",
      usedBy: null,
      archived: false,
    })),
  }) as const;

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts |   if (reached) return null; →   if (!reached) return null;
it("MN-REACHAGAIN: Reconnecting a repository whose account no longer gives Mate's app access to it opens on that account and says the repository first, with where to give access again; one an account still reaches is listed as ever; breaks: Reconnect GitHub opens a picker that never mentions the repository that was connected", () => {
  const accounts = pickerAccounts(
    {
      kind: "ready",
      apps: [app],
      installations: [installation("bakery", ["site"]), installation("tea-co", ["tea-shop"])],
    },
    "u-dana",
    [],
  );
  const lost = "tea-co/shop";
  expect({
    opens: openingAccount(accounts, { repo: "appdev", held: lost, fresh: new Set() }),
    says: heldOutOfReach(accounts, lost)?.account?.installation.manageUrl ?? null,
    reached: heldOutOfReach(accounts, "tea-co/tea-shop"),
  }).toEqual({
    opens: "tea-co",
    says: "https://github.com/organizations/tea-co/settings/installations/1",
    reached: null,
  });
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | const inactive = repository.archived → const inactive = !repository.archived
it("MN-ARCHIVEDINACTIVE: A repository archived on GitHub is listed inactive with its reason, last, and never suggested, even named like the code; breaks: the picker suggests or lets the person press a repository HQ will refuse to connect", () => {
  const repository = (name: string, archived: boolean) => ({
    id: name.length,
    fullName: `tea-co/${name}`,
    private: true,
    defaultBranch: "main",
    usedBy: null,
    archived,
  });
  const [account] = pickerAccounts(
    {
      kind: "ready",
      apps: [app],
      installations: [
        {
          ...installation("tea-co", []),
          repositories: [repository("appdev", true), repository("shop", false)],
        },
      ],
    },
    "u-dana",
    [],
  );
  const rows = pickerRepositories({
    account: account!,
    project: "tea",
    repo: "appdev",
    relationship: pickerRelationship(undefined, []),
    fresh: new Set(),
    projectNameOf: () => undefined,
  });
  expect(rows.map((row) => [row.repository.fullName, row.inactive, row.suggested])).toEqual([
    ["tea-co/shop", null, false],
    ["tea-co/appdev", "Archived on GitHub", false],
  ]);
});

const archived = (mirror: RepoListEntry["mirror"]): RepoListEntry => ({
  role: "project",
  name: "appdev",
  mainHead: null,
  main: { branch: "main", head: null, movedAt: null, movedBy: null },
  updatedAt: "2026-12-01T08:00:00.000Z",
  remote: {
    url: "https://github.com/tea-co/shop.git",
    repositoryId: "7",
    keptAt: "2026-12-01T08:00:00.000Z",
    keptBy: "Dana",
    expiresAt: null,
    invalidSince: "2026-12-01T08:00:00.000Z",
    via: "app",
    githubAppId: 7,
    githubState: "archived",
  },
  ...(mirror === undefined ? {} : { mirror }),
});

const base = archived(undefined);
const remote = { ...base.remote!, repositoryId: "1", invalidSince: null, githubState: "present" };
const imported = { ...base, remote: null, follows: remote.url };
const connected = { ...imported, remote };

function pickerElement(
  entry: RepoListEntry | undefined,
  inUse = false,
  options: Partial<ComponentProps<typeof GithubConnectPickerView>> = {},
) {
  const installed = installation(app.owner, [base.name, "shop"]);
  const repositories = installed.repositories.map((repo) => ({
    ...repo,
    id: repo.id === 0 ? 3 : repo.id,
    usedBy:
      inUse && repo.fullName === `${app.owner}/shop`
        ? { application: "p", repo: base.name, githubAppId: app.appId }
        : null,
  }));
  return createElement(GithubConnectPickerView, {
    apps: { kind: "ready", apps: [app], installations: [{ ...installed, repositories }] },
    entry,
    project: "p",
    projectName: "p",
    repo: entry?.name ?? base.name,
    line: entry && lineOf(entry),
    rules: undefined,
    usedApps: [],
    viewerId: app.setUpBy,
    admin: true,
    orgName: undefined,
    nameOf: () => undefined,
    projectNameOf: () => undefined,
    authority: null,
    fresh: new Set<string>(),
    returned: null,
    press: { kind: "none" },
    installing: { kind: "idle" },
    density: "compact",
    actions: {
      connectViaApp: async () => null,
      install: async () => false,
      again: () => {},
      checking: false,
      leaving: () => {},
      dismiss: () => {},
    },
    ...options,
  });
}

function picker(entry: RepoListEntry | undefined, inUse = false) {
  return renderToStaticMarkup(pickerElement(entry, inUse));
}

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | connected === key || → mine || key === held ||
it("MN-IMPORTSOURCE: Connect suggests the source of a one-time import and marks it connected only while HQ records the remote", () => {
  const first = picker(imported);
  expect(first).toContain("Connect shop");
  expect(first).not.toContain("connected now");
  expect(picker(connected)).toContain("connected now");
  expect(picker(undefined, true)).toContain("connected now");
  expect(picker(imported, true)).not.toContain("connected now");
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | (mine && (relationship.kind === "connected" || relationship.kind === "unknown")) → (mine && relationship.kind === "unknown")
it("MN-RENAMEDREPO: Reconnect marks a repository renamed on GitHub as connected now, since HQ knows it by its id; breaks: the picker says Mate cannot reach the old name and marks nothing", () => {
  const renamed = {
    ...connected,
    remote: { ...remote, repositoryId: null, url: "https://github.com/tea-co/old.git" },
  };
  expect(picker(renamed, true)).toContain("connected now");
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | row.suggested && row.nameMatches && !row.current → row.suggested && !row.current
it("MN-IMPORTNAME: Connect shows a name match only when the suggested source shares the code repository's name", () => {
  expect(picker(imported)).not.toContain("name matches");
  expect(picker({ ...imported, name: "shop" })).toContain("name matches");
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | name === repo && role !== "setup") → name === repo && role === "project")
it("MN-PICKUTILITY: Connect a Mate asked for opens on a utility's copy the code list leaves out; breaks: the card says a repository HQ holds is no longer available", () => {
  const utility = { ...imported, role: "utility" as const, name: "mailpit", github: null };
  const read = { all: [utility], shown: [], onGithub: [] };
  expect(pickerRepository(read, "mailpit")).toBe(utility);
  expect(pickerRepository(read, "shop")).toBe("gone");
  expect(pickerRepository({ ...read, all: undefined }, "mailpit")).toBe("reading");
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | name === repo && role !== "setup") → name === repo && role !== undefined)
it("MN-PICKSETUP: Connect never opens on the setup repository; breaks: a person is offered GitHub for a repository HQ keeps to itself", () => {
  const setup = { ...imported, role: "setup" as const, name: "setup", github: null };
  const read = { all: [setup], shown: [], onGithub: [] };
  expect(pickerRepository(read, "setup")).toBe("gone");
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | GithubRepositoryGone({ footerEnd }: → GithubRepositoryGone({ other: footerEnd }:
it("MN-GONENOTNOW: A card whose repository was deleted meanwhile keeps its Not now; breaks: the card says the repository is gone and offers no way to answer", () => {
  const gone = createElement(GithubRepositoryGone, { footerEnd: "Not now" });
  expect(renderToStaticMarkup(gone)).toContain("Not now");
});

const lineOf = (entry: RepoListEntry) =>
  repositoryLinesOf([{ ...entry, github: null }], {
    now: 0,
    apps: null,
    orgName: undefined,
    offered: true,
  }).lines[0];

const progressOf = (entry: RepoListEntry) =>
  connectProgress({
    answered: true,
    entry,
    line: lineOf(entry),
    syncedAt: entry.mirror == null ? undefined : entry.mirror.syncedAt,
    rules: { kind: "read", governance: "no_ruleset" },
  });

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts |   if (input.line.tone !== undefined) →   if (input.line.tone === "warning")
it("MN-CONNECTARCHIVED: Connecting a repository archived on GitHub ends stopped, as its row says, never pushing main or in sync; breaks: the connect picker says In sync, or Pushing main forever, for a repository HQ will never push to", () => {
  expect([
    progressOf(archived(undefined)),
    progressOf(archived({ syncedAt: null, divergedSince: null })),
  ]).toEqual(["stopped", "stopped"]);
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | card: backPress, → card: start,
// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | card: tryNow, → card: tokenLink,
// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | card: connect, → card: tokenLink,
it("MN-ASKNOTOKEN: The card asking to copy a repository to GitHub never offers a token, and the repository's own page does; breaks: a person connects by token, nothing is copied and the card goes on asking", () => {
  const reach = { kind: "ready", apps: [app], installations: [] } as const;
  const cases: Record<string, Partial<ComponentProps<typeof GithubConnectPickerView>>> = {
    pick: {},
    noAccount: { apps: reach },
    notSetUp: { apps: { ...reach, apps: [] }, admin: false },
    unread: { apps: { kind: "unknown" } },
  };
  for (const [name, options] of Object.entries(cases)) {
    const drawn = (density: "compact" | "full") => {
      const host = document.createElement("div");
      const root = createRoot(host);
      const dialog = createElement(
        Dialog,
        { open: true, onOpenChange: () => {} },
        pickerElement(imported, false, { ...options, density }),
      );
      act(() => root.render(dialog));
      const text = host.textContent ?? "";
      act(() => root.unmount());
      return text;
    };
    expect(drawn("compact"), name).not.toMatch(/token/u);
    expect(drawn("full"), name).toMatch(/token/u);
  }
});

/** The picker's token step, whose every send HQ refuses; `sent`: each address and token it sent. */
function tokenStep() {
  const host = document.createElement("div");
  const root = createRoot(host);
  const sent: Array<readonly [url: string, token: string]> = [];
  act(() =>
    root.render(
      createElement(
        Dialog,
        { open: true, onOpenChange: () => {} },
        pickerElement(imported, false, {
          density: "full",
          actions: {
            connectToken: async (url, token) => {
              sent.push([url, token]);
              return "The remote refused the token.";
            },
            connectViaApp: async () => null,
            install: async () => false,
            again: () => {},
            checking: false,
            leaving: () => {},
            dismiss: () => {},
          },
        }),
      ),
    ),
  );
  const press = (words: string) =>
    act(() =>
      [...host.querySelectorAll("button")]
        .find((each) => each.textContent?.trim() === words)!
        .click(),
    );
  const type = (selector: string, value: string) => {
    const input = host.querySelector<HTMLInputElement>(selector)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    act(() => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const secret = "input[type=password], input[data-secret]";
  press("Use a token");
  return {
    sent,
    press,
    address: (value: string) => type("input[placeholder]", value),
    secret: (value: string) => type(secret, value),
    held: () => host.querySelector<HTMLInputElement>(secret)?.value,
    refused: () => expect.poll(() => host.textContent).toContain("The remote refused the token."),
    close: () => root.unmount(),
  };
}

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | const candidate = token; → const candidate = token; setToken("");
it("MN-CONNECTTYPED: A token GitHub refuses at a first connect stays typed beside the reason; breaks: its person types it again", async () => {
  const step = tokenStep();
  step.address("https://gitlab.com/acme/weather");
  step.secret("typed");
  step.press("Verify and connect");
  await step.refused();
  expect(step.sent).toEqual([["https://gitlab.com/acme/weather", "typed"]]);
  expect(step.held()).toBe("typed");
  step.close();
});

// witness: apps/web/src/components/zerops/github/GithubTokenFields.tsx | return host === draft.host ? { ...draft, url } : → return true ? { ...draft, url } :
it("MN-TOKENHOST: A typed token belongs to the host it was typed for, so another host in the address empties it and nothing is sent until one is typed again; breaks: GitHub's token goes to another host", async () => {
  const github = "https://github.com/acme/weather";
  const elsewhere = "https://git.example.com/acme/weather";
  const step = tokenStep();
  step.address(github);
  step.secret("for-github");
  step.press("Verify and connect");
  await step.refused();
  step.address("https://github.com/acme/other.git");
  expect(step.held()).toBe("for-github");
  step.address(elsewhere);
  expect(step.held()).toBe("");
  step.press("Verify and connect");
  // Back to the first host brings no token back.
  step.address(github);
  expect(step.held()).toBe("");
  expect(step.sent).toEqual([[github, "for-github"]]);
  // Typed before its address, a token belongs to the first repository named, and no later host.
  step.address("");
  step.secret("first");
  step.address(github);
  expect(step.held()).toBe("first");
  step.address(elsewhere);
  expect(step.held()).toBe("");
  step.address("github.com/acme/weather");
  step.secret("no-scheme");
  step.address(elsewhere);
  expect(step.held()).toBe("");
  step.address("git@github.com:acme/weather");
  step.secret("ssh");
  step.address(elsewhere);
  expect(step.held()).toBe("");
  // Another port is another host; the same host typed in capitals is not.
  step.secret("for-example");
  step.address("https://GIT.example.com/acme/weather");
  expect(step.held()).toBe("for-example");
  step.address("https://git.example.com:8443/acme/weather");
  expect(step.held()).toBe("");
  step.close();
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | if (blocked) { → if (blocked && working !== null) {
it("MN-CONNECTION: An open picker loses its connect press when the repository starts catching up on another device", () => {
  const entry = {
    ...connected,
    mirror: { syncedAt: base.updatedAt, divergedSince: null },
    connection: {
      stands: {
        word: "catching_up",
        label: "Catching up",
        line: "Reading.",
        moving: true,
        tone: "info",
        since: null,
        seen: null,
      },
      turn: "nobody",
      githubAppId: "7",
      installationId: null,
      account: null,
      may: [],
    },
  } as const;
  const host = document.createElement("div");
  const root = createRoot(host);
  const draw = (now: RepoListEntry) =>
    act(() => root.render(pickerElement(now, false, { initial: { picked: `${app.owner}/shop` } })));
  try {
    draw({ ...base, remote: null, connection: answer("mate_only", "Only in Mate", "connect") });
    expect(host.textContent).toContain("Connect shop");
    draw(entry);
    expect(host.textContent).toContain("Mate is catching up with GitHub");
    expect(host.textContent).not.toContain("Connect shop");
  } finally {
    root.unmount();
  }
  expect(progressOf(entry)).toBe("push");
});

function answer(word: string, label: string, act?: string) {
  return {
    stands: { word, label, line: "Reading.", moving: false, tone: "info", since: null, seen: null },
    turn: act ? "structure-writers" : "nobody",
    githubAppId: String(app.appId),
    installationId: null,
    account: null,
    may: act ? [{ act }] : [],
  } as const;
}

const replaced = {
  ...connected,
  connection: answer("replaced", "Repository changed", "reconnect"),
};

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | ? String(repository.id) === recorded → ? connected === key
it("MN-REUSEDNAME: Reconnect suggests the original repository after a rename and rejects a replacement at its old address", () => {
  const reused = { ...replaced, remote: { ...remote, repositoryId: "2" } };
  const page = picker(reused);
  expect(page).not.toContain("connected now");
  expect(page).not.toContain("Suggested");
  expect(page).not.toContain("Connect shop");
  const renamed = picker({ ...replaced, remote: { ...remote, repositoryId: "3" } });
  expect(renamed).toContain("connected now");
  expect(renamed).toContain("Connect appdev");
});

// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | (replaced || relationship.kind === "connected") → replaced
// witness: apps/web/src/components/zerops/github/githubConnect.logic.ts | inactive ?? (different → (different
// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | relationship.replaced || relationship.kind === "connected" → relationship.replaced
// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | input.entry?.remote == null && →
// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | {input.entry?.remote == null ? → {true ?
it("MN-PICKERHELD: While a repository is connected the picker offers only that one again, and says of any other to disconnect first or why it can never be picked; breaks: a person picks another repository or creates a new one, and HQ refuses it after the press", () => {
  const github = installation(app.owner, ["appdev", "shop", "old"]);
  const rowsOf = (entry: RepoListEntry) => {
    const accounts = pickerAccounts(
      {
        kind: "ready",
        apps: [app],
        installations: [
          {
            ...github,
            repositories: github.repositories.map((repo) => ({
              ...repo,
              archived: repo.fullName === "tea-co/old",
            })),
          },
        ],
      },
      "u-dana",
      [],
    );
    return pickerRepositories({
      account: accounts[0]!,
      project: "p",
      repo: base.name,
      relationship: pickerRelationship(entry, accounts),
      fresh: new Set(),
      projectNameOf: () => undefined,
    }).map((row) => [row.repository.fullName, row.inactive]);
  };
  const first = "Disconnect before choosing another repository.";
  const onGitlab = {
    ...connected,
    remote: {
      ...remote,
      url: "https://gitlab.com/t/shop.git",
      repositoryId: null,
      via: "token" as const,
    },
  };
  expect({
    connected: rowsOf(connected),
    gitlab: rowsOf(onGitlab),
    free: rowsOf(imported).map(([, inactive]) => inactive),
  }).toEqual({
    connected: [
      ["tea-co/shop", null],
      ["tea-co/appdev", first],
      ["tea-co/old", "Archived on GitHub"],
    ],
    gitlab: [
      ["tea-co/appdev", first],
      ["tea-co/old", "Archived on GitHub"],
      ["tea-co/shop", first],
    ],
    free: [null, null, "Archived on GitHub"],
  });
  const creates = { ...installation(app.owner, ["shop"]), createsRepositories: true };
  const offered = (entry: RepoListEntry) =>
    renderToStaticMarkup(
      pickerElement(entry, false, {
        apps: { kind: "ready", apps: [app], installations: [creates] },
        actions: {
          connectViaApp: async () => null,
          createViaApp: async () => null,
          install: async () => false,
          again: () => {},
          checking: false,
          leaving: () => {},
          dismiss: () => {},
        },
      }),
    ).includes("Mate creates it on GitHub");
  expect([offered({ ...base, remote: null }), offered(onGitlab)]).toEqual([true, false]);
  // GitHub's own page makes one where HQ may not.
  const linked = (entry: RepoListEntry, step: "pick" | "explain") =>
    renderToStaticMarkup(
      createElement(
        Dialog,
        { open: true, onOpenChange: () => {} },
        pickerElement(entry, false, { initial: { step } }),
      ),
    ).includes("New repository on GitHub");
  expect({
    free: [linked(imported, "pick"), linked(imported, "explain")],
    connected: [linked(connected, "pick"), linked(connected, "explain")],
  }).toEqual({ free: [true, true], connected: [false, false] });
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | && progress !== "done" → && connection !== undefined
it("MN-PICKERRULES: A completed connection keeps the protection result and tells how to protect an unguarded branch", () => {
  const entry = {
    ...connected,
    connection: answer("in_step", "In sync"),
    mirror: { syncedAt: base.updatedAt, divergedSince: null },
  };
  for (const [rules, words] of [
    [{ kind: "read", governance: "no_ruleset" }, "mate/gate"],
    [{ kind: "read", governance: "governed" }, "is protected"],
    [{ kind: "unavailable" }, "whether the default branch"],
  ] as const) {
    const page = renderToStaticMarkup(
      pickerElement(entry, false, {
        rules,
        initial: { sent: { app, target: `${app.owner}/shop` } },
      }),
    );
    expect(page).toContain("Mate and GitHub are in sync");
    expect(page).toContain(words);
  }
});

const missing = answer("not_installed", "Installation missing", "install");
const state = repoState(
  { ...connected, connection: missing },
  { apps: null, orgName: undefined, now: 0 },
);

// witness: packages/client-runtime/src/zerops/repoState.ts | `${connection.label} · ${line}` → line
it("MN-CONNECTIONLABEL: The repository shows the short label that HQ supplied beside the explanation", () => {
  const words = renderToStaticMarkup(createElement(StateWords, { state }));
  expect(words).toContain(missing.stands.label);
  expect(words).toContain("cannot find");
});

// witness: apps/web/src/components/zerops/github/RepositoryUpkeep.tsx | !mayInstall(app, mirror.viewerId) → app.setUpBy === null
it("MN-REPOINSTALL: Only the Admin who set up a personal app can install it from the repository after the list arrives", () => {
  const install = (viewerId: string, loaded: boolean) => {
    const mirror: ComponentProps<typeof FixButton>["mirror"] = {
      viewerId,
      apps: loaded
        ? {
            kind: "ready",
            apps: [
              { ...app, appId: 8 },
              { ...app, ownerType: "User" },
            ],
            installations: [],
          }
        : null,
      again: () => {},
      checking: false,
      installing: { kind: "idle" },
      install: async () => false,
      make: async () => false,
    } as const;
    return renderToStaticMarkup(
      createElement(FixButton, {
        state,
        mirror,
        admin: true,
        writes: true,
        onConnect: () => {},
        onFix: () => {},
        onToken: () => {},
        onSetUpGithub: () => {},
      }),
    ).includes(">Install<");
  };
  expect([install("other", false), install("other", true), install(app.setUpBy, true)]).toEqual([
    false,
    false,
    true,
  ]);
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | offers?.picker === false → offers?.acts.includes("reconnect") !== true
it("MN-CHANGEINSTEP: A repository in sync, and one whose app the organisation removed, open the picker its press leads to; breaks: Change repository or Reconnect GitHub opens a dialog with one sentence and no way on", () => {
  for (const word of ["in_step", "app_forgotten"])
    expect(picker({ ...connected, connection: answer(word, word) })).toContain("connected now");
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | (!samePicker || offers?.picker === false) → (offers?.picker === false)
it("MN-RECONNECTCLOSED: A selected Reconnect loses its press when another Admin disconnects the repository", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const draw = (entry: RepoListEntry) =>
    act(() =>
      root.render(pickerElement(entry, false, { initial: { picked: `${app.owner}/shop` } })),
    );
  try {
    draw(replaced);
    expect(host.textContent).toContain("Connect shop");
    draw({ ...replaced, remote: { ...remote, keptAt: "2026-12-02T08:00:00.000Z" } });
    expect(host.textContent).not.toContain("Connect shop");
    draw({ ...base, remote: null, connection: answer("mate_only", "Only in Mate", "connect") });
    expect(host.textContent).not.toContain("Connect shop");
    expect(host.textContent).toContain("Mate keeps the code here");
  } finally {
    root.unmount();
  }
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | !samePicker && entry !== undefined && offers?.picker !== false → false
it("MN-PICKERAGAIN: A picker closed because another Admin changed the connection offers to open it again on what stands now; breaks: the card says Open it again to go on and has no way to", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const draw = (entry: RepoListEntry) =>
    act(() =>
      root.render(pickerElement(entry, false, { initial: { picked: `${app.owner}/shop` } })),
    );
  const again = () =>
    [...host.querySelectorAll("button")].find((each) => each.textContent === "Open again");
  try {
    draw(replaced);
    expect(again()).toBeUndefined();
    draw({ ...replaced, remote: { ...remote, keptAt: "2026-12-02T08:00:00.000Z" } });
    act(() => again()?.click());
    expect(again()).toBeUndefined();
    expect(host.textContent).toContain("connected now");
    expect(host.textContent).toContain("Connect shop");
  } finally {
    root.unmount();
  }
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | if (pressWords === null) return; → if (pressWords === null || sent !== null) return;
it("MN-PICKERREFUSED: Another repository picked after a refused connect offers its own Connect; breaks: the picker says Connecting forever while nothing is on its way", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const press = {
    kind: "refused",
    press: {
      kind: "connect",
      requestId: "r",
      target: `${app.owner}/shop`,
      via: "app",
      appName: app.name,
      keptAt: null,
    },
    words: "GitHub refused it.",
  } as const;
  const draw = (state: typeof press | { readonly kind: "none" }) =>
    act(() =>
      root.render(
        pickerElement(imported, false, {
          press: state,
          initial: { sent: { target: `${app.owner}/shop`, app }, picked: `${app.owner}/shop` },
          actions: {
            connectViaApp: async () => null,
            install: async () => false,
            again: () => {},
            checking: false,
            leaving: () => {},
            dismiss: () => draw({ kind: "none" }),
          },
        }),
      ),
    );
  document.body.append(host);
  try {
    draw(press);
    expect(host.textContent).toContain("GitHub refused it.");
    const other = [...host.querySelectorAll<HTMLElement>("[role=radio]")].find(
      (each) => each.getAttribute("aria-checked") !== "true",
    );
    act(() => other?.click());
    expect(host.textContent).toContain(`Connect ${base.name}`);
    expect(host.textContent).not.toContain("GitHub refused it.");
  } finally {
    root.unmount();
    host.remove();
  }
});

// witness: apps/web/src/components/zerops/github/GithubConnectPicker.tsx | density === "compact" ? said : <DialogPanel>{said}</DialogPanel> → said
it("MN-PICKERPANEL: What the connect dialog says while it reads GitHub, or of a repository HQ no longer holds, stands in the dialog's panel, and bare in an ask card; breaks: the words stick to the dialog's edge", () => {
  const drawn = (part: typeof GithubRepositoryGone, density: "full" | "compact") =>
    renderToStaticMarkup(createElement(part, { density })).includes('data-slot="dialog-panel"');
  for (const part of [GithubConnectReading, GithubRepositoryGone])
    expect([drawn(part, "full"), drawn(part, "compact")]).toEqual([true, false]);
});
