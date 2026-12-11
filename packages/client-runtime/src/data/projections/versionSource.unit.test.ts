import { expect, it } from "vite-plus/test";

import { liveScopes, liveZerops, ORG } from "../__fixtures__/account.ts";
import { PROJECT_VERSIONS, projectsVersionsScope, versionScope } from "../families/version.ts";
import { emptyAccount, linkKeys, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { heldAsSets } from "./applicationFlow.ts";
import { versionSource } from "./versionSource.ts";

const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);
const event = (key: string, streamEvent: object): AccountInput =>
  ({ kind: "stream", key, now: 0, event: streamEvent }) as AccountInput;

// witness: packages/client-runtime/src/data/projections/versionSource.ts | if (read.stream(byId).phase === "refused") return { kind: "not-listed" }; → if (read.stream(byId).phase === "refused") return { kind: "awaited" };
it("PJ23: A version whose read by id the platform refuses is said not listed, never still awaited", () => {
  const scope = versionScope(ORG, "v2");
  const gone = apply(
    apply(emptyAccount, liveZerops({ running: [], active: [{ id: "v1", serviceId: "s1" }] })),
    [
      event(scope, { kind: "demand", demanded: true }),
      event(scope, { kind: "attempt" }),
      event(scope, {
        kind: "fault",
        jitter: 0,
        fault: { outcome: "definitive-refusal", message: "HTTP 400" },
      }),
    ],
  );
  expect(
    versionSource.derive(readsOfState(gone), { orgId: ORG, projectId: "p1", versionId: "v2" }),
  ).toEqual({
    kind: "not-listed",
  });
});

// witness: packages/client-runtime/src/data/projections/versionSource.ts | return read.covering(projectsVersionsPrefix(orgId), projectId) ?? own; → return own;
it("PJ-SETWAIT: A version a set's listing of active versions answered without is awaited by its project's reader, whose own listing nobody asks; breaks: the menu's chips wait on an unknown source forever, or read every version by id", () => {
  const state = apply(emptyAccount, [
    ...liveZerops({ running: [] }),
    ...liveScopes(linkKeys.zerops(ORG), [
      {
        scope: projectsVersionsScope(ORG, ["p1", "p2"]),
        via: "zerops-realtime",
        members: [],
        rows: [],
      },
    ]),
  ]);
  expect(
    versionSource.derive(readsOfState(state), { orgId: ORG, projectId: "p2", versionId: "v9" }),
  ).toEqual({ kind: "awaited" });
});

// witness: packages/client-runtime/src/data/projections/applicationFlow.ts | return refused ? reads : asSet; → return asSet;
it("PJ-SETREFUSED: Stops whose one listing of active versions the platform refuses have each project's own listing asked, while the account's link stands; breaks: a viewer refused one project of many never reads any stop's versions", () => {
  const scope = projectsVersionsScope(ORG, ["p1", "p2"]);
  const refused = apply(apply(emptyAccount, liveZerops({ running: [], active: [] })), [
    event(scope, { kind: "demand", demanded: true }),
    event(scope, { kind: "attempt" }),
    event(scope, {
      kind: "fault",
      jitter: 0,
      fault: { outcome: "definitive-refusal", message: "HTTP 403" },
    }),
  ]);
  const reads = [
    { family: "version" as const, listing: PROJECT_VERSIONS, ownerId: "p2" },
    { family: "version" as const, listing: PROJECT_VERSIONS, ownerId: "p1" },
  ];
  expect(heldAsSets.derive(readsOfState(refused), { orgId: ORG, reads })).toEqual(reads);
  expect(heldAsSets.derive(readsOfState(emptyAccount), { orgId: ORG, reads })).toEqual([
    { family: "version", listing: "projects-versions", ownerId: "p1,p2" },
  ]);
});
