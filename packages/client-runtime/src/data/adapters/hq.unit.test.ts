// @effect-diagnostics nodeBuiltinImport:off -- reads the repository's data-path ledger.
import { assert, expect, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import type { ReleaseServicePlan } from "@t3tools/shared/hqRelease";
import type { HqStreamRequest } from "@t3tools/shared/hqStream";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import { AtomRegistry } from "effect/reactivity";
import {
  APPLICATION_DETAIL,
  CHANGE_LINK,
  CHANGE_PRESSES,
  DRAFT_CHANGE,
  HEAD,
  LATER_DRAFT_CHANGE,
  NAVIGATION,
  scopeReady,
} from "../__fixtures__/hqProtocol2.ts";
import { gitEnvironment, gitRemote, hqFixtureWire } from "../__fixtures__/hqWire.ts";
import { recorded, recordedValue } from "../__fixtures__/recorded.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { changeReadOwner } from "../families/hqChangeRead.ts";
import { releaseReviewOwner } from "../families/hqReleaseReview.ts";
import { hqMateFamily } from "../families/hqMate.ts";
import { hqMateReportScope } from "../families/hqMateReport.ts";
import { hqMateComputersScope, mateComputersDemand } from "../families/hqMateComputers.ts";
import { otherWaitsDemand } from "../families/hqOtherWaits.ts";
import { hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqAppsScope, matePartsFamily, placementsScope } from "../families/hqNavigation.ts";
import type { ReadAfresh } from "../demand.ts";
import type { Family } from "../model.ts";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { makeOperations } from "../operations/coordinator.ts";
import { makeHqExecutor } from "../operations/executors/hq.ts";
import { waitForOperationApplied } from "../operations/applied.ts";
import { appWork } from "../projections/appWork.ts";
import { hqChangeMetadata } from "../projections/hqChangeMetadata.ts";
import { browserRead, liveBrowsers, openBrowsers } from "../projections/hqBrowsers.ts";
import { otherWaits } from "../projections/hqOtherWaits.ts";
import { hqAppDetail } from "../projections/hqAppDetail.ts";
import { hqReleaseReview } from "../projections/hqReleaseReview.ts";
import { scopeFreshness } from "../projections/freshness.ts";
import { organizationRepositories } from "../projections/project/index.ts";
import { environmentsWithJobs } from "../families/hqAppDeliveries.ts";
import { hqNavigation } from "../projections/hqNavigation.ts";
import { needsYou, releaseWait } from "../projections/viewer/index.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { STREAM_POLICY, type StreamFault } from "../streamMachine.ts";
import { superviseLink } from "../supervisor.ts";
import { classifyHqClose, HQ_KEPT_MS, hqNavigationLink, type HqKept, type HqWire } from "./hq.ts";
import { mateTicketIssuer } from "./hqMateTicket.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";
import { classifyHqCall, makeHqWire } from "./hqWire.ts";
import { settingId, settingScope } from "../families/hqTaskSources.ts";
import { standingLiterals } from "../../zerops/standingLiterals.ts";

const opened = (
  orgId: string,
  reads: Pick<HqWire, "metadata" | "releaseReview"> = {},
  kept?: HqKept,
) =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const fixture = hqFixtureWire();
    const link = hqNavigationLink({ orgId, wire: { ...fixture.wire, ...reads }, store, kept });
    const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
    const fiber = yield* Effect.forkChild(supervisor.run);
    yield* settle;
    return { store, fixture, link, fiber, supervisor };
  });

/**
 * The navigation delivery HQ sent a person after a persona template was saved, the frame whole as
 * mate-hq recorded it (`navigation.scope-values`, recorded 2026-11-23); mate-hq 2416412f68
 * retired that recording when HQ began answering such retries with a whole `scope-reset`.
 */
const templateSaved = {
  type: "scope-values",
  scope: {
    kind: "navigation",
  },
  incarnation: "336bf58c-f0a4-4b94-97f0-84a1c7b4ae05:1",
  revision: 2,
  values: [
    {
      key: "persona-templates",
      value: {
        orgId: "v1",
        templates: [
          {
            id: "v2",
            name: "v2",
            description: "",
            instructions: "v3",
            revision: 1,
          },
        ],
      },
    },
  ],
  removals: [],
} as const;

const draftFrame = (changes: ReadonlyArray<unknown>, revision = 1) => ({
  type: revision === 1 ? ("scope-reset" as const) : ("scope-values" as const),
  scope: APPLICATION_DETAIL,
  values: [{ key: "changes", value: changes }],
  removals: [],
});

const draftsOf = (store: ReturnType<typeof makeAccountStore>) => {
  const fact = readsOfState(store.state()).fact("hqAppDetail", "shop/changes");
  return fact.kind === "known" && fact.value.kind === "changes" ? fact.value.value : undefined;
};

// witness: packages/client-runtime/src/data/adapters/hq.ts | unreadLogged.add(said); → return;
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
        value: { projectId: "future", person: { ownerUserId: "v22" } },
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

// witness: packages/client-runtime/src/data/adapters/hq.ts | appChanges(appId) !== undefined || → true ||
it.effect(
  "AD142: A change's record asked before its application's change list arrived is read once: the list's arrival does not send the read again; breaks: each opening of a Mate with an open change asks HQ for that change twice",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const answer = yield* Schema.decodeUnknownEffect(ChangeMetadataResponse)({
        change: DRAFT_CHANGE,
        review: {
          mergeBase: null,
          files: [],
          filesTruncated: false,
          conflictPaths: [],
          commits: [],
          commitsTruncated: false,
        },
      });
      const sent: Array<string> = [];
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const { store, fixture, link } = yield* opened(orgId, {
        metadata: (request) =>
          Effect.sync(() => {
            sent.push(changeReadOwner(request));
            return answer;
          }),
      });
      const release = link.demandDetail({ family: "hqChangeMetadata", ownerId: owner });
      yield* settle;
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      yield* fixture.send(draftFrame([DRAFT_CHANGE]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner })).toMatchObject({
        kind: "read",
        detail: { change: { repos: [{ head: HEAD }] } },
      });
      expect(sent).toEqual([owner]);
      release();
      link.stop();
    }),
);

/** A gesture's crossings as `scripts/data-paths-ledger.json` lists them. */
interface LedgerGesture {
  readonly crossings: Readonly<Record<string, { readonly count: number; readonly per?: string }>>;
}
const dataPathLedger = JSON.parse(
  NodeFS.readFileSync(
    NodePath.join(import.meta.dirname, "../../../../../scripts/data-paths-ledger.json"),
    "utf8",
  ),
) as Readonly<Record<string, LedgerGesture>>;

/** What the ledger lets one gesture send, for this many of each `per`. */
const ledgerCrossings = (gesture: string, per: Readonly<Record<string, number>>) =>
  Object.fromEntries(
    Object.entries(dataPathLedger[gesture]!.crossings).map(([crossing, line]) => [
      crossing,
      line.count * (line.per === undefined ? 1 : per[line.per]!),
    ]),
  );

/** An HQ request as the ledger names its crossing. */
const crossingOf = (method: string, path: string) =>
  `${method} ${path
    .replace(/^\/api\/mates\/[^/]+\/ticket$/u, "/api/mates/:projectId/ticket")
    .replace(/^\/api\/apps\/[^/]+\/tasks$/u, "/api/apps/:appId/tasks")
    .replace(
      /^\/api\/apps\/[^/]+\/changes\/[^/]+\/metadata$/u,
      "/api/apps/:appId/changes/:number/metadata",
    )}`;

// witness: packages/client-runtime/src/data/adapters/hqMateTicket.ts | held.hq === hq && now() - held.at < PRIMED_TICKET_MS → held.hq === hq && now() - held.at > PRIMED_TICKET_MS
it.effect(
  "AD144: Opening one Mate sends HQ only the crossings the data-path ledger lists for it: one ticket, asked ahead and taken by the attempt, one Board read across the pill's stand-in and conversation, one record per open change; breaks: an opening asks HQ again for a ticket, the Board or a change nobody needs anew",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const projectId = "mate";
      const at = Date.parse("2026-12-08T10:00:00Z");
      const second = { ...DRAFT_CHANGE, number: 8, branch: "mate/mate-1/8" };
      const review = {
        mergeBase: null,
        files: [],
        filesTruncated: false,
        conflictPaths: [],
        commits: [],
        commitsTruncated: false,
      };
      const crossed: Record<string, number> = {};
      const api = makeHqApi({
        reloadRequired: () => {},
        orgId,
        address: "https://hq.example",
        now: () => at,
        accessToken: async () => ({ token: "person-token", expiresAt: "2026-12-09T10:00:00Z" }),
        kept: {
          read: () => ({ token: "session", expiresAtMs: at + 3_600_000 }),
          keep: () => undefined,
          forget: () => undefined,
        },
        openSocket: () => {
          throw new Error("The navigation socket is the fixture's");
        },
        fetch: async (url, init) => {
          const path = new URL(url).pathname;
          const crossing = crossingOf(init?.method ?? "GET", path);
          crossed[crossing] = (crossed[crossing] ?? 0) + 1;
          if (path.endsWith("/ticket"))
            return Response.json({
              ticket: "ticket",
              expiresIn: 60,
              origin: "https://mate.example",
              grantSeconds: 3600,
              serviceId: "s",
              entry: "operates",
            });
          if (path.endsWith("/tasks")) return Response.json({ tasks: [] });
          const number = Number(path.split("/").at(-2));
          return Response.json({ change: number === 8 ? second : DRAFT_CHANGE, review });
        },
      });
      const { open: _open, ...reads } = makeHqWire(api);
      const { store, fixture, link } = yield* opened(orgId, reads);
      const app = recordedValue("scope-reset", "mate-hq/navigation.birth.running");
      assert(typeof app === "object" && app !== null && "values" in app);
      assert(Array.isArray(app.values));
      const recordedApp = app.values.find((entry: { key: string }) =>
        entry.key.startsWith("app:"),
      ).value;
      yield* fixture.send({
        type: "scope-reset",
        scope: NAVIGATION,
        values: [
          { key: "app:shop", value: { ...recordedApp, id: "shop" } },
          { key: "tasks:shop", value: { id: "shop", boardRevision: 17 } },
        ],
        removals: [],
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;

      const tickets = mateTicketIssuer(
        () => api,
        () => at,
      );
      tickets.prime({ orgId, projectId });
      const board = makeTaskSourceSettings({ store, api, makeId: () => "v5" });
      const key = { orgId, appId: "shop" };
      const boardHeld = () =>
        Effect.promise(
          () =>
            new Promise<void>((resolve) => {
              const check = () => {
                if (
                  streamOf(store.state(), settingScope("hqAppTasks", key)).phase !== "live" ||
                  readsOfState(store.state()).fact("hqAppTasks", settingId(key)).kind !== "known"
                )
                  return;
                unsubscribe();
                resolve();
              };
              const unsubscribe = store.subscribe(check);
              check();
            }),
        );
      const standIn = board.demandApp("hqAppTasks", key);
      const records = [DRAFT_CHANGE, second].map((change) =>
        link.demandDetail({
          family: "hqChangeMetadata",
          ownerId: changeReadOwner({ link: { ...CHANGE_LINK, number: change.number } }),
        }),
      );
      yield* settle;
      yield* fixture.send(draftFrame([DRAFT_CHANGE, second]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      yield* tickets.issue({ orgId, projectId });
      yield* boardHeld();
      standIn();
      const conversation = board.demandApp("hqAppTasks", key);
      yield* boardHeld();
      yield* settle;

      expect(crossed).toEqual(ledgerCrossings("open-one-mate", { "open change": 2 }));
      conversation();
      for (const release of records) release();
      board.close();
      link.stop();
    }),
);

/** A change's record as a page holds it, its read answered by `metadata` at the moment it is asked. */
const changeOnPage = (metadata: () => Effect.Effect<ChangeMetadataResponse, StreamFault>) =>
  Effect.gen(function* () {
    const orgId = "org";
    const owner = changeReadOwner({ link: CHANGE_LINK });
    const { store, fixture, link } = yield* opened(orgId, {
      metadata: () => Effect.suspend(metadata),
    });
    return {
      fixture,
      link,
      show: () => link.demandDetail({ family: "hqChangeMetadata", ownerId: owner }),
      read: () => hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner }),
      list: (changes: ReadonlyArray<unknown>, revision = 1) =>
        Effect.gen(function* () {
          yield* fixture.send(draftFrame(changes, revision));
          if (revision === 1) yield* fixture.send(scopeReady(APPLICATION_DETAIL));
          yield* settle;
        }),
    };
  });
const NO_SUCH_CHANGE: StreamFault = {
  outcome: "definitive-refusal",
  code: "change_not_found",
  message: "There is no such change.",
};
const DRAFT_RECORD = Schema.decodeUnknownEffect(ChangeMetadataResponse)({
  change: DRAFT_CHANGE,
  review: {
    mergeBase: "e".repeat(40),
    files: [],
    filesTruncated: false,
    conflictPaths: [],
    commits: [],
    commitsTruncated: false,
  },
}).pipe(Effect.orDie);

// witness: packages/client-runtime/src/data/adapters/hq.ts | (family === "hqChangeMetadata" || family === "hqChangeCommits") && → family === "hqChangeCommits" &&
it.effect(
  "AD-BORNLATER: A change asked for before HQ holds it is asked for again when a page shows it next; breaks: a change the Mate handed over stays without its files until the page is reloaded",
  () =>
    Effect.gen(function* () {
      let metadata: Effect.Effect<ChangeMetadataResponse, StreamFault> =
        Effect.fail(NO_SUCH_CHANGE);
      const page = yield* changeOnPage(() => metadata);
      const appShown = page.link.demandDetail({ family: "hqAppDetail", ownerId: "shop" });
      const leave = page.show();
      yield* settle;
      yield* page.fixture.send(scopeReady(NAVIGATION));
      yield* page.list([]);
      expect(page.read()).toEqual({ kind: "gone" });
      leave();
      yield* settle;

      metadata = DRAFT_RECORD;
      yield* page.list([DRAFT_CHANGE], 2);
      const release = page.show();
      yield* settle;
      expect(page.read()).toMatchObject({
        kind: "read",
        detail: { change: { number: 7 }, review: { mergeBase: "e".repeat(40) } },
      });
      release();
      appShown();
      page.link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqPictures.ts | yield* signal(scope, { kind: "input-changed" }); → yield* Effect.void;
it.effect(
  "AD-BORNDURING: A change that HQ lists while a read of it is on its way to not found is read again; breaks: the change handed over at that moment stays without its files until the page is reloaded",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const answer = yield* Deferred.make<ChangeMetadataResponse, StreamFault>();
      let metadata: Effect.Effect<ChangeMetadataResponse, StreamFault> = Effect.andThen(
        Deferred.succeed(started, undefined),
        Deferred.await(answer),
      );
      const page = yield* changeOnPage(() => metadata);
      const release = page.show();
      yield* settle;
      yield* page.fixture.send(scopeReady(NAVIGATION));
      yield* page.list([]);
      yield* Deferred.await(started);

      metadata = DRAFT_RECORD;
      yield* page.list([DRAFT_CHANGE], 2);
      yield* Deferred.fail(answer, NO_SUCH_CHANGE);
      yield* settle;
      expect(page.read()).toMatchObject({
        kind: "read",
        detail: { change: { number: 7 }, review: { mergeBase: "e".repeat(40) } },
      });
      release();
      page.link.stop();
    }),
);

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts | if (listed === undefined || request?.snapshot?.version !== undefined) return { kind: "gone" }; → if (request !== null) return { kind: "gone" };
it.effect(
  "AD-LISTEDSTANDS: A change that its application lists is never gone, whatever its own read said, and is gone once HQ drops it from the list; breaks: This change is gone. stands over a change that waits for its Accept",
  () =>
    Effect.gen(function* () {
      const page = yield* changeOnPage(() => Effect.fail(NO_SUCH_CHANGE));
      const release = page.show();
      yield* settle;
      yield* page.fixture.send(scopeReady(NAVIGATION));
      yield* page.list([DRAFT_CHANGE]);
      expect(page.read()).toMatchObject({
        kind: "read",
        detail: { change: { number: 7, may: DRAFT_CHANGE.may } },
        refreshing: false,
        unavailable: false,
      });
      yield* page.list([], 2);
      expect(page.read()).toEqual({ kind: "gone" });
      release();
      page.link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hqPictures.ts | if (options.refresh?.has(scope)) yield* signal(scope, { kind: "revalidate" }); → if (!options.refresh?.has(scope)) yield* signal(scope, { kind: "revalidate" });
it.effect(
  "AD99: An open change read follows a second Accept even when an earlier read is in flight; breaks: the review never shows version two or offers Merge",
  () =>
    Effect.gen(function* () {
      const first = {
        number: 1,
        title: "Add checkout",
        heads: { web: "a".repeat(40) },
        acceptedAt: DRAFT_CHANGE.openedAt,
      };
      const second = {
        number: 2,
        title: DRAFT_CHANGE.title,
        heads: { web: HEAD },
        acceptedAt: "2026-11-28T11:00:00Z",
      };
      const acceptedVersion = (
        { heads, ...summary }: typeof first,
        body: string,
        text: string,
      ) => ({
        ...summary,
        repos: Object.entries(heads).map(([repo, head]) => ({
          repo,
          head,
          main: "c".repeat(40),
          builtTree: "d".repeat(40),
          headRef: `refs/accepted/${summary.number}`,
          builtRef: `refs/accepted/${summary.number}/built`,
        })),
        body,
        text,
        buildId: `build-${summary.number}`,
        latestBuildId: `build-${summary.number}`,
        snapshot: { services: [], vaultDigest: "vault" },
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
            // The change itself is the application's detail's; its review is this read's alone.
            mergeBase: change === accepted ? "e".repeat(40) : null,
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
          review: { mergeBase: "e".repeat(40) },
        },
      });
      release();
      link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (request.snapshot?.version === undefined && next === undefined) { → if (request.snapshot?.version === undefined && next?.revision === undefined) {
it.effect(
  "AD-ACCEPTKEEPS: A Draft's open read keeps its record while HQ's Accepted version that replaced it is read again, and then shows that version; breaks: a sheet blanks to Reading change… the moment its check passes",
  () =>
    Effect.gen(function* () {
      const version = {
        number: 1,
        title: DRAFT_CHANGE.title,
        heads: { web: HEAD },
        acceptedAt: "2026-11-28T11:00:00Z",
      };
      const { branch: _branch, revision: _revision, ...published } = DRAFT_CHANGE;
      const accepted = {
        ...published,
        ...standingLiterals.mergeableAuthor,
        acceptedVersion: {
          ...version,
          repos: [
            {
              repo: "web",
              head: HEAD,
              main: "c".repeat(40),
              builtTree: "d".repeat(40),
              headRef: "refs/accepted/1",
              builtRef: "refs/accepted/1/built",
            },
          ],
          body: DRAFT_CHANGE.body,
          text: DRAFT_CHANGE.revision.text,
          buildId: "build-1",
          latestBuildId: "build-1",
          snapshot: { services: [], vaultDigest: "vault" },
        },
        updatedAt: version.acceptedAt,
        versions: [version],
      };
      const decode = Schema.decodeUnknownEffect(ChangeMetadataResponse);
      const review = {
        mergeBase: null,
        files: [],
        filesTruncated: false,
        conflictPaths: [],
        commits: [],
        commitsTruncated: false,
      };
      const draftAnswer = yield* decode({ change: DRAFT_CHANGE, review });
      const acceptedAnswer = yield* decode({ change: accepted, review });
      let metadata: Effect.Effect<ChangeMetadataResponse> = Effect.succeed(draftAnswer);
      const orgId = "org";
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const { store, fixture, link } = yield* opened(orgId, { metadata: () => metadata });
      const release = link.demandDetail({ family: "hqChangeMetadata", ownerId: owner });
      const read = () => hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner });
      yield* settle;
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* fixture.send(draftFrame([DRAFT_CHANGE]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(read()).toMatchObject({
        kind: "read",
        detail: { change: { title: DRAFT_CHANGE.title } },
      });

      const answered = yield* Deferred.make<ChangeMetadataResponse>();
      metadata = Deferred.await(answered);
      yield* fixture.send(draftFrame([accepted], 2));
      yield* settle;
      expect(read()).toMatchObject({ kind: "read", refreshing: true });
      yield* Deferred.succeed(answered, acceptedAnswer);
      yield* settle;
      expect(read()).toMatchObject({
        kind: "read",
        refreshing: false,
        detail: { change: { acceptedVersion: { number: 1 } } },
      });
      release();
      link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | phase === "baselining" && (withdrawn || scopeSpec(scope).family === "hqReleaseReview"); → phase === "baselining" && (withdrawn || scopeSpec(scope).family !== "hqAppDetail");
it.effect(
  "AD-NOSTARVE: A change's first read answers while HQ keeps moving the change; breaks: a sheet opened while HQ re-checks a change stays on Reading change… for as long as HQ pushes it",
  () =>
    Effect.gen(function* () {
      const review = {
        mergeBase: null,
        files: [],
        filesTruncated: false,
        conflictPaths: [],
        commits: [],
        commitsTruncated: false,
      };
      const answer = yield* Schema.decodeUnknownEffect(ChangeMetadataResponse)({
        change: DRAFT_CHANGE,
        review,
      });
      const first = yield* Deferred.make<ChangeMetadataResponse>();
      let asked = 0;
      // The first read waits for HQ; every later one is still out when the case looks.
      const metadata = () =>
        Effect.suspend(() => (++asked === 1 ? Deferred.await(first) : Effect.never));
      const orgId = "org";
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const { store, fixture, link } = yield* opened(orgId, { metadata });
      const release = link.demandDetail({ family: "hqChangeMetadata", ownerId: owner });
      const read = () => hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner });
      yield* settle;
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* fixture.send(draftFrame([DRAFT_CHANGE]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(read()).toEqual({ kind: "reading" });
      // HQ pushes the change as its check moves, twice before the first read answers.
      yield* fixture.send(draftFrame([{ ...DRAFT_CHANGE, updatedAt: "2026-11-28T11:01:00Z" }], 2));
      yield* settle;
      yield* fixture.send(draftFrame([{ ...DRAFT_CHANGE, updatedAt: "2026-11-28T11:02:00Z" }], 3));
      yield* settle;
      yield* Deferred.succeed(first, answer);
      yield* settle;
      expect(read()).toMatchObject({ kind: "read", detail: { change: { number: 7 } } });
      release();
      link.stop();
    }),
);

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts | lastMerger: own.lastMerger → lastMerger: listed.lastMerger
it.effect(
  "AD-LASTMERGER: A change's own read keeps who merged here last though HQ's pushed list, which never names them, replaces the rest of the change; breaks: the list of whom to ask for a merge ticks the first name of the alphabet",
  () =>
    Effect.gen(function* () {
      const answer = yield* Schema.decodeUnknownEffect(ChangeMetadataResponse)({
        change: { ...DRAFT_CHANGE, lastMerger: "sam" },
        review: {
          mergeBase: null,
          files: [],
          filesTruncated: false,
          conflictPaths: [],
          commits: [],
          commitsTruncated: false,
        },
      });
      const orgId = "org";
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const { store, fixture, link } = yield* opened(orgId, {
        metadata: () => Effect.succeed(answer),
      });
      const release = link.demandDetail({ family: "hqChangeMetadata", ownerId: owner });
      yield* settle;
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* fixture.send(draftFrame([{ ...DRAFT_CHANGE, title: "As HQ pushed it" }]));
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      expect(hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner })).toMatchObject({
        kind: "read",
        detail: { change: { title: "As HQ pushed it", lastMerger: "sam" } },
      });
      release();
      link.stop();
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (id === null) continue; → if (id === null) return;
it.effect(
  "AD-OLDPROBE: Application detail skips an older HQ's repository probe and keeps the changes that follow it",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link } = yield* opened("org");
      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "shop" });
      yield* settle;
      const frame = draftFrame([DRAFT_CHANGE]);
      yield* fixture.send({
        ...frame,
        values: [{ key: "probe:web", value: { ok: false, reason: "refused" } }, ...frame.values],
      });
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      const scope = hqAppDetailScope("org", "shop");
      expect(readsOfState(store.state()).members(scope).ids).toEqual(["shop/changes"]);
      release();
      link.stop();
    }),
);

// witness: packages/shared/src/hqChanges.ts | ? { ...change, may: [], asks: false, ...("next" in change ? { next: null } : {}) } → ? change
it.effect(
  "AD96: An unknown standing remains readable as unknown with no presses or Needs you entry; breaks: a later Core can offer a press the page does not understand",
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

// witness: packages/client-runtime/src/data/operations/committed.ts | BigInt(held) >= BigInt(cursor) → BigInt(held) > BigInt(cursor)
it.effect(
  "AD134: An Accept becomes applied after all its HQ deliveries arrive, in either HTTP and stream order, with only the metadata read owned by the change stream",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const intent = {
        kind: "accept-revision",
        orgId,
        link: CHANGE_LINK,
        ...CHANGE_PRESSES.accept.pin,
      } as const;
      const owner = changeReadOwner({ link: CHANGE_LINK });
      const accepted = { ...DRAFT_CHANGE, ...standingLiterals.acceptingBuilding };
      const metadata = (change: typeof DRAFT_CHANGE | typeof accepted) =>
        Schema.decodeUnknownSync(ChangeMetadataResponse)({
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
      const cursor = "9007199254740999";
      const workScope = { kind: "app-work", appId: APPLICATION_DETAIL.appId } as const;
      const committed = [APPLICATION_DETAIL, NAVIGATION, workScope].map((scope) => ({
        scope,
        cursor,
      }));
      const work = {
        type: "scope-reset" as const,
        scope: workScope,
        values: [
          {
            key: "work",
            value: {
              phases: { making: [], checked: [], live: null },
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
              live: null,
            },
          },
        ],
        removals: [],
      };

      for (const streamFirst of [true, false]) {
        let detail = metadata(DRAFT_CHANGE);
        const metadataReads: ChangeMetadataResponse[] = [];
        const { store, fixture, link, fiber } = yield* opened(orgId, {
          metadata: () =>
            Effect.sync(() => {
              metadataReads.push(detail);
              return detail;
            }),
        });
        const release = link.demandDetail({ family: "hqChangeMetadata", ownerId: owner });
        const releaseWork = link.demandDetail({ family: "hqAppWork", ownerId: workScope.appId });
        yield* settle;
        const ready = scopeReady(NAVIGATION);
        yield* fixture.send({ ...ready, core: { ...ready.core, appWork: 1 } });
        yield* fixture.send(draftFrame([DRAFT_CHANGE]));
        yield* fixture.send(scopeReady(APPLICATION_DETAIL));
        yield* settle;
        yield* fixture.send({ ...work, commitCursor: "9007199254740998" });
        yield* fixture.send({ ...ready, scope: workScope });
        yield* settle;
        const before = fixture.sent.length;
        const beforeMetadata = metadataReads.length;

        const asked = Promise.withResolvers<void>();
        const ack = Promise.withResolvers<Response>();
        const expiresAt = "2026-11-29T10:00:00Z";
        const api = makeHqApi({
          reloadRequired: () => {},
          orgId,
          address: "https://hq.example",
          now: () => Date.parse("2026-11-28T10:00:00Z"),
          accessToken: async () => ({ token: "person-token", expiresAt }),
          openSocket: () => {
            throw new Error("The write uses HTTP");
          },
          fetch: async (url, init) => {
            const path = new URL(url).pathname;
            if (path === "/api/door") return Response.json({ session: "session", expiresAt });
            expect([init?.method, path]).toEqual(["POST", "/api/apps/shop/changes/7/accept"]);
            asked.resolve();
            return ack.promise;
          },
        });
        const operations = makeOperations({
          store,
          makeId: () => "accept",
          executors: { hq: makeHqExecutor({ apiOf: () => api, store }) },
        });
        const submitting = yield* Effect.forkChild(operations.submit(intent));
        const requestStarted = yield* Effect.race(
          Effect.as(
            Effect.promise(() => asked.promise),
            true,
          ),
          Effect.as(Fiber.await(submitting), false),
        );
        expect(requestStarted).toBe(true);
        const navigation = fixture.send({
          type: "scope-values",
          scope: NAVIGATION,
          commitCursor: cursor,
          values: [],
          removals: [],
        });

        const changed = fixture.send({ ...draftFrame([accepted], 2), commitCursor: cursor });
        const workChanged = fixture.send({
          ...work,
          commitCursor: "9007199254741000",
        });
        if (streamFirst) {
          detail = metadata(accepted);
          yield* changed;
          yield* navigation;
          yield* workChanged;
          yield* settle;
        }
        ack.resolve(Response.json({ ...CHANGE_PRESSES.accept.body, committed }, { status: 202 }));

        const requestId = yield* Fiber.join(submitting);
        const applying = yield* Effect.forkChild(
          Effect.promise(() => waitForOperationApplied(store, requestId)),
        );
        yield* settle;
        try {
          if (!streamFirst) {
            expect(applying.pollUnsafe()).toBeUndefined();
            detail = metadata(accepted);
            yield* changed;
            yield* settle;
            expect(applying.pollUnsafe()).toBeUndefined();
            yield* navigation;
            yield* settle;
            expect(applying.pollUnsafe()).toBeUndefined();
            yield* workChanged;
            yield* settle;
          }
          expect(applying.pollUnsafe()).toMatchObject({ _tag: "Success", value: "applied" });
          const review = hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner });
          expect(review).toMatchObject({ kind: "read", detail: { change: accepted } });
          expect(metadataReads.slice(beforeMetadata).map(({ change }) => change.standing)).toEqual([
            accepted.standing,
          ]);
          expect(fixture.sent.slice(before)).toEqual([]);
        } finally {
          release();
          releaseWork();
          link.stop();
          yield* Fiber.interrupt(applying);
        }
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (decoded !== null) → if (decoded === null)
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
        ["hqApp", "v3"],
        ["hqStructure", "v3"],
        ["hqAppChanges", "v3"],
        ["hqAppReleases", "v3"],
        ["hqAppDeploys", "v3"],
        ["hqAppBoard", "v3"],
        ["placement", "v9"],
        ["hqMate", "v9"],
        ["placement", "v2"],
        [matePartsFamily.family, "v2"],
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
        scopes: [{ scope: { kind: "navigation" }, position: "0", knownKeys: [] }],
      });

      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(streamOf(store.state(), hqAppsScope("v9")).phase).toBe("live");
      expect(streamOf(store.state(), placementsScope("v9")).phase).toBe("live");
      expect(readsOfState(store.state()).fact("hqProtocol", "v9")).toMatchObject({
        kind: "known",
        value: { protocol: 2, build: "v1", autoUpdatePolicy: 1, agentUsage: 2 },
      });

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | revision: (applied += 1), → revision: applied,
it.effect(
  "AD5: A navigation delivery after the first, as HQ sends it after a persona template is saved, is committed over what is held: the template is held and every record of the first delivery stays",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      yield* fixture.send(templateSaved);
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

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (asked.has(scopeKey)) scopes.push(scope); → if (asked.has(scopeKey)) void scope;
it.effect(
  "AD7: HQ saying a Mate's attention changed is answered on the open socket by one retry naming it; no value is assumed",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      const report = link.demandDetail({ family: "hqMateReport", ownerId: "v33" });
      yield* settle;
      const attention = { kind: "attention", projectId: "v33", health: "apart" } as const;

      const before = fixture.sent.length;
      yield* fixture.send({ type: "scope-changed", scope: attention });
      yield* settle;
      expect(fixture.sent.slice(before).map(({ request }) => request)).toEqual([
        { type: "retry", scopes: [attention] },
      ]);

      report();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* signal(scope, { kind: "fault", fault: WORK_READ_INCOMPLETE, jitter: 0 }); → void scope;
it.effect(
  "AD-WORK-PUSHED-INCOMPLETE: A pushed Work answer whose summary this build cannot read ends the application's Work as its first answer does, and the person's Read Work again asks it whole from position 0; breaks: HQ pushes only what moves after it, so the Work stays incomplete with nothing to say so",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("org");
      const workScope = { kind: "app-work", appId: APPLICATION_DETAIL.appId } as const;
      const releaseWork = link.demandDetail({ family: "hqAppWork", ownerId: workScope.appId });
      yield* settle;
      const ready = scopeReady(NAVIGATION);
      yield* fixture.send({ ...ready, core: { ...ready.core, appWork: 1 } });
      yield* settle;
      const summary = {
        phases: { making: [], checked: [], live: null },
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
        live: null,
      };
      yield* fixture.send({
        type: "scope-reset",
        scope: workScope,
        commitCursor: "41",
        values: [{ key: "work", value: summary }],
        removals: [],
      });
      yield* fixture.send({ ...ready, scope: workScope });
      yield* settle;

      const before = fixture.sent.length;
      yield* fixture.send({
        type: "scope-values",
        scope: workScope,
        commitCursor: "42",
        values: [{ key: "work", value: { phases: 7 } }],
        removals: [],
      });
      yield* settle;
      expect(streamOf(store.state(), hqAppWorkScope("org", workScope.appId))).toMatchObject({
        fault: { message: "The answer about the work was incomplete. Read it again." },
      });
      // The person's Read Work again.
      link.retryDetail({ family: "hqAppWork", ownerId: workScope.appId });
      yield* settle;
      const asked = fixture.sent
        .slice(before)
        .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
        .find(({ scope }) => scope.kind === "app-work");
      expect(asked?.position).toBe("0");

      releaseWork();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/shared/src/hqWork.ts | inFlight: Schema.NullOr(Schema.String), → inFlight: Schema.NullOr(Schema.String), needs: Schema.optionalKey(Schema.Record(Schema.String, Keys)),
it.effect(
  "AD-WORK-INFLIGHT: A pushed Work answer for a release in flight, which leaves the carried changes' needs null, is applied as the application's Work; breaks: the answer reads as incomplete, so the release popover keeps the Work from before the release and offers nothing new until a reload",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("org");
      const workScope = { kind: "app-work", appId: APPLICATION_DETAIL.appId } as const;
      const releaseWork = link.demandDetail({ family: "hqAppWork", ownerId: workScope.appId });
      yield* settle;
      const ready = scopeReady(NAVIGATION);
      yield* fixture.send({ ...ready, core: { ...ready.core, appWork: 1 } });
      yield* settle;
      const release = {
        candidate: "k7",
        carries: ["c:8"],
        needs: { "c:8": [] },
        gate: "open",
        reason: null,
        tag: "v0.1.3",
        inFlight: null,
        outside: 0,
      };
      const summary = {
        phases: { making: [], checked: ["c:8"], live: [] },
        notStarted: [],
        release,
        live: { tag: "v0.1.2", at: "2026-12-19T00:20:00Z" },
      };
      yield* fixture.send({
        type: "scope-reset",
        scope: workScope,
        commitCursor: "41",
        values: [{ key: "work", value: summary }],
        removals: [],
      });
      yield* fixture.send({ ...ready, scope: workScope });
      yield* settle;

      yield* fixture.send({
        type: "scope-values",
        scope: workScope,
        commitCursor: "42",
        values: [
          {
            key: "work",
            value: {
              ...summary,
              release: {
                ...release,
                needs: null,
                gate: "closed",
                reason: "in-flight",
                tag: null,
                inFlight: "v0.1.3",
              },
            },
          },
        ],
        removals: [],
      });
      yield* settle;
      expect(streamOf(store.state(), hqAppWorkScope("org", workScope.appId))?.fault).toBeNull();
      expect(
        appWork.derive(readsOfState(store.state()), { orgId: "org", appId: workScope.appId }).answer
          ?.release,
      ).toMatchObject({ reason: "in-flight", inFlight: "v0.1.3" });

      releaseWork();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | positions.set(scopeKey, commitCursor); → positions.delete(scopeKey);
it.effect(
  "AD-PUSHED: Values HQ pushes for the navigation, with no change notice before them, are applied as they come and their position is the one the next socket resumes from; no retry is sent",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      yield* fixture.send({ ...reset, commitCursor: "41" });
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const placed = () => readsOfState(store.state()).fact("placement", "v2").kind;
      expect(placed()).toBe("known");

      const before = fixture.sent.length;
      yield* fixture.send({
        type: "scope-values",
        scope: { kind: "navigation" },
        commitCursor: "42",
        values: [],
        removals: [{ key: "project:v2", reason: "no-access" }],
      });
      yield* settle;
      expect(placed()).toBe("withheld");
      expect(fixture.sent.slice(before).map(({ request }) => request.type)).toEqual([]);

      yield* fixture.endSegment;
      yield* settle;
      const [first] = fixture.sent.filter(({ segment }) => segment === 2);
      assert(first?.request.type === "subscribe");
      const entry = first.request.scopes.find(({ scope }) => scope.kind === "navigation");
      expect(entry?.position).toBe("42");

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
      const report = link.demandDetail({ family: "hqMateReport", ownerId: "v33" });
      yield* settle;
      const attention = { kind: "attention", projectId: "v33", health: "apart" } as const;
      const changed = { type: "scope-changed", scope: attention } as const;
      const ready = {
        ...recorded("scope-ready", "mate-hq/navigation.scope-ready"),
        scope: attention,
      };
      const retries = (from: number) =>
        fixture.sent
          .slice(from)
          .flatMap(({ request }) => (request.type === "retry" ? [request] : []));
      // The report's first answer.
      yield* fixture.send(ready);
      yield* settle;

      const before = fixture.sent.length;
      yield* fixture.send(changed);
      yield* settle;
      expect(retries(before)).toEqual([{ type: "retry", scopes: [attention] }]);

      // While HQ reads it, the Mate's attention changes twice more.
      const unanswered = fixture.sent.length;
      yield* fixture.send(changed);
      yield* settle;
      yield* fixture.send(changed);
      yield* settle;
      expect(retries(unanswered)).toEqual([]);

      yield* fixture.send(ready);
      yield* settle;
      expect(retries(unanswered)).toEqual([{ type: "retry", scopes: [attention] }]);

      report();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | refresh.add(registered.families[0]!.scope); → void registered;
it.effect(
  "AD73: A move of the person's access asks the navigation and the moved projects' held scopes again by one subscribe, never by retry, so HQ reads the person afresh; HQ's own change is still answered by retry",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      const report = link.demandDetail({ family: "hqMateReport", ownerId: "v33" });
      yield* settle;
      const moved = [
        { kind: "navigation" },
        { kind: "attention", projectId: "v33", health: "apart" },
      ] as const;

      const before = fixture.sent.length;
      link.accessChanged(["v33"]);
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      expect(requests.map(({ type }) => type)).toEqual(["subscribe"]);
      const [subscribe] = requests;
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes.map(({ scope }) => scope)).toEqual(moved);

      const changed = fixture.sent.length;
      yield* fixture.send({ type: "scope-changed", scope: moved[1] });
      yield* settle;
      expect(fixture.sent.slice(changed).map(({ request }) => request)).toEqual([
        { type: "retry", scopes: [moved[1]] },
      ]);

      report();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | positions.delete(positionKey); → positions.get(positionKey);
it.effect(
  "AD75: A move of the person's access asks each scope again from position 0, never from the position applied, so records HQ withheld while the access was gone come back when it returns",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = {
        ...recorded("scope-reset", "mate-hq/navigation.scope-reset"),
        commitCursor: "41",
      };
      yield* fixture.send(reset);
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const placed = () => readsOfState(store.state()).fact("placement", "v2").kind;
      expect(placed()).toBe("known");

      // The access goes: HQ's baseline removes the project.
      yield* fixture.send({
        ...reset,
        commitCursor: "42",
        values: reset.values.filter(({ key }) => key !== "project:v2"),
        removals: [{ key: "project:v2", reason: "no-access" }],
      });
      yield* settle;
      expect(placed()).toBe("withheld");

      // It returns: the navigation is asked from position 0, and HQ's baseline naming the project restores it.
      const before = fixture.sent.length;
      link.accessChanged([]);
      yield* settle;
      const requests = fixture.sent.slice(before).map(({ request }) => request);
      const subscribe = requests.find(({ type }) => type === "subscribe");
      assert(subscribe?.type === "subscribe");
      expect(subscribe.scopes.map(({ scope }) => scope)).toEqual([{ kind: "navigation" }]);
      expect(subscribe.scopes[0]?.position).toBe("0");
      yield* fixture.send({ ...reset, commitCursor: "43" });
      yield* settle;
      expect(placed()).toBe("known");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (asks) wakeAttempt?.(); → if (!asks) wakeAttempt?.();
it.effect(
  "AD-ACCESS-BACK: An application's detail HQ denied the person is asked again once HQ lists the application to them again, though their access ending took the placements that say which projects are its; breaks: a page open while access was taken and given back says the person has no access until they press for it",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v265");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset.placed");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      const detail = { kind: "app-detail", appId: "v11" } as const;
      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "v11" });
      yield* settle;
      const phase = () => streamOf(store.state(), hqAppDetailScope("v265", "v11")).phase;

      // The access goes: HQ takes every record back and denies the application.
      yield* fixture.send({
        ...reset,
        values: [],
        removals: reset.values.map(({ key }) => ({ key, reason: "no-access" as const })),
      });
      yield* fixture.send({
        type: "scope-error",
        scope: detail,
        disposition: "refused",
        code: "app_not_found",
        reason: "app_not_found",
      });
      yield* settle;
      expect(phase()).toBe("refused");

      // It returns: the move names the projects, whose placements are gone; HQ's list names the application.
      const before = fixture.sent.length;
      link.accessChanged(["v3"]);
      yield* settle;
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      yield* settle;
      const asked = fixture.sent
        .slice(before)
        .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
        .filter(({ scope }) => scope.kind === "app-detail");
      expect(asked.map(({ scope }) => scope)).toEqual([detail]);
      expect(phase()).not.toBe("refused");

      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | positions.set(scopeKey, commitCursor); → positions.delete(scopeKey);
it.effect(
  "AD8: When HQ ends a socket as planned, the next one resumes the navigation from the position of the last delivery applied and names every record held, so an unchanged navigation is not sent again",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      yield* fixture.send({ ...reset, commitCursor: "41" });
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      yield* fixture.endSegment;
      yield* settle;
      const [first] = fixture.sent.filter(({ segment }) => segment === 2);
      assert(first?.request.type === "subscribe");
      const entry = first.request.scopes.find(({ scope }) => scope.kind === "navigation");
      expect(entry?.position).toBe("41");
      expect(entry?.knownKeys?.toSorted()).toEqual(
        [
          "org",
          "status",
          "app:v3",
          "structure:v3",
          "changes:v3",
          "releases:v3",
          "deploys:v3",
          "tasks:v3",
          "project:v9",
          "mate:v9",
          "project:v2",
          "mate:v2",
          "auto-update-policy",
          "persona-templates",
        ].toSorted(),
      );

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | for (const waiting of pendingOffers.values()) Deferred.doneUnsafe(waiting, closed); → for (const waiting of []) Deferred.doneUnsafe(waiting, closed);
it.effect(
  "AD-ASKEND: A comparison asked on a socket HQ then ends as planned is answered with the socket's end, never left waiting for an answer the next socket cannot carry",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
      yield* settle;
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      let answered: string | undefined;
      const asking = yield* Effect.forkChild(
        Effect.exit(
          link.compare({ appId: "app", repo: "repo", base: "a".repeat(40), head: "b".repeat(40) }),
        ).pipe(Effect.tap((exit) => Effect.sync(() => (answered = exit._tag)))),
      );
      yield* settle;
      expect(fixture.sent.some(({ request }) => request.type === "compare")).toBe(true);
      yield* fixture.endSegment;
      yield* settle;
      expect(answered).toBe("Failure");
      yield* Fiber.interrupt(asking);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

/** A random source whose every draw is `draw`, so a case picks the supervisor's retry jitter. */
const drawing = (draw: number): Random.Random => ({
  nextDoubleUnsafe: () => draw,
  nextIntUnsafe: () => 0,
});

// witness: packages/client-runtime/src/data/streamMachine.ts | : (state.failedBefore ?? 0) + 1; → : 0;
it.effect(
  "AD-DROPLOOP: A socket that answers HQ's navigation and drops every time is tried again on the growing backoff, and the menu hears HQ unavailable instead of waiting on it",
  () =>
    Effect.gen(function* () {
      // The jitter at both ends of its range: the shortest delays open the most sockets, the
      // longest reach the cap last (the seventh drop, 1+2+4+8+16+32 s after the first).
      for (const draw of [0, 0.999]) {
        yield* Effect.gen(function* () {
          const { store, fixture, link, fiber } = yield* opened("v9");
          let answered = 0;
          for (let tick = 0; tick < 700; tick++) {
            if (fixture.opens() > answered) {
              answered = fixture.opens();
              yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset"));
              yield* settle;
              yield* fixture.drop({
                outcome: "transient",
                message: "The connection closed (1006).",
              });
              yield* settle;
            }
            yield* TestClock.adjust("100 millis");
            yield* settle;
          }
          expect(fixture.opens(), `jitter ${draw}`).toBeLessThanOrEqual(8);
          const navigation = hqNavigation.derive(readsOfState(store.state()), "v9");
          expect(navigation.capped, `jitter ${draw}`).toBe(true);

          link.stop();
          yield* Fiber.interrupt(fiber);
        }).pipe(Effect.provideService(Random.Random, drawing(draw)));
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (commitCursor === undefined) forgetPosition(scopeKey); → if (commitCursor === undefined) void scopeKey;
it.effect(
  "AD137: A delivery that names no position ends resuming from the one before it: the next socket asks the navigation from position 0",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send({
        ...recorded("scope-reset", "mate-hq/navigation.scope-reset"),
        commitCursor: "41",
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      yield* fixture.send(templateSaved);
      yield* settle;

      yield* fixture.endSegment;
      yield* settle;
      const [first] = fixture.sent.filter(({ segment }) => segment === 2);
      assert(first?.request.type === "subscribe");
      const entry = first.request.scopes.find(({ scope }) => scope.kind === "navigation");
      expect(entry?.position).toBe("0");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* signal(scope, { kind: "baseline-committed" }); → yield* Effect.void;
it.effect(
  "AD138: HQ answering a resumed navigation with its ready frame alone, nothing having moved since the position, keeps every record held and the navigation live, with no reset",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send({ ...reset, commitCursor: "41" });
      yield* fixture.send(ready);
      yield* settle;

      yield* fixture.endSegment;
      yield* settle;
      yield* fixture.send(ready);
      yield* settle;
      const reads = readsOfState(store.state());
      for (const [family, id] of [
        ["hqOrganization", "v9"],
        ["hqStatus", "v9"],
        ["placement", "v2"],
        ["hqAutoUpdatePolicy", "v9"],
        ["hqPersonaTemplates", "v9"],
      ] as const)
        expect(reads.fact(family, id).kind, `${family} ${id}`).toBe("known");
      expect(streamOf(store.state(), placementsScope("v9")).phase).toBe("live");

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
      const release = link.demandDetail({ family: "hqMateReport", ownerId: "v1" });
      yield* settle;
      const before = fixture.sent.length;
      yield* fixture.send(recorded("scope-error", "mate-hq/attention.scope-error.forbidden"));
      yield* settle;
      expect(streamOf(store.state(), hqMateReportScope("org", "v1"))).toMatchObject({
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
      const release = link.demandDetail({ family: "hqMateReport", ownerId: "v1" });
      yield* settle;
      yield* fixture.send(
        recorded("scope-error", "mate-hq/attention.scope-error.chief-owner-required"),
      );
      yield* settle;
      expect(streamOf(store.state(), hqMateReportScope("org", "v1"))).toMatchObject({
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

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | key.slice(prefix.length + 1) → key.slice(prefix.length)
it.effect(
  "AD13: Each application, project and Mate summary of HQ's first navigation delivery to a person who sees placed Mates, as HQ sends it, is held with its place: an application names its projects, a project its application, and HQ is asked for the navigation alone, no Mate's own scope",
  () =>
    Effect.gen(function* () {
      const made = recorded("scope-reset", "mate-hq/navigation.scope-reset.placed");
      // Recorded before HQ sent what a kept-code question deletes; goes with the next recording.
      const deletes = { repos: [], setup: false, environments: [] };
      const frame = {
        ...made,
        values: made.values.map((each) =>
          each.key.startsWith("keptGit:")
            ? { ...each, value: { ...deletes, ...(each.value as object) } }
            : each,
        ),
      };
      const { store, fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(frame);
      // The applications carry their changes, so they are read once HQ has declared its Core.
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      // Each value's key names its record: the organization's own by its kind alone, the others by
      // their kind and id.
      const owned: Readonly<Record<string, Family>> = {
        org: "hqOrganization",
        status: "hqStatus",
        "auto-update-policy": "hqAutoUpdatePolicy",
        "persona-templates": "hqPersonaTemplates",
        voice: "hqVoice",
      };
      const kinds: Readonly<Record<string, Family>> = {
        app: "hqApp",
        structure: "hqStructure",
        changes: "hqAppChanges",
        releases: "hqAppReleases",
        deploys: "hqAppDeploys",
        tasks: "hqAppBoard",
        project: "placement",
        mate: "hqMate",
        keptGit: "hqKeptGit",
      };
      // A Mate the reader may not observe comes as its parts alone, with no summary.
      const rows = frame.values.map(({ key, value }): [Family | undefined, string] => {
        const [kind = "", id] = key.split(":");
        if (id === undefined) return [owned[kind], "v265"];
        const partsAlone =
          kind === "mate" && typeof value === "object" && value !== null && !("presence" in value);
        return [partsAlone ? matePartsFamily.family : kinds[kind], id];
      });
      expect(frame.values).toHaveLength(186);
      const reads = readsOfState(store.state());
      for (const [family, id] of rows) {
        expect.soft(family, id).toBeDefined();
        if (family !== undefined)
          expect.soft(reads.fact(family, id).kind, `${family} ${id}`).toBe("known");
      }
      expect(reads.fact("hqStructure", "v306")).toMatchObject({
        value: { projectIds: ["v326", "v308"] },
      });
      expect(reads.fact("placement", "v308")).toMatchObject({ value: { appId: "v306" } });
      expect(reads.fact("placement", "v10")).toMatchObject({ value: { appId: "v4" } });

      const scopes = fixture.sent.flatMap(({ request }) =>
        request.type === "subscribe" ? request.scopes.map(({ scope }) => scope) : [],
      );
      expect(scopes).toEqual([{ kind: "navigation" }]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqMate.ts | idOf: mateSummaryIdOf, → idOf: () => null,
it.effect(
  "AD139: A Mate's summary on HQ's navigation, its `mate:` key as HQ sends it, is held as that Mate's state for the menu, its presence and identity as HQ summarised them, with no read of the Mate's own scope",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const summary = {
        identity: { environmentId: "v7", serverVersion: "v8" },
        main: null,
        threads: null,
        conversations: null,
        crew: null,
        logins: null,
        presence: { online: true, since: "2026-12-08T10:00:00Z", overview: "live" },
        health: null,
        healthState: "none",
        attention: null,
        attentionState: "none",
      };
      yield* fixture.send({
        ...reset,
        commitCursor: "41",
        values: [
          ...reset.values.filter(({ key }) => key !== "mate:v2"),
          { key: "mate:v2", value: summary },
        ],
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      expect(readsOfState(store.state()).fact(hqMateFamily.family, "v2")).toMatchObject({
        kind: "known",
        value: { overview: { identity: summary.identity }, presence: summary.presence },
      });
      const scopes = fixture.sent.flatMap(({ request }) =>
        request.type === "subscribe" ? request.scopes.map(({ scope }) => scope) : [],
      );
      expect(scopes).toEqual([{ kind: "navigation" }]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqMate.ts | (value !== null || section === "main") → value !== null
it.effect(
  "AD140: A Mate's summary naming no main conversation is read as the Mate holding none, never as a section HQ has not said; breaks: the menu row of a Mate nobody asked anything stays empty until its conversation opens",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const summary = {
        identity: { environmentId: "v7", serverVersion: "v8", signIn: "not-needed" },
        main: null,
        threads: { list: [], omitted: 0 },
        conversations: null,
        crew: null,
        logins: null,
        presence: { online: false, since: "2026-12-08T10:00:00Z", overview: "stored" },
        health: null,
        healthState: "none",
        attention: null,
        attentionState: "none",
      };
      yield* fixture.send({
        ...reset,
        commitCursor: "41",
        values: [...reset.values, { key: "mate:v33", value: summary }],
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      expect(readsOfState(store.state()).fact(hqMateFamily.family, "v33")).toMatchObject({
        kind: "known",
        value: { overview: { main: null } },
      });

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (spec.hq!.absent?.(input) === true) { → if (false) {
it.effect(
  "AD-PARTS: A Mate's `mate:` key carries its parts for every reader who sees it: who signs it in and what runs for it are held as its parts, and a value without its summary takes the reader's summary away while its parts stay; breaks: a reader who may no longer observe a Mate keeps its last presence and attention in the menu",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const parts = {
        signedInNow: { "claude-code": "v4" },
        everSignedIn: { "claude-code": "v4" },
        runs: { at: "2026-12-08T10:00:00Z", runs: [] },
      };
      const summary = {
        identity: { environmentId: "v7", serverVersion: "v8" },
        main: null,
        threads: null,
        conversations: null,
        crew: null,
        logins: null,
        presence: { online: true, since: "2026-12-08T10:00:00Z", overview: "live" },
        health: null,
        healthState: "none",
        attention: null,
        attentionState: "none",
      };
      yield* fixture.send({
        ...reset,
        commitCursor: "41",
        values: [
          ...reset.values.filter(({ key }) => key !== "mate:v2"),
          { key: "mate:v2", value: { ...summary, ...parts } },
        ],
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const observed = readsOfState(store.state());
      expect([
        observed.fact(hqMateFamily.family, "v2").kind,
        observed.fact(matePartsFamily.family, "v2"),
      ]).toEqual(["known", expect.objectContaining({ kind: "known", value: parts })]);

      yield* fixture.send({ ...templateSaved, values: [{ key: "mate:v2", value: parts }] });
      yield* settle;
      const watched = readsOfState(store.state());
      expect([
        watched.fact(hqMateFamily.family, "v2").kind === "known",
        watched.fact(matePartsFamily.family, "v2"),
      ]).toEqual([false, expect.objectContaining({ kind: "known", value: parts })]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqMate.ts | keepUnsaid: keepUnread, → keepUnsaid: (_held, row) => row,
it.effect(
  "AD147: A Mate's summary with one section this build cannot read still moves the Mate's presence, attention and other sections; that section keeps the value read before it, reads unknown where none was, and is logged once; breaks: one section from a newer Mate blanks or freezes that Mate in the menu",
  () => {
    const warnings: Array<unknown> = [];
    const collector = Logger.make(({ logLevel, message }) => {
      if (logLevel === "Warn") warnings.push(message);
    });
    return Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const values = templateSaved;
      const attention = (working: number) => ({
        source: { environmentId: "v7", epoch: 1, incarnation: "run", revision: working },
        mainThreadId: "main",
        lastThreadId: "main",
        working,
        waiting: 0,
        results: [],
        questions: [],
        truncated: false,
      });
      const summary = {
        identity: { environmentId: "v7", serverVersion: "v8" },
        main: null,
        threads: { list: [], omitted: 0 },
        conversations: null,
        crew: null,
        logins: null,
        presence: { online: true, since: "2026-12-08T10:00:00Z", overview: "live" },
        health: null,
        healthState: "none",
        attention: attention(1),
        attentionState: "live",
      };
      const outOfRange = { list: [], omitted: -1 };
      const moved = {
        ...summary,
        threads: outOfRange,
        crew: { status: "off" },
        presence: { online: false, since: "2026-12-08T11:00:00Z", overview: "stored" },
        attention: attention(2),
        attentionState: "stored",
      };
      yield* fixture.send({
        ...reset,
        commitCursor: "41",
        values: [
          ...reset.values.filter(({ key }) => key !== "mate:v2"),
          { key: "mate:v2", value: summary },
        ],
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      yield* fixture.send({
        ...values,
        values: [
          { key: "mate:v2", value: moved },
          { key: "mate:v33", value: { ...summary, threads: outOfRange } },
        ],
      });
      yield* settle;
      yield* fixture.send({ ...values, values: [{ key: "mate:v2", value: moved }] });
      yield* settle;

      const reads = readsOfState(store.state());
      const warm = reads.fact(hqMateFamily.family, "v2");
      expect(warm.kind === "known" && warm.value).toEqual({
        presence: moved.presence,
        overview: {
          identity: summary.identity,
          main: null,
          threads: summary.threads,
          crew: { status: "off" },
        },
        attention: moved.attention,
        attentionState: "stored",
        unread: ["threads"],
      });
      expect(reads.fact("mateAttention", "v2")).toMatchObject({ value: moved.attention });
      const cold = reads.fact(hqMateFamily.family, "v33");
      expect(cold.kind === "known" && cold.value.overview).toEqual({
        identity: summary.identity,
        main: null,
      });
      expect(cold.kind === "known" && cold.value.unread).toEqual(["threads"]);
      expect(warnings).toEqual([
        [
          "HQ sent a part of a record this build cannot read",
          { family: "hqMate", id: "v2", part: "threads" },
        ],
        [
          "HQ sent a part of a record this build cannot read",
          { family: "hqMate", id: "v33", part: "threads" },
        ],
      ]);

      link.stop();
      yield* Fiber.interrupt(fiber);
    }).pipe(Effect.provide(Logger.layer([collector])));
  },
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
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const delivered = () =>
        fixture.send({
          type: "scope-values",
          scope: { kind: "navigation" },
          values: [{ key: "deploys:v4", value: { id: "v4", environments: [gitEnvironment] } }],
          removals: [],
        });
      const environments = () =>
        environmentsWithJobs(readsOfState(store.state()), "v4")?.environments;
      const holdsGit = () =>
        [...store.state().facts.values()].some(
          (fact) =>
            fact.content.kind === "value" &&
            JSON.stringify(fact.content.value).includes(gitRemote.url),
        );
      yield* delivered();
      yield* settle;
      expect(environments()).toMatchObject([{ id: gitEnvironment.id }]);

      link.stop();
      expect(environments()).toBeUndefined();
      expect(holdsGit()).toBe(false);

      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "v4" });
      yield* delivered();
      yield* settle;
      expect(environments()).toBeUndefined();
      expect(holdsGit()).toBe(false);
      expect(link.details!()).toEqual([]);
      expect(streamOf(store.state(), hqAppDetailScope("v265", "v4")).demanded).toBe(false);

      release();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | Effect.andThen(clock.sleep(Duration.millis(left)), Effect.sync(forgetKept)), → Effect.andThen(clock.sleep(Duration.millis(left)), Effect.void),
it.effect(
  "AD-KEPT-BOUND: Kept navigation HQ never confirms goes 15 minutes after its organization was left, or at HQ's refusal, and is asked for whole; breaks: a person taken out of a project keeps seeing it while HQ is silent",
  () =>
    Effect.gen(function* () {
      const first = yield* opened("v265");
      yield* first.fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      expect(first.link.stop()).toBeNull();
      yield* Fiber.interrupt(first.fiber);

      const left = yield* opened("v265");
      yield* left.fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* left.fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const kept = left.link.stop();
      yield* Fiber.interrupt(left.fiber);
      assert(kept !== null);
      expect(kept.rows.length).toBeGreaterThan(0);
      const drawn = ({ store }: { readonly store: AccountStore }) =>
        [...store.state().facts.values()].filter(({ content }) => content.kind === "value").length;

      yield* TestClock.adjust(HQ_KEPT_MS - 1);
      const back = yield* opened("v265", {}, kept);
      const refusing = yield* opened("v265", {}, kept);
      expect([drawn(back), drawn(refusing)]).toEqual([kept.rows.length, kept.rows.length]);
      yield* refusing.fixture.drop({ outcome: "definitive-refusal", message: "No." });
      yield* settle;
      expect(drawn(refusing)).toBe(0);
      expect(back.link.stop()).toBeNull();

      const silent = yield* opened("v265", {}, kept);
      yield* TestClock.adjust(1);
      yield* settle;
      expect(drawn(silent)).toBe(0);
      const asks = silent.fixture.sent.flatMap(({ request }) =>
        request.type === "subscribe" ? [request.scopes[0]!] : [],
      );
      expect(asks.length).toBe(2);
      expect(asks[1]).toMatchObject({ position: "0", knownKeys: [] });
      expect(drawn(yield* opened("v265", {}, kept))).toBe(0);
    }),
);

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (phase === "refused") return "refused"; → if (phase === "refused") return "live";
it.effect(
  "AD-WAITSREFUSED: If HQ refuses navigation, Needs you cannot tell the reader that nothing waits, even after an earlier count",
  () =>
    Effect.gen(function* () {
      const orgId = "v9";
      const { store, fixture, fiber, supervisor } = yield* opened(orgId);
      const checkRefusal = Effect.gen(function* () {
        yield* fixture.drop(classifyHqClose(4403));
        yield* settle;
        const read = readsOfState(store.state());
        expect(releaseWait.derive(read, { orgId, appId: "v3" })).toBe("unread");
        expect(needsYou.derive(read, orgId).count).toBeNull();
        expect(needsYou.derive(read, orgId).countStanding).toBe("refused");
      });
      yield* checkRefusal;
      yield* supervisor.signal("manual-retry");
      yield* settle;
      const frame = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      yield* fixture.send({
        ...frame,
        values: [...frame.values, { key: "waits:v3", value: { id: "v3", rows: [] } }],
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      expect(needsYou.derive(readsOfState(store.state()), orgId).count).toBe(0);
      yield* checkRefusal;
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

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (!ofMoved(registered.wire)) continue; → if (false) continue;
it.effect(
  "AD81: A demotion and a give-back each ask HQ for the navigation alone by one subscribe, never a held Mate's scope of a project that did not move, and HQ's answer asks nothing more; breaks: every move of a person's access reads again each Mate they hold open",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      const report = link.demandDetail({ family: "hqMateReport", ownerId: "v2" });
      yield* settle;
      const navigation = { kind: "navigation" };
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
        values: reset.values.filter(({ key }) => key !== "project:v2"),
        removals: [{ key: "project:v2", reason: "no-access" }],
      });
      yield* fixture.send(ready);
      yield* settle;
      expect(asked(demoted)).toEqual([{ type: "subscribe", scopes: [navigation] }]);

      // Given back: the navigation alone is asked, and its answer asks nothing more.
      const given = fixture.sent.length;
      link.accessChanged([]);
      yield* settle;
      yield* fixture.send(reset);
      yield* fixture.send(ready);
      yield* settle;
      expect(asked(given)).toEqual([{ type: "subscribe", scopes: [navigation] }]);

      report();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

/** The position a socket's first subscribe names for a scope, by segment. */
const askedFrom = (
  fixture: ReturnType<typeof hqFixtureWire>,
  segment: number,
  kind: string,
): string | undefined =>
  fixture.sent
    .filter((sent) => sent.segment === segment)
    .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
    .find(({ scope }) => scope.kind === kind)?.position;

// witness: packages/client-runtime/src/data/adapters/hq.ts | positions.delete(positionKey); → if (open !== null) positions.delete(positionKey);
it.effect(
  "AD-ACCESS-AWAY: A move of the person's access while HQ's socket is down makes the next socket ask the navigation from position 0, never resume from the position applied before the move",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send({
        ...recorded("scope-reset", "mate-hq/navigation.scope-reset"),
        commitCursor: "41",
      });
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;

      yield* fixture.drop({ outcome: "transient", message: "The connection closed (1006)." });
      yield* settle;
      link.accessChanged([]);
      for (let waited = 0; waited < 10 && fixture.opens() < 2; waited++) {
        yield* TestClock.adjust(STREAM_POLICY.backoffCapMs);
        yield* settle;
      }
      expect(fixture.opens()).toBe(2);
      expect(askedFrom(fixture, 2, "navigation")).toBe("0");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | ...positionScopes, → ...[],
it.effect(
  "AD-ACCESS-RELEASED: A move of access to a project whose application detail was let go makes the next hold ask that detail from position 0, never from the position kept through the release",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v265");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const detail = { kind: "app-detail", appId: "v11" } as const;
      const release = link.demandDetail({ family: "hqAppDetail", ownerId: "v11" });
      yield* settle;
      yield* fixture.send({
        type: "scope-reset",
        scope: detail,
        commitCursor: "41",
        values: [{ key: "changes", value: [] }],
        removals: [],
      });
      yield* fixture.send(scopeReady(detail));
      yield* settle;
      release();
      yield* settle;

      // Project v3 is application v11's: the move reaches the detail let go.
      link.accessChanged(["v3"]);
      yield* settle;
      const before = fixture.sent.length;
      const again = link.demandDetail({ family: "hqAppDetail", ownerId: "v11" });
      yield* settle;
      const asked = fixture.sent
        .slice(before)
        .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
        .find(({ scope }) => scope.kind === "app-detail");
      expect(asked?.position).toBe("0");

      again();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | fencedPosition.set(scopeKey, { cursor: commitCursor, scope }); → positions.set(scopeKey, commitCursor);
it.effect(
  "AD-PUSH-FENCED: Values HQ pushed on the person's access as it was, landing after the fresh ask for the moved access left, never restore a position: a socket ending before that ask's ready asks the navigation again from position 0, and the answer HQ readies is the one the next socket resumes from",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      yield* fixture.send({ ...reset, commitCursor: "41" });
      yield* fixture.send(ready);
      yield* settle;

      link.accessChanged([]);
      yield* settle;
      // A push HQ read on the access as it was lands after the fresh subscribe left.
      yield* fixture.send({
        type: "scope-values",
        scope: { kind: "navigation" },
        commitCursor: "42",
        values: [],
        removals: [],
      });
      yield* settle;
      yield* fixture.endSegment;
      yield* settle;
      expect(askedFrom(fixture, 2, "navigation")).toBe("0");

      yield* fixture.send({ ...reset, commitCursor: "43" });
      yield* fixture.send(ready);
      yield* settle;
      yield* fixture.endSegment;
      yield* settle;
      expect(askedFrom(fixture, 3, "navigation")).toBe("43");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | else if (fence !== undefined && fence !== 0) forgetPosition(scopeKey); → else if (false) forgetPosition(scopeKey);
it.effect(
  "AD-ACCESS-EARLIER: HQ's answer to an ask sent before the person's access moved never restores a position: a socket ending before the fresh answer asks the navigation again from position 0, and once the fresh answer lands it resumes from that answer's",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");

      // The access moves while HQ still reads the socket's first ask of the navigation.
      link.accessChanged([]);
      yield* settle;
      // That ask's answer, read under the access as it was, lands before the fresh one.
      yield* fixture.send({ ...reset, commitCursor: "42" });
      yield* fixture.send(ready);
      yield* settle;
      yield* fixture.endSegment;
      yield* settle;
      expect(askedFrom(fixture, 2, "navigation")).toBe("0");

      // The fresh answer on this socket covers the access as it stands: the next one resumes from it.
      yield* fixture.send({ ...reset, commitCursor: "43" });
      yield* fixture.send(ready);
      yield* settle;
      yield* fixture.endSegment;
      yield* settle;
      expect(askedFrom(fixture, 3, "navigation")).toBe("43");

      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | const stopListening = demands.onChange(wake); → const stopListening = demands.onChange(() => Queue.shutdownUnsafe(wakes));
it.effect(
  "AD143: Opening a Mate keeps the socket: its scopes are asked by one subscribe on the socket already open, never by a new ticket and socket; breaks: every opening reads the organization's whole navigation again from position 0",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("v9");
      yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
      yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
      yield* settle;
      const releases: Array<() => void> = [];
      for (const [projectId, appId] of [
        ["v33", "v30"],
        ["v198", "v69"],
        ["v5", "v2"],
      ] as const) {
        const before = fixture.sent.length;
        releases.push(link.demandDetail({ family: "hqMateReport", ownerId: projectId }));
        releases.push(link.demandDetail({ family: "hqAppDetail", ownerId: appId }));
        yield* settle;
        expect(
          fixture.sent.slice(before).map(({ segment, request }) => ({
            segment,
            type: request.type,
            scopes: request.type === "subscribe" ? request.scopes.map(({ scope }) => scope) : [],
          })),
        ).toEqual([
          {
            segment: 1,
            type: "subscribe",
            scopes: [
              { kind: "attention", projectId, health: "apart" },
              { kind: "app-detail", appId },
            ],
          },
        ]);
      }
      expect(fixture.opens()).toBe(1);

      for (const release of releases) release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (opened.navigationAsked === true) yield* askedAsItOpened(nav); → if (opened.navigationAsked !== true) yield* askedAsItOpened(nav);
it.effect(
  "AD-NAV-ASKED: A socket that asked HQ for the navigation as it opened has what HQ answered before it was taken read, and the navigation is not asked again; breaks: a reload's navigation, asked ahead, is dropped and asked again, HQ reading the person twice and sending its largest answer twice",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = hqFixtureWire();
      const wire: HqWire = {
        ...fixture.wire,
        open: (socketCreated) =>
          Effect.gen(function* () {
            const segment = yield* fixture.wire.open(socketCreated);
            if (fixture.opens() > 1) return segment;
            yield* fixture.send(recorded("scope-reset", "mate-hq/navigation.scope-reset.placed"));
            yield* fixture.send(recorded("scope-ready", "mate-hq/navigation.scope-ready"));
            return { ...segment, navigationAsked: true as const };
          }),
      };
      const link = hqNavigationLink({ orgId: "v265", wire, store });
      const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
      const fiber = yield* Effect.forkChild(supervisor.run);
      yield* settle;
      expect(readsOfState(store.state()).fact("hqApp", "v4").kind).toBe("known");
      expect(
        fixture.sent.filter(
          ({ request }) =>
            request.type === "subscribe" &&
            request.scopes.some(({ scope }) => scope.kind === "navigation"),
        ),
      ).toEqual([]);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | yield* askedAsItOpened(detailOf(scope)!); → void scope;
it.effect(
  "AD-DETAIL-ASKED: A socket that asked HQ for an application's detail as it opened has it read before any screen wants it, not asked again when one does, and let go when none did in ten seconds; breaks: an opened conversation's changes wait for a second ask, or a page that never draws them follows them for good",
  () =>
    Effect.gen(function* () {
      const run = (held: boolean) =>
        Effect.gen(function* () {
          const store = makeAccountStore(AtomRegistry.make());
          const fixture = hqFixtureWire();
          const wire: HqWire = {
            ...fixture.wire,
            open: (socketCreated) =>
              Effect.gen(function* () {
                const segment = yield* fixture.wire.open(socketCreated);
                yield* fixture.send(draftFrame([DRAFT_CHANGE]));
                yield* fixture.send(scopeReady(APPLICATION_DETAIL));
                return {
                  ...segment,
                  navigationAsked: true as const,
                  detailAsked: APPLICATION_DETAIL.appId,
                };
              }),
          };
          const link = hqNavigationLink({ orgId: "org", wire, store });
          const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
          const fiber = yield* Effect.forkChild(supervisor.run);
          yield* settle;
          expect(draftsOf(store)).toHaveLength(1);
          if (held) link.demandDetail({ family: "hqAppDetail", ownerId: APPLICATION_DETAIL.appId });
          yield* TestClock.adjust(10_000);
          yield* settle;
          const asks = fixture.sent.flatMap(({ request }) =>
            (request.type === "subscribe" || request.type === "unsubscribe") &&
            JSON.stringify(request).includes("app-detail")
              ? [request.type]
              : [],
          );
          link.stop();
          yield* Fiber.interrupt(fiber);
          return asks;
        });
      expect(yield* run(true)).toEqual([]);
      expect(yield* run(false)).toEqual(["unsubscribe"]);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts |         signal?.addEventListener("abort", given); →         void given;
it.effect(
  "AD-READ-AFRESH: A detail read afresh waits for HQ's link before it asks, is answered once a read begun after the ask is live, lets the detail go unanswered when the asker stops following, and ends unanswered past its bound on the link's clock; breaks: Review again says the group could not be checked while HQ's link reconnects, holds a detail for ever, or never answers",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("org");
      const demand = { family: "hqAppDetail", ownerId: APPLICATION_DETAIL.appId } as const;
      let first: ReadAfresh | undefined;
      void link.readAfresh(demand, { within: 60_000 }).then((read) => {
        first = read;
      });
      yield* settle;
      expect(first).toBeUndefined();
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      expect(first).toBeUndefined();
      yield* fixture.send(scopeReady(APPLICATION_DETAIL));
      yield* settle;
      yield* Effect.promise(() => Promise.resolve());
      expect(first).toBe("answered");

      const following = new AbortController();
      let second: ReadAfresh | undefined;
      void link.readAfresh(demand, { within: 60_000, signal: following.signal }).then((read) => {
        second = read;
      });
      yield* settle;
      const asked = fixture.sent.length;
      following.abort();
      yield* settle;
      yield* Effect.promise(() => Promise.resolve());
      expect(second).toBe("unanswered");
      expect(fixture.sent.slice(asked).map(({ request }) => request.type)).toContain("unsubscribe");

      let third: ReadAfresh | undefined;
      void link.readAfresh(demand, { within: 5_000 }).then((read) => {
        third = read;
      });
      yield* settle;
      expect(third).toBeUndefined();
      yield* TestClock.adjust(5_000);
      yield* settle;
      yield* Effect.promise(() => Promise.resolve());
      expect(third).toBe("unanswered");
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | phase === "baselining" && (withdrawn || scopeSpec(scope).family === "hqReleaseReview"); → phase === "baselining" && (withdrawn || scopeSpec(scope).family === "hqChangeCommits");
it.effect(
  "AD-REVIEW-AGAIN: The person's again on a release review supersedes the review read already under way, so the answer begun before it is never the review shown; breaks: Review again shows the plan HQ gave before the press",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const plan = (hash: string) =>
        ({
          candidateKey: "candidate",
          hash,
          vault: { state: "known", gaps: [] },
          operations: [],
          steps: [],
          jobs: [],
          tags: [],
        }) as unknown as ReleaseServicePlan;
      const started = yield* Deferred.make<void>();
      const older = yield* Deferred.make<ReleaseServicePlan>();
      let review: Effect.Effect<ReleaseServicePlan> = Effect.andThen(
        Deferred.succeed(started, undefined),
        Deferred.await(older),
      );
      const { store, fixture, link, fiber } = yield* opened(orgId, {
        releaseReview: () => review,
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const owner = releaseReviewOwner({
        appId: APPLICATION_DETAIL.appId,
        request: {
          candidateKey: "candidate",
          groupHead: HEAD,
          tag: "v1.0.0",
          entries: [{ service: "api", sha: HEAD }],
        },
      });
      const demand = { family: "hqReleaseReview", ownerId: owner } as const;
      const derive = () => hqReleaseReview.derive(readsOfState(store.state()), { orgId, owner });
      // Every plan the review stood ready with, publication by publication.
      const shown = new Set<string>();
      const stopWatching = store.subscribe(() => {
        const now = derive();
        if (now.kind === "ready") shown.add(now.plan.hash);
      });
      const release = link.demandDetail(demand);
      yield* Deferred.await(started);
      review = Effect.succeed(plan("b".repeat(64)));
      link.retryDetail(demand);
      yield* settle;
      yield* Deferred.succeed(older, plan("a".repeat(64)));
      yield* settle;
      expect(derive()).toMatchObject({ kind: "ready", plan: { hash: "b".repeat(64) } });
      expect([...shown]).toEqual(["b".repeat(64)]);
      stopWatching();
      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/hqReleaseReview.ts | stream.fault.outcome === "transient" → stream.fault.outcome === "definitive-refusal"
it.effect(
  "AD-REVIEW-LOST: A release review whose request got lost says nobody answered and is asked again by itself until HQ answers; breaks: a release pressed as the network blinks is dropped though its review comes a second later",
  () =>
    Effect.gen(function* () {
      const orgId = "org";
      const plan = {
        candidateKey: "candidate",
        hash: "a".repeat(64),
        vault: { state: "known", gaps: [] },
        operations: [],
        steps: [],
        jobs: [],
        tags: [],
      } as unknown as ReleaseServicePlan;
      let review: Effect.Effect<ReleaseServicePlan, StreamFault> = Effect.fail(
        classifyHqCall(new TypeError("Failed to fetch")),
      );
      const { store, fixture, link, fiber } = yield* opened(orgId, {
        releaseReview: () => review,
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const owner = releaseReviewOwner({
        appId: APPLICATION_DETAIL.appId,
        request: {
          candidateKey: "candidate",
          groupHead: HEAD,
          tag: "v1.0.0",
          entries: [{ service: "api", sha: HEAD }],
        },
      });
      const derive = () => hqReleaseReview.derive(readsOfState(store.state()), { orgId, owner });
      const release = link.demandDetail({ family: "hqReleaseReview", ownerId: owner });
      yield* settle;
      expect(derive()).toMatchObject({ kind: "failed", unanswered: true });
      review = Effect.succeed(plan);
      yield* TestClock.adjust(2 * STREAM_POLICY.backoffBaseMs);
      yield* settle;
      expect(derive()).toMatchObject({ kind: "ready", plan });
      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/project/organizationRepositories.ts | demand: (_read, orgId) => [repositoriesDemand(orgId)], → demand: () => [],
it.effect(
  "AD-REPOSITORIES: Every application's repositories are one question of HQ, in its words, and an application the person no longer sees leaves the list; breaks: the Git page asks HQ once an application, or keeps showing one the person lost",
  () =>
    Effect.gen(function* () {
      const { store, fixture, link, fiber } = yield* opened("org");
      yield* fixture.send(scopeReady(NAVIGATION));
      const releases = organizationRepositories.demand!(readsOfState(store.state()), "org").map(
        (demand) => link.demandDetail(demand),
      );
      yield* settle;
      const scope = { kind: "repositories" as const };
      const asked = fixture.sent
        .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
        .filter((each) => each.scope.kind === "repositories");
      expect(asked.map((each) => each.scope)).toEqual([scope]);
      const listed = () => organizationRepositories.derive(readsOfState(store.state()), "org");
      expect(listed()).toEqual({ apps: {}, complete: false, failure: null });
      const web = {
        name: "web",
        updatedAt: "2026-12-23T00:00:00Z",
        remote: { url: "https://github.com/acme/web.git" },
        usedBytes: 12,
      };
      yield* fixture.send({
        type: "scope-reset",
        scope,
        values: [
          { key: "repos:shop", value: { id: "shop", repos: [web] } },
          { key: "repos:docs", value: { id: "docs", repos: [] } },
        ],
        removals: [],
      });
      yield* fixture.send(scopeReady(scope));
      yield* settle;
      expect(listed()).toEqual({ apps: { shop: [web], docs: [] }, complete: true, failure: null });
      yield* fixture.send({
        type: "scope-values",
        scope,
        values: [],
        removals: [{ key: "repos:shop", reason: "no-access" }],
      });
      yield* settle;
      expect(listed()).toEqual({ apps: { docs: [] }, complete: true, failure: null });
      for (const release of releases) release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (registered.wire.kind === "other-waits") return otherWaitsServed ? [registered] : []; → if (registered.wire.kind === "other-waits") return [registered];
it.effect(
  "AD-OTHER-WAITS: Only an HQ that says it serves what waits in the person's other organizations is asked for it; breaks: an older HQ closes the socket on a scope it does not know, and the menu stands without HQ",
  () =>
    Effect.gen(function* () {
      const asked = (core: Readonly<Record<string, unknown>>) =>
        Effect.gen(function* () {
          const { fixture, link, fiber } = yield* opened("org");
          link.demandDetail(otherWaitsDemand("org"));
          const ready = scopeReady(NAVIGATION);
          yield* fixture.send({ ...ready, core: { ...ready.core, ...core } });
          yield* settle;
          const kinds = fixture.sent.flatMap(({ request }) =>
            request.type === "subscribe" ? request.scopes.map(({ scope }) => scope.kind) : [],
          );
          link.stop();
          yield* Fiber.interrupt(fiber);
          return kinds.includes("other-waits");
        });
      expect([yield* asked({}), yield* asked({ otherWaits: 1 })]).toEqual([false, true]);
    }),
);

// witness: packages/shared/src/hqStream.ts | Schema.Union([AgentUsageScope, DiscussionScope, AttentionScope, OtherWaitsScope]) → Schema.Union([AgentUsageScope, DiscussionScope, AttentionScope])
it.effect(
  "AD-OTHER-WAITS-TOLD: Told that a number of another organization changed, the client asks for them again; breaks: the dot beside the organization stands until the tab connects anew",
  () =>
    Effect.gen(function* () {
      const scope = { kind: "other-waits" as const };
      const { fixture, link, fiber } = yield* opened("org");
      link.demandDetail(otherWaitsDemand("org"));
      const ready = (of: Parameters<typeof scopeReady>[0]) => {
        const said = scopeReady(of);
        return { ...said, core: { ...said.core, otherWaits: 1 } };
      };
      yield* fixture.send(ready(NAVIGATION));
      yield* settle;
      yield* fixture.send(ready(scope));
      yield* settle;
      const before = fixture.sent.length;
      yield* fixture.sendText('{"type":"scope-changed","scope":{"kind":"other-waits"}}');
      yield* settle;
      expect(fixture.sent.slice(before).map(({ request }) => request)).toEqual([
        { type: "retry", scopes: [scope] },
      ]);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqMutedOrganizations.ts | "muted-in:" → "quiet-in:"
it.effect(
  "AD-OTHER-MUTED: What HQ says of the other organizations is read with the ones the person muted, and one it has not counted is not known; breaks: a muted organization lights the dot, or an uncounted one reads as zero",
  () =>
    Effect.gen(function* () {
      const scope = { kind: "other-waits" as const };
      const { store, fixture, link, fiber } = yield* opened("org");
      for (const demand of browserRead.demand!(readsOfState(store.state()), "org"))
        link.demandDetail(demand);
      const ready = (of: Parameters<typeof scopeReady>[0]) => {
        const said = scopeReady(of);
        return { ...said, core: { ...said.core, otherWaits: 1 } };
      };
      yield* fixture.send(ready(NAVIGATION));
      yield* settle;
      yield* fixture.send({
        type: "scope-reset",
        scope,
        values: [
          { key: "waits-in:fox", value: { id: "fox", count: 2 } },
          { key: "waits-in:leaf", value: { id: "leaf" } },
          { key: "muted-in:leaf", value: { id: "leaf" } },
          {
            key: "new-browser:phone",
            value: { id: "phone", code: "019067", firstUsedAt: "2026-01-01" },
          },
        ],
        removals: [],
      });
      yield* fixture.send(ready(scope));
      yield* settle;
      expect(liveBrowsers.derive(readsOfState(store.state()), "org")?.map((row) => row.id)).toEqual(
        ["phone"],
      );
      expect(otherWaits.derive(readsOfState(store.state()), "org")).toEqual({
        fox: { count: 2, muted: false },
        leaf: { count: "unknown", muted: true },
      });
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqOpenBrowsers.ts | "open-browser:" → "opened-browser:"
it.effect(
  "AD-OPEN-BROWSERS: HQ says which of the person's browsers have Mate open, the longest open first, and one that closed goes; breaks: the menu counts a browser that is gone, or none at all",
  () =>
    Effect.gen(function* () {
      const scope = { kind: "other-waits" as const };
      const { store, fixture, link, fiber } = yield* opened("org");
      for (const demand of openBrowsers.demand!(readsOfState(store.state()), "org"))
        link.demandDetail(demand);
      const ready = (of: Parameters<typeof scopeReady>[0]) => {
        const said = scopeReady(of);
        return { ...said, core: { ...said.core, otherWaits: 1 } };
      };
      const open = () =>
        openBrowsers.derive(readsOfState(store.state()), "org")?.map((row) => row.id);
      const laptop = { id: "laptop", name: "Chrome on Mac", openedAt: "2026-01-02T08:00:00Z" };
      const phone = { id: "phone", openedAt: "2026-01-02T07:00:00Z" };
      yield* fixture.send(ready(NAVIGATION));
      yield* settle;
      yield* fixture.send({
        type: "scope-reset",
        scope,
        values: [laptop, phone].map((value) => ({ key: `open-browser:${value.id}`, value })),
        removals: [],
      });
      yield* fixture.send(ready(scope));
      yield* settle;
      expect(open()).toEqual(["phone", "laptop"]);
      yield* fixture.send({
        type: "scope-reset",
        scope,
        values: [{ key: "open-browser:laptop", value: laptop }],
        removals: [{ key: "open-browser:phone", reason: "no-access" }],
      });
      yield* settle;
      expect(open()).toEqual(["laptop"]);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (registered.wire.kind === "mate-computers") return computersServed ? [registered] : []; → if (registered.wire.kind === "mate-computers") return [registered];
it.effect(
  "AD-MATE-COMPUTERS: Only an HQ that says it serves the Mates' computers is asked for them; asked again they stay live, and the next socket asks for them anew; breaks: an older HQ closes the socket on a scope it does not know, or each new read blinks the states out",
  () =>
    Effect.gen(function* () {
      const scope = { kind: "mate-computers" as const };
      const demand = mateComputersDemand("org");
      const about = (requests: ReadonlyArray<{ readonly request: HqStreamRequest }>) =>
        requests.flatMap(({ request }) =>
          (request.type === "subscribe"
            ? request.scopes.map((each) => ({ kind: each.scope.kind, position: each.position }))
            : request.type === "retry"
              ? (request.scopes ?? [])
              : []
          ).flatMap((each) =>
            each.kind === "mate-computers"
              ? [
                  `${request.type}${"position" in each && each.position !== undefined ? " positioned" : ""}`,
                ]
              : [],
          ),
        );
      const older = yield* opened("org");
      older.link.demandDetail(demand);
      yield* older.fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      expect(about(older.fixture.sent)).toEqual([]);
      older.link.stop();
      yield* Fiber.interrupt(older.fiber);

      const { store, fixture, link, fiber } = yield* opened("org");
      const served = (of: Parameters<typeof scopeReady>[0]) => {
        const ready = scopeReady(of);
        return { ...ready, core: { ...ready.core, mateComputers: 1 } };
      };
      const live = () =>
        scopeFreshness(readsOfState(store.state()), hqMateComputersScope("org")).live;
      link.demandDetail(demand);
      yield* fixture.send(served(NAVIGATION));
      yield* settle;
      expect(about(fixture.sent)).toEqual(["subscribe"]);
      expect(live()).toBe(false);
      yield* fixture.send({
        type: "scope-reset",
        scope,
        values: [{ key: "computer:m", value: { id: "m", project: "ACTIVE", containers: [] } }],
        removals: [],
      });
      yield* fixture.send(served(scope));
      yield* settle;
      expect(live()).toBe(true);
      link.askAgain(demand);
      link.askAgain(demand);
      yield* settle;
      expect(about(fixture.sent).slice(1)).toEqual(["retry"]);
      expect(live()).toBe(true);
      yield* fixture.send(served(scope));
      yield* fixture.endSegment;
      yield* settle;
      expect(live()).toBe(true);
      yield* fixture.send(served(NAVIGATION));
      yield* settle;
      expect(about(fixture.sent).slice(2)).toEqual(["subscribe"]);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/hqMateDetail.ts | ...(appId === undefined || appId === "" ? {} : { appId }), →
it.effect(
  "AD-MATE-DETAIL-ASKED: A Mate's mate-detail is asked of HQ with the application it is placed in; breaks: HQ answers it for no application, and the Mate's stage and parts stay empty",
  () =>
    Effect.gen(function* () {
      const { fixture, link, fiber } = yield* opened("org");
      const release = link.demandDetail({
        family: "hqMateDetail",
        ownerId: "mate-project/app-1",
      });
      yield* settle;
      const mates = fixture.sent
        .flatMap(({ request }) => (request.type === "subscribe" ? request.scopes : []))
        .filter(({ scope }) => scope.kind === "mate-detail");
      expect(mates.map(({ scope }) => scope)).toEqual([
        { kind: "mate-detail", projectId: "mate-project", appId: "app-1" },
      ]);
      release();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (mate.hands.length === 0) room.mates.delete(mate.mate); → if (mate.hands.length < 0) room.mates.delete(mate.mate);
it.effect(
  "AD-ROOM-HANDS: A room's Mates drawing there follow HQ: whole with the room, each Mate's set replaced whole when it moves, gone once HQ says none of it draws (its link ended: a Mate updating under its subagents' work) or the socket ends; breaks: another Mate's subagent stands on the canvas after it ended, or its hands before an update stand beside those after",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = hqFixtureWire();
      const link = hqNavigationLink({ orgId: "v-room-hands", wire: fixture.wire, store });
      const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
      const fiber = yield* Effect.forkChild(supervisor.run);
      yield* settle;
      const shown = link.room({ appId: "app-1", design: "checkout", mate: "p-ada" });
      yield* shown.join;
      const heard: Array<ReadonlyArray<{ mate: string; hands: ReadonlyArray<unknown> }>> = [];
      shown.hear((_people, mates) => heard.push(mates));
      yield* fixture.send({
        ...scopeReady({ kind: "navigation" }),
        core: { ...scopeReady({ kind: "navigation" }).core, rooms: 1 },
      });
      yield* settle;
      const moves = (hands: ReadonlyArray<unknown>) =>
        fixture.send({
          type: "room-moves",
          appId: "app-1",
          design: "checkout",
          moves: [],
          gone: [],
          mates: [{ mate: "p-juno", hands }],
        });
      yield* fixture.send({
        type: "room",
        appId: "app-1",
        design: "checkout",
        people: [],
        mates: [{ mate: "p-juno", hands: [{ id: "c1:" }, { id: "c1:h1" }] }],
      });
      yield* moves([{ id: "c1:" }]);
      yield* settle;
      expect(heard.at(-1)).toEqual([{ mate: "p-juno", hands: [{ id: "c1:" }] }]);
      // Its link ends as it updates: none of it; its next run tells what draws now, alone.
      yield* moves([]);
      yield* settle;
      expect(heard.at(-1)).toEqual([]);
      yield* moves([{ id: "c1:h2" }]);
      yield* settle;
      expect(heard.at(-1)).toEqual([{ mate: "p-juno", hands: [{ id: "c1:h2" }] }]);
      yield* fixture.endSegment;
      yield* settle;
      expect(heard.at(-1)).toEqual([]);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (!roomsServed && open !== null && message.core.rooms === HQ_ROOMS_PROTOCOL) { → if (!roomsServed && open !== null) {
it.effect(
  "AD-ROOMS: A shown design's room is joined only once HQ says it serves rooms, with all said before; who is there follows HQ's room and moves member by member; leaving says so; a new socket joins again",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = hqFixtureWire();
      const link = hqNavigationLink({ orgId: "v-rooms", wire: fixture.wire, store });
      const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
      const fiber = yield* Effect.forkChild(supervisor.run);
      yield* settle;
      const roomFrames = () =>
        fixture.sent.flatMap(({ segment, request }) =>
          request.type.startsWith("room-") ? [{ segment, request }] : [],
        );
      const shown = link.room({ appId: "app-1", design: "checkout", mate: "p-ada" });
      yield* shown.join;
      yield* shown.say({ p: { s: "home.html", x: 10, y: 20 } });
      const heard: Array<ReadonlyArray<{ userId: string; here: object }>> = [];
      shown.hear((people) => heard.push(people));
      // An HQ that does not say it serves rooms is sent none: it would close the socket.
      yield* fixture.send(scopeReady({ kind: "navigation" }));
      yield* settle;
      expect(roomFrames()).toEqual([]);

      // The next socket's HQ serves rooms: the room is joined, with what was said whole.
      yield* fixture.endSegment;
      yield* settle;
      yield* fixture.send({
        ...scopeReady({ kind: "navigation" }),
        core: { ...scopeReady({ kind: "navigation" }).core, rooms: 1 },
      });
      yield* settle;
      expect(roomFrames().map(({ request }) => request)).toEqual([
        { type: "room-join", appId: "app-1", design: "checkout", mate: "p-ada" },
        {
          type: "room-here",
          appId: "app-1",
          design: "checkout",
          here: { p: { s: "home.html", x: 10, y: 20 } },
        },
      ]);
      // As HQ's internal/rooms encodes them: the whole room, then a move of one member and one gone.
      yield* fixture.send({
        type: "room",
        appId: "app-1",
        design: "checkout",
        people: [
          {
            userId: "mira",
            mate: "p-mira",
            here: { p: { s: "home.html", x: 1, y: 2 }, sel: null },
          },
          { userId: "ben", mate: null, here: {} },
        ],
      });
      yield* fixture.send({
        type: "room-moves",
        appId: "app-1",
        design: "checkout",
        moves: [
          {
            userId: "mira",
            mate: "p-mira",
            here: { p: null, typing: { s: "home.html", n: ["n1"] } },
          },
        ],
        gone: ["ben"],
      });
      yield* settle;
      expect(heard.at(-1)).toEqual([
        {
          userId: "mira",
          mate: "p-mira",
          here: { sel: null, typing: { s: "home.html", n: ["n1"] } },
        },
      ]);
      yield* shown.leave();
      yield* settle;
      expect(roomFrames().at(-1)?.request).toEqual({
        type: "room-leave",
        appId: "app-1",
        design: "checkout",
      });
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

const reviewDemand = (tag = "v1.0.0") => ({
  family: "hqReleaseReview" as const,
  ownerId: releaseReviewOwner({
    appId: APPLICATION_DETAIL.appId,
    request: {
      candidateKey: "candidate",
      groupHead: HEAD,
      tag,
      entries: [{ service: "api", sha: HEAD }],
    },
  }),
});
const reviewed = (letter: string, readAt?: string): ReleaseServicePlan => ({
  candidateKey: "candidate",
  hash: letter.repeat(64),
  vault: { state: "known", gaps: [] },
  operations: [],
  tags: [],
  ...(readAt === undefined ? {} : { readAt }),
});
const marker = { candidateKey: "candidate", readAt: "1970-01-01T00:00:00Z" };

// witness: packages/client-runtime/src/data/adapters/hq.ts | request?.request.candidateKey !== review.candidateKey → request === null
it.effect(
  "AD-REVIEW-MARKER: Only the offered candidate asks ahead, once per prepared read across every opener",
  () =>
    Effect.gen(function* () {
      const calls: boolean[] = [];
      const { fixture, link, fiber } = yield* opened("org", {
        releaseReview: (_, prepared) => {
          calls.push(prepared);
          return Effect.succeed(reviewed("a", marker.readAt));
        },
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const demand = reviewDemand();
      const wrong = link.demandDetail({
        ...demand,
        review: { ...marker, candidateKey: "another" },
      });
      yield* settle;
      expect(calls).toEqual([]);
      wrong();
      const hold = (readAt: string) =>
        link.demandDetail({ ...demand, review: { ...marker, readAt } });
      const one = hold(marker.readAt);
      yield* settle;
      const two = hold(marker.readAt);
      yield* settle;
      expect(calls).toEqual([true]);
      const moved = hold("1970-01-01T00:00:01Z");
      yield* settle;
      expect(calls).toEqual([true, true]);
      one();
      two();
      moved();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | preparedReviews.get(scope) === prepared → false
it.effect(
  "AD-REVIEW-CUT: A read ahead cut before its answer asks for the prepared plan again, and the person's own read never does",
  () =>
    Effect.gen(function* () {
      const calls: boolean[] = [];
      let answer: Effect.Effect<ReleaseServicePlan, StreamFault> = Effect.never;
      const { fixture, link, store, fiber } = yield* opened("org", {
        releaseReview: (_, prepared) => {
          calls.push(prepared);
          return answer;
        },
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const demand = reviewDemand();
      const hold = () => link.demandDetail({ ...demand, review: marker });
      const cut = hold();
      yield* settle;
      cut();
      yield* settle;
      const again = hold();
      yield* settle;
      expect(calls).toEqual([true, true]);
      answer = Effect.succeed(reviewed("a", marker.readAt));
      link.retryDetail(demand);
      yield* settle;
      expect(calls).toEqual([true, true, false]);
      expect(
        hqReleaseReview.derive(readsOfState(store.state()), {
          orgId: "org",
          owner: demand.ownerId,
        }),
      ).toMatchObject({ kind: "ready" });
      again();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | heldAt >= Date.parse(review.readAt) → heldAt > Date.parse(review.readAt)
it.effect("AD-REVIEW-OWN: The marker of the plan the sheet already holds asks nothing", () =>
  Effect.gen(function* () {
    const calls: boolean[] = [];
    const { fixture, link, fiber } = yield* opened("org", {
      releaseReview: (_, prepared) => {
        calls.push(prepared);
        return Effect.succeed(reviewed("a", "1970-01-01T00:00:05Z"));
      },
    });
    yield* fixture.send(scopeReady(NAVIGATION));
    yield* settle;
    const demand = reviewDemand();
    const close = link.demandDetail({ ...demand, review: "open" });
    yield* settle;
    const hold = (readAt: string) =>
      link.demandDetail({ ...demand, review: { ...marker, readAt } });
    const own = hold("1970-01-01T00:00:05Z");
    yield* settle;
    expect(calls).toEqual([false]);
    const newer = hold("1970-01-01T00:00:06Z");
    yield* settle;
    expect(calls).toEqual([false, true]);
    close();
    own();
    newer();
    link.stop();
    yield* Fiber.interrupt(fiber);
  }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | now - Date.parse(readAt) >= 30_000 → now - Date.parse(readAt) > 30_000
it.effect(
  "AD-REVIEW-OPEN: A sheet opens on the prepared plan and at thirty seconds rereads behind it, keeping it on silence and replacing it on answer or refusal",
  () =>
    Effect.gen(function* () {
      const calls: boolean[] = [];
      const pending = yield* Deferred.make<ReleaseServicePlan, StreamFault>();
      let answer: Effect.Effect<ReleaseServicePlan, StreamFault> = Effect.succeed(
        reviewed("a", marker.readAt),
      );
      const { fixture, link, store, fiber } = yield* opened("org", {
        releaseReview: (_, prepared) => {
          calls.push(prepared);
          return answer;
        },
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const demand = reviewDemand();
      const shown = (owner = demand.ownerId) =>
        hqReleaseReview.derive(readsOfState(store.state()), { orgId: "org", owner });
      const ahead = link.demandDetail({ ...demand, review: marker });
      yield* settle;
      const open = () => link.demandDetail({ ...demand, review: "open" });
      const close = open();
      expect(shown()).toMatchObject({
        kind: "ready",
        plan: { hash: "a".repeat(64), readAt: marker.readAt },
      });
      yield* settle;
      expect(calls).toEqual([true]);
      close();
      yield* TestClock.adjust(30_000);
      answer = Deferred.await(pending);
      const again = open();
      yield* settle;
      expect(calls).toEqual([true, false]);
      expect(shown()).toMatchObject({ kind: "ready", plan: { hash: "a".repeat(64) } });
      yield* Deferred.fail(pending, { outcome: "transient", message: "Offline" });
      yield* settle;
      expect(shown()).toMatchObject({ kind: "ready", plan: { hash: "a".repeat(64) } });
      again();
      answer = Effect.succeed(reviewed("b", marker.readAt));
      const reopen = open();
      yield* settle;
      expect(shown()).toMatchObject({ kind: "ready", plan: { hash: "b".repeat(64) } });
      reopen();
      answer = Effect.fail({ outcome: "definitive-refusal", message: "Blocked" });
      const last = open();
      yield* settle;
      expect(shown()).toMatchObject({ kind: "failed", reason: "Blocked" });
      expect(calls).toEqual([true, false, false, false]);
      last();
      ahead();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | readAt === undefined || now → readAt !== undefined && now
it.effect(
  "AD-REVIEW-OLDER: Without a marker the sheet waits for its own version and rereads an undated plan at reopening",
  () =>
    Effect.gen(function* () {
      const tags: string[] = [];
      const { fixture, link, store, fiber } = yield* opened("org", {
        releaseReview: ({ request }) => {
          tags.push(request.tag);
          return Effect.succeed(reviewed("a"));
        },
      });
      yield* fixture.send(scopeReady(NAVIGATION));
      yield* settle;
      const open = (tag: string) => {
        const demand = reviewDemand(tag);
        const close = link.demandDetail({ ...demand, review: "open" });
        const view = hqReleaseReview.derive(readsOfState(store.state()), {
          orgId: "org",
          owner: demand.ownerId,
        });
        return { close, view };
      };
      const first = open("v1.0.0");
      expect(first.view.kind).toBe("pending");
      yield* settle;
      const edit = open("v1.0.1");
      expect(edit.view.kind).toBe("pending");
      yield* settle;
      first.close();
      edit.close();
      yield* settle;
      const again = open("v1.0.0");
      yield* settle;
      expect(tags).toEqual(["v1.0.0", "v1.0.1", "v1.0.0"]);
      again.close();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/hqAppDetail.ts | prepared?.kind === "releasePrepared" → prepared?.kind === "releaseSummary"
it.effect(
  "AD-REVIEW-DETAIL: An application names its prepared release until HQ clears the marker and an older answer has none",
  () =>
    Effect.gen(function* () {
      const { fixture, link, store, fiber } = yield* opened("org");
      yield* fixture.send(scopeReady(NAVIGATION));
      const appId = APPLICATION_DETAIL.appId;
      const close = link.demandDetail({ family: "hqAppDetail", ownerId: appId });
      yield* settle;
      const read = () =>
        hqAppDetail.derive(readsOfState(store.state()), { orgId: "org", appId }).releasePrepared;
      yield* fixture.send(draftFrame([]));
      yield* settle;
      expect(read()).toBeNull();
      for (const value of [marker, null]) {
        yield* fixture.send({ ...draftFrame([], 2), values: [{ key: "releasePrepared", value }] });
        yield* settle;
        expect(read()).toEqual(value);
      }
      close();
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | if (membershipChanged) store.dispatch → if (projects.length > 0) store.dispatch
it.effect(
  "AD-SWITCH: A membership change clears the previous spend before HQ replies, as does leaving the organization",
  () =>
    Effect.gen(function* () {
      const { store, link, fiber, fixture } = yield* opened("v9");
      const key = { orgId: "v9" };
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      const task = { id: "v3", title: "v4", url: null, workedMs: 15000 };
      const earlier = {
        ...reset,
        values: [
          {
            key: "project:v2",
            value: { projectId: "v2", mate: { automated: true, task: { ...task, spentUsd: 9 } } },
          },
        ],
      };
      const latest = () => {
        const row = readsOfState(store.state()).fact("placement", "v2");
        return row.kind === "known" ? row.value.mate?.task : undefined;
      };
      yield* fixture.send(earlier);
      yield* settle;
      expect(latest()).toEqual({ ...task, spentUsd: 9 });
      const id = settingId(key);
      const held = () => readsOfState(store.state()).fact("hqTaskLimits", id).kind;
      const publish = () =>
        store.dispatch({
          kind: "baseline-commit",
          scope: settingScope("hqTaskLimits", key),
          generation: 0,
          via: "hq-stream",
          members: [id],
          rows: [
            {
              family: "hqTaskLimits",
              id,
              value: {
                minutes: 25,
                model: "v1",
                costUsd: null,
                monthlyBudgetUsd: 10,
                spentThisMonthUsd: 9,
              },
              revision: { kind: "mate-link", sequence: 1 },
            },
          ],
        });
      publish();
      expect(held()).toBe("known");
      link.accessChanged([]);
      expect(held()).toBe("unknown");
      expect(latest()).toEqual(task);
      yield* settle;
      yield* fixture.send(earlier);
      yield* settle;
      expect(latest()).toEqual(task);
      yield* fixture.send(ready);
      yield* settle;
      publish();
      expect(held()).toBe("known");
      link.stop();
      expect(held()).toBe("unknown");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/hq.ts | const earlier = fence !== undefined; → const earlier = fence !== undefined && fence !== 0;
it.effect(
  "AD-PRICE-READY: A push after a role change shows no price until HQ readies the fresh answer",
  () =>
    Effect.gen(function* () {
      const { store, link, fiber, fixture } = yield* opened("v9");
      const reset = recorded("scope-reset", "mate-hq/navigation.scope-reset");
      const ready = recorded("scope-ready", "mate-hq/navigation.scope-ready");
      const priced = (spentUsd: number) => [
        {
          key: "project:v2",
          value: {
            projectId: "v2",
            mate: { automated: true, task: { id: "v3", title: "v4", url: null, spentUsd } },
          },
        },
      ];
      const latest = () => {
        const row = readsOfState(store.state()).fact("placement", "v2");
        return row.kind === "known" ? row.value.mate?.task : undefined;
      };
      yield* fixture.send({ ...reset, commitCursor: "41" });
      yield* fixture.send(ready);
      yield* settle;
      link.accessChanged([]);
      yield* settle;
      yield* fixture.send({
        type: "scope-values",
        scope: { kind: "navigation" },
        commitCursor: "42",
        values: priced(9),
        removals: [],
      });
      yield* settle;
      expect(latest()?.spentUsd).toBeUndefined();
      yield* fixture.send({ ...reset, commitCursor: "43", values: priced(3) });
      yield* settle;
      expect(latest()?.spentUsd).toBeUndefined();
      yield* fixture.send(ready);
      yield* settle;
      expect(latest()?.spentUsd).toBe(3);
      link.stop();
      yield* Fiber.interrupt(fiber);
    }),
);
