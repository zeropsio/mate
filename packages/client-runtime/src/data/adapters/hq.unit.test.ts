import { assert, expect, it } from "@effect/vitest";
import { ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { HqScopeDelivery } from "@t3tools/shared/hqStream";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import { AtomRegistry } from "effect/reactivity";
import {
  APPLICATION_DETAIL,
  CHANGE_LINK,
  DRAFT_CHANGE,
  INCARNATION,
  LATER_DRAFT_CHANGE,
  NAVIGATION,
  expectedChangeRecord,
  scopeReady,
} from "../__fixtures__/hqProtocol2.ts";
import { gitEnvironment, gitRemote, hqFixtureWire } from "../__fixtures__/hqWire.ts";
import { recorded, recordedValue } from "../__fixtures__/recorded.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { hqAppDetailFamily, hqAppDetailScope } from "../families/hqAppDetail.ts";
import { changeReadOwner } from "../families/hqChangeRead.ts";
import { hqMateScope } from "../families/hqMate.ts";
import { hqAppsScope, placementsScope } from "../families/hqNavigation.ts";
import type { Family } from "../model.ts";
import { appWork } from "../projections/appWork.ts";
import { hqChangeMetadata } from "../projections/hqChangeMetadata.ts";
import { hqNavigation } from "../projections/hqNavigation.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { STREAM_POLICY } from "../streamMachine.ts";
import { superviseLink } from "../supervisor.ts";
import { classifyHqClose, hqNavigationLink, type HqWire } from "./hq.ts";
import { standingLiterals } from "../../zerops/standingLiterals.ts";

const opened = (orgId: string, reads: Pick<HqWire, "metadata"> = {}) =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const fixture = hqFixtureWire();
    const link = hqNavigationLink({ orgId, wire: { ...fixture.wire, ...reads }, store });
    const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
    const fiber = yield* Effect.forkChild(supervisor.run);
    yield* settle;
    return { store, fixture, link, fiber };
  });

const draftFrame = (changes: ReadonlyArray<unknown>, revision = 1) => ({
  type: revision === 1 ? ("scope-reset" as const) : ("scope-values" as const),
  scope: APPLICATION_DETAIL,
  incarnation: INCARNATION,
  revision,
  values: [{ key: "changes", value: changes }],
  removals: [],
});

const draftsOf = (store: ReturnType<typeof makeAccountStore>) => {
  const fact = readsOfState(store.state()).fact("hqAppDetail", "shop/changes");
  return fact.kind === "known" && fact.value.kind === "changes" ? fact.value.value : undefined;
};

// witness: packages/shared/src/hqChanges.ts | branchChanges: Schema.optionalKey(Schema.Record(Schema.String, RepoChangeRef)), →
it("AD118: The recorded change stream frame decodes in full with its changes and repository links by branch and commit", () => {
  const name = "mate-hq/change.stream";
  const answer = recordedValue("WebSocket /api/structure/ws app-detail scope-values", name);
  const frame = Schema.decodeUnknownSync(HqScopeDelivery)(answer);
  const values = frame.values.map(({ key, value }) => {
    const decoded = hqAppDetailFamily.hq?.decode(value, key);
    return { key: decoded?.kind, value: decoded?.value };
  });
  assert(typeof answer === "object" && answer !== null && "values" in answer);
  assert(Array.isArray(answer.values));
  const expected = answer.values.map((entry: unknown) => {
    assert(typeof entry === "object" && entry !== null && "key" in entry && "value" in entry);
    return entry.key === "changes" && Array.isArray(entry.value)
      ? { ...entry, value: entry.value.map(expectedChangeRecord) }
      : entry;
  });
  expect({ ...frame, values }, name).toStrictEqual({ ...answer, values: expected });
});

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* Effect.logWarning("HQ sent an unreadable Mate entry", { projectId: id }); → return;
it.effect(
  "AD100: One unreadable Mate entry leaves other placements readable, including a watcher, and leaves the affected project's other facts readable",
  () =>
    Effect.gen(function* () {
      const frame = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const project = frame.values.find(({ key }) => key === "project:v2")?.value;
      assert(typeof project === "object" && project !== null && "person" in project);
      const person = project.person;
      assert(typeof person === "object" && person !== null);
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send({
        ...frame,
        values: [
          {
            key: "project:future",
            value: { ...project, projectId: "future", person: { ...person, entry: "future" } },
          },
          ...frame.values,
          {
            key: "project:watched",
            value: { ...project, projectId: "watched", person: { ...person, entry: "watches" } },
          },
        ],
      });
      yield* settle;

      const reads = readsOfState(store.state());
      expect(reads.fact("placement", "future")).toMatchObject({
        value: { projectId: "future", person: { ownerUserId: "v8" } },
      });
      const future = reads.fact("placement", "future");
      expect(future.kind === "known" && future.value.person?.entry).toBeUndefined();
      expect(reads.fact("placement", "v2")).toMatchObject({
        value: { person: { entry: "operates" } },
      });
      expect(reads.fact("placement", "watched")).toMatchObject({
        value: { person: { entry: "watches" } },
      });
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | phase === "baselining" && scopeSpec(scope).family === "hqChangeMetadata" → phase === "baselining" && scopeSpec(scope).family === "hqChangeCommits"
it.effect(
  "AD99: An open change read follows a second Accept even when an earlier read is in flight; breaks: the review never shows version two or offers Merge",
  () =>
    Effect.gen(function* () {
      const first = {
        number: 1,
        title: "Add checkout",
        head: "a".repeat(40),
        acceptedAt: DRAFT_CHANGE.openedAt,
      };
      const second = {
        number: 2,
        title: DRAFT_CHANGE.title,
        head: DRAFT_CHANGE.head,
        acceptedAt: "2026-11-28T11:00:00Z",
      };
      const acceptedVersion = (summary: typeof first, body: string, text: string) => ({
        ...summary,
        body,
        text,
        main: "c".repeat(40),
        builtTree: "d".repeat(40),
        buildId: `build-${summary.number}`,
        latestBuildId: `build-${summary.number}`,
        snapshot: { services: [], vaultDigest: "vault" },
        headRef: `refs/accepted/${summary.number}`,
        builtRef: `refs/accepted/${summary.number}/built`,
      });
      const draft = {
        ...DRAFT_CHANGE,
        ...standingLiterals.newerWorkAuthor,
        acceptedVersion: acceptedVersion(first, "First checkout", "text-1"),
        versions: [first],
      };
      const { branch: _branch, revision: _revision, ...published } = draft;
      const accepted = {
        ...published,
        ...standingLiterals.mergeableAuthor,
        acceptedVersion: acceptedVersion(second, DRAFT_CHANGE.body, DRAFT_CHANGE.revision.text),
        updatedAt: second.acceptedAt,
        versions: [second, first],
      };
      const decode = Schema.decodeUnknownEffect(ChangeMetadataResponse);
      const answer = (change: typeof draft | typeof accepted) =>
        decode({
          change,
          review: {
            mergeBase: null,
            files: [],
            filesTruncated: false,
            conflictPaths: [],
            commits: [],
            commitsTruncated: false,
          },
        });
      const oldAnswer = yield* answer(draft);
      let metadata: Effect.Effect<ChangeMetadataResponse> = Effect.succeed(oldAnswer);
      const orgId = "org";
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const demand = { family: "hqChangeMetadata", ownerId: owner } as const;
      const { store, fixture, link } = yield* opened(orgId, { metadata: () => metadata });
      const release = link.demandDetail(demand);
      const read = () => hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner });
      yield* settle;
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* fixture.send(draftFrame([draft]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(read()).toMatchObject({ kind: "read", detail: { change: { versions: [first] } } });

      const started = yield* Deferred.make<void>();
      const older = yield* Deferred.make<ChangeMetadataResponse>();
      metadata = Effect.andThen(Deferred.succeed(started, undefined), Deferred.await(older));
      link.retryDetail(demand);
      yield* Deferred.await(started);

      const acceptedAnswer = yield* answer(accepted);
      metadata = Effect.succeed(acceptedAnswer);
      yield* fixture.send(draftFrame([accepted], 2));
      yield* settle;
      yield* Deferred.succeed(older, oldAnswer);
      yield* settle;
      expect(read()).toMatchObject({
        kind: "read",
        refreshing: false,
        detail: {
          change: {
            body: DRAFT_CHANGE.body,
            standing: { draft: null, change: { kind: "mergeable" } },
            may: ["review", "merge", "drop"],
            acceptedVersion: { number: 2 },
            versions: [second, first],
          },
        },
      });
      release();
      link.stop();
    }),
);

// witness: packages/shared/src/hqChanges.ts | ? { ...change, may: [], asks: false, ...("next" in change ? { next: null } : {}) } → ? change
it.effect(
  "AD96: An unknown standing remains readable as unknown with no presses or Waiting on you entry; breaks: a later Core can offer a press the page does not understand",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link } = yield* opened("org");
      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "shop" });
      yield* settle;
      yield* fixture.send(draftFrame([LATER_DRAFT_CHANGE]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(draftsOf(store)).toMatchObject([
        {
          title: DRAFT_CHANGE.title,
          standing: { draft: { kind: "unknown" }, change: null },
          may: [],
          asks: false,
        },
      ]);
      release();
      link.stop();
    }),
);

// witness: packages/client-runtime/src/data/store.ts | if (closed) return []; → if (closed && input.kind !== "delivery") return [];
it.effect(
  "AD97: An old HQ frame arriving after an account switch cannot install the earlier account's draft; breaks: switching accounts reveals another person's private change",
  () =>
    Effect.gen(function* () {
      const previous = yield* opened("org");
      const releasePrevious = previous.link.demandDetail({
        family: "hqAppDetail",
        ownerId: "shop",
      });
      yield* settle;
      yield* previous.fixture.send(draftFrame([]));
      yield* previous.fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(draftsOf(previous.store)).toEqual([]);
      previous.store.close();

      const current = yield* opened("org");
      const releaseCurrent = current.link.demandDetail({ family: "hqAppDetail", ownerId: "shop" });
      yield* settle;
      const currentDraft = { ...DRAFT_CHANGE, authorUserId: "user-2", number: 8 };
      yield* current.fixture.send(draftFrame([currentDraft]));
      yield* current.fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* previous.fixture.send(draftFrame([DRAFT_CHANGE], 2));
      yield* settle;
      expect(draftsOf(previous.store)).toEqual([]);
      expect(draftsOf(current.store)).toMatchObject([{ number: 8, authorUserId: "user-2" }]);
      releaseCurrent();
      releasePrevious();
      current.link.stop();
      previous.link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (supportsChanges !== true && isChangeDetail(message.scope, recordKey)) continue; → if (supportsChanges === undefined && isChangeDetail(message.scope, recordKey)) continue;
it.effect(
  "AD98: A Core on either side of protocol 2 shows the update requirement and admits no change values; breaks: a page reads a draft from a wire it cannot interpret",
  () =>
    Effect.gen(function* () {
      for (const protocol of [1, 3]) {
        const { store, fixture, link } = yield* opened("org");
        const release = link.demandDetail({ family: "hqAppDetail", ownerId: "shop" });
        yield* settle;
        yield* fixture.send(draftFrame([DRAFT_CHANGE]));
        yield* settle;
        expect(draftsOf(store)).toBeUndefined();
        yield* fixture.send(scopeReady(NAVIGATION, protocol));
        yield* fixture.send(scopeReady(APPLICATION_DETAIL, protocol));
        yield* settle;
        expect(hqNavigation.derive(readsOfState(store.state()), "org").updateRequired).toBe(true);
        expect(draftsOf(store)).toBeUndefined();
        release();
        link.stop();
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | !answering.has(hqScopeKey(nav.wire)) && → true &&
it.effect(
  "AD92: A navigation read asked after a write waits for HQ's new snapshot to be committed, even when an earlier subscription or retry is still answering; breaks: a completed deletion is mistaken for the state before it started",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      const before = fixture.sent.length;
      let answered = false;
      const read = yield* Effect.forkChild(
        link.readNavigation().pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              answered = true;
            }),
          ),
        ),
      );
      yield* settle;
      expect(answered).toBe(false);
      expect(fixture.sent).toHaveLength(before);

      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(answered).toBe(false);
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests).toHaveLength(1);
      const [subscribe] = requests;
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes).toHaveLength(1);
      expect(subscribe.scopes[0]?.scope).toEqual({ kind: "navigation" });
      expect("cursor" in subscribe.scopes[0]!).toBe(false);

      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      expect(answered).toBe(false);
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* Fiber.join(read);
      expect(answered).toBe(true);
      expect(streamOf(store.state(), hqAppsScope("v9")).phase).toBe("live");

      // A retry can be answering while navigation remains live. Its older ready is not this read.
      yield* fixture.send(recorded("scope-changed", "mate-hq/navigation.scope-changed"));
      yield* settle;
      answered = false;
      const afterRetry = yield* Effect.forkChild(
        link.readNavigation().pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              answered = true;
            }),
          ),
        ),
      );
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(answered).toBe(false);
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* Fiber.join(afterRetry);
      expect(answered).toBe(true);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (open === null) readingNavigation.add(waiting); → if (open === null) queuedNavigation.add(waiting);
it.effect(
  "AD94: A navigation read waiting when HQ's stream closes, or asked while it is closed, is answered by the reopened stream's first navigation snapshot and by nothing before it, and keeps waiting while HQ fails the navigation transiently; it ends otherwise only by HQ's refusal, the link's stop or the reader leaving, and a read left asks HQ nothing; breaks: a project deletion HQ accepted shows the dropped stream as its error and never lands",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = hqFixtureWire();
      const link = hqNavigationLink({ orgId: "v9", wire: fixture.wire, store });
      const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
      const fiber = yield* Effect.forkChild(supervisor.run);
      yield* settle;
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      yield* settle;
      const read = () => Effect.forkChild(link.readNavigation());
      const drop = Effect.andThen(fixture.drop(classifyHqClose(1006)), settle);
      // The link's next attempt is due within the backoff's base after a live socket drops.
      const reopen = Effect.gen(function* () {
        const opens = fixture.opens();
        yield* TestClock.adjust(STREAM_POLICY.backoffBaseMs);
        yield* settle;
        expect(fixture.opens()).toBe(opens + 1);
      });

      // One read HQ was asked the navigation whole for, one queued behind it: the drop, the
      // reopening and the reopened stream's reset answer neither; its first snapshot both.
      const asked = yield* read();
      yield* settle;
      const queued = yield* read();
      yield* settle;
      yield* drop;
      yield* reopen;
      yield* fixture.send(reset);
      yield* settle;
      expect([asked.pollUnsafe(), queued.pollUnsafe()]).toEqual([undefined, undefined]);
      yield* fixture.send(ready);
      yield* settle;
      expect([asked.pollUnsafe()?._tag, queued.pollUnsafe()?._tag]).toEqual(["Success", "Success"]);

      // A read asked while the stream is closed; one asked on the reopened stream leaves before
      // its first snapshot, which answers the first and asks HQ nothing for the one that left.
      yield* drop;
      const closed = yield* read();
      yield* settle;
      yield* reopen;
      const left = yield* read();
      yield* settle;
      yield* Fiber.interrupt(left);
      expect(closed.pollUnsafe()).toBeUndefined();
      const sent = fixture.sent.length;
      yield* fixture.send(ready);
      yield* settle;
      expect(closed.pollUnsafe()?._tag).toBe("Success");
      expect(fixture.sent.slice(sent)).toEqual([]);

      // HQ failing the navigation for a moment answers no read: its retry's snapshot does.
      const retried = yield* read();
      yield* settle;
      yield* fixture.send({
        type: "scope-error",
        scope: { kind: "navigation" },
        code: "unavailable",
        reason: "v1",
        disposition: "transient",
      });
      yield* settle;
      expect(retried.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust(STREAM_POLICY.backoffBaseMs);
      yield* settle;
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      yield* settle;
      expect(retried.pollUnsafe()?._tag).toBe("Success");

      // HQ refusing the stream outright ends a read with HQ's refusal.
      const refused = yield* read();
      yield* settle;
      yield* fixture.drop(classifyHqClose(4403));
      yield* settle;
      expect(refused.pollUnsafe()?._tag).toBe("Failure");
      expect(yield* Effect.flip(Fiber.join(refused))).toEqual(classifyHqClose(4403));

      // The link's stop ends a read waiting for the retried stream's first snapshot.
      yield* supervisor.signal("manual-retry");
      yield* settle;
      const stopping = yield* read();
      yield* settle;
      link.stop();
      yield* settle;
      expect(stopping.pollUnsafe()?._tag).toBe("Failure");

      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | message.type === "scope-reset" || → message.type === "scope-values" ||
it.effect(
  "AD1: Every record of HQ's first navigation delivery, as HQ sends it, is held when it arrives: the organization, HQ's status, each placed project, the update policy and the persona templates; none is dropped",
  () =>
    Effect.gen(function* () {
      const frame = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(frame);
      yield* settle;

      const rows = [
        ["hqOrganization", "v9"],
        ["hqStatus", "v9"],
        ["placement", "v2"],
        ["hqAutoUpdatePolicy", "v9"],
        ["hqPersonaTemplates", "v9"],
      ] as const;
      expect(rows).toHaveLength(frame.values.length);
      const reads = readsOfState(store.state());
      for (const [family, id] of rows) {
        const fact = reads.fact(family, id);
        expect(fact.kind, `${family} ${id}`).toBe("known");
      }
      expect(reads.fact("placement", "v2")).toMatchObject({
        value: { projectId: "v2", appId: null },
      });
      expect(reads.fact("hqOrganization", "v9")).toMatchObject({ value: { build: "v1" } });

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (message.scope.kind === "navigation") { → if (message.scope.kind === "attention") {
it.effect(
  "AD4: HQ's ready frame after its first navigation delivery, as HQ sends it, makes the navigation live and its Core declaration held as HQ declared it: the protocol, the build and both capabilities",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      expect(streamOf(store.state(), hqAppsScope("v9")).phase).toBe("baselining");
      expect(fixture.sent[0]?.request).toEqual({
        type: "subscribe",
        scopes: [{ scope: { kind: "navigation" }, knownKeys: [] }],
      });

      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(streamOf(store.state(), hqAppsScope("v9")).phase).toBe("live");
      expect(streamOf(store.state(), placementsScope("v9")).phase).toBe("live");
      expect(readsOfState(store.state()).fact("hqProtocol", "v9")).toMatchObject({
        kind: "known",
        value: { protocol: 1, build: "v1", autoUpdatePolicy: 1, agentUsage: 2 },
      });

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | message.revision === cursor.revision + 1 → message.revision === cursor.revision + 2
it.effect(
  "AD5: A navigation delivery that follows what is held (the same incarnation, the next revision), as HQ sends it after a persona template is saved, is committed: the template is held and every record of the first delivery stays",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      yield* fixture.send(recorded("scope-values", "mate-hq/navigation.scope-values"));
      yield* settle;

      const reads = readsOfState(store.state());
      expect(reads.fact("hqPersonaTemplates", "v9")).toMatchObject({
        kind: "known",
        value: { templates: [{ id: "v2" }] },
      });
      expect(reads.fact("placement", "v2").kind).toBe("known");
      for (const family of [
        "hqOrganization",
        "hqStatus",
        "hqAutoUpdatePolicy",
        "hqPersonaTemplates",
      ] as const) {
        expect(reads.fact(family, "v9").kind, family).toBe("known");
      }

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | message.revision === cursor.revision + 1 → message.revision >= cursor.revision
it.effect(
  "AD6: A navigation delivery that does not follow what is held, HQ's own delta arriving a second time, is never committed: HQ is asked for the navigation whole by one subscribe, with no cursor and no unsubscribe before it",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const delta = recorded("scope-values", "mate-hq/navigation.scope-values");
      yield* fixture.send(delta);
      yield* settle;

      const before = fixture.sent.length;
      yield* fixture.send(delta);
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests).toHaveLength(1);
      const [subscribe] = requests;
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes).toHaveLength(1);
      const entry = subscribe.scopes[0]!;
      expect(entry.scope).toEqual({ kind: "navigation" });
      expect("cursor" in entry).toBe(false);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | scopes.push(scope); → void scope;
it.effect(
  "AD7: HQ saying the navigation changed, as HQ sends it, is answered on the open socket by one retry naming the navigation; no value is assumed",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      const before = fixture.sent.length;
      yield* fixture.send(recorded("scope-changed", "mate-hq/navigation.scope-changed"));
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests).toHaveLength(1);
      expect(requests).toEqual([{ type: "retry", scopes: [{ kind: "navigation" }] }]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (answering.size > 0) return; → if (answering.size < 0) return;
it.effect(
  "AD80: Changes HQ reports while a retry is unanswered are asked again in one retry after its answer, never one retry each; breaks: a busy organisation's changes cost a read of the person each",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const changedNavigation = recorded("scope-changed", "mate-hq/navigation.scope-changed");
      const attention = { kind: "attention", projectId: "v33", health: "apart" } as const;
      const retries = (from: number) =>
        fixture.sent
          .slice(from)
          .flatMap(({ request }) => (request.type === "retry" ? [request] : []));

      const before = fixture.sent.length;
      yield* fixture.send(changedNavigation);
      yield* settle;
      expect(retries(before)).toEqual([{ type: "retry", scopes: [{ kind: "navigation" }] }]);

      // While HQ reads it, a Mate's attention and the navigation change again.
      const unanswered = fixture.sent.length;
      yield* fixture.send({ type: "scope-changed", scope: attention });
      yield* settle;
      yield* fixture.send(changedNavigation);
      yield* settle;
      expect(retries(unanswered)).toEqual([]);

      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(retries(unanswered)).toEqual([
        { type: "retry", scopes: [attention, { kind: "navigation" }] },
      ]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | refresh.add(registered.families[0]!.scope); → askAgain(registered, now);
it.effect(
  "AD73: A move of the person's access asks the navigation and the moved projects' held scopes again by one subscribe, never by retry, so HQ reads the person afresh; HQ's own change is still answered by retry",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* settle;
      const moved = [
        { kind: "navigation" },
        { kind: "attention", projectId: "v33", health: "apart" },
      ];

      const before = fixture.sent.length;
      link.accessChanged(["v33"]);
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests.map(({ type }) => type)).toEqual(["subscribe"]);
      const [subscribe] = requests;
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes.map(({ scope }) => scope)).toEqual(moved);
      expect(subscribe.scopes.filter((entry) => "cursor" in entry)).toEqual([]);

      const changed = fixture.sent.length;
      yield* fixture.send(recorded("scope-changed", "mate-hq/navigation.scope-changed"));
      yield* settle;
      expect(fixture.sent.slice(changed).map(({ request }) => request)).toEqual([
        { type: "retry", scopes: [{ kind: "navigation" }] },
      ]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | cursors.delete(hqScopeKey(scope)); → cursors.get(hqScopeKey(scope));
it.effect(
  "AD75: A move of the person's access asks each scope again whole, without its cursor, so records HQ withheld while the access was gone come back when it returns",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      yield* fixture.send(reset);
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const placed = () => readsOfState(store.state()).fact("placement", "v2").kind;
      expect(placed()).toBe("known");

      // The access goes: HQ's baseline removes the project.
      yield* fixture.send({
        ...reset,
        revision: 2,
        values: reset.values.filter(({ key }) => key !== "project:v2"),
        removals: [{ key: "project:v2", reason: "no-access" }],
      });
      yield* settle;
      expect(placed()).toBe("withheld");

      // It returns: the navigation is asked whole, and HQ's baseline naming the project restores it.
      const before = fixture.sent.length;
      link.accessChanged([]);
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      const subscribe = requests.find(({ type }) => type === "subscribe");
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes.map(({ scope }) => scope)).toEqual([{ kind: "navigation" }]);
      expect("cursor" in subscribe.scopes[0]!).toBe(false);
      yield* fixture.send({ ...reset, revision: 3 });
      yield* settle;
      expect(placed()).toBe("known");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | ...(cursor === undefined ? {} : { cursor }), → ...(cursor !== undefined ? {} : { cursor }),
it.effect(
  "AD8: When HQ ends a socket as planned, the next one resumes the navigation from the cursor of the last delivery HQ sent and names every record held, so an unchanged navigation is not sent again",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      yield* fixture.send(reset);
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      yield* fixture.endSegment;
      yield* settle;
      const [first] = fixture.sent.filter(({ segment }) => segment === 2);
      assert(first?.request.type === "subscribe");
      const entry = first.request.scopes.find(({ scope }) => scope.kind === "navigation");
      expect(entry?.cursor).toEqual({ incarnation: reset.incarnation, revision: reset.revision });
      expect(entry?.knownKeys?.toSorted()).toEqual(
        ["org", "status", "project:v2", "auto-update-policy", "persona-templates"].toSorted(),
      );

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | ? [{ ...registered, wire: { ...registered.wire, version: workVersion } }] → ? [registered]
it.effect(
  "AD125: An HQ that gains Work history sends the new scope without the latest-only cursor and its earlier releases reach the reader",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const appId = "shop";
      const { store, fixture, link, fiber } = yield* opened(orgId);
      const release = link.demandDetail({ family: "hqAppWork", ownerId: appId });
      const latest = { kind: "app-work", appId } as const;
      const history = { ...latest, version: 2 } as const;
      const ready = scopeReady(NAVIGATION);
      const first = { ...ready, core: { ...ready.core, appWork: 1 } };
      const upgraded = { ...first, core: { ...first.core, appWorkHistory: 2 } };
      const live = { tag: "v1.1.0", at: null };
      const earlier = { tag: "v1.0.0", at: "2026-11-28T10:00:00Z", keys: ["c:web:1"] };
      const work = {
        phases: { making: [], checked: [], merged: [], live: null },
        notStarted: [],
        release: {
          candidate: null,
          carries: [],
          gate: "closed",
          reason: null,
          tag: null,
          inFlight: null,
          outside: 0,
        },
        live,
      };
      const frame = {
        type: "scope-reset" as const,
        scope: latest,
        incarnation: INCARNATION,
        revision: 9,
        values: [{ key: "work", value: work }],
        removals: [],
      };
      const view = () => appWork.derive(readsOfState(store.state()), { orgId, appId });
      const subscriptions = (onSegment: number) =>
        fixture.sent.flatMap(({ segment, request }) =>
          segment === onSegment && request.type === "subscribe"
            ? request.scopes.filter(({ scope }) => scope.kind === "app-work")
            : [],
        );
      yield* fixture.send(first);
      yield* settle;
      expect(subscriptions(1)).toEqual([{ scope: latest, knownKeys: [] }]);
      yield* fixture.send(frame);
      yield* fixture.send({ ...first, scope: latest, revision: frame.revision });
      yield* settle;
      expect(view().answer?.phases.live).toEqual([{ ...live, keys: null }]);

      yield* fixture.endSegment;
      yield* settle;
      yield* fixture.send(upgraded);
      yield* settle;
      expect(subscriptions(2)).toEqual([{ scope: history, knownKeys: ["work"] }]);
      const groups = [{ ...live, keys: null }, earlier];
      yield* fixture.send({
        ...frame,
        scope: history,
        revision: 1,
        values: [
          { key: "work", value: { ...work, phases: { ...work.phases, live: groups } } },
          {
            key: "work:c:web:1",
            value: {
              change: { repo: "web", number: 1 },
              task: null,
              state: "live",
              title: "Update checkout",
              standing: null,
              ask: null,
              holder: null,
              mine: false,
              conversations: [],
              failed: [],
              busy: [],
              stands: { stage: false, release: null, reason: null, liveIn: earlier.tag },
            },
          },
        ],
      });
      yield* fixture.send({ ...upgraded, scope: history });
      yield* settle;
      expect(view().answer?.phases.live).toEqual(groups);
      expect(view().rows.get("c:web:1")).toMatchObject({ state: "live", liveAt: earlier.at });
      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | const accessDenied = accessEnded(message) !== null; → const accessDenied = accessEnded(message) === null;
it.effect(
  "AD9: HQ's refusal of a Mate's attention to a person who may not see its project, as HQ sends it, ends that read as denied: the scope is let go on the socket and no longer demanded",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("org");
      const release = link.demandDetail({ family: "hqMate", ownerId: "v1" });
      yield* settle;
      const before = fixture.sent.length;
      yield* fixture.send(recorded("scope-error", "mate-hq/attention.scope-error.forbidden"));
      yield* settle;
      expect(streamOf(store.state(), hqMateScope("org", "v1"))).toMatchObject({
        phase: "refused",
        demanded: false,
        fault: { outcome: "authoritative-denial", code: "forbidden" },
      });
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests).toHaveLength(1);
      expect(requests).toEqual([
        { type: "unsubscribe", scopes: [{ kind: "attention", projectId: "v1" }] },
      ]);

      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/zerops/hq/accessEnded.ts | case "chief_owner_required": → case "chief_owner":
it.effect(
  "AD10: HQ's refusal of another person's Chief, as HQ sends it, ends that read as denied and keeps whose Chief it is: the owner's id HQ named stays on the refusal",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("org");
      const release = link.demandDetail({ family: "hqMate", ownerId: "v1" });
      yield* settle;
      yield* fixture.send(
        recorded("scope-error", "mate-hq/attention.scope-error.chief-owner-required"),
      );
      yield* settle;
      expect(streamOf(store.state(), hqMateScope("org", "v1"))).toMatchObject({
        phase: "refused",
        fault: { outcome: "authoritative-denial", code: "chief_owner_required", message: "v2" },
      });

      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* open.send({ type: "pong" }); → yield* open.send({ type: "retry" });
it.effect(
  "AD11: HQ's ping, as HQ sends it, is answered with a pong on the same socket, so HQ does not close the stream for silence",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("org");
      const before = fixture.sent.length;
      yield* fixture.send(recorded("ping", "mate-hq/stream.ping"));
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests).toHaveLength(1);
      expect(requests).toEqual([{ type: "pong" }]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | (fact.content.value as PlacementValue).mate != null → (fact.content.value as PlacementValue).mate == null
it.effect(
  "AD13: Each application and project of HQ's first navigation delivery to a person who sees placed Mates, as HQ sends it, is held with its place: an application names its projects, a project its application, and HQ is asked for the attention of each Mate and of no other project",
  () =>
    Effect.gen(function* () {
      const frame = recorded("scope-reset", "mate-hq/navigation.scope-reset.placed");
      const { store, fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(frame);
      yield* settle;

      const rows: [Family, string][] = [
        ["hqOrganization", "v265"],
        ["hqStatus", "v265"],
        ["hqAutoUpdatePolicy", "v265"],
        ["hqPersonaTemplates", "v265"],
        ["hqApp", "v2"],
        ["hqApp", "v30"],
        ["hqApp", "v44"],
        ["hqApp", "v69"],
        ["hqApp", "v204"],
        ["hqApp", "v235"],
        ["placement", "v33"],
        ["placement", "v198"],
        ["placement", "v71"],
        ["placement", "v148"],
        ["placement", "v5"],
        ["placement", "v207"],
        ["placement", "v238"],
        ["placement", "v55"],
      ];
      expect(rows).toHaveLength(frame.values.length);
      const reads = readsOfState(store.state());
      for (const [family, id] of rows) {
        expect.soft(reads.fact(family, id).kind, `${family} ${id}`).toBe("known");
      }
      expect(reads.fact("hqApp", "v69")).toMatchObject({
        value: { projectIds: ["v198", "v71", "v148"] },
      });
      expect(reads.fact("placement", "v71")).toMatchObject({ value: { appId: "v69" } });
      expect(reads.fact("placement", "v33")).toMatchObject({ value: { appId: "v30" } });

      const scopes = fixture.sent.flatMap(({ request }) =>
        request.type === "subscribe" ? request.scopes.map(({ scope }) => scope) : [],
      );
      expect(scopes.filter((scope) => scope.kind !== "attention")).toEqual([
        { kind: "navigation" },
      ]);
      const attention = scopes
        .filter((scope) => scope.kind === "attention")
        .sort((a, b) => a.projectId.localeCompare(b.projectId));
      expect(attention).toEqual(
        ["v198", "v207", "v238", "v33", "v5", "v55"].map((projectId) => ({
          kind: "attention",
          projectId,
          health: "apart",
        })),
      );

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (message.disposition !== "refused") wakeAttempt?.(); → if (message.disposition === "refused") wakeAttempt?.();
it.effect(
  "AD60: A navigation whose first answer HQ fails transiently on an open socket is asked again on that socket once its retry is due, and not before",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const subscribes = () =>
        fixture.sent.flatMap(({ segment, request }) =>
          request.type === "subscribe" ? [{ segment, request }] : [],
        );
      expect(subscribes()).toHaveLength(1);
      const [first] = subscribes();

      yield* fixture.send({
        type: "scope-error",
        scope: { kind: "navigation" },
        code: "unavailable",
        reason: "v1",
        disposition: "transient",
      });
      yield* settle;
      expect(subscribes()).toHaveLength(1);

      // The first retry falls between half and the whole of the backoff's base, by its jitter.
      const shortest = STREAM_POLICY.backoffBaseMs / 2;
      yield* TestClock.adjust(shortest - 1);
      yield* settle;
      expect(subscribes()).toHaveLength(1);

      yield* TestClock.adjust(STREAM_POLICY.backoffBaseMs - shortest + 1);
      yield* settle;
      const asked = subscribes();
      expect(asked).toHaveLength(2);
      const again = asked[1]!;
      expect(again.segment).toBe(first!.segment);
      assert(again.request.type === "subscribe");
      expect(again.request.scopes.map(({ scope }) => scope)).toContainEqual({
        kind: "navigation",
      });

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | store.dispatch({ kind: "forget", scopes: [...owned] }); → store.dispatch({ kind: "forget", scopes: [] });
it.effect(
  "AD62: Ending an account's HQ lifetime forgets its protected Git facts and drops every answer and hold arriving after",
  () =>
    Effect.gen(function* () {
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset.placed");
      const { store, fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(reset);
      yield* fixture.send({
        ...recorded("scope-ready", "mate-hq/navigation.scope-ready"),
        incarnation: reset.incarnation,
        revision: reset.revision,
      });
      yield* settle;
      const shop = reset.values.find(({ key }) => key === "app:v2")!.value as object;
      const delivered = (revision: number) =>
        fixture.send({
          type: "scope-values",
          scope: { kind: "navigation" },
          incarnation: reset.incarnation,
          revision,
          values: [{ key: "app:v2", value: { ...shop, environments: [gitEnvironment] } }],
          removals: [],
        });
      const environments = () =>
        hqNavigation.derive(readsOfState(store.state()), "v265").deliveryEnvironments;
      const holdsGit = () =>
        [...store.state().facts.values()].some(
          (fact) =>
            fact.content.kind === "value" &&
            JSON.stringify(fact.content.value).includes(gitRemote.url),
        );
      yield* delivered(reset.revision + 1);
      yield* settle;
      expect(environments()["v2"]).toMatchObject([{ id: gitEnvironment.id }]);

      link.stop();
      expect(environments()).toEqual({});
      expect(holdsGit()).toBe(false);

      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "v2" });
      yield* delivered(reset.revision + 2);
      yield* settle;
      expect(environments()).toEqual({});
      expect(holdsGit()).toBe(false);
      expect(link.details!()).toEqual([]);
      expect(streamOf(store.state(), hqAppDetailScope("v265", "v2")).demanded).toBe(false);

      release();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | switch (failure.disposition) { → switch (failure.disposition === "refused" ? "session-ended" : failure.disposition) {
it.effect(
  "AD63: HQ refusing the whole socket (4403) is asked again only on the person's retry, never by time",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = hqFixtureWire();
      const link = hqNavigationLink({ orgId: "v9", wire: fixture.wire, store });
      const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
      const fiber = yield* Effect.forkChild(supervisor.run);
      yield* settle;
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(fixture.opens()).toBe(1);

      yield* fixture.drop(classifyHqClose(4403));
      yield* settle;
      for (let waited = 0; waited < 10; waited++) {
        yield* TestClock.adjust(STREAM_POLICY.backoffCapMs);
        yield* settle;
      }
      expect(fixture.opens()).toBe(1);

      yield* supervisor.signal("manual-retry");
      yield* settle;
      expect(fixture.opens()).toBe(2);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* open.send({ type: "unsubscribe", scopes: [entry.registered.wire] }); → yield* Effect.void;
it.effect(
  "AD81: A demotion and a give-back each ask HQ for the navigation alone by one subscribe; a Mate's attention is let go on the socket with its placement and asked again by one subscribe once HQ's answer places it again; breaks: a Mate HQ withheld stays asked, so HQ keeps reading the person for it, or one placed again never has its attention read",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      yield* settle;
      const navigation = { kind: "navigation" };
      const attention = { kind: "attention", projectId: "v2", health: "apart" };
      const asked = (from: number) =>
        fixture.sent
          .slice(from)
          .map(({ request }) =>
            request.type === "subscribe"
              ? { type: request.type, scopes: request.scopes.map(({ scope }) => scope) }
              : request,
          );

      // Demoted: Zerops says the person's membership moved; HQ's answer withholds the project.
      const demoted = fixture.sent.length;
      link.accessChanged([]);
      yield* settle;
      expect(asked(demoted)).toEqual([{ type: "subscribe", scopes: [navigation] }]);
      yield* fixture.send({
        ...reset,
        revision: 2,
        values: reset.values.filter(({ key }) => key !== "project:v2"),
        removals: [{ key: "project:v2", reason: "no-access" }],
      });
      yield* fixture.send({ ...ready, revision: 2 });
      yield* settle;
      expect(asked(demoted)).toEqual([
        { type: "subscribe", scopes: [navigation] },
        { type: "unsubscribe", scopes: [attention] },
      ]);

      // Given back: the navigation alone is asked; HQ's answer placing the Mate asks its attention.
      const given = fixture.sent.length;
      link.accessChanged([]);
      yield* settle;
      expect(asked(given)).toEqual([{ type: "subscribe", scopes: [navigation] }]);
      yield* fixture.send({ ...reset, revision: 3 });
      yield* fixture.send({ ...ready, revision: 3 });
      yield* settle;
      expect(asked(given)).toEqual([
        { type: "subscribe", scopes: [navigation] },
        { type: "subscribe", scopes: [attention] },
      ]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);
