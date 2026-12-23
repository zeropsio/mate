import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";

import { seedHqNavigation } from "./__fixtures__/hqNavigation.ts";
import { seedMembers } from "./__fixtures__/hqProjectPeople.ts";
import { placedMenuRows, placedNames, placementsOf } from "../zerops/hq/placement.ts";
import { hqNavigation } from "./projections/hqNavigation.ts";
import { listedProject, projectGone } from "./projections/projects.ts";
import { hqFixtureWire } from "./__fixtures__/hqWire.ts";
import { fixtureWire, settle } from "./__fixtures__/zeropsWire.ts";
import { observeAccount } from "./account.ts";
import { detailScopeOf } from "./demand.ts";
import { membersScope } from "./families/organizationMembers.ts";
import { historyScope } from "./families/process.ts";
import { PROJECTS_SERVICES } from "./families/service.ts";
import { linkKeys, type OperationIntent } from "./model.ts";
import type { RegisteredOperationKind } from "./operations/kind.ts";
import { autoUpdatePolicySettings } from "./projections/hqAutoUpdatePolicy.ts";
import { zeropsPeople } from "./projections/zeropsPeople.ts";
import { streamOf } from "./reducer.ts";
import { makeAccountStore, readsOfState } from "./store.ts";

const emptyZerops = () =>
  fixtureWire((request) =>
    Effect.succeed(request.body?.wsOutputType === "listStream" ? { items: [] } : {}),
  );

// witness: packages/client-runtime/src/data/projections/zeropsPeople.ts | const label = qualifier === undefined ? name : `${name} (${qualifier})`; → const label = qualifier === undefined ? name : name;
it("ST85: Members with identical names have distinct conversation and ownership labels from their member records", () => {
  const store = makeAccountStore(AtomRegistry.make());
  seedMembers(store, "org", {
    "ada-one": { name: "Ada Lane", email: "ada@shop.example" },
    "ada-two": { name: "Ada Lane", email: "ada@mill.example" },
    "ada-three": { name: "Ada Reed", email: "ada@studio.example" },
    lee: { name: "Lee Green", email: "lee@shop.example" },
    "bea-one": { name: "Bea Lake", clientUserId: "member-zbfg-a123456" },
    "bea-two": { name: "Bea Lake", clientUserId: "member-rntj-b123456" },
  });
  const people = zeropsPeople(readsOfState(store.state()), "org");
  expect(people.get("ada-one")).toMatchObject({
    name: "Ada Lane (ada@shop.example)",
    called: "Ada Lane (ada@shop.example)",
  });
  expect(people.get("ada-two")?.called).toContain("ada@mill.example");
  expect(people.get("ada-three")?.called).toBe("Ada Reed");
  expect(people.get("lee")?.called).toBe("Lee");
  expect(people.get("bea-one")?.called).toContain("a123456");
  expect(people.get("bea-two")?.called).toContain("b123456");
});

// witness: packages/client-runtime/src/data/projections/zeropsPeople.ts |           : handle(email); →           : email;
it("ST-EMAIL-HANDLE: Members with identical names told apart by their e-mail are labelled by the address's name part where that part tells them apart, never by the whole address; breaks: a colleague's e-mail address stands beside their name on every release row", () => {
  const store = makeAccountStore(AtomRegistry.make());
  seedMembers(store, "org", {
    "kai-one": { name: "Kai Moss", email: "kai.moss@shop.example" },
    "kai-two": { name: "Kai Moss", email: "kmoss@mill.example" },
  });
  const people = zeropsPeople(readsOfState(store.state()), "org");
  expect([people.get("kai-one")?.called, people.get("kai-two")?.called]).toEqual([
    "Kai Moss (kai.moss)",
    "Kai Moss (kmoss)",
  ]);
});

// witness: packages/client-runtime/src/data/account.ts | stopStanding ??= holdStandingDemands({ → stopStanding &&= holdStandingDemands({
it.effect("ST25: An open operation's detail stays read without any screen holding it", () =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const fixture = fixtureWire((request) =>
      Effect.succeed(
        request.method === "GET"
          ? { status: 200, body: { list: [] } }
          : request.body?.wsOutputType === "listStream"
            ? { items: [] }
            : {},
      ),
    );
    const restart = {
      kind: "restart-service",
      executor: "zerops",
      reflected: () => false,
      observedIn: () => ({ family: "process", listing: "history", ownerId: "p1" }),
    } as RegisteredOperationKind;
    const account = observeAccount({
      store,
      wire: fixture.wire,
      repairSession: Effect.void,
      kinds: [restart],
    });
    yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
    account.show("org");
    const intent = { kind: "restart-service" } as unknown as OperationIntent;
    store.dispatch({ kind: "operation-recorded", requestId: "request-1", intent });
    store.dispatch({
      kind: "operation-receipt",
      receipt: {
        requestId: "request-1",
        operationId: "proc-1",
        executor: "zerops",
        affected: [],
        handles: ["proc-1"],
        acceptance: { kind: "accepted" },
        outcome: { kind: "pending" },
      },
    });
    yield* settle;
    expect(streamOf(store.state(), historyScope("org", "p1")).phase).toBe("live");
  }),
);

// witness: packages/client-runtime/src/data/account.ts | next.ownerId === running.ownerId → next.orgId === orgId
it.effect(
  "ST26: When HQ is replaced, a late answer from the HQ just removed never restores its value",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const account = observeAccount({
        store,
        wire: emptyZerops().wire,
        repairSession: Effect.void,
      });
      const old = hqFixtureWire();
      const fresh = hqFixtureWire();
      const current = () =>
        autoUpdatePolicySettings.derive(readsOfState(store.state()), {
          orgId: "org-a",
          admin: true,
        });
      const deliver = (
        wire: ReturnType<typeof hqFixtureWire>,
        revision: number,
        enabled: boolean,
      ) =>
        Effect.andThen(
          wire.send({
            type: "scope-reset",
            scope: { kind: "navigation" },
            values: [{ key: "auto-update-policy", value: { orgId: "org-a", enabled, revision } }],
            removals: [],
          }),
          wire.send({
            type: "scope-ready",
            core: { protocol: 1, autoUpdatePolicy: 1 },
            scope: { kind: "navigation" },
          }),
        );
      yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
      account.show("org-a");
      account.showHq({ orgId: "org-a", ownerId: "old-project", wire: old.wire });
      yield* settle;
      yield* deliver(old, 8, false);
      yield* settle;
      expect(current()).toMatchObject({
        policy: { kind: "known", enabled: false },
        editable: true,
      });
      account.showHq({ orgId: "org-a", ownerId: "new-project", wire: fresh.wire });
      yield* deliver(old, 9, false);
      yield* settle;
      expect(current().editable).toBe(false);
      yield* deliver(fresh, 0, true);
      yield* settle;
      expect(current()).toMatchObject({
        policy: { kind: "known", enabled: true },
        editable: true,
      });
      yield* deliver(old, 10, false);
      yield* settle;
      expect(current()).toMatchObject({
        policy: { kind: "known", enabled: true },
        editable: true,
      });
    }),
);

// witness: packages/client-runtime/src/data/account.ts | if (heard === null) return; → if (!heard) return;
it.effect(
  "ST29: While the organization's link is down or refused, a detail read answers not read at once, never waiting for the link",
  () =>
    Effect.gen(function* () {
      for (const outcome of ["transient", "definitive-refusal"] as const) {
        const store = makeAccountStore(AtomRegistry.make());
        const account = observeAccount({
          store,
          wire: { open: () => Effect.fail({ outcome, message: outcome }) },
          repairSession: Effect.void,
        });
        yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
        account.show("org");
        yield* settle;
        expect(streamOf(store.state(), linkKeys.zerops("org")).phase).not.toBe("connecting");
        const answer = yield* Effect.promise(() =>
          Promise.race([
            account.readDetail({ family: "serviceVariable", ownerId: "s1" }),
            Promise.resolve("pending"),
          ]),
        );
        expect(answer).toBe(false);
      }
    }),
);

// witness: packages/client-runtime/src/data/account.ts | suffix === demand.listing && member === true → suffix === demand.listing && member !== true
it.effect("ST30: A deleted project HQ still places is drawn gone once access is renewed", () =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    let deleted = false;
    const projects = ["Ada", "Bea"].map((id) => ({
      id,
      clientId: "org",
      name: id,
      status: "ACTIVE",
      lastUpdate: "2026-10-06T12:00:00Z",
    }));
    seedHqNavigation(store, "org", {
      structure: {
        apps: [],
        ungrouped: projects.map(({ id }) => ({ projectId: id, name: id, mate: { face: "" } })),
      },
    });
    const fixture = fixtureWire((request) =>
      Effect.succeed(
        request.method === "GET"
          ? {
              status: deleted && request.path === "/project/Ada" ? 404 : 200,
              body: projects.find(({ id }) => request.path === `/project/${id}`),
            }
          : request.body?.wsOutputType === "listStream"
            ? { items: [] }
            : {},
      ),
    );
    const account = observeAccount({ store, wire: fixture.wire, repairSession: Effect.void });
    yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
    account.show("org");
    account.demandDetail({ family: "project", listing: "project", ownerId: "Ada" });
    account.demandDetail({ family: "project", listing: "project", ownerId: "Bea" });
    const menu = () => {
      const read = readsOfState(store.state());
      const structure = hqNavigation.derive(read, "org").structure!;
      return placedMenuRows({
        organizationId: "org",
        placements: placementsOf(structure),
        names: placedNames(structure),
        projects: projects.flatMap(
          ({ id }) => listedProject.derive(read, { orgId: "org", projectId: id }) ?? [],
        ),
        candidates: [],
        gone: new Set(
          projects
            .filter(({ id }) => projectGone.derive(read, { orgId: "org", projectId: id }))
            .map(({ id }) => id),
        ),
      }).map((row) => `${row.project.name}${row.projectGone === true ? " (gone)" : ""}`);
    };
    yield* settle;
    expect(menu()).toEqual(["Ada", "Bea"]);
    deleted = true;
    account.renewHeld();
    yield* settle;
    expect(menu()).toEqual(["Ada (gone)", "Bea"]);
  }),
);

// witness: packages/client-runtime/src/data/account.ts |         stopMembers(); →         void stopMembers;
it.effect(
  "ST74: The organization shown has its member list read, so a person HQ names by user id is named; switching organization lets that list go and reads the new one's",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = fixtureWire((request) =>
        Effect.succeed(
          request.method === "GET"
            ? request.path === "/client/org-a/user/list?limit=100"
              ? {
                  status: 200,
                  body: {
                    clientUserList: [
                      {
                        id: "cu-1",
                        userId: "u-1",
                        user: { firstName: "Ada", lastName: "Lovelace" },
                      },
                    ],
                  },
                }
              : { status: 200, body: { list: [] } }
            : request.body?.wsOutputType === "listStream"
              ? { items: [] }
              : {},
        ),
      );
      const account = observeAccount({ store, wire: fixture.wire, repairSession: Effect.void });
      yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
      account.show("org-a");
      yield* settle;
      expect(zeropsPeople(readsOfState(store.state()), "org-a").get("u-1")?.name).toBe(
        "Ada Lovelace",
      );
      account.show("org-b");
      yield* settle;
      expect(streamOf(store.state(), membersScope("org-a")).demanded).toBe(false);
      // A hold kept past the switch moves to the new organization's link and reads org-a's list there.
      expect(streamOf(store.state(), membersScope("org-b", "org-a")).demanded).toBe(false);
      expect(streamOf(store.state(), membersScope("org-b")).demanded).toBe(true);
    }),
);

// witness: packages/client-runtime/src/data/account.ts | queueMicrotask(end); → end();
it.effect(
  "ST-SAME-TURN: A detail let go and held again in one turn is asked of Zerops once, and let go for good is no longer read; breaks: each answer about the person's access reads every project's services again",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = emptyZerops();
      const account = observeAccount({ store, wire: fixture.wire, repairSession: Effect.void });
      yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
      account.show("org");
      const set = { family: "service", listing: PROJECTS_SERVICES, ownerId: "p1,p2" } as const;
      const asked = () =>
        fixture.requests.filter(({ body }) => JSON.stringify(body ?? {}).includes("p2")).length;
      const release = account.demandDetail(set);
      yield* settle;
      const once = asked();
      expect(once).toBeGreaterThan(0);
      release();
      const again = account.demandDetail(set);
      yield* settle;
      expect(asked()).toBe(once);
      again();
      yield* settle;
      expect(streamOf(store.state(), detailScopeOf("org", set)).demanded).toBe(false);
    }),
);

// witness: packages/client-runtime/src/data/operations/standing.ts | kind.followsProcess === true && family → family
it.effect(
  "ST-FOLLOW: A write that Zerops answers with its process has that process read by its id at once with no screen asking, and a kind that follows none has not; breaks: the presser waits minutes for Zerops to say a restart, a deletion, a variable or an address ended",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = emptyZerops();
      const account = observeAccount({ store, wire: fixture.wire, repairSession: Effect.void });
      yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
      account.show("org");
      yield* settle;
      const accepted = (kind: "service-restart" | "mate-restart" | "cancel-build", id: string) => {
        store.dispatch({
          kind: "operation-recorded",
          requestId: id,
          intent: {
            kind,
            orgId: "org",
            projectId: "p1",
            serviceId: "app",
            appVersionId: "v1",
            processId: null,
          } as OperationIntent,
          sentAt: 0,
        });
        store.dispatch({
          kind: "operation-receipt",
          receipt: {
            requestId: id,
            operationId: id,
            executor: "zerops",
            affected: [{ family: "process", id }],
            handles: [id],
            acceptance: { kind: "accepted" },
            outcome: { kind: "pending" },
          },
        });
      };
      accepted("service-restart", "proc-1");
      accepted("mate-restart", "proc-2");
      accepted("cancel-build", "proc-3");
      yield* settle;
      const byId = fixture.requests.filter(({ path }) => path.startsWith("/process/proc-"));
      expect(byId.map(({ path }) => path)).toEqual(["/process/proc-1", "/process/proc-2"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/standing.ts |         afresh.push(reflection); →         void reflection;
it.effect(
  "ST-ENDREAD: An address closed is done as soon as its process ends, from the service's own row read again then, with no push; breaks: the switch turns for minutes after Zerops closed the address",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      // The service's row as Zerops says it: still open where it was read before the process ended.
      let serviceReads = 0;
      const fixture = fixtureWire((request) =>
        Effect.succeed(
          request.path === "/process/proc-1"
            ? {
                status: 200,
                body: {
                  id: "proc-1",
                  projectId: "p1",
                  status: "FINISHED",
                  actionName: "stack.disableSubdomainAccess",
                  created: "2026-12-23T01:00:00Z",
                  finished: "2026-12-23T01:00:05Z",
                  serviceStacks: [{ id: "app" }],
                },
              }
            : request.path === "/service-stack/app"
              ? {
                  status: 200,
                  body: {
                    id: "app",
                    projectId: "p1",
                    name: "app",
                    status: "ACTIVE",
                    subdomainAccess: serviceReads++ === 0,
                    lastUpdate: `2026-12-23T01:00:0${String(serviceReads)}Z`,
                  },
                }
              : request.body?.wsOutputType === "listStream"
                ? { items: [] }
                : {},
        ),
      );
      const account = observeAccount({ store, wire: fixture.wire, repairSession: Effect.void });
      yield* Effect.addFinalizer(() => Effect.sync(() => account.close()));
      account.show("org");
      yield* settle;
      store.dispatch({
        kind: "operation-recorded",
        requestId: "close",
        intent: {
          kind: "disable-subdomain-access",
          orgId: "org",
          projectId: "p1",
          serviceId: "app",
        },
        sentAt: 0,
      });
      store.dispatch({
        kind: "operation-receipt",
        receipt: {
          requestId: "close",
          operationId: "proc-1",
          executor: "zerops",
          affected: [{ family: "process", id: "proc-1" }],
          handles: ["proc-1"],
          acceptance: { kind: "accepted" },
          outcome: { kind: "pending" },
        },
      });
      const outcome = () => store.state().operations.get("close")?.receipt?.outcome.kind;
      for (let turn = 0; turn < 5; turn += 1) yield* settle;
      expect([serviceReads, outcome()]).toEqual([2, "succeeded"]);
    }),
);
