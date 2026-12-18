import { expect, it } from "vite-plus/test";

import { ORG, pastGrace } from "../__fixtures__/account.ts";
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
import type { StreamEvent } from "../streamMachine.ts";
import { scopeFreshness } from "./freshness.ts";
import { organizationProjects } from "./projects.ts";

const event = (key: LinkKey | ScopeKey, event: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event,
});
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((current, input) => reduceAccount(current, input).state, state);
const roster = (state: AccountState) => organizationProjects.derive(readsOfState(state), ORG);

// witness: packages/client-runtime/src/data/projections/freshness.ts | liveOrHeld(link) || CONNECTED.has(link.phase) → liveOrHeld(link)
it("PJ84: A scope that read its own baseline is current while its connection is open, whatever the connection's other scopes still read; a connection that failed leaves it catching up", () => {
  const link = linkKeys.zerops(ORG);
  const scope = projectsScope(ORG);
  const baselined = apply(emptyAccount, [
    event(link, { kind: "demand", demanded: true }),
    event(link, { kind: "handshake" }),
    event(scope, { kind: "demand", demanded: true }),
    event(scope, { kind: "attempt" }),
    event(scope, { kind: "handshake" }),
    { kind: "baseline-begin", scope, generation: 1 },
    {
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-realtime",
      members: [],
      rows: [],
    },
    event(scope, { kind: "baseline-committed" }),
  ]);
  expect(roster(baselined)).toMatchObject({ read: "read", live: true });

  const disconnected = apply(baselined, [
    event(link, { kind: "fault", fault: { outcome: "transient", message: "closed" }, jitter: 0 }),
    event(scope, { kind: "parent-lost" }),
  ]);
  expect(roster(pastGrace(disconnected))).toMatchObject({ live: false, reconnecting: true });
});

// witness: packages/client-runtime/src/data/projections/freshness.ts | CATCHING_UP.has(stream.phase) || →
it("PJ109: A scope retrying its own failed read while its connection is open is catching up, so a surface says it is retrying instead of waiting in silence", () => {
  const link = linkKeys.hq(ORG);
  const scope = hqAppsScope(ORG);
  const failed = apply(emptyAccount, [
    event(link, { kind: "demand", demanded: true }),
    event(link, { kind: "handshake" }),
    event(link, { kind: "baseline-committed" }),
    event(scope, { kind: "demand", demanded: true }),
    event(scope, { kind: "attempt" }),
    event(scope, { kind: "handshake" }),
    event(scope, {
      kind: "fault",
      fault: { outcome: "transient", message: "v1", code: "unavailable" },
      jitter: 0,
    }),
  ]);
  const reads = readsOfState(failed);
  expect(reads.stream(link).phase).toBe("live");
  expect(reads.stream(scope).phase).toBe("recovering");
  expect(scopeFreshness(reads, scope)).toMatchObject({
    complete: false,
    live: false,
    reconnecting: true,
  });
});

// witness: packages/client-runtime/src/data/projections/freshness.ts | (stream.phase === "connecting" && stream.failures > 0) → (stream.phase === "connecting" && stream.failures < 0)
it("PJ-RETRYSTEADY: A link that failed is catching up through each attempt it makes again, until it is live; its first connect is not; breaks: Reconnecting to HQ blinks off for the moment of every retry", () => {
  const link = linkKeys.hq(ORG);
  const scope = hqAppsScope(ORG);
  const first = apply(emptyAccount, [
    event(link, { kind: "demand", demanded: true }),
    event(scope, { kind: "demand", demanded: true }),
  ]);
  const failed = apply(first, [
    event(link, { kind: "fault", fault: { outcome: "transient", message: "closed" }, jitter: 0 }),
  ]);
  const again = apply(failed, [event(link, { kind: "retry-due" })]);
  const reads = readsOfState(again);
  expect(reads.stream(link).phase).toBe("connecting");
  expect({
    first: scopeFreshness(readsOfState(first), scope).reconnecting,
    failed: scopeFreshness(readsOfState(failed), scope).reconnecting,
    again: scopeFreshness(reads, scope).reconnecting,
  }).toEqual({ first: false, failed: true, again: true });
});

// witness: packages/client-runtime/src/data/projections/freshness.ts | if (stream.fault?.code === "reload_required") return "refused"; →
it("PJ-RELOADNOTSIGNIN: A scope HQ refused because this web is older than it serves reads as not read, never as a session to sign in again; any other definitive refusal still does; breaks: a tab on an outdated web is told to sign in again", () => {
  const link = linkKeys.hq(ORG);
  const scope = hqAppsScope(ORG);
  const refusedWith = (code: string | undefined) =>
    scopeFreshness(
      readsOfState(
        apply(emptyAccount, [
          event(link, { kind: "demand", demanded: true }),
          event(scope, { kind: "demand", demanded: true }),
          event(link, {
            kind: "fault",
            fault: {
              outcome: "definitive-refusal",
              ...(code === undefined ? {} : { code }),
              message: "refused",
            },
            jitter: 0,
          }),
        ]),
      ),
      scope,
    ).unavailableReason;
  expect(refusedWith("reload_required")).toBe("refused");
  expect(refusedWith(undefined)).toBe("expired-session");
});
