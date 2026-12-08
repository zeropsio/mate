import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { expect, it } from "vite-plus/test";

import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { projectRepositories } from "./project/index.ts";

const ORG = "org";
const SCOPE = hqAppDetailScope(ORG, "shop");
const SHA = "a".repeat(40);
const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;
const stage = {
  state: "present",
  mainHead: SHA,
  importYaml: `services:
  - hostname: appstage
    type: nodejs@22
    buildFromGit: https://hq.example.test/git/org/team/app.git
  - hostname: mailpit
    type: go@1
    buildFromGit: https://github.com/zeropsio/recipe-mailpit
`,
} as const;
const held = (name: string, more: object = {}) => ({
  name,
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

// witness: packages/client-runtime/src/data/projections/project/index.ts | const all = repos.value.map( → const all = repos.value.filter((repo) => repo.name !== RECIPE_REPO).map(
it("PJ250: A project's repositories are every repository HQ holds; unread reads as unread; breaks: Delete misses the setup repository or a utility copy it removes, or a project still being read draws as one with no repositories", () => {
  const repos = [
    held("app", { remote: { url: "https://github.com/acme/app.git" } }),
    held("docs"),
    held(RECIPE_REPO),
    held("mailpit"),
  ];
  const reposOnly = apply(emptyAccount, [
    ...opened,
    deliver([row("repos", { kind: "repos", value: repos } as Row["value"])]),
  ]);
  expect(answer(reposOnly)).toEqual({ all: undefined, shown: undefined, onGithub: undefined });

  const read = apply(reposOnly, [
    deliver([
      row("repos", { kind: "repos", value: repos } as Row["value"]),
      row("recipe:stage", { kind: "recipe", value: stage } as Row["value"]),
      row("recipe:production", { kind: "recipe", value: { state: "absent" } } as Row["value"]),
    ]),
  ]);
  const { all, shown, onGithub } = answer(read);
  expect(all?.map(({ name, role }) => [name, role])).toEqual([
    ["app", "project"],
    ["docs", "project"],
    [RECIPE_REPO, "setup"],
    ["mailpit", "utility"],
  ]);
  expect(shown?.map(({ name }) => name)).toEqual(["app", "docs"]);
  expect(onGithub).toEqual(["acme/app"]);
});

// witness: packages/client-runtime/src/data/projections/project/index.ts | (repo.role === "utility" && (repo.remote != null || repo.follows !== undefined)), → (repo.role === "utility" && repo.remote != null),
it("PJ251: The shown view leaves out the setup repository and an unconnected utility copy; breaks: Code hides a utility copy a person connected to GitHub, or lists the setup files as code", () => {
  const read = apply(emptyAccount, [
    ...opened,
    deliver([
      row("repos", {
        kind: "repos",
        value: [
          held("app"),
          held(RECIPE_REPO),
          held("mailpit", { follows: "https://github.com/acme/mailpit" }),
        ],
      } as Row["value"]),
      row("recipe:stage", { kind: "recipe", value: stage } as Row["value"]),
      row("recipe:production", { kind: "recipe", value: { state: "absent" } } as Row["value"]),
    ]),
  ]);
  expect(answer(read).shown?.map(({ name, role }) => [name, role])).toEqual([
    ["app", "project"],
    ["mailpit", "utility"],
  ]);
});
