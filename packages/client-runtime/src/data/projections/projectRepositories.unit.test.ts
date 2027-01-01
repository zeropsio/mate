import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { projectRepositories, repositoryLines } from "./project/index.ts";

const ORG = "org";
const SCOPE = hqAppDetailScope(ORG, "shop");
const SHA = "a".repeat(40);
const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;
const held = (name: string, role: "setup" | "utility" | "project", more: object = {}) => ({
  name,
  role,
  mainHead: SHA,
  updatedAt: "2026-12-08T00:00:00Z",
  ...more,
});
const stream = (
  key: ScopeKey | ReturnType<typeof linkKeys.hq>,
  event: StreamEvent,
): AccountInput => ({ kind: "stream", key, now: 0, event });
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const row = (key: string, value: Row["value"]): Row =>
  ({ family: "hqAppDetail", id: `shop/${key}`, revision, value }) as Row;
const deliver = (rows: ReadonlyArray<Row>): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [{ scope: SCOPE, generation: 1 }],
  reset: true,
  rows,
  removals: [],
});
const opened = [
  stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
  stream(linkKeys.hq(ORG), { kind: "handshake" }),
  stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
  stream(SCOPE, { kind: "demand", demanded: true }),
  stream(SCOPE, { kind: "attempt" }),
  stream(SCOPE, { kind: "handshake" }),
];
const answer = (state: AccountState) =>
  projectRepositories.derive(readsOfState(state), { orgId: ORG, appId: "shop" });

// witness: packages/client-runtime/src/data/projections/project/index.ts | const all = repos.value.map( → const all = repos.value.filter((repo) => repo.role !== "setup").map(
it("PJ250: A project's repositories are every repository HQ holds; unread reads as unread; breaks: Delete misses the setup repository or a utility copy it removes, or a project still being read draws as one with no repositories", () => {
  expect(answer(apply(emptyAccount, opened))).toEqual({
    all: undefined,
    shown: undefined,
    onGithub: undefined,
  });

  const read = apply(emptyAccount, [
    ...opened,
    deliver([
      row("repos", {
        kind: "repos",
        value: [
          held("app", "project", { remote: { url: "https://github.com/acme/app.git" } }),
          held("docs", "project", { remote: null, follows: "https://github.com/example/docs.git" }),
          held(RECIPE_REPO, "setup"),
          held("mailpit", "utility"),
        ],
      } as Row["value"]),
    ]),
  ]);
  const { all, onGithub } = answer(read);
  expect(all?.map(({ name }) => name)).toEqual(["app", "docs", RECIPE_REPO, "mailpit"]);
  expect(onGithub).toEqual(["acme/app"]);
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | const shown = all.filter((repo) => repo.role === "project"); → const shown = all.filter((repo) => repo.role !== "setup");
it("PJ251: The shown view is the repositories HQ states are the project's code: never the setup repository or an unconnected utility copy; breaks: Code lists the setup files or a utility copy nobody connected as the project's code", () => {
  const read = apply(emptyAccount, [
    ...opened,
    deliver([
      row("repos", {
        kind: "repos",
        value: [
          held("app", "project"),
          held(RECIPE_REPO, "setup"),
          held("mailpit", "project", { follows: "https://github.com/acme/mailpit" }),
          held("adminer", "utility"),
        ],
      } as Row["value"]),
    ]),
  ]);
  expect(answer(read).shown?.map(({ name, role }) => [name, role])).toEqual([
    ["app", "project"],
    ["mailpit", "project"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | repositoryLinesOf(read.derived(projectRepositories, { orgId, appId }).all, { → repositoryLinesOf(read.derived(projectRepositories, { orgId, appId }).shown, {
it("PJ-UTILITY-LINE: Each repository HQ holds has its line, a utility copy's too; breaks: a utility whose GitHub stopped stands in the connect picker as connecting for ever", () => {
  const read = apply(emptyAccount, [
    ...opened,
    deliver([
      row("repos", {
        kind: "repos",
        value: [held("app", "project"), held("mailpit", "utility")],
      } as Row["value"]),
    ]),
  ]);
  const { lines } = repositoryLines.derive(readsOfState(read), {
    orgId: ORG,
    appId: "shop",
    now: 0,
  });
  expect(lines.map(({ name }) => name)).toEqual(["app", "mailpit"]);
});
