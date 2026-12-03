/**
 * HQ, our own source (`@t3tools/shared/hqStream`): one socket
 * per account, organization and renderer, carrying the scopes this renderer demands. The
 * organization's `navigation` scope is always demanded; it feeds every family whose records it
 * holds, one delivery committed together. Each Mate HQ places is observed through its own
 * `attention` scope, as part of the navigation; any other scope (an application's detail, a
 * change) is a detail a screen demands by its owner's id.
 *
 * HQ ends each socket as planned after its segment (`4410`), and so does an HQ stopping: the next
 * segment opens with a fresh ticket (a next that does not open is HQ restarting) and resumes each
 * scope from the cursor last committed, naming the keys this renderer
 * holds, so an unchanged scope sends nothing but its `scope-ready`. A delta that does not follow
 * the cursor is not committed: the scope is asked again whole.
 *
 * The adapter only translates and classifies: a scope HQ refuses is that scope's definitive
 * refusal; a socket the session no longer holds (`4401`) retries with a fresh session; HQ
 * refusing the source outright (`4403`) is the link's refusal; any other ending is transient.
 * Retrying belongs to the supervisor and the stream machine.
 *
 * @module data/adapters/hq
 */
import {
  APP_WORK_HISTORY_VERSION,
  APP_WORK_PROTOCOL,
  HQ_STREAM_FRAME_SCOPES,
  hqScopeKey,
  hqStreamCloseFailure,
  HqStreamMessage,
  type HqCursor,
  type HqScope,
  type HqScopeDelivery,
  type HqStreamRequest,
} from "@t3tools/shared/hqStream";
import { accessEnded } from "../../zerops/hq/accessEnded.ts";
import { makeHqPictureReads } from "./hqPictures.ts";
import type { CompareQuery, CompareResponse, HqChange } from "@t3tools/shared/hqChanges";
import type { HqPictureLink } from "@t3tools/shared/taskPictures";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { detailScopeOf, makeDetailDemands, type DetailDemand } from "../demand.ts";
import { appWorkRecordId } from "../families/hqAppWork.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { changeReadId, changeReadRequest } from "../families/hqChangeRead.ts";
import {
  decodeHqProtocol,
  HQ_PROTOCOL_MISMATCH,
  hqProtocolOf,
  hqProtocolScope,
  supportsHqCore,
} from "../families/hqProtocol.ts";
import { FAMILIES, forgottenOnRelease, scopeSpec } from "../families/index.ts";
import { hqMateFamily } from "../families/hqMate.ts";
import { placementsScope, type PlacementValue } from "../families/hqNavigation.ts";
import { scopeOf, type AnyFamilySpec, type ScopeOwner } from "../families/spec.ts";
import { factKey, linkKeys, type LinkKey, type Revision, type ScopeKey } from "../model.ts";
import { sameValue } from "../projections/equal.ts";
import { streamOf, type DeliveryScope, type RemovalInput, type Row } from "../reducer.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import type { LinkOptions } from "../supervisor.ts";

const WORK_READ_INCOMPLETE: StreamFault = {
  outcome: "definitive-refusal",
  message: "HQ's Work answer was incomplete. Read Work again.",
};

/** One open segment: HQ's messages, and the requests sent on it. */
export interface HqSegment {
  /**
   * Every message from open on, as sent. It ends when HQ ends the segment as planned; it fails
   * with the classified fault on any other ending.
   */
  readonly messages: Stream.Stream<string, StreamFault>;
  readonly send: (request: HqStreamRequest) => Effect.Effect<void>;
}

/** Today's HQ transport behind the adapter — a ticket, then the socket — or a fixture. */
export interface HqWire {
  /** Opens a segment; `socketCreated` runs once its socket exists, before the upgrade finishes. */
  readonly open: (
    socketCreated: Effect.Effect<void>,
  ) => Effect.Effect<HqSegment, StreamFault, Scope.Scope>;
  readonly metadata?: (
    request: import("../families/hqChangeRead.ts").ChangeReadRequest,
  ) => Effect.Effect<import("@t3tools/shared/hqChanges").ChangeMetadataResponse, StreamFault>;
  readonly commits?: (
    request: import("../families/hqChangeRead.ts").ChangeReadRequest,
  ) => Effect.Effect<import("@t3tools/shared/hqChanges").ChangeCommitsResponse, StreamFault>;
  readonly releaseReview?: (
    request: import("../families/hqReleaseReview.ts").ReleaseReviewRequest,
  ) => Effect.Effect<import("@t3tools/shared/hqRelease").ReleaseServicePlan, StreamFault>;
  readonly picture?: (link: HqPictureLink) => Effect.Effect<Blob, StreamFault>;
}

/** How an HQ socket's ending classifies, its planned segment end aside. */
export function classifyHqClose(code: number): StreamFault {
  const failure = hqStreamCloseFailure(code);
  const message = `HQ's stream closed (${failure.code}).`;
  switch (failure.disposition) {
    case "refused":
      return {
        outcome: "definitive-refusal",
        code: failure.code,
        message: "Zerops refused HQ's access. Check HQ's access in Platform, then try again.",
      };
    case "session-ended":
      // The API already forgets this session. The next ticket enters its door; a close code
      // proves only that this session ended, never that a newly authenticated read is denied.
      return { outcome: "transient", message };
    case "transient":
      return { outcome: "transient", message };
  }
}

/** What HQ says a Mate may be moved into, per application, as asked when the move opens. */
export interface HqMoveOffers {
  readonly moveTo: Readonly<Record<string, ReadonlyArray<string>>>;
  readonly refused: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/**
 * How long a socket may say nothing — not even HQ's ping, sent every 20 s — before it is given up:
 * a socket a sleeping laptop or a stalled path left open carries nothing, though it never closed.
 */
const HQ_SILENCE_MS = 60_000;

/**
 * The handshake of the link and of every scope on its socket: none has a deadline of its own. An
 * open socket HQ keeps pinging is working on what it was asked, however long its first frame
 * takes; only {@link HQ_SILENCE_MS} of silence, or the socket's close, gives it up. Effect's clock
 * sleeps a non-finite duration as `never`, so the supervisor's watch on it arms no timer.
 */
const ON_THE_SOCKET: StreamEvent = {
  kind: "handshake",
  baselineWithinMs: Number.POSITIVE_INFINITY,
};

/** The link's socket exists; its upgrade is waited for. */
const SOCKET_CREATED: StreamEvent = { kind: "socket-created" };

/** What a navigation read says once the link stopped: no next socket answers it. */
const STOPPED: StreamFault = { outcome: "transient", message: "HQ's stream stopped." };

const protocolIdentity = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const decodeMessage = Schema.decodeUnknownOption(Schema.fromJsonString(HqStreamMessage));

/**
 * Sends a frame naming scopes as the fewest frames HQ's per-frame cap
 * ({@link HQ_STREAM_FRAME_SCOPES}) allows; none for no scopes. Each frame is made of its own part,
 * so one asking a read carries its own token.
 */
const sendScopes = <S>(
  segment: HqSegment,
  scopes: ReadonlyArray<S>,
  frameOf: (part: ReadonlyArray<S>) => HqStreamRequest,
) =>
  Effect.gen(function* () {
    for (let at = 0; at < scopes.length; at += HQ_STREAM_FRAME_SCOPES)
      yield* segment.send(frameOf(scopes.slice(at, at + HQ_STREAM_FRAME_SCOPES)));
  });

/** The families each scope kind feeds. */
const familiesOf = (kind: HqScope["kind"]): ReadonlyArray<AnyFamilySpec> =>
  FAMILIES.filter((spec) => spec.hq?.scope === kind);

const NAVIGATION: HqScope = { kind: "navigation" };

function hasNavigationChanges(key: string, value: unknown): value is { changes: unknown[] } {
  return (
    key.startsWith("app:") &&
    typeof value === "object" &&
    value !== null &&
    "changes" in value &&
    Array.isArray(value.changes) &&
    value.changes.length > 0
  );
}

function hasNavigationEntry(value: unknown): boolean {
  if (typeof value !== "object" || value === null || !("person" in value)) return false;
  const person = value.person;
  return typeof person === "object" && person !== null && "entry" in person;
}

const isChangeDetail = (scope: HqScope, key: string): boolean =>
  scope.kind === "discussion" ||
  (scope.kind === "app-detail" && (key === "changes" || key === "releaseChanges"));

/**
 * What one HQ scope is to the store: the store scopes it feeds (one per family it holds), the
 * owner they observe, and the families themselves.
 */
interface Registered {
  readonly wire: HqScope;
  readonly owner: ScopeOwner;
  readonly families: ReadonlyArray<{ readonly spec: AnyFamilySpec; readonly scope: ScopeKey }>;
}

type AppWorkScope = Extract<HqScope, { readonly kind: "app-work" }>;

/** Both wire versions feed the same application Work record family. */
function otherWorkScope({ appId, version }: AppWorkScope): AppWorkScope {
  return version === undefined
    ? { kind: "app-work", appId, version: APP_WORK_HISTORY_VERSION }
    : { kind: "app-work", appId };
}

export function hqNavigationLink(options: {
  readonly orgId: string;
  readonly wire: HqWire;
  readonly store: AccountStore;
}): Pick<LinkOptions, "key" | "scopes" | "details" | "attempt" | "childMoved"> & {
  readonly retryDetail: (demand: DetailDemand) => void;
  /**
   * Reads navigation after this ask, resolving only once HQ's new snapshot is committed: one asked
   * on the open socket, or, when that socket closes or none is open, the next socket's first. It
   * fails only on HQ's refusal and on the link's stop; the caller ends it by interrupting it.
   */
  readonly readNavigation: () => Effect.Effect<void, StreamFault>;
  readonly readAppWork: (appId: string) => Effect.Effect<void, StreamFault>;
  /**
   * The person's access moved in the client's own Zerops data (`data/accountRuntime/accessChanges.ts`)
   * on these projects, or on their membership alone: the navigation, every organization-wide scope
   * and each held scope of those projects — their Mates', and those of the applications HQ places
   * them in — are subscribed again whole, without their cursors, which HQ reads the person afresh
   * for and answers with a baseline, so records withheld while the access was gone come back; a
   * refused one among them is asked again.
   */
  readonly accessChanged: (projects: ReadonlyArray<string>) => void;
  /** A screen's hold on a detail scope; the release lets it go once nothing holds it. */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /** Asks HQ where a Mate may move, on the open socket. */
  readonly moveOffers: (projectId: string) => Effect.Effect<HqMoveOffers, StreamFault>;
  /** Asks HQ what lies between two commits of an application's repository, on the open socket. */
  readonly compare: (
    ask: { readonly appId: string; readonly repo: string } & CompareQuery,
  ) => Effect.Effect<CompareResponse, StreamFault>;
  /** Tells HQ the reader saw these results of a Mate: on the open socket, else on the next. */
  readonly seen: (projectId: string, resultIds: ReadonlyArray<string>) => Effect.Effect<void>;
  /** Ends the link's own holds (each Mate's attention). */
  readonly stop: () => void;
  /** The same HQ reached anew (its session's API again): the next socket opens over it. */
  readonly rewire: (wire: HqWire) => void;
} {
  const { orgId, store } = options;
  let wire = options.wire;
  let stopped = false;
  const key: LinkKey = linkKeys.hq(orgId);
  const nav: Registered = {
    wire: NAVIGATION,
    owner: { orgId, ownerId: null },
    families: familiesOf("navigation").map((spec) => ({ spec, scope: scopeOf(spec, orgId) })),
  };
  const scopes = [...nav.families.map(({ scope }) => scope), hqProtocolScope(orgId)];
  const deny = (scopes: ReadonlyArray<ScopeKey>) => {
    const now = Effect.runSync(Clock.currentTimeMillis);
    for (const scope of scopes)
      store.dispatch({
        kind: "stream",
        key: scope,
        now,
        event: { kind: "demand", demanded: false },
      });
    for (const [key, fact] of store.state().facts) {
      if (!scopes.includes(fact.scope)) continue;
      const spec = scopeSpec(fact.scope);
      store.dispatch({
        kind: "access",
        scope: fact.scope,
        family: spec.family,
        id: key.slice(spec.family.length + 1),
        access: "denied",
      });
    }
  };
  /** The cursor last committed of each HQ scope, by `hqScopeKey`, across segments and attempts. */
  const cursors = new Map<string, HqCursor>();
  /** Scopes whose next read must start afresh. */
  const refresh = new Set<ScopeKey>();
  const demands = makeDetailDemands({
    // A demanded scope's riders are demanded with it: their records come on its wire.
    demanded: (scope, demanded) =>
      Effect.runSync(
        Effect.map(Clock.currentTimeMillis, (now) => {
          if (!demanded) {
            refresh.delete(scope);
            const fed = fedBy(scope);
            store.dispatch({ kind: "release", scopes: fed, now });
            // What the release forgot is no longer held: the next hold asks HQ for it whole,
            // never resuming from a cursor that says it is.
            const registered = detailOf(scope);
            if (registered !== null && fed.some(forgottenOnRelease))
              cursors.delete(hqScopeKey(registered.wire));
          } else
            for (const fed of fedBy(scope))
              store.dispatch({
                kind: "stream",
                key: fed,
                now,
                event: { kind: "demand", demanded },
              });
        }),
      ),
  });

  /**
   * A detail store scope as HQ names it: its family's scope for the owner it is demanded for, and
   * beside it the scope of each family riding the same kind of HQ scope without demanding one (a
   * Mate's attention, relayed in HQ's record of that Mate).
   */
  const detailOf = (scope: ScopeKey): Registered | null => {
    const spec = scopeSpec(scope);
    const ownerId = scope.split(":").slice(3).join(":");
    if (spec.hq?.wireScope === undefined || ownerId === "") return null;
    const riders = familiesOf(spec.hq.scope).filter(
      (rider) => rider !== spec && rider.hq?.wireScope === undefined,
    );
    return {
      wire: spec.hq.wireScope(ownerId),
      owner: { orgId, ownerId },
      families: [
        { spec, scope },
        ...riders.map((rider) => ({
          spec: rider,
          scope: `${linkKeys.hq(orgId)}:${rider.scope.suffix}:${ownerId}` as ScopeKey,
        })),
      ],
    };
  };
  /** The store scopes a demanded scope feeds: its own, and its riders'. */
  const fedBy = (scope: ScopeKey): ReadonlyArray<ScopeKey> =>
    detailOf(scope)?.families.map((family) => family.scope) ?? [scope];

  /**
   * Each Mate HQ places is observed while it is placed: navigation demand, held by the link
   * itself, never by a screen.
   */
  const mateHolds = new Map<string, () => void>();
  /** A hold's own demand moves the store, which asks again: that inner ask has nothing to add. */
  let holding = false;
  const holdPlacedMates = () => {
    if (holding) return;
    holding = true;
    // Every Mate a navigation places is held in one publication, not one each.
    const settle = store.gather();
    try {
      followPlacedMates();
    } finally {
      holding = false;
      settle();
    }
  };
  const followPlacedMates = () => {
    const placed = new Set(
      readsOfState(store.state())
        .members(placementsScope(orgId))
        .ids.filter((id) => {
          const fact = store.state().facts.get(factKey("placement", id));
          return (
            fact?.content.kind === "value" && (fact.content.value as PlacementValue).mate != null
          );
        }),
    );
    for (const [projectId, release] of mateHolds)
      if (!placed.has(projectId)) {
        mateHolds.delete(projectId);
        release();
      }
    let placedAfterRefusal = false;
    for (const projectId of placed) {
      if (mateHolds.has(projectId)) continue;
      const scope = detailScopeOf(orgId, { family: hqMateFamily.family, ownerId: projectId });
      mateHolds.set(projectId, demands.hold(scope));
      // HQ refuses the attention of a Mate it does not place yet — its page, opened while it is
      // born, asks before its project is attached: HQ placing it is the answer that lifts that.
      const registered = detailOf(scope);
      if (registered !== null && streamOf(store.state(), scope).phase === "refused") {
        askAgain(registered, Effect.runSync(Clock.currentTimeMillis));
        placedAfterRefusal = true;
      }
    }
    if (placedAfterRefusal) wakeAttempt?.();
  };
  let stopHolding: (() => void) | null = null;

  /** The segment open now, if any: what a request is sent on. */
  let open: HqSegment | null = null;
  /** What the person saw but has not yet sent to HQ, by project. */
  const untold = new Map<string, Set<string>>();
  /** Tells HQ on the open segment what the person saw of a project; a closed one leaves it untold. */
  const tellSeen = (segment: HqSegment, projectId: string) =>
    Effect.gen(function* () {
      if (open !== segment) return;
      const pending = untold.get(projectId);
      if (pending === undefined || pending.size === 0) return;
      const unsent = [...pending];
      yield* segment.send({ type: "seen" as const, projectId, resultIds: unsent });
      for (const id of unsent) pending.delete(id);
      if (pending.size === 0) untold.delete(projectId);
    });
  /** The asks sent on the open socket that HQ has not answered yet, by request id. */
  const pendingOffers = new Map<string, Deferred.Deferred<unknown, StreamFault>>();
  /** Navigation reads waiting on the open socket for HQ to be asked the navigation whole. */
  const queuedNavigation = new Set<Deferred.Deferred<void, StreamFault>>();
  /** Navigation reads the next navigation snapshot answers: one asked after them on any socket. */
  const readingNavigation = new Set<Deferred.Deferred<void, StreamFault>>();
  /** Ends every navigation read: HQ refused, or the link stopped, so no snapshot answers them. */
  const endNavigationReads = (fault: StreamFault) => {
    for (const waiting of [...queuedNavigation, ...readingNavigation])
      Deferred.doneUnsafe(waiting, Effect.fail(fault));
    queuedNavigation.clear();
    readingNavigation.clear();
  };
  type WorkRead = { readonly answer: Deferred.Deferred<void, StreamFault>; sent: boolean };
  const workReads = new Map<string, Set<WorkRead>>(); // By appId, independent of the wire version.
  const endWorkReads = (fault: StreamFault) => {
    for (const reads of workReads.values())
      for (const { answer } of reads) Deferred.doneUnsafe(answer, Effect.fail(fault));
    workReads.clear();
  };
  let requests = 0;
  let wakeAttempt: (() => void) | null = null;
  const refreshDetail = (scope: ScopeKey, now: number, retry: "manual-retry" | "input-changed") => {
    refresh.add(scope);
    const { phase } = streamOf(store.state(), scope);
    // A change answer begun before the notice cannot answer it. Supersede that generation
    // before its response can commit and consume the refresh.
    const reading = phase === "baselining" && scopeSpec(scope).family === "hqChangeMetadata";
    store.dispatch({
      kind: "stream",
      key: scope,
      now,
      event: { kind: reading ? "attempt" : phase === "live" ? "revalidate" : retry },
    });
    wakeAttempt?.();
  };

  const appChanges = (appId: string) => {
    const fact = readsOfState(store.state()).fact("hqAppDetail", `${appId}/changes`);
    return fact.kind === "known" && fact.value.kind === "changes" ? fact.value.value : undefined;
  };
  const followChanges = (
    appId: string,
    before: ReadonlyArray<HqChange> | undefined,
    after: ReadonlyArray<HqChange> | undefined,
    now: number,
  ) => {
    const read = readsOfState(store.state());
    for (const scope of demands.scopes()) {
      if (scopeSpec(scope).family !== "hqChangeMetadata") continue;
      const owner = scope.split(":").slice(3).join(":");
      const request = changeReadRequest(owner);
      if (request === null || request.link.appId !== appId) continue;
      const { repo, number } = request.link;
      const matches = (change: HqChange) => change.repo === repo && change.number === number;
      const next = after?.find(matches);
      if (sameValue(before?.find(matches), next)) continue;

      // HQ can replace a visible Draft with an Accepted version or omit it when access ends.
      // Discard the old private detail in the same publication as that change.
      if (request.snapshot?.version === undefined && next?.revision === undefined) {
        const held = read.fact("hqChangeMetadata", changeReadId(orgId, owner));
        if (held.kind === "known" && held.value.change.revision !== undefined)
          store.dispatch({ kind: "forget", scopes: [scope] });
      }
      refreshDetail(scope, now, "input-changed");
    }
  };
  /**
   * The scopes HQ refused, by key: asked again with `retry`, by the person, an access change or
   * HQ placing the Mate.
   */
  const refused = new Set<string>();
  /** The scopes to read again on the open segment, by key: HQ placed the Mate. */
  const reread = new Map<string, HqScope>();
  /** Asks a held scope again: read again where it is asked, and its refusal reconsidered. */
  const askAgain = (registered: Registered, now: number) => {
    reread.set(hqScopeKey(registered.wire), registered.wire);
    for (const { scope: fed } of registered.families)
      if (streamOf(store.state(), fed).phase === "refused")
        store.dispatch({ kind: "stream", key: fed, now, event: { kind: "input-changed" } });
  };

  const attempt = (): Effect.Effect<never, StreamFault, Scope.Scope> =>
    Effect.gen(function* () {
      stopHolding ??= (() => {
        holdPlacedMates();
        return store.subscribe(holdPlacedMates);
      })();
      const signal = (target: LinkKey | ScopeKey, event: StreamEvent) =>
        Effect.map(Clock.currentTimeMillis, (now) =>
          store.dispatch({ kind: "stream", key: target, now, event }),
        );
      /** Each subscribed HQ scope this attempt, by its key, with the generations it was given. */
      const subscribed = new Map<
        string,
        { readonly registered: Registered; generations: ReadonlyArray<DeliveryScope> }
      >();
      let supportsChanges: boolean | undefined;
      let workVersion:
        | typeof APP_WORK_PROTOCOL
        | typeof APP_WORK_HISTORY_VERSION
        | false
        | undefined;
      let changeReadiness = Deferred.makeUnsafe<void, StreamFault>();
      // HQ announces Core after its first values. Hold change-bearing deliveries only until
      // that declaration, along with any following deliveries of the same registration.
      const pendingChanges = new Map<string, HqScopeDelivery[]>();

      /** The scopes the open segment was asked for: what HQ may be sending. */
      const asked = new Set<string>();
      /** The scopes of the open segment's `retry` HQ has not answered yet (`scope-ready` or `scope-error`). */
      const answering = new Set<string>();
      const workBaselining = new Set<string>();
      const incompleteWork = new Set<string>();
      /** The scopes HQ said changed, or HQ placing a Mate left to read again, not asked again yet. */
      const changed = new Map<string, HqScope>();
      /** Whether a socket of this attempt said anything yet. */
      let said = false;
      const workAnswers = new Map<WorkRead, StreamFault | undefined>();
      let navigationAnswer: {
        readonly readers: ReadonlyArray<Deferred.Deferred<void, StreamFault>>;
        readonly fault?: StreamFault;
      } | null = null;
      /** When the open segment last said anything. */
      let heardAt = 0;
      /** Fails once the open segment said nothing for {@link HQ_SILENCE_MS}. */
      const silence: Effect.Effect<never, StreamFault> = Effect.gen(function* () {
        while (true) {
          const now = yield* Clock.currentTimeMillis;
          const quietFor = now - heardAt;
          if (quietFor >= HQ_SILENCE_MS)
            return yield* Effect.fail<StreamFault>({
              outcome: "transient",
              message: "HQ's stream said nothing for a minute.",
            });
          yield* Effect.sleep(HQ_SILENCE_MS - quietFor);
        }
      });

      /** The keys this renderer holds of an HQ scope: what proves a removal on resume. */
      const knownKeys = (registered: Registered): ReadonlyArray<string> => [
        ...new Set(
          registered.families.flatMap(({ spec, scope }) => {
            const { ids, unverified } = readsOfState(store.state()).members(scope);
            return [...ids, ...unverified].map((id) => spec.hq!.keyOf(id, registered.owner));
          }),
        ),
      ];

      const subscription = (registered: Registered) => {
        const cursor = cursors.get(hqScopeKey(registered.wire));
        return {
          scope: registered.wire,
          ...(cursor === undefined ? {} : { cursor }),
          knownKeys: knownKeys(registered),
        };
      };
      /** Asks HQ for registrations on a segment. */
      const subscribe = (segment: HqSegment, registrations: ReadonlyArray<Registered>) =>
        Effect.gen(function* () {
          yield* sendScopes(segment, registrations.map(subscription), (scopes) => ({
            type: "subscribe" as const,
            scopes,
          }));
          for (const registered of registrations) asked.add(hqScopeKey(registered.wire));
        });
      /**
       * Asks HQ to read every changed scope still asked again, in one `retry`, once HQ answered the
       * last one: a scope that changes while HQ reads the person for it waits for that answer, so a
       * socket has one `retry` in flight, never one a change, and a busy organisation's changes cost
       * one read of the person each answer, not each change.
       */
      const askChanged = (segment: HqSegment) =>
        Effect.gen(function* () {
          for (const scopeKey of answering) if (!asked.has(scopeKey)) answering.delete(scopeKey);
          if (answering.size > 0) return;
          const scopes: HqScope[] = [];
          for (const [scopeKey, scope] of changed) {
            if (workBaselining.has(scopeKey)) continue;
            changed.delete(scopeKey);
            if (!asked.has(scopeKey)) continue;
            if (incompleteWork.has(scopeKey)) {
              const entry = subscribed.get(scopeKey);
              if (entry !== undefined) yield* resubscribe(entry.registered);
              continue;
            }
            scopes.push(scope);
          }
          for (const scope of scopes) {
            const scopeKey = hqScopeKey(scope);
            answering.add(scopeKey);
            if (scope.kind === "app-work")
              for (const read of workReads.get(scope.appId) ?? []) read.sent = true;
          }
          yield* sendScopes(segment, scopes, (part) => ({ type: "retry" as const, scopes: part }));
        });

      /** Starts a registration of each store scope: a new generation, its handshake made. */
      const register = (registered: Registered) =>
        Effect.gen(function* () {
          const generations: DeliveryScope[] = [];
          for (const scope of [
            ...registered.families.map(({ scope }) => scope),
            ...(registered.wire.kind === "navigation" ? [hqProtocolScope(orgId)] : []),
          ]) {
            yield* signal(scope, { kind: "demand", demanded: true });
            yield* signal(scope, { kind: "attempt" });
            yield* signal(scope, ON_THE_SOCKET);
            generations.push({ scope, generation: streamOf(store.state(), scope).generation });
          }
          const scopeKey = hqScopeKey(registered.wire);
          if (registered.wire.kind === "app-work") {
            // Both versions replace the same facts. Only the version that committed them can resume.
            cursors.delete(hqScopeKey(otherWorkScope(registered.wire)));
            workBaselining.add(scopeKey);
          }
          pendingChanges.delete(scopeKey);
          subscribed.set(scopeKey, { registered, generations });
        });

      const deliver = (message: HqScopeDelivery) =>
        Effect.gen(function* () {
          if (stopped) return;
          const scopeKey = hqScopeKey(message.scope);
          const entry = subscribed.get(scopeKey);
          if (entry === undefined) return;
          const cursor = cursors.get(scopeKey);
          const follows =
            message.type === "scope-reset" ||
            (cursor !== undefined &&
              cursor.incarnation === message.incarnation &&
              message.revision === cursor.revision + 1);
          if (!follows && !incompleteWork.has(scopeKey)) {
            // A delta that does not follow what was committed: ask for the scope whole.
            cursors.delete(scopeKey);
            yield* resubscribe(entry.registered);
            return;
          }
          const revision = {
            kind: "hq",
            incarnation:
              message.scope.kind === "app-work"
                ? protocolIdentity([message.incarnation, message.scope.version ?? null])
                : message.incarnation,
            revision: message.revision,
          } as const;
          const rows: Row[] = [];
          for (const { key: recordKey, value } of message.values) {
            if (supportsChanges !== true && isChangeDetail(message.scope, recordKey)) continue;
            const input =
              supportsChanges !== true &&
              message.scope.kind === "navigation" &&
              hasNavigationChanges(recordKey, value)
                ? { ...value, changes: undefined }
                : value;
            for (const { spec } of entry.registered.families) {
              const id = spec.hq!.idOf(recordKey, entry.registered.owner);
              if (id === null) continue;
              const decoded = spec.hq!.decode(input, recordKey, entry.registered.owner);
              if (
                spec.family === "placement" &&
                (decoded as PlacementValue | null)?.person?.entry === undefined &&
                hasNavigationEntry(value)
              ) {
                yield* Effect.logWarning("HQ sent an unreadable Mate entry", { projectId: id });
              }
              // A record this build cannot read changes nothing: its last value stays.
              if (decoded !== null)
                rows.push({
                  family: spec.family,
                  id,
                  value: decoded,
                  // A relayed value keeps its author's revision; HQ's own records, the scope's.
                  revision:
                    (
                      spec.hq!.revisionOf as
                        | ((value: unknown, raw: unknown) => Revision)
                        | undefined
                    )?.(decoded, value) ?? revision,
                } as Row);
            }
          }
          const removals: RemovalInput[] = message.removals.flatMap(({ key: recordKey }) =>
            entry.registered.families.flatMap(({ spec }) => {
              const id = spec.hq!.idOf(recordKey, entry.registered.owner);
              return id === null ? [] : [{ family: spec.family, id }];
            }),
          );
          if (message.scope.kind === "app-work") {
            const summaryId = appWorkRecordId(message.scope.appId, "work");
            const resets = message.type === "scope-reset";
            const changedSummary = resets || message.values.some(({ key }) => key === "work");
            const decodedSummary = rows.some(
              ({ family, id }) => family === "hqAppWork" && id === summaryId,
            );
            if (changedSummary && !decodedSummary) {
              incompleteWork.add(scopeKey);
              cursors.delete(scopeKey);
            } else if (resets) {
              incompleteWork.delete(scopeKey);
            }
            if (incompleteWork.has(scopeKey)) {
              if (removals.length > 0)
                store.dispatch({
                  kind: "delivery",
                  via: "hq-stream",
                  scopes: entry.generations,
                  reset: false,
                  rows: [],
                  removals,
                });
              return;
            }
          }
          const appId = message.scope.kind === "app-detail" ? message.scope.appId : null;
          const before = appId === null ? undefined : appChanges(appId);
          store.dispatch({
            kind: "delivery",
            via: "hq-stream",
            scopes: entry.generations,
            reset: message.type === "scope-reset",
            rows,
            removals,
          });
          cursors.set(scopeKey, { incarnation: message.incarnation, revision: message.revision });
          if (appId !== null) {
            const after = appChanges(appId);
            if (before !== after)
              followChanges(appId, before, after, yield* Clock.currentTimeMillis);
          }
        });

      /**
       * Asks HQ for registrations again, each on a new registration: a scope the person tried
       * again, one whose retry came due, or one whose delta did not follow. A held scope is asked
       * again by `subscribe` alone, never let go first, so HQ continues it from what it last sent
       * this socket (`zeropsio/mate-hq:spec/protocol.md` "Order"); frames already in flight still
       * have to follow the committed cursor in `deliver`.
       */
      const again = (registrations: ReadonlyArray<Registered>) =>
        Effect.gen(function* () {
          const segment = open;
          if (segment === null || registrations.length === 0) return;
          for (const registered of registrations) yield* register(registered);
          // A refused scope comes back only by the person's explicit retry, their access to its
          // project moving (`accessChanged`) or HQ placing its Mate, sent before asking.
          const retried = registrations.filter(({ wire }) => refused.delete(hqScopeKey(wire)));
          yield* sendScopes(
            segment,
            retried.map(({ wire }) => wire),
            (scopes) => ({ type: "retry" as const, scopes }),
          );
          yield* subscribe(segment, registrations);
        });
      const resubscribe = (registered: Registered) => again([registered]);

      /** Reads one message; a change it reports joins `changed`, asked again by {@link askChanged}. */
      const onMessage = (encoded: string): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          if (stopped) return;
          heardAt = yield* Clock.currentTimeMillis;
          // The socket said something: its session holds, and the link is live.
          if (!said) {
            said = true;
            yield* signal(key, { kind: "baseline-committed" });
          }
          const message = Option.getOrUndefined(decodeMessage(encoded));
          if (message === undefined) return;
          switch (message.type) {
            case "ping":
              if (open !== null) yield* open.send({ type: "pong" });
              return;
            case "scope-reset":
            case "scope-values": {
              const scopeKey = hqScopeKey(message.scope);
              if (supportsChanges === undefined && subscribed.has(scopeKey)) {
                const held = pendingChanges.get(scopeKey);
                if (held !== undefined) {
                  held.push(message);
                  return;
                }
                if (
                  message.values.some(
                    ({ key, value }) =>
                      isChangeDetail(message.scope, key) ||
                      (message.scope.kind === "navigation" && hasNavigationChanges(key, value)),
                  )
                ) {
                  pendingChanges.set(scopeKey, [message]);
                  return;
                }
              }
              return yield* deliver(message);
            }
            case "scope-changed":
              // HQ pushes no values of a change: asking the scope again is the read that answers it.
              changed.set(hqScopeKey(message.scope), message.scope);
              return;
            case "scope-ready": {
              const scopeKey = hqScopeKey(message.scope);
              const entry = subscribed.get(scopeKey);
              const wasAnswering = answering.delete(scopeKey);
              if (entry === undefined) return;
              const core = decodeHqProtocol(message.core);
              if (workVersion === undefined) {
                workVersion =
                  core.appWork === APP_WORK_PROTOCOL
                    ? (core.appWorkHistory ?? core.appWork)
                    : false;
                if (!workVersion) endWorkReads(HQ_PROTOCOL_MISMATCH);
                wakeAttempt?.();
              }
              if (supportsChanges === undefined) {
                supportsChanges = supportsHqCore(core);
                if (supportsChanges) yield* Deferred.succeed(changeReadiness, undefined);
                else yield* Deferred.fail(changeReadiness, HQ_PROTOCOL_MISMATCH);
                for (const deliveries of pendingChanges.values())
                  for (const delivery of deliveries) yield* deliver(delivery);
                pendingChanges.clear();
                wakeAttempt?.();
              }
              if (message.scope.kind === "navigation")
                navigationAnswer = { readers: [...readingNavigation] };
              if (message.scope.kind === "app-work") {
                workBaselining.delete(scopeKey);
                const incomplete = incompleteWork.has(scopeKey);
                for (const read of workReads.get(message.scope.appId) ?? [])
                  if (incomplete || (wasAnswering && read.sent))
                    workAnswers.set(read, incomplete ? WORK_READ_INCOMPLETE : undefined);
                wakeAttempt?.();
                if (incomplete) {
                  for (const { scope } of entry.generations)
                    yield* signal(scope, { kind: "fault", fault: WORK_READ_INCOMPLETE, jitter: 0 });
                  return;
                }
              }
              cursors.set(scopeKey, {
                incarnation: message.incarnation,
                revision: message.revision,
              });
              if (message.scope.kind === "navigation") {
                const scope = hqProtocolScope(orgId);
                store.dispatch({
                  kind: "delivery",
                  via: "hq-stream",
                  scopes: entry.generations.filter((entry) => entry.scope === scope),
                  reset: true,
                  rows: [
                    {
                      family: "hqProtocol",
                      id: orgId,
                      value: core,
                      revision: {
                        kind: "hq",
                        // A Core declaration can change without a navigation revision moving.
                        incarnation: protocolIdentity([
                          message.incarnation,
                          core.build ?? null,
                          core.protocol ?? null,
                          core.appWork ?? null,
                          core.appWorkHistory ?? null,
                        ]),
                        revision: message.revision,
                      },
                    },
                  ],
                  removals: [],
                });
              }
              store.dispatch({ kind: "hq-ready", scopes: entry.generations });
              for (const { scope } of entry.generations)
                yield* signal(scope, { kind: "baseline-committed" });
              return;
            }
            case "scope-error": {
              const scopeKey = hqScopeKey(message.scope);
              pendingChanges.delete(scopeKey);
              answering.delete(scopeKey);
              workBaselining.delete(scopeKey);
              const entry = subscribed.get(scopeKey);
              if (entry === undefined) return;
              // Only HQ's authoritative access denial purges facts; a host probe's refusal is data.
              const accessDenied = accessEnded(message) !== null;
              if (accessDenied) {
                deny(entry.registered.families.map(({ scope }) => scope));
                subscribed.delete(scopeKey);
                if (asked.delete(scopeKey) && open !== null)
                  yield* open.send({ type: "unsubscribe", scopes: [message.scope] });
              }
              const fault: StreamFault = {
                outcome: accessDenied
                  ? "authoritative-denial"
                  : message.disposition === "refused"
                    ? "definitive-refusal"
                    : "transient",
                message: message.reason ?? `HQ could not read this (${message.code}).`,
                code: message.code,
              };
              // HQ failing the navigation for a moment answers no read: its retry's snapshot does.
              if (message.scope.kind === "navigation" && fault.outcome !== "transient")
                navigationAnswer = { readers: [...readingNavigation, ...queuedNavigation], fault };
              if (message.scope.kind === "app-work")
                for (const read of workReads.get(message.scope.appId) ?? []) {
                  if (fault.outcome !== "transient") workAnswers.set(read, fault);
                  else read.sent = false;
                }
              if (message.disposition === "refused") refused.add(scopeKey);
              const jitter = yield* Random.next;
              for (const { scope } of entry.generations)
                yield* signal(scope, { kind: "fault", fault, jitter });
              if (message.disposition !== "refused") wakeAttempt?.();
              return;
            }
            case "move-offers":
            case "move-offers-error":
            case "compare":
            case "compare-error": {
              const waiting = pendingOffers.get(message.requestId);
              if (waiting === undefined) return;
              pendingOffers.delete(message.requestId);
              if (message.type === "move-offers")
                return yield* Deferred.succeed(waiting, {
                  moveTo: message.moveTo,
                  refused: message.refused ?? {},
                });
              if (message.type === "compare")
                return yield* Deferred.succeed(waiting, message.result);
              return yield* Deferred.fail(waiting, {
                outcome: message.disposition === "refused" ? "definitive-refusal" : "transient",
                message: message.reason ?? `HQ could not answer this (${message.code}).`,
                code: message.code,
              });
            }
          }
        });

      /**
       * Reads one drain of the segment's queue: every frame HQ sent before this reader's turn,
       * in order. The changes among them, and those heard while HQ answered the last `retry`, are
       * asked again together ({@link askChanged}), so HQ reads the person's role and projects once
       * for all of them, never once a scope.
       */
      const onMessages = (messages: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          // HQ answers many scopes in one turn (every placed Mate's, on a load): one publication.
          const settle = store.gather();
          yield* Effect.forEach(messages, onMessage, { discard: true }).pipe(
            Effect.ensuring(Effect.sync(settle)),
          );
          for (const [read, fault] of workAnswers)
            Deferred.doneUnsafe(
              read.answer,
              fault === undefined ? Effect.void : Effect.fail(fault),
            );
          workAnswers.clear();
          if (navigationAnswer !== null) {
            const { fault, readers } = navigationAnswer;
            for (const waiting of readers) {
              Deferred.doneUnsafe(waiting, fault === undefined ? Effect.void : Effect.fail(fault));
              readingNavigation.delete(waiting);
              queuedNavigation.delete(waiting);
            }
            navigationAnswer = null;
            if (fault === undefined) wakeAttempt?.();
          }
          const segment = open;
          if (stopped || segment === null) return;
          yield* askChanged(segment);
        });

      /**
       * Every scope as this attempt must observe it — the navigation, and each detail demanded
       * now: one not asked yet, or moved to a new registration (the person's try again, their
       * access to its project moving, its retry come due), asked; a detail let go, unsubscribed. A
       * refused one is never asked again by itself. Each scope asked already that HQ placing a
       * Mate left to read again is read again, in one `retry`.
       */
      const observe = Effect.gen(function* () {
        if (open === null) return Number.POSITIVE_INFINITY;
        const now = yield* Clock.currentTimeMillis;
        const held = demands.scopes().flatMap((scope) => {
          const registered = detailOf(scope);
          if (registered === null) return [];
          if (registered.wire.kind !== "app-work") return [registered];
          if (!workVersion) return [];
          return workVersion === APP_WORK_HISTORY_VERSION
            ? [{ ...registered, wire: { ...registered.wire, version: workVersion } }]
            : [registered];
        });
        const wanted = [nav, ...held];
        const keys = new Set(wanted.map(({ wire }) => hqScopeKey(wire)));
        for (const [scopeKey, entry] of subscribed) {
          if (keys.has(scopeKey)) continue;
          subscribed.delete(scopeKey);
          pendingChanges.delete(scopeKey);
          workBaselining.delete(scopeKey);
          if (!asked.delete(scopeKey)) continue;
          yield* open.send({ type: "unsubscribe", scopes: [entry.registered.wire] });
        }
        const fresh: Registered[] = [];
        let wakeAt = yield* pictures(demands.scopes());
        for (const registered of wanted) {
          const stream = streamOf(store.state(), registered.families[0]!.scope);
          if (stream.phase === "refused") continue;
          if (registered.wire.kind === "discussion" && supportsChanges !== true) {
            if (supportsChanges === false)
              yield* signal(registered.families[0]!.scope, {
                kind: "fault",
                jitter: 0,
                fault: HQ_PROTOCOL_MISMATCH,
              });
            continue;
          }
          if (refresh.delete(registered.families[0]!.scope)) {
            fresh.push(registered);
            continue;
          }
          if (stream.phase === "recovering" && stream.next.kind === "retry") {
            if (stream.next.at > now) wakeAt = Math.min(wakeAt, stream.next.at);
            else fresh.push(registered);
            continue;
          }
          const entry = subscribed.get(hqScopeKey(registered.wire));
          if (
            entry === undefined ||
            !asked.has(hqScopeKey(registered.wire)) ||
            stream.phase === "stale" ||
            stream.generation !== entry.generations[0]?.generation
          )
            fresh.push(registered);
        }
        // A snapshot requested after a write must begin after the ask. Finish any registration
        // or retry already in flight first, then ask HQ for the navigation whole on this socket.
        if (
          queuedNavigation.size > 0 &&
          readingNavigation.size === 0 &&
          !answering.has(hqScopeKey(nav.wire)) &&
          streamOf(store.state(), nav.families[0]!.scope).phase === "live"
        ) {
          for (const waiting of queuedNavigation) readingNavigation.add(waiting);
          queuedNavigation.clear();
          cursors.delete(hqScopeKey(nav.wire));
          if (!fresh.some(({ wire }) => wire.kind === "navigation")) fresh.push(nav);
        }
        // Registered in one publication, however many: the ask leaves that much sooner. Gathered
        // here, never in `again`: one asked again inside a turn of HQ's answers belongs to that
        // turn's publication, which a gathering of its own would end.
        const settle = store.gather();
        yield* again(fresh).pipe(Effect.ensuring(Effect.sync(settle)));
        const asking = new Set(fresh.map(({ wire }) => hqScopeKey(wire)));
        for (const [scopeKey, scope] of reread) changed.set(scopeKey, scope);
        reread.clear();
        // A scope asked on a new registration is read by that ask.
        for (const scopeKey of asking) changed.delete(scopeKey);
        // A press queues a read after its receipt. A registration or retry already in flight
        // cannot answer it. The next retry on the live scope can, including a no-change answer.
        for (const { wire, families } of held) {
          if (wire.kind !== "app-work") continue;
          const reads = workReads.get(wire.appId);
          if (
            reads !== undefined &&
            [...reads].some(({ sent }) => !sent) &&
            streamOf(store.state(), families[0]!.scope).phase === "live"
          )
            changed.set(hqScopeKey(wire), wire);
        }
        if (open !== null) yield* askChanged(open);
        return wakeAt;
      });

      const wakes = yield* Queue.sliding<void>(1);
      const wake = () => Queue.offerUnsafe(wakes, undefined);
      const stopListening = demands.onChange(wake);
      wakeAttempt = wake;
      const readChange = <A>(read: () => Effect.Effect<A, StreamFault>) =>
        Effect.suspend(() => Effect.andThen(Deferred.await(changeReadiness), read));
      const pictures = yield* makeHqPictureReads({
        refresh,
        releaseReview: (request) =>
          wire.releaseReview?.(request) ??
          Effect.fail({
            outcome: "definitive-refusal",
            message: "HQ cannot review production operations yet.",
          }),
        metadata: (request) =>
          readChange(
            () =>
              wire.metadata?.(request) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "HQ cannot read change metadata.",
              }),
          ),
        commits: (request) =>
          readChange(
            () =>
              wire.commits?.(request) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "HQ cannot read change history.",
              }),
          ),
        orgId,
        store,
        signal,
        wake,
        read: (link) =>
          readChange(
            () =>
              wire.picture?.(link) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "This HQ cannot read pictures.",
              }),
          ),
      });
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          stopListening();
          if (wakeAttempt === wake) wakeAttempt = null;
          for (const waiting of pendingOffers.values())
            Deferred.doneUnsafe(
              waiting,
              Effect.fail({ outcome: "transient", message: "HQ's stream closed." }),
            );
          pendingOffers.clear();
        }),
      );

      /** One segment: open, subscribe every scope from its cursor, read until it ends. */
      const segment = (first: boolean) =>
        Effect.scoped(
          Effect.gen(function* () {
            supportsChanges = undefined;
            workVersion = undefined;
            workBaselining.clear();
            incompleteWork.clear();
            pendingChanges.clear();
            changeReadiness = Deferred.makeUnsafe<void, StreamFault>();
            const ready = changeReadiness;
            yield* Effect.addFinalizer(() =>
              Deferred.fail(ready, { outcome: "transient", message: "HQ's stream closed." }),
            );
            // A segment after a planned end that does not open is HQ restarting, not HQ gone.
            const opened = yield* first
              ? wire.open(signal(key, SOCKET_CREATED))
              : wire
                  .open(Effect.void)
                  .pipe(
                    Effect.mapError((fault): StreamFault =>
                      fault.outcome === "transient" ? { ...fault, plannedEnd: true } : fault,
                    ),
                  );
            open = opened;
            // However the segment ends, its socket answers nothing more: a navigation read it did
            // not answer is answered by the next socket's first snapshot, asked after the read.
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                open = null;
                for (const waiting of queuedNavigation) readingNavigation.add(waiting);
                queuedNavigation.clear();
                for (const reads of workReads.values()) for (const read of reads) read.sent = false;
              }),
            );
            if (first) yield* signal(key, ON_THE_SOCKET);
            const reading = yield* Effect.forkScoped(
              Stream.runForEachArray(opened.messages, onMessages),
            );
            // A new segment resumes every scope still observed from its cursor, in one ask.
            const resumed = [...subscribed.values()]
              .map(({ registered }) => registered)
              .filter((registered) => {
                const { phase } = streamOf(store.state(), registered.families[0]!.scope);
                return (
                  registered.wire.kind !== "discussion" &&
                  registered.wire.kind !== "app-work" &&
                  phase !== "refused" &&
                  phase !== "recovering"
                );
              });
            asked.clear();
            // This segment's subscriptions read every scope anew.
            answering.clear();
            changed.clear();
            reread.clear();
            if (resumed.length > 0) {
              for (const registered of resumed) yield* register(registered);
              yield* subscribe(opened, resumed);
            }
            for (const projectId of untold.keys()) yield* tellSeen(opened, projectId);
            wake();
            const watching = Effect.forever(
              Effect.gen(function* () {
                const wakeAt = yield* observe;
                const now = yield* Clock.currentTimeMillis;
                yield* Number.isFinite(wakeAt)
                  ? Effect.raceFirst(Queue.take(wakes), Effect.sleep(Math.max(0, wakeAt - now)))
                  : Queue.take(wakes);
              }),
            );
            // The segment's end, as planned or by its fault, ends the look at the details too.
            heardAt = yield* Clock.currentTimeMillis;
            yield* Effect.raceAllFirst([Fiber.join(reading), watching, silence]);
          }),
        );

      return yield* segment(true).pipe(
        // HQ ended the segment as planned: the next resumes from the committed cursors.
        Effect.andThen(Effect.forever(segment(false))),
        Effect.tapError((fault) =>
          Effect.sync(() => {
            if (accessEnded(fault) !== null) deny([...scopes, ...demands.scopes().flatMap(fedBy)]);
            // HQ refused the stream outright: no next socket comes by itself to answer a read.
            if (fault.outcome !== "transient") {
              endNavigationReads(fault);
              endWorkReads(fault);
            }
          }),
        ),
      );
    });

  /** One question to HQ on the open socket, answered by its request id; none without a socket. */
  const ask = <A>(
    type: "move-offers" | "compare",
    request: (requestId: string) => HqStreamRequest,
  ): Effect.Effect<A, StreamFault> =>
    Effect.suspend(() => {
      const segment = open;
      if (segment === null)
        return Effect.fail<StreamFault>({
          outcome: "transient",
          message: "HQ's stream is not open.",
        });
      const requestId = `${type}-${(requests += 1)}`;
      const answer = Deferred.makeUnsafe<unknown, StreamFault>();
      pendingOffers.set(requestId, answer);
      return Effect.andThen(
        segment.send(request(requestId)),
        Deferred.await(answer) as Effect.Effect<A, StreamFault>,
      );
    });

  return {
    key,
    scopes,
    details: () => (stopped ? [] : demands.scopes().flatMap(fedBy)),
    attempt,
    childMoved: () => wakeAttempt?.(),
    readNavigation: () =>
      Effect.suspend(() => {
        if (stopped) return Effect.fail(STOPPED);
        if (streamOf(store.state(), nav.families[0]!.scope).phase === "refused")
          return Effect.fail<StreamFault>({
            outcome: "definitive-refusal",
            message: "HQ refused to read this organization.",
          });
        const waiting = Deferred.makeUnsafe<void, StreamFault>();
        // No socket is open: the next one's first snapshot is asked after this read.
        if (open === null) readingNavigation.add(waiting);
        else {
          queuedNavigation.add(waiting);
          wakeAttempt?.();
        }
        return Deferred.await(waiting).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              queuedNavigation.delete(waiting);
              readingNavigation.delete(waiting);
            }),
          ),
        );
      }),
    readAppWork: (appId) =>
      Effect.suspend(() => {
        if (stopped) return Effect.fail(STOPPED);
        const scope = detailScopeOf(orgId, { family: "hqAppWork", ownerId: appId });
        const core = hqProtocolOf(readsOfState(store.state()), orgId);
        if (core !== null && core.appWork !== APP_WORK_PROTOCOL)
          return Effect.fail(HQ_PROTOCOL_MISMATCH);
        if (streamOf(store.state(), scope).phase === "refused")
          return Effect.fail<StreamFault>({
            outcome: "definitive-refusal",
            message: "HQ refused to read this application's work.",
          });
        const waiting: WorkRead = { answer: Deferred.makeUnsafe(), sent: false };
        const reads = workReads.get(appId) ?? new Set<WorkRead>();
        reads.add(waiting);
        workReads.set(appId, reads);
        const release = demands.hold(scope);
        wakeAttempt?.();
        return Deferred.await(waiting.answer).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              reads.delete(waiting);
              if (reads.size === 0 && workReads.get(appId) === reads) workReads.delete(appId);
              release();
            }),
          ),
        );
      }),
    retryDetail: (demand) => {
      const scope = detailScopeOf(orgId, demand);
      void Effect.runFork(
        Effect.map(Clock.currentTimeMillis, (now) => refreshDetail(scope, now, "manual-retry")),
      );
    },
    accessChanged: (projects) => {
      const moved = new Set(projects);
      const apps = new Set(
        projects.flatMap((projectId) => {
          const fact = store.state().facts.get(factKey("placement", projectId));
          return fact?.content.kind === "value"
            ? [(fact.content.value as PlacementValue).appId]
            : [];
        }),
      );
      const now = Effect.runSync(Clock.currentTimeMillis);
      const held = demands.scopes().flatMap((demanded) => {
        const registered = detailOf(demanded);
        return registered === null ? [] : [registered];
      });
      for (const registered of [nav, ...held]) {
        const { wire: scope } = registered;
        // A scope names a project, an application, or the whole organization.
        const ofMoved =
          "projectId" in scope
            ? moved.has(scope.projectId)
            : "appId" in scope
              ? apps.has(scope.appId)
              : true;
        if (!ofMoved) continue;
        // HQ reads the person afresh for a scope asked again, so a move is told by a `subscribe`:
        // a `retry` answers only HQ's own change. It names no cursor, so HQ answers with the
        // scope whole (`scope-reset`): a push from the cursor cannot restore what a denial purged.
        // Without an open segment the next one asks every scope anew.
        if (open !== null) {
          cursors.delete(hqScopeKey(scope));
          if (scope.kind === "app-work") cursors.delete(hqScopeKey(otherWorkScope(scope)));
          refresh.add(registered.families[0]!.scope);
        }
        for (const { scope: fed } of registered.families)
          if (streamOf(store.state(), fed).phase === "refused")
            store.dispatch({ kind: "stream", key: fed, now, event: { kind: "input-changed" } });
      }
      wakeAttempt?.();
    },
    demandDetail: (demand) => {
      if (stopped) return () => {};
      const release = demands.hold(detailScopeOf(orgId, demand));
      const change =
        demand.family === "hqChangeMetadata" ? changeReadRequest(demand.ownerId) : null;
      if (change === null) return release;
      const releaseApp = demands.hold(hqAppDetailScope(orgId, change.link.appId));
      return () => {
        release();
        releaseApp();
      };
    },
    moveOffers: (projectId) =>
      ask<HqMoveOffers>("move-offers", (requestId) => ({
        type: "move-offers" as const,
        requestId,
        projectId,
      })),
    compare: (asked) =>
      ask<CompareResponse>("compare", (requestId) => ({
        type: "compare" as const,
        requestId,
        ...asked,
      })),
    seen: (projectId, resultIds) =>
      Effect.suspend(() => {
        const held = untold.get(projectId) ?? new Set<string>();
        for (const id of resultIds) held.add(id);
        untold.set(projectId, held);
        return open === null
          ? Effect.void
          : tellSeen(open, projectId).pipe(Effect.catch(() => Effect.void));
      }),
    rewire: (next) => {
      wire = next;
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      endNavigationReads(STOPPED);
      endWorkReads(STOPPED);
      stopHolding?.();
      stopHolding = null;
      for (const release of mateHolds.values()) release();
      mateHolds.clear();
      // Ending this owning HQ lifetime is distinct from a recoverable segment loss.
      const owned = new Set<ScopeKey>([...scopes, ...demands.scopes().flatMap(fedBy)]);
      for (const fact of store.state().facts.values())
        if (fact.authority === "hq" && fact.scope.startsWith(`${key}:`)) owned.add(fact.scope);
      const now = Effect.runSync(Clock.currentTimeMillis);
      for (const scope of owned)
        store.dispatch({
          kind: "stream",
          key: scope,
          now,
          event: { kind: "demand", demanded: false },
        });
      store.dispatch({ kind: "forget", scopes: [...owned] });
    },
  };
}
