import { expect, it } from "vite-plus/test";

import { graceOver, liveScopes, liveZerops, ORG } from "../__fixtures__/account.ts";
import { knownRoster } from "../accountRuntime/listings.ts";
import { hqAppsScope } from "../families/hqNavigation.ts";
import { projectsScope } from "../families/project.ts";
import {
  emptyAccount,
  linkKeys,
  type AccountState,
  type LinkKey,
  type ScopeKey,
} from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { organizationProjects, projectGone } from "./projects.ts";

const SCOPE = projectsScope(ORG);
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);
const delta = (add: ReadonlyArray<string>, remove: ReadonlyArray<string>): AccountInput => ({
  kind: "membership",
  scope: SCOPE,
  generation: 1,
  delta: { add, remove },
});
const live = () =>
  apply(emptyAccount, liveZerops({ running: [], projects: [{ id: "a" }, { id: "b" }] }));
const roster = (state: AccountState) => {
  const projects = organizationProjects.derive(readsOfState(state), ORG);
  return { ids: projects.projects.map((project) => project.id), complete: projects.complete };
};
const gone = (state: AccountState) =>
  projectGone.derive(readsOfState(state), { orgId: ORG, projectId: "a" });

// witness: packages/client-runtime/src/data/projections/projects.ts | read.fact("project", projectId).kind === "deleted" → read.fact("project", projectId).kind !== "known"
it("PJ36: A project taken from the viewer is withheld, never claimed deleted, and one that left the roster is gone only once proven deleted", () => {
  // Left the roster, not yet proven gone: kept, partial.
  expect(roster(apply(live(), [delta([], ["a"])]))).toEqual({ ids: ["a", "b"], complete: false });
  // Proven deleted: gone.
  expect(
    roster(
      apply(live(), [
        delta([], ["a"]),
        { kind: "proven-deletion", family: "project", id: "a", evidence: "GET 404" },
      ]),
    ),
  ).toEqual({ ids: ["b"], complete: true });
  // Taken from the viewer: withheld, never claimed deleted.
  expect(
    roster(
      apply(live(), [
        delta([], ["a"]),
        { kind: "access", family: "project", id: "a", access: "denied" },
      ]),
    ),
  ).toEqual({ ids: ["b"], complete: true });
  expect(
    gone(apply(live(), [{ kind: "access", family: "project", id: "a", access: "denied" }])),
  ).toBe(false);
});

// witness: packages/client-runtime/src/data/accountRuntime/listings.ts | roster.read === "reading" || reason === "forbidden" → roster.read === "reading"
it("PJ-ROSTER-DENIED: A denied project list hides previously loaded projects while an expired session leaves them stale", () => {
  for (const [outcome, expected] of [
    ["authoritative-denial", { state: "failed", failure: { kind: "refused", code: "forbidden" } }],
    [
      "definitive-refusal",
      {
        state: "known",
        value: [{ id: "a" }, { id: "b" }],
        freshness: { kind: "stale", reason: { failure: { kind: "unauthorized" } } },
      },
    ],
  ] as const) {
    const state = apply(live(), [
      {
        kind: "stream",
        key: SCOPE,
        now: 1,
        event: { kind: "fault", fault: { outcome, message: "refused" }, jitter: 0 },
      },
    ]);
    expect(knownRoster(organizationProjects.derive(readsOfState(state), ORG), 1)).toMatchObject(
      expected,
    );
  }
});

// witness: packages/client-runtime/src/data/projections/projects.ts | (hqLinkOf(read, orgId).kind !== "live" || → (true ||
it("PJ-SEARCH-ALONE: The roster's registration failing is no outage while HQ answers, and is one once HQ is away too; breaks: the projects page says Reconnecting… and a Mate's link waits for Zerops whenever only its search is slow", () => {
  const late = { outcome: "transient", message: "v-late" } as const;
  const faulted = (state: AccountState, key: LinkKey | ScopeKey) => {
    const failed = apply(state, [
      { kind: "stream", key, now: 0, event: { kind: "fault", fault: late, jitter: 0 } },
    ]);
    return apply(failed, graceOver(failed));
  };
  const reconnecting = (state: AccountState) =>
    organizationProjects.derive(readsOfState(state), ORG).reconnecting;
  const hq = liveScopes(linkKeys.hq(ORG), [
    { scope: hqAppsScope(ORG), via: "zerops-realtime", members: [], rows: [] },
  ]);
  const searchless = faulted(apply(live(), hq), SCOPE);
  expect(organizationProjects.derive(readsOfState(searchless), ORG).live).toBe(false);
  expect(reconnecting(searchless)).toBe(false);
  expect(reconnecting(faulted(searchless, linkKeys.hq(ORG)))).toBe(true);
});
