import {
  EnvironmentId,
  EnvironmentScopeRequiredError,
  WS_METHODS,
  type AuthSessionState,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as HttpClient from "effect/http/HttpClient";
import { AtomRegistry } from "effect/reactivity";
import { type PreparedConnection, ZeropsMateConnectionTarget } from "../../connection/model.ts";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import { remoteHttpClientLayer } from "../../rpc/http.ts";
import type { RpcSession } from "../../rpc/session.ts";
import { settle } from "../__fixtures__/zeropsWire.ts";
import type { MateFeedKey } from "../families/mateFeeds.ts";
import { mateFeed } from "../projections/mateFeeds.ts";
import { readsOfState, makeAccountStore } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";
import {
  makeMateFeeds,
  makeMateFeedWire,
  crewFrameMark,
  isNewerCrewFrame,
  type MateFeedEvent,
} from "./mateFeeds.ts";

const auth = { available: true, agents: [] } as const;
const key: MateFeedKey<"mateAgentAuth"> = {
  family: "mateAgentAuth",
  environmentId: "mate",
  input: {},
};

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | if (next.epoch !== last.epoch) return next.epoch > last.epoch; → if (next.epoch !== last.epoch) return next.seq > last.seq;
it("AD37: A Mate's feed takes a frame only when it is newer: its revision's epoch first, then its sequence", () => {
  const v1 = (seq: number) => ({ crewId: "main", seq });
  const engine = (epoch: number, seq: number, wallSeq = 0, view?: number) => ({
    crewId: "main",
    seq: wallSeq,
    revision: { epoch, seq, ...(view === undefined ? {} : { view }) },
  });
  type Frame = Parameters<typeof crewFrameMark>[0];
  const newer = (last: Frame | null, frame: Frame) =>
    isNewerCrewFrame(last === null ? null : crewFrameMark(last), frame);

  expect(newer(null, v1(5))).toBe(true);
  expect(newer(v1(5), v1(6))).toBe(true);
  expect(newer(v1(5), v1(5))).toBe(false);
  expect(newer(v1(5), v1(4))).toBe(false);
  expect(newer(null, engine(2, 0))).toBe(true);
  expect(newer(engine(2, 7), engine(2, 8))).toBe(true);
  expect(newer(engine(2, 7), engine(2, 7))).toBe(false);
  expect(newer(engine(2, 7), engine(2, 6))).toBe(false);
  expect(newer(engine(2, 7), engine(2, 7, 0, 1))).toBe(true);
  expect(newer(engine(2, 7, 0, 1), engine(2, 7, 0, 1))).toBe(false);
  expect(newer(engine(2, 7, 0, 2), engine(2, 7, 0, 1))).toBe(false);
  expect(newer(engine(2, 7, 0, 3), engine(2, 8))).toBe(true);
  expect(newer(engine(2, 7), engine(3, 0))).toBe(true);
  expect(newer(engine(3, 0), engine(2, 9))).toBe(false);
  expect(newer(engine(2, 7, 900), engine(2, 8, 100))).toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts |   if (last === null || frame.crewId !== last.crewId) return true; →   if (last === null) return true;
it("AD-CREWSWITCH: A Mate's crew feed that moves on to another crew takes that crew's first frame whatever the last crew's record counted to, then orders that crew's frames by its own; breaks: a crew just created never appears where the feed held a removed crew with a longer record, and its card and run stay unseen", () => {
  const frame = (crewId: string, epoch: number, seq: number) => ({
    crewId,
    seq,
    revision: { epoch, seq },
  });
  type Frame = Parameters<typeof crewFrameMark>[0];
  const newer = (last: Frame, next: Frame) => isNewerCrewFrame(crewFrameMark(last), next);

  const removed = frame("main", 1_795_196_644_603, 1015);
  expect(newer(removed, frame("crew2", 0, 327))).toBe(true);
  expect(newer(removed, frame("crew2", 1_795_196_644_603, 3))).toBe(true);
  expect(newer(frame("crew2", 0, 327), removed)).toBe(true);
  expect(newer(frame("crew2", 0, 327), frame("crew2", 0, 326))).toBe(false);
  expect(newer(frame("crew2", 0, 327), frame("crew2", 0, 328))).toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | retry: (key: MateFeedKey) => held.get(mateFeedScope(key))?.retry() → retry: (key: MateFeedKey) => held.get(mateFeedScope(key))?.refresh()
it.effect(
  "AD38: An owner read denial withdraws retained content until a fresh authorized answer",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const read = () => mateFeed("mateAgentAuth").derive(readsOfState(store.state()), key);
      const denied = yield* SubscriptionRef.make(false);
      const feeds = makeMateFeeds({
        store,
        wire: {
          open: () =>
            SubscriptionRef.changes(denied).pipe(
              Stream.flatMap((refused) =>
                refused
                  ? Stream.fail<StreamFault>({
                      outcome: "authoritative-denial",
                      message: "Read access was removed.",
                    })
                  : Stream.make<readonly MateFeedEvent[]>(
                      { kind: "session" },
                      { kind: "value", value: auth },
                    ),
              ),
            ),
        },
      });
      const release = feeds.hold(key);
      yield* settle;
      expect(read().state).toBe("known");
      yield* SubscriptionRef.set(denied, true);
      yield* settle;
      expect(read()).toMatchObject({ state: "failed", failure: { kind: "refused" } });
      release();
      const remount = feeds.hold(key);
      yield* settle;
      expect(read().state).toBe("failed");
      yield* SubscriptionRef.set(denied, false);
      feeds.retry(key);
      yield* settle;
      expect(read()).toMatchObject({ state: "known", value: auth, freshness: { kind: "live" } });
      remount();
      feeds.close();
      store.close();
      registry.dispose();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | return { outcome: "authoritative-denial", message: reason.error.message }; → return { outcome: "transient", message: reason.error.message };
it.effect(
  "AD58: A session scope refusal withdraws a feed's retained content instead of retrying it as an outage",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const read = () => mateFeed("mateAgentAuth").derive(readsOfState(store.state()), key);
      const revoked = yield* Deferred.make<void>();
      const session = {
        client: {
          [WS_METHODS.subscribeZeropsAgentAuth]: () =>
            Stream.concat(
              Stream.make(auth),
              Stream.fromEffect(
                Deferred.await(revoked).pipe(
                  Effect.andThen(
                    Effect.fail(
                      new EnvironmentScopeRequiredError({
                        code: "insufficient_scope",
                        requiredScope: "orchestration:read",
                        traceId: "trace",
                      }),
                    ),
                  ),
                ),
              ),
            ),
        },
      } as unknown as RpcSession;
      const supervisor = {
        session: yield* SubscriptionRef.make(Option.some(session)),
      } as unknown as EnvironmentSupervisor["Service"];
      const connections = {
        followStream: <A, E, R>(_environmentId: string, stream: Stream.Stream<A, E, R>) =>
          Stream.provideService(stream, EnvironmentSupervisor, supervisor),
      } as unknown as EnvironmentRegistry["Service"];
      const feeds = makeMateFeeds({
        store,
        wire: { open: makeMateFeedWire(connections).open },
      });
      const release = feeds.hold(key);
      yield* Effect.gen(function* () {
        yield* settle;
        expect(read()).toMatchObject({ state: "known", value: auth });
        yield* Deferred.succeed(revoked, undefined);
        yield* settle;
        expect(read()).toMatchObject({ state: "failed", failure: { kind: "refused" } });
        expect(read()).not.toHaveProperty("value");
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            release();
            feeds.close();
            store.close();
            registry.dispose();
          }),
        ),
      );
    }),
);

const clientSession: AuthSessionState = {
  authenticated: true,
  auth: {
    policy: "remote-reachable",
    bootstrapMethods: [],
    sessionMethods: ["bearer-access-token"],
    sessionCookieName: "t3_session",
  },
  scopes: ["access:read"],
  sessionMethod: "bearer-access-token",
};

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | Stream.filter(Option.isSome), → Stream.take(1),
it.effect(
  "AD-ADMITTED: A Mate's session read waits while its socket synchronizes and asks once the socket is admitted, never refused as unverified; breaks: every dial shows the Mate's access as unverified.",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const sessionKey: MateFeedKey<"mateClientSession"> = {
        family: "mateClientSession",
        environmentId: "mate",
        input: {},
      };
      const read = () =>
        mateFeed("mateClientSession").derive(readsOfState(store.state()), sessionKey);
      const requests: string[] = [];
      const httpClient = yield* Effect.gen(function* () {
        return yield* HttpClient.HttpClient;
      }).pipe(
        Effect.provide(
          remoteHttpClientLayer((input, init) => {
            requests.push(new Request(input, init).url);
            return Promise.resolve(Response.json(clientSession));
          }),
        ),
      );
      const target = new ZeropsMateConnectionTarget({
        environmentId: EnvironmentId.make("mate"),
        label: "Mate",
        orgId: "org-1",
        projectId: "project-1",
        httpBaseUrl: "https://mate.example.test/mate",
      });
      const prepared = yield* SubscriptionRef.make(Option.none<PreparedConnection>());
      const supervisor = {
        session: yield* SubscriptionRef.make(Option.some({ client: {} } as unknown as RpcSession)),
        prepared,
      } as unknown as EnvironmentSupervisor["Service"];
      const connections = {
        followStream: <A, E, R>(_environmentId: string, stream: Stream.Stream<A, E, R>) =>
          Stream.provideService(stream, EnvironmentSupervisor, supervisor),
      } as unknown as EnvironmentRegistry["Service"];
      const feeds = makeMateFeeds({
        store,
        wire: { open: makeMateFeedWire(connections, httpClient).open },
      });
      const release = feeds.hold(sessionKey);
      yield* Effect.gen(function* () {
        yield* settle;
        expect(read().state).not.toBe("failed");
        expect(requests).toEqual([]);
        yield* SubscriptionRef.set(
          prepared,
          Option.some({
            environmentId: target.environmentId,
            label: target.label,
            httpBaseUrl: target.httpBaseUrl,
            socketUrl: "wss://mate.example.test/mate/ws",
            httpAuthorization: { _tag: "Bearer", token: "admitted-ticket" },
            target,
          }),
        );
        yield* settle;
        expect(requests).toEqual(["https://mate.example.test/mate/api/auth/session"]);
        expect(read()).toMatchObject({ state: "known", value: { authenticated: true } });
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            release();
            feeds.close();
            store.close();
            registry.dispose();
          }),
        ),
      );
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | else if (crew === null) briefVersions.delete(at); → else if (crew === null) return;
it.effect(
  "AD-CREW-REMOVED: When another tab removes an applied crew, the open editor reads its files again once",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const frames = yield* SubscriptionRef.make(1);
      const crewId = "crew2";
      const scope = { environmentId: "mate", input: { crewId } };
      const filesKey = { ...scope, family: "mateCrewFiles" } as const;
      const home = [{ path: "crew.yaml", content: "name: A" }];
      let files = home;
      let reads = 0;
      const feeds = makeMateFeeds({
        store,
        wire: {
          open: (opened) =>
            opened.family === "mateCrewFiles"
              ? Stream.suspend(() => {
                  reads += 1;
                  return Stream.fromIterable<MateFeedEvent>([
                    { kind: "session" },
                    { kind: "value", value: { crewId, files } },
                  ]);
                })
              : Stream.concat(
                  Stream.fromIterable<MateFeedEvent>([{ kind: "session" }]),
                  SubscriptionRef.changes(frames).pipe(
                    Stream.map((seq): MateFeedEvent => ({
                      kind: "value",
                      value: { crewId, seq, crew: seq === 1 ? { briefVersion: 1 } : null } as never,
                    })),
                  ),
                ),
        },
      });
      const releaseFiles = feeds.hold(filesKey);
      const releaseCrew = feeds.hold({ ...scope, family: "mateCrew" });
      for (const [seq, expected, count] of [
        [1, home, 1],
        [2, [], 2],
        [3, [], 2],
      ] as const) {
        files = [...expected];
        yield* SubscriptionRef.set(frames, seq);
        yield* settle;
        const read = mateFeed("mateCrewFiles").derive(readsOfState(store.state()), filesKey);
        expect(read).toMatchObject({ state: "known", value: { files: expected } });
        expect(reads).toBe(count);
      }
      releaseCrew();
      releaseFiles();
      feeds.close();
      store.close();
      registry.dispose();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateFeeds.ts | if (had !== undefined && had !== version) → if (false)
it.effect(
  "AD-BRIEF-MOVED: A crew's files are read again when its feed says a new brief version, and not for a frame that keeps it; breaks: after a Board Take onto a crew wrote its brief on the Mate, the open editor keeps the old brief and its next save puts the old title back",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const frames = yield* SubscriptionRef.make(1);
      let fileReads = 0;
      const frame = (seq: number, briefVersion: number) => ({
        crewId: "crew2",
        seq,
        crew: { name: "Builders", briefTitle: "A", briefVersion, briefExcerpt: "" },
      });
      const feeds = makeMateFeeds({
        store,
        wire: {
          open: (opened) =>
            opened.family === "mateCrewFiles"
              ? Stream.suspend(() => {
                  fileReads += 1;
                  return Stream.fromIterable<MateFeedEvent>([
                    { kind: "session" },
                    { kind: "value", value: { crewId: "crew2", files: [] } as never },
                  ]);
                })
              : Stream.concat(
                  Stream.fromIterable<MateFeedEvent>([{ kind: "session" }]),
                  SubscriptionRef.changes(frames).pipe(
                    Stream.map((seq): MateFeedEvent => ({
                      kind: "value",
                      value: frame(seq, seq < 3 ? 1 : 2) as never,
                    })),
                  ),
                ),
        },
      });
      const environmentId = "mate";
      const releaseFiles = feeds.hold({
        family: "mateCrewFiles",
        environmentId,
        input: { crewId: "crew2" },
      });
      const releaseCrew = feeds.hold({
        family: "mateCrew",
        environmentId,
        input: { crewId: "crew2" },
      });
      yield* settle;
      const first = fileReads;
      yield* SubscriptionRef.set(frames, 2);
      yield* settle;
      const kept = fileReads;
      yield* SubscriptionRef.set(frames, 3);
      yield* settle;
      expect([first, kept, fileReads]).toEqual([1, 1, 2]);
      releaseCrew();
      releaseFiles();
      feeds.close();
      store.close();
      registry.dispose();
    }),
);
