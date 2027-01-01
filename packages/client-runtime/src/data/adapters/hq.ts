/**
 * HQ, our own source (`@t3tools/shared/hqStream`): one socket
 * per account, organization and renderer, carrying the scopes this renderer demands. The
 * organization's `navigation` scope is always demanded; it feeds every family whose records it
 * holds, one delivery committed together, each Mate's summary (`mate:<projectId>`) among them. Any
 * other scope (an application's detail, a change, the open Mate's report) is a detail a screen
 * demands by its owner's id.
 *
 * A scope with positions (navigation, an application's detail and Work) is subscribed naming the
 * position of the last complete delivery applied, `0` before the first: HQ answers from the keys
 * that moved after it, read from its durable change index. HQ ends each socket as planned after its
 * segment (`4410`), and so does an HQ stopping or restarting: the next segment opens a socket
 * of its own (a next that does not open is HQ restarting) and resumes each scope with positions from
 * its position, naming the keys this renderer holds, so an unchanged one sends nothing but its
 * `scope-ready`. HQ pushes what moves after it, unasked, from the position of the last delivery
 * (wire generation 2). A delivery that covers no position (a partial answer) ends following it: the
 * scope is asked again from position 0. A scope without positions (the open Mate's report, a
 * discussion, usage) names neither, so each segment asks it again whole. Facts take HQ's
 * deliveries in the order this link applies them.
 *
 * The adapter only translates and classifies: a scope HQ refuses is that scope's definitive
 * refusal; a socket the session no longer holds (`4401`) opens again at once with a fresh session; HQ
 * refusing the source outright (`4403`) is the link's refusal; any other ending is transient.
 * Retrying belongs to the supervisor and the stream machine.
 *
 * @module data/adapters/hq
 */
import {
  APP_WORK_PROTOCOL,
  MATE_COMPUTERS_PROTOCOL,
  OTHER_WAITS_PROTOCOL,
  HQ_STREAM_FRAME_SCOPES,
  HQ_SCOPE_POSITION_NONE,
  hasScopePosition,
  hqScopeKey,
  hqStreamCloseFailure,
  HqStreamMessage,
  type HqScope,
  type HqScopeDelivery,
  HQ_ROOMS_PROTOCOL,
  HQ_ROOM_SEATS_PROTOCOL,
  HQ_ROOM_STEPS_PROTOCOL,
  type HqRoomMateHands,
  type HqRoomPerson,
  type HqStreamRequest,
} from "@t3tools/shared/hqStream";
import type { HqMoveServices, HqMoveTo, HqMoveRefusals } from "@t3tools/shared/hqOffers";
import { accessEnded } from "../../zerops/hq/accessEnded.ts";
import { makeHqPictureReads } from "./hqPictures.ts";
import type { CompareQuery, CompareResponse, HqChange } from "@t3tools/shared/hqChanges";
import type { HqPictureLink } from "@t3tools/shared/taskPictures";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import {
  detailScopeOf,
  makeDetailDemands,
  type DetailDemand,
  type ReadAfresh,
  type ReadAfreshOptions,
} from "../demand.ts";
import { appWorkRecordId } from "../families/hqAppWork.ts";
import { releaseReviewId, releaseReviewRequest } from "../families/hqReleaseReview.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { changeReadId, changeReadRequest } from "../families/hqChangeRead.ts";
import {
  decodeHqProtocol,
  HQ_PROTOCOL_MISMATCH,
  hqProtocolScope,
  supportsHqCore,
} from "../families/hqProtocol.ts";
import { FAMILIES, forgottenOnRelease, scopeSpec } from "../families/index.ts";
import type { PlacementValue } from "../families/hqNavigation.ts";
import {
  scopeOf,
  type AnyFamilySpec,
  type HqFamilySource,
  type ScopeOwner,
} from "../families/spec.ts";
import { factKey, linkKeys, type LinkKey, type Revision, type ScopeKey } from "../model.ts";
import { hqDeliveryKey } from "../operations/applied.ts";
import { sameValue } from "../projections/equal.ts";
import {
  streamOf,
  withoutHqPrices,
  type DeliveryScope,
  type RemovalInput,
  type Row,
} from "../reducer.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import type { LinkOptions } from "../supervisor.ts";

/** A design shown, by its application, its folder's name under `design/`, and the Mate it is read through. */
export interface HqRoomAsk {
  readonly appId: string;
  readonly design: string;
  /** The project of the person's own Mate the design is shown through; absent: looking only. */
  readonly mate?: string | undefined;
}

/** One showing of a design's room: what its person says there, and who else is there. */
export interface HqRoomShown {
  /** Joins on the open socket, if its HQ serves rooms; a later socket joins by itself. */
  readonly join: Effect.Effect<void>;
  /** Members of what the person shows, laid over what was said (null removes one). */
  readonly say: (here: Readonly<Record<string, unknown>>) => Effect.Effect<void>;
  /**
   * Hears the others (never oneself): who is there now, then each change; and every Mate drawing
   * there, with its hands as it said them last.
   */
  readonly hear: (listener: HqRoomListener) => () => void;
  /**
   * Sends the seat's drawing steps to the other seats, where HQ carries them (`roomSteps`); else
   * nothing. Sent before anything said after them.
   */
  readonly saySteps: (steps: HqRoomStepsSaid) => Effect.Effect<void>;
  /** Hears the other seats' steps, each word whole, in the order its seat sent them. */
  readonly hearSteps: (listener: HqRoomStepsListener) => () => void;
  readonly leave: () => Effect.Effect<void>;
}

export type HqRoomListener = (
  people: ReadonlyArray<HqRoomPerson>,
  mates: ReadonlyArray<HqRoomMateHands>,
) => void;

/** Steps as the web says them: 1 to 64 objects HQ reads none of. */
export type HqRoomStepsSaid = ReadonlyArray<Readonly<Record<string, unknown>>>;
/** A seat's steps, with the seat: its person and Mate. */
export type HqRoomStepsListener = (steps: HqRoomStepsSaid, userId: string, mate: string) => void;

/** How often a shown room tells HQ the tab is still there: HQ forgets a person silent 15 s. */
const ROOM_STILL_HERE_MS = 4_000;

/** A conversation open the page timed, as its `opened` frame tells HQ. */
export type HqOpened = Omit<Extract<HqStreamRequest, { readonly type: "opened" }>, "type">;
/** The opens kept while no socket is open, the newest. */
const OPENS_UNTOLD_MAX = 8;

const WORK_READ_INCOMPLETE: StreamFault = {
  outcome: "definitive-refusal",
  message: "The answer about the work was incomplete. Read it again.",
};

/** One open segment: HQ's messages, and the requests sent on it. */
interface HqSegment {
  /**
   * Every message from open on, as sent. It ends when HQ ends the segment as planned; it fails
   * with the classified fault on any other ending.
   */
  readonly messages: Stream.Stream<string, StreamFault>;
  readonly send: (request: HqStreamRequest) => Effect.Effect<void>;
  /** The socket asked for the navigation itself as it opened (`HqSocket.navigationAsked`). */
  readonly navigationAsked?: true;
  /** The application whose detail it asked the same way (`HqSocket.detailAsked`). */
  readonly detailAsked?: string;
}

/**
 * How long the link itself holds the detail its socket asked as it opened, until the screen that
 * draws it does: past it a page that never did lets it go.
 */
const DETAIL_ASKED_HOLD_MS = 10_000;

/** HQ's transport behind the adapter, or a fixture. */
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
    prepared: boolean,
  ) => Effect.Effect<import("@t3tools/shared/hqRelease").ReleaseServicePlan, StreamFault>;
  readonly picture?: (link: HqPictureLink) => Effect.Effect<Blob, StreamFault>;
  /** A page of an application's live work or releases, at its family's path (`hqLiveWorkFamily`). */
  readonly liveWorkPage?: (path: string) => Effect.Effect<unknown, StreamFault>;
}

/** How an HQ socket's ending classifies, its planned segment end aside. */
export function classifyHqClose(code: number): StreamFault {
  const failure = hqStreamCloseFailure(code);
  const message = `The connection closed (${failure.code}).`;
  switch (failure.disposition) {
    case "refused":
      return {
        outcome: "definitive-refusal",
        code: failure.code,
        message:
          "Zerops refused Mate's access to this organization. Check it in Platform, then try again.",
      };
    case "reload-required":
      // HQ's client asked the page to load the build HQ serves; this one is never served again.
      return {
        outcome: "definitive-refusal",
        code: failure.code,
        message: "A new version is out. Reload to use it.",
      };
    case "session-ended":
      // The API has forgotten this session, so the next opening enters HQ's door, at once.
      return { outcome: "recoverable-session", message };
    case "transient":
      return { outcome: "transient", message };
  }
}

/** What HQ says a Mate may be moved into, per application, as asked when the move opens. */
export interface HqMoveOffers {
  readonly moveTo: HqMoveTo;
  readonly refused: HqMoveRefusals;
  readonly services?: HqMoveServices;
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

/** How long an organization left stays in memory (`HqKept`). */
export const HQ_KEPT_MS = 15 * 60_000;

/**
 * What HQ's navigation said of an organization as its link ended: drawn again by the next link to
 * it only once that link has asked HQ, and never past `until`.
 */
export interface HqKept {
  readonly until: number;
  readonly rows: ReadonlyArray<{
    readonly family: Row["family"];
    readonly id: string;
    readonly value: unknown;
  }>;
}

/** The links made in this renderer: each orders its own deliveries (`lifetime`). */
let lifetimes = 0;

export function hqNavigationLink(options: {
  readonly orgId: string;
  readonly wire: HqWire;
  readonly store: AccountStore;
  /** What the last link to this organization kept (`stop`). */
  readonly kept?: HqKept | undefined;
}): Pick<LinkOptions, "key" | "scopes" | "details" | "attempt" | "childMoved"> & {
  readonly retryDetail: (demand: DetailDemand) => void;
  /**
   * The person's again on a detail, read whole: HQ is asked for it from no position, or a
   * sampled one (a release review) anew, so nothing held of it answers. It asks once HQ's link
   * is open, and holds the detail until a read begun after the ask answered it or HQ refused it
   * (`ReadAfresh`); `unanswered` once that read failed on its way, for a detail that is not HQ's,
   * on `signal`, and past `within` ms on the link's clock without an answer.
   */
  readonly readAfresh: (demand: DetailDemand, options: ReadAfreshOptions) => Promise<ReadAfresh>;
  /**
   * The person's access moved in the client's own Zerops data (`data/accountRuntime/accessChanges.ts`)
   * on these projects, or on their membership alone: the navigation, every organization-wide scope
   * and each held scope of those projects — their Mates', and those of the applications HQ places
   * them in — are subscribed again whole, from no position, which HQ reads the person afresh
   * for and answers with a baseline, so records withheld while the access was gone come back; a
   * refused one among them is asked again.
   */
  readonly accessChanged: (projects: ReadonlyArray<string>, membershipChanged?: boolean) => void;
  /** A screen's hold on a detail scope; the release lets it go once nothing holds it. */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /** Asks HQ where a Mate may move, on the open socket. */
  readonly moveOffers: (projectId: string) => Effect.Effect<HqMoveOffers, StreamFault>;
  /** Asks HQ what lies between two commits of an application's repository, on the open socket. */
  readonly compare: (
    ask: { readonly appId: string; readonly repo: string } & CompareQuery,
  ) => Effect.Effect<CompareResponse, StreamFault>;
  /** Tells HQ the reader saw these results of a Mate, on the open socket; no answer comes. */
  readonly seen: (projectId: string, resultIds: ReadonlyArray<string>) => Effect.Effect<void>;
  /** Tells HQ a conversation open the page timed: on the open socket, else on the next. */
  readonly opened: (open: HqOpened) => Effect.Effect<void>;
  /**
   * Asks HQ to read a held detail again on the registration it has: the detail stays live until
   * the answer. For a scope whose changes HQ does not push.
   */
  readonly askAgain: (demand: DetailDemand) => void;
  /**
   * The page shows a design: its person is in the design's room on every socket whose HQ serves
   * rooms (`scope-ready.core.rooms`), and hears the others there. One join per showing; it leaves
   * when it is let go.
   */
  readonly room: (room: HqRoomAsk) => HqRoomShown;
  /**
   * Ends the link: every scope it holds is let go and forgotten. Returns the navigation for the
   * next link, or null where HQ had not confirmed it as it stood.
   */
  readonly stop: () => HqKept | null;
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
    if (scopes.includes(nav.families[0]!.scope)) confirmKept?.();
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
  /**
   * The position of the last complete delivery applied of each HQ scope with positions, by
   * `hqScopeKey`, across segments and attempts.
   */
  const positions = new Map<string, string>();
  /** The scope of each position applied, by `hqScopeKey`: what a move of access reads to discard it. */
  const positionScopes = new Map<string, HqScope>();
  /**
   * The scopes whose position a move of the person's access discarded, each with the asks begun
   * before its fresh one that HQ has still to end (`"unasked"` until that one is sent). Until the
   * fresh ask's answer, a delivery answers the access as it was: it never restores a position.
   */
  const fenced = new Map<string, number | "unasked">();
  /**
   * A fenced scope's position from the last delivery after its older asks ended, held until HQ
   * readies the fresh ask: a value HQ pushed on the access as it was can land after the fresh ask
   * left, and only the answer just before its ready covers the access as it stands.
   */
  const fencedPosition = new Map<string, { readonly cursor: string; readonly scope: HqScope }>();
  /** The rows a fenced scope's fresh ask brought with a price, by fact: shown once HQ readies it. */
  const fencedPrices = new Map<string, Map<string, Row>>();
  /** A scope holds no complete state at any position: its next ask names none. */
  const forgetPosition = (scopeKey: string) => {
    positions.delete(scopeKey);
    fencedPosition.delete(scopeKey);
  };
  /** Each scope's asks on the open socket that HQ has not ended yet by a ready or an error. */
  const unended = new Map<string, number>();
  const asking = (scopeKey: string) => unended.set(scopeKey, (unended.get(scopeKey) ?? 0) + 1);
  /**
   * HQ ended one ask of a scope, by its ready or an error: a fence counts down to its fresh ask, and
   * lifts with its end, the position held for it applied once HQ readied it.
   */
  const ended = (scopeKey: string, readied: boolean) => {
    const left = unended.get(scopeKey) ?? 0;
    if (left <= 1) unended.delete(scopeKey);
    else unended.set(scopeKey, left - 1);
    const fence = fenced.get(scopeKey);
    if (fence === 0) {
      fenced.delete(scopeKey);
      fencedPrices.delete(scopeKey);
      const held = fencedPosition.get(scopeKey);
      fencedPosition.delete(scopeKey);
      if (readied && held !== undefined) {
        positions.set(scopeKey, held.cursor);
        positionScopes.set(scopeKey, held.scope);
      }
    } else if (typeof fence === "number") fenced.set(scopeKey, fence - 1);
  };
  /**
   * The order of HQ's deliveries as this link applies them: what orders the facts they carry. HQ
   * answers every delivery from its records as they stand, so a later one is never older. Another
   * link's facts are another lifetime's: only a baseline replaces them.
   */
  const lifetime = `${key}#${(lifetimes += 1)}`;
  /** The unreadable parts of records already logged, each once while the link lives. */
  const unreadLogged = new Set<string>();
  let applied = 0;
  const appliedRevision = (incarnation: string): Revision => ({
    kind: "hq",
    incarnation,
    revision: (applied += 1),
  });
  /** Scopes whose next read must start afresh. */
  const refresh = new Set<ScopeKey>();
  const preparedReviews = new Map<ScopeKey, { readAt: string; pending: boolean }>();
  const demands = makeDetailDemands({
    // A demanded scope's riders are demanded with it: their records come on its wire.
    demanded: (scope, demanded) =>
      Effect.runSync(
        Effect.map(Clock.currentTimeMillis, (now) => {
          if (!demanded) {
            // A change's record is kept for a return, and read again on its next hold: its review
            // may have moved meanwhile, and nothing pushes it.
            if (scopeSpec(scope).family === "hqChangeMetadata") refresh.add(scope);
            else refresh.delete(scope);
            const fed = fedBy(scope);
            store.dispatch({ kind: "release", scopes: fed, now });
            // What the release forgot is no longer held: the next hold asks HQ for it whole,
            // never resuming from a position that says it is.
            const registered = detailOf(scope);
            if (registered !== null && fed.some(forgottenOnRelease))
              positions.delete(hqScopeKey(registered.wire));
          } else {
            // One hold is one publication, never one per scope it feeds.
            const settle = store.gather();
            try {
              for (const fed of fedBy(scope))
                store.dispatch({
                  kind: "stream",
                  key: fed,
                  now,
                  event: { kind: "demand", demanded },
                });
              // A change's number is named before HQ holds the change, and nothing follows its
              // list while no surface shows it: not found then says nothing of it now.
              const { family } = scopeSpec(scope);
              if (
                (family === "hqChangeMetadata" || family === "hqChangeCommits") &&
                streamOf(store.state(), scope).fault?.code === "not_found"
              )
                store.dispatch({
                  kind: "stream",
                  key: scope,
                  now,
                  event: { kind: "input-changed" },
                });
            } finally {
              settle();
            }
          }
        }),
      ),
  });

  /**
   * A detail store scope as HQ names it: its family's scope for the owner it is demanded for, and
   * beside it the scope of each family riding the same kind of HQ scope without demanding one.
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

  /** What the last link kept, until this one drew it, or let it go. */
  let kept = options.kept ?? null;
  /** Ends the wait for HQ to confirm the kept rows drawn; null: none are drawn unconfirmed. */
  let confirmKept: (() => void) | null = null;
  const forgetKept = () => {
    if (confirmKept === null) return;
    confirmKept();
    forgetPosition(hqScopeKey(NAVIGATION));
    refresh.add(nav.families[0]!.scope);
    store.dispatch({ kind: "forget", scopes: nav.families.map(({ scope }) => scope) });
    wakeAttempt?.();
  };
  /** Draws the kept rows, HQ just asked: its answer replaces each, and names what is gone. */
  const drawKept = (clock: Clock.Clock, generations: ReadonlyArray<DeliveryScope>) => {
    const recalled = kept;
    kept = null;
    const left = (recalled?.until ?? 0) - clock.currentTimeMillisUnsafe();
    if (recalled === null || left <= 0 || applied > 0 || stopped) return;
    const bound = Effect.runFork(
      Effect.andThen(clock.sleep(Duration.millis(left)), Effect.sync(forgetKept)),
    );
    confirmKept = () => {
      confirmKept = null;
      Effect.runFork(Fiber.interrupt(bound));
    };
    const revision = appliedRevision(lifetime);
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: true,
      rows: recalled.rows.map((row) => ({ ...row, revision }) as Row),
      removals: [],
    });
  };
  const keepNavigation = (): HqKept | null => {
    if (
      linkClock === undefined ||
      confirmKept !== null ||
      fenced.has(hqScopeKey(NAVIGATION)) ||
      nav.families.some(({ scope }) => streamOf(store.state(), scope).phase !== "live")
    )
      return null;
    const { facts } = store.state();
    const read = readsOfState(store.state());
    return {
      until: linkClock.currentTimeMillisUnsafe() + HQ_KEPT_MS,
      rows: nav.families.flatMap(({ spec: { family }, scope }) =>
        read.members(scope).ids.flatMap((id) => {
          const fact = facts.get(factKey(family, id));
          if (fact?.content.kind !== "value") return [];
          const row = withoutHqPrices({
            family,
            id,
            value: fact.content.value,
            revision: fact.revision,
          } as Row);
          return row === null ? [] : [{ family, id, value: row.value }];
        }),
      ),
    };
  };

  /** The segment open now, if any: what a request is sent on. */
  let open: HqSegment | null = null;
  /** Opens timed but not yet sent to HQ, the newest few. */
  const untoldOpens: HqOpened[] = [];
  /** Whether the open socket's HQ serves `mate-computers`; it closes the socket on the frames otherwise. */
  let computersServed = false;
  /** As {@link computersServed}, for `other-waits`. */
  let otherWaitsServed = false;
  /** Held details to ask again on the open socket ({@link HqNavigationLink.askAgain}). */
  const rereads = new Set<ScopeKey>();
  /**
   * The design rooms the page shows, by application and design (`zeropsio/mate-hq:spec/live.md`
   * "Design rooms"). Nothing in them is a delivery or a fact: who is there is told to its
   * listeners as HQ says it, and forgotten with the socket.
   */
  const rooms = new Map<
    string,
    {
      readonly ask: HqRoomAsk;
      /** The showings holding it. */
      shown: number;
      /** What the person said there, merged: sent whole on each join. */
      said: Record<string, unknown>;
      /** What changed since the open socket was last told; null: nothing. */
      unsent: Record<string, unknown> | null;
      /** Joined on the open socket. */
      joined: boolean;
      readonly people: Map<string, HqRoomPerson>;
      /** The Mates drawing there, by project: what each said last of its hands, never empty. */
      readonly mates: Map<string, HqRoomMateHands>;
      readonly listeners: Set<HqRoomListener>;
      readonly stepListeners: Set<HqRoomStepsListener>;
    }
  >();
  type ShownRoom = typeof rooms extends Map<string, infer R> ? R : never;
  /** The open socket's HQ said it serves rooms; until then no room frame is sent (it closes `1007`). */
  let roomsServed = false;
  /** It tells of seats: a person at each Mate is one entry, keyed by `seatKey`. */
  let seatsServed = false;
  /** It carries steps between seats (`roomSteps`): none is sent where it does not. */
  let stepsServed = false;
  const roomKey = (appId: string, design: string) => `${appId}\u0000${design}`;
  /** One entry of a room: a seat where HQ tells of seats, else a person. */
  const seatKey = (userId: string, mate: string | null) =>
    seatsServed ? `${userId}\u0000${mate ?? ""}` : userId;
  const tellRoom = (room: ShownRoom) => {
    const people = [...room.people.values()];
    const mates = [...room.mates.values()];
    for (const listener of room.listeners) listener(people, mates);
  };
  const joinRoom = (segment: HqSegment, room: ShownRoom) =>
    Effect.gen(function* () {
      if (open !== segment || !roomsServed) return;
      const { appId, design, mate } = room.ask;
      yield* segment.send({
        type: "room-join" as const,
        appId,
        design,
        ...(mate === undefined ? {} : { mate }),
        ...(seatsServed ? { seats: true } : {}),
      });
      room.joined = true;
      room.unsent = null;
      if (Object.keys(room.said).length > 0)
        yield* segment.send({ type: "room-here" as const, appId, design, here: room.said });
    });
  const tellHere = (segment: HqSegment, room: ShownRoom) =>
    Effect.gen(function* () {
      if (open !== segment || !room.joined || room.unsent === null) return;
      const here = room.unsent;
      room.unsent = null;
      yield* segment.send({
        type: "room-here" as const,
        appId: room.ask.appId,
        design: room.ask.design,
        here,
      });
    });
  /** The socket ended: nobody is known to be there until the next one's HQ says. */
  const forgetRooms = () => {
    roomsServed = false;
    seatsServed = false;
    stepsServed = false;
    for (const room of rooms.values()) {
      room.joined = false;
      if (room.people.size === 0 && room.mates.size === 0) continue;
      room.people.clear();
      room.mates.clear();
      tellRoom(room);
    }
  };
  const tellOpens = (segment: HqSegment) =>
    Effect.gen(function* () {
      while (open === segment && untoldOpens.length > 0) {
        yield* segment.send({ type: "opened" as const, ...untoldOpens[0]! });
        untoldOpens.shift();
      }
    });
  /** The asks sent on the open socket that HQ has not answered yet, by request id. */
  const pendingOffers = new Map<string, Deferred.Deferred<unknown, StreamFault>>();
  let requests = 0;
  let wakeAttempt: (() => void) | null = null;
  /**
   * Reads a detail again. A read already under way answers with what it read, and the detail is
   * read again after it (`makeHqPictureReads`), so a change HQ keeps moving still shows. A release
   * review begun before the person's again, and a change's read once HQ withdrew the change
   * (`withdrawn`), are superseded instead: that answer is never shown.
   */
  const refreshDetail = (
    scope: ScopeKey,
    now: number,
    retry: "manual-retry" | "input-changed",
    withdrawn = false,
  ) => {
    const prepared = preparedReviews.get(scope);
    if (prepared && retry === "manual-retry")
      preparedReviews.set(scope, { readAt: prepared.readAt, pending: false });
    refresh.add(scope);
    const { phase } = streamOf(store.state(), scope);
    const reading =
      phase === "baselining" && (withdrawn || scopeSpec(scope).family === "hqReleaseReview");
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
      const { number } = request.link;
      const matches = (change: HqChange) => change.number === number;
      const next = after?.find(matches);
      if (sameValue(before?.find(matches), next)) continue;
      // A read still under way as the list first arrives was sent after it (`changesListed`).
      if (before === undefined && streamOf(store.state(), scope).phase === "baselining") continue;

      // HQ omits a change when the reader's access to it ends: discard its private detail in the
      // same publication. A Draft HQ replaces with its Accepted version stays drawn while its
      // record is read again, so its sheet never blanks to a read between the two.
      let withdrawn = false;
      if (request.snapshot?.version === undefined && next === undefined) {
        const held = read.fact("hqChangeMetadata", changeReadId(orgId, owner));
        if (held.kind === "known" && held.value.change.revision !== undefined) {
          store.dispatch({ kind: "forget", scopes: [scope] });
          withdrawn = true;
        }
      }
      refreshDetail(scope, now, "input-changed", withdrawn);
    }
  };
  /**
   * HQ naming an application in the navigation is its word that the person may read it: each held
   * scope of that application HQ had denied them is asked again. Their access coming back cannot
   * tell which application it moved, since the denial took the placements that said so.
   */
  const askListedApps = (recordKeys: ReadonlyArray<string>, now: number) => {
    const listed = new Set(recordKeys);
    let asks = false;
    for (const demanded of demands.scopes()) {
      const registered = detailOf(demanded);
      if (registered === null || !("appId" in registered.wire)) continue;
      if (!listed.has(`app:${registered.wire.appId}`)) continue;
      for (const { scope } of registered.families) {
        const { phase, fault } = streamOf(store.state(), scope);
        if (phase !== "refused" || fault === null) continue;
        if (accessEnded(fault, "app") !== "scope-denied") continue;
        store.dispatch({ kind: "stream", key: scope, now, event: { kind: "input-changed" } });
        asks = true;
      }
    }
    if (asks) wakeAttempt?.();
  };
  /** The scopes HQ refused, by key: asked again with `retry`, by the person or an access change. */
  const refused = new Set<string>();
  /** The clock the link's attempts run on: a read afresh's bound counts on it. */
  let linkClock: Clock.Clock | undefined;

  const attempt = (): Effect.Effect<never, StreamFault, Scope.Scope> =>
    Effect.gen(function* () {
      linkClock = yield* Clock.Clock;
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
      /** Whether this HQ serves `app-work` as this client reads it; unknown until its Core says. */
      let workServed: boolean | undefined;
      let changeReadiness = Deferred.makeUnsafe<void, StreamFault>();
      // HQ announces Core after its first values. Hold change-bearing deliveries only until
      // that declaration, along with any following deliveries of the same registration.
      const pendingChanges = new Map<string, HqScopeDelivery[]>();

      /** The scopes the open segment was asked for: what HQ may be sending. */
      const asked = new Set<string>();
      /** The scopes of the open segment's `retry` HQ has not answered yet (`scope-ready` or `scope-error`). */
      const answering = new Set<string>();
      const incompleteWork = new Set<string>();
      /** The scopes HQ said changed, not asked again yet. */
      const changed = new Map<string, HqScope>();
      /** Whether a socket of this attempt said anything yet. */
      let said = false;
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
              message: "The connection said nothing for a minute.",
            });
          yield* Effect.sleep(HQ_SILENCE_MS - quietFor);
        }
      });

      /** The keys this renderer holds of an HQ scope: what HQ withdraws when the reader loses them. */
      const knownKeys = (registered: Registered): ReadonlyArray<string> => [
        ...new Set(
          registered.families.flatMap(({ spec, scope }) => {
            const { ids, unverified } = readsOfState(store.state()).members(scope);
            const recalled =
              registered === nav
                ? (kept?.rows ?? []).filter(({ family }) => family === spec.family)
                : [];
            return [...ids, ...unverified, ...recalled.map(({ id }) => id)].map((id) =>
              spec.hq!.keyOf(id, registered.owner),
            );
          }),
        ),
      ];

      const subscription = (registered: Registered) => ({
        scope: registered.wire,
        ...(hasScopePosition(registered.wire)
          ? { position: positions.get(hqScopeKey(registered.wire)) ?? HQ_SCOPE_POSITION_NONE }
          : {}),
        knownKeys: knownKeys(registered),
      });
      /** Asks HQ for registrations on a segment. */
      const subscribe = (segment: HqSegment, registrations: ReadonlyArray<Registered>) =>
        Effect.gen(function* () {
          yield* sendScopes(segment, registrations.map(subscription), (scopes) => ({
            type: "subscribe" as const,
            scopes,
          }));
          for (const registered of registrations) {
            const scopeKey = hqScopeKey(registered.wire);
            asked.add(scopeKey);
            if (fenced.get(scopeKey) === "unasked")
              fenced.set(scopeKey, unended.get(scopeKey) ?? 0);
            asking(scopeKey);
            if (registered === nav)
              drawKept(yield* Clock.Clock, subscribed.get(scopeKey)!.generations);
          }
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
            changed.delete(scopeKey);
            if (asked.has(scopeKey)) scopes.push(scope);
          }
          for (const scope of scopes) answering.add(hqScopeKey(scope));
          yield* sendScopes(segment, scopes, (part) => ({ type: "retry" as const, scopes: part }));
          for (const scope of scopes) asking(hqScopeKey(scope));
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
          pendingChanges.delete(scopeKey);
          subscribed.set(scopeKey, { registered, generations });
        });

      const deliver = (message: HqScopeDelivery) =>
        Effect.gen(function* () {
          if (stopped) return;
          const scopeKey = hqScopeKey(message.scope);
          const entry = subscribed.get(scopeKey);
          if (entry === undefined) return;
          const revision = appliedRevision(lifetime);
          const rows: Row[] = [];
          const absent: RemovalInput[] = [];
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
              if (spec.hq!.absent?.(input) === true) {
                absent.push({ family: spec.family, id });
                continue;
              }
              const decoded = spec.hq!.decode(input, recordKey, entry.registered.owner);
              // Each family's `unread` reads its own value: the union of families narrows it to none.
              const unread = spec.hq!.unread as HqFamilySource<unknown>["unread"];
              for (const part of unread?.(decoded, input) ?? []) {
                const said = `${spec.family}/${id}/${part}`;
                if (unreadLogged.has(said)) continue;
                unreadLogged.add(said);
                yield* Effect.logWarning("HQ sent a part of a record this build cannot read", {
                  family: spec.family,
                  id,
                  part,
                });
              }
              // A record this build cannot read changes nothing: its last value stays.
              if (decoded !== null)
                rows.push({
                  family: spec.family,
                  id,
                  value: decoded,
                  revision,
                } as Row);
            }
          }
          const removals: RemovalInput[] = [
            ...absent,
            ...message.removals.flatMap(({ key: recordKey }) =>
              entry.registered.families.flatMap(({ spec }) => {
                const id = spec.hq!.idOf(recordKey, entry.registered.owner);
                return id === null ? [] : [{ family: spec.family, id }];
              }),
            ),
          ];
          if (message.scope.kind === "app-work") {
            const summaryId = appWorkRecordId(message.scope.appId, "work");
            const resets = message.type === "scope-reset";
            const changedSummary = resets || message.values.some(({ key }) => key === "work");
            const decodedSummary = rows.some(
              ({ family, id }) => family === "hqAppWork" && id === summaryId,
            );
            if (changedSummary && !decodedSummary) {
              incompleteWork.add(scopeKey);
              forgetPosition(scopeKey);
              // HQ pushes only what moves after it: asked again whole, once its retry comes due.
              for (const { scope } of entry.generations)
                yield* signal(scope, { kind: "fault", fault: WORK_READ_INCOMPLETE, jitter: 0 });
              wakeAttempt?.();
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
          const { commitCursor, scope } = message;
          const positioned = hasScopePosition(scope);
          const fence = fenced.get(scopeKey);
          const earlier = fence !== undefined;
          const shown = earlier ? rows.flatMap((row) => withoutHqPrices(row) ?? []) : rows;
          if (fence === 0) {
            const held =
              message.type === "scope-reset"
                ? new Map<string, Row>()
                : (fencedPrices.get(scopeKey) ?? new Map<string, Row>());
            for (const { family, id } of removals) held.delete(factKey(family, id));
            for (const row of rows)
              if (shown.includes(row)) held.delete(factKey(row.family, row.id));
              else held.set(factKey(row.family, row.id), row);
            fencedPrices.set(scopeKey, held);
          }
          store.dispatch({
            kind: "delivery",
            via: "hq-stream",
            scopes: entry.generations,
            ...(commitCursor !== undefined && positioned
              ? { hq: { key: hqDeliveryKey(orgId, scope), cursor: commitCursor } }
              : {}),
            reset: message.type === "scope-reset",
            rows: shown,
            removals,
          });
          // A delivery that covers no position leaves no complete state at any: whole next. One
          // answering an ask begun before the person's access moved covers the access as it was.
          if (positioned)
            if (commitCursor === undefined) forgetPosition(scopeKey);
            else if (fence !== undefined && fence !== 0) forgetPosition(scopeKey);
            else if (fence === 0) {
              positions.delete(scopeKey);
              fencedPosition.set(scopeKey, { cursor: commitCursor, scope });
            } else {
              positions.set(scopeKey, commitCursor);
              positionScopes.set(scopeKey, scope);
            }
          if (scope.kind === "navigation")
            askListedApps(
              message.values.map(({ key }) => key),
              yield* Clock.currentTimeMillis,
            );
          if (appId !== null) {
            const after = appChanges(appId);
            if (before !== after)
              followChanges(appId, before, after, yield* Clock.currentTimeMillis);
          }
        });

      /**
       * Asks HQ for registrations again, each on a new registration: a scope the person tried
       * again, or one whose retry came due (an incomplete Work answer's among them). A held scope is
       * asked again by `subscribe` alone, never let go first, naming its position
       * (`zeropsio/mate-hq:spec/protocol.md` "Scope positions").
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
          for (const { wire } of retried) asking(hqScopeKey(wire));
          yield* subscribe(segment, registrations);
        });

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
              // Only a scope without positions: asking it again is the read that answers it.
              changed.set(hqScopeKey(message.scope), message.scope);
              return;
            case "scope-ready": {
              // Rooms are offered once this HQ says it serves them; every shown room joins then.
              if (!roomsServed && open !== null && message.core.rooms === HQ_ROOMS_PROTOCOL) {
                roomsServed = true;
                seatsServed = message.core.roomSeats === HQ_ROOM_SEATS_PROTOCOL;
                stepsServed = seatsServed && message.core.roomSteps === HQ_ROOM_STEPS_PROTOCOL;
                for (const room of rooms.values()) yield* joinRoom(open, room);
              }
              const scopeKey = hqScopeKey(message.scope);
              const entry = subscribed.get(scopeKey);
              answering.delete(scopeKey);
              const priced = fenced.get(scopeKey) === 0 ? fencedPrices.get(scopeKey) : undefined;
              ended(scopeKey, true);
              if (entry === undefined) return;
              if (priced !== undefined && priced.size > 0) {
                const revision = appliedRevision(lifetime);
                store.dispatch({
                  kind: "delivery",
                  via: "hq-stream",
                  scopes: entry.generations,
                  reset: false,
                  rows: [...priced.values()].map((row) => ({ ...row, revision }) as Row),
                  removals: [],
                });
              }
              const core = decodeHqProtocol(message.core);
              if (workServed === undefined) {
                workServed = core.appWork === APP_WORK_PROTOCOL;
                computersServed = core.mateComputers === MATE_COMPUTERS_PROTOCOL;
                otherWaitsServed = core.otherWaits === OTHER_WAITS_PROTOCOL;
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
              if (message.scope.kind === "app-work") {
                wakeAttempt?.();
                // Its incomplete answer faulted as it landed.
                if (incompleteWork.has(scopeKey)) return;
              }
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
                      // A Core declaration is its own: another one replaces it, the same one stays.
                      revision: appliedRevision(
                        protocolIdentity([
                          core.build ?? null,
                          core.protocol ?? null,
                          core.appWork ?? null,
                          core.mateComputers ?? null,
                          core.waits ?? null,
                          core.otherWaits ?? null,
                        ]),
                      ),
                    },
                  ],
                  removals: [],
                });
              }
              if (entry.registered === nav) confirmKept?.();
              store.dispatch({ kind: "hq-ready", scopes: entry.generations });
              for (const { scope } of entry.generations)
                yield* signal(scope, { kind: "baseline-committed" });
              return;
            }
            case "scope-error": {
              const scopeKey = hqScopeKey(message.scope);
              pendingChanges.delete(scopeKey);
              answering.delete(scopeKey);
              ended(scopeKey, false);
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
                message: message.reason ?? `This could not be read (${message.code}).`,
                code: message.code,
              };
              if (message.disposition === "refused") {
                refused.add(scopeKey);
                if (entry.registered === nav) forgetKept();
              }
              const jitter = yield* Random.next;
              for (const { scope } of entry.generations)
                yield* signal(scope, { kind: "fault", fault, jitter });
              if (message.disposition !== "refused") wakeAttempt?.();
              return;
            }
            case "room-steps": {
              // A seat may send steps before this tab is told of it: they are heard all the same.
              const room = rooms.get(roomKey(message.appId, message.design));
              for (const listener of room?.stepListeners ?? [])
                listener(message.steps, message.userId, message.mate);
              return;
            }
            case "room":
            case "room-moves":
            case "room-error": {
              const room = rooms.get(roomKey(message.appId, message.design));
              if (room === undefined) return;
              // A Mate's hands come whole each time; none left, it draws there no more.
              const tellMates = (mates: ReadonlyArray<HqRoomMateHands>) => {
                for (const mate of mates)
                  if (mate.hands.length === 0) room.mates.delete(mate.mate);
                  else room.mates.set(mate.mate, mate);
              };
              if (message.type === "room") {
                room.people.clear();
                for (const person of message.people)
                  room.people.set(seatKey(person.userId, person.mate), person);
                room.mates.clear();
                tellMates(message.mates ?? []);
              } else if (message.type === "room-moves") {
                tellMates(message.mates ?? []);
                for (const move of message.moves) {
                  const key = seatKey(move.userId, move.mate);
                  const was = room.people.get(key);
                  const here: Record<string, unknown> = { ...was?.here };
                  for (const [member, value] of Object.entries(move.here)) {
                    if (value === null) delete here[member];
                    else here[member] = value;
                  }
                  room.people.set(key, { ...move, here });
                }
                for (const gone of message.gone)
                  room.people.delete(
                    typeof gone === "string" ? gone : seatKey(gone.userId, gone.mate),
                  );
              } else {
                // A `here` past its bound changed nothing and the person stays (`invalid`); any
                // other error: not admitted, nobody shown there, and a new socket asks again.
                if (message.code === "invalid") return;
                room.joined = false;
                room.people.clear();
                room.mates.clear();
              }
              tellRoom(room);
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
                  services: message.services ?? {},
                });
              if (message.type === "compare")
                return yield* Deferred.succeed(waiting, message.result);
              return yield* Deferred.fail(waiting, {
                outcome: message.disposition === "refused" ? "definitive-refusal" : "transient",
                message: message.reason ?? `This could not be answered (${message.code}).`,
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
          if (registered.wire.kind === "mate-computers") return computersServed ? [registered] : [];
          if (registered.wire.kind === "other-waits") return otherWaitsServed ? [registered] : [];
          if (registered.wire.kind !== "app-work") return [registered];
          return workServed ? [registered] : [];
        });
        const wanted = [nav, ...held];
        const keys = new Set(wanted.map(({ wire }) => hqScopeKey(wire)));
        for (const [scopeKey, entry] of subscribed) {
          if (keys.has(scopeKey)) continue;
          subscribed.delete(scopeKey);
          pendingChanges.delete(scopeKey);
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
        // Registered in one publication, however many: the ask leaves that much sooner. Gathered
        // here, never in `again`: one asked again inside a turn of HQ's answers belongs to that
        // turn's publication, which a gathering of its own would end.
        const settle = store.gather();
        yield* again(fresh).pipe(Effect.ensuring(Effect.sync(settle)));
        for (const { families, wire } of wanted)
          if (rereads.delete(families[0]!.scope)) changed.set(hqScopeKey(wire), wire);
        rereads.clear();
        const asking = new Set(fresh.map(({ wire }) => hqScopeKey(wire)));
        // A scope asked on a new registration is read by that ask.
        for (const scopeKey of asking) changed.delete(scopeKey);
        if (open !== null) yield* askChanged(open);
        return wakeAt;
      });

      const wakes = yield* Queue.sliding<void>(1);
      const wake = () => Queue.offerUnsafe(wakes, undefined);
      const stopListening = demands.onChange(wake);
      wakeAttempt = wake;
      const readChange = <A>(read: () => Effect.Effect<A, StreamFault>) =>
        Effect.suspend(() => Effect.andThen(Deferred.await(changeReadiness), read));
      /**
       * A change's record is sent for once its application's change list is held (HQ sends it
       * with every application detail), or once that detail is refused: a read is never older
       * than the list `followChanges` compares the change against.
       */
      const changesListed = (appId: string) =>
        Effect.callback<void>((resume) => {
          const listed = () =>
            appChanges(appId) !== undefined ||
            streamOf(store.state(), hqAppDetailScope(orgId, appId)).phase === "refused";
          if (listed()) return resume(Effect.void);
          const stop = store.subscribe(() => {
            if (!listed()) return;
            stop();
            resume(Effect.void);
          });
          return Effect.sync(stop);
        });
      const pictures = yield* makeHqPictureReads({
        refresh,
        releaseReview: (request, scope) => {
          const prepared = preparedReviews.get(scope);
          const ahead = prepared?.pending === true;
          if (prepared) prepared.pending = false;
          const read =
            wire.releaseReview?.(request, ahead) ??
            Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: "Production operations can't be reviewed yet.",
            });
          if (!prepared || !ahead) return read;
          return Effect.onInterrupt(read, () =>
            Effect.sync(() => {
              if (preparedReviews.get(scope) === prepared) prepared.pending = true;
            }),
          );
        },
        metadata: (request) =>
          readChange(() =>
            Effect.andThen(
              changesListed(request.link.appId),
              wire.metadata?.(request) ??
                Effect.fail<StreamFault>({
                  outcome: "definitive-refusal",
                  message: "This change's details can't be read yet.",
                }),
            ),
          ),
        liveWorkPage: (path) =>
          readChange(
            () =>
              wire.liveWorkPage?.(path) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "Live work can't be read yet.",
              }),
          ),
        commits: (request) =>
          readChange(
            () =>
              wire.commits?.(request) ??
              Effect.fail({
                outcome: "definitive-refusal",
                message: "Change history can't be read yet.",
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
                message: "Pictures can't be read yet.",
              }),
          ),
      });
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          stopListening();
          if (wakeAttempt === wake) wakeAttempt = null;
        }),
      );

      /** One segment: open, subscribe every scope from its position, read until it ends. */
      const segment = (first: boolean) =>
        Effect.scoped(
          Effect.gen(function* () {
            supportsChanges = undefined;
            workServed = undefined;
            computersServed = false;
            incompleteWork.clear();
            pendingChanges.clear();
            changeReadiness = Deferred.makeUnsafe<void, StreamFault>();
            const ready = changeReadiness;
            yield* Effect.addFinalizer(() =>
              Deferred.fail(ready, { outcome: "transient", message: "The connection closed." }),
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
            forgetRooms();
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                open = null;
                forgetRooms();
                // An ask's answer comes on the socket that carried it: once it ends, as planned
                // or not, none will, and the asker reads its fault and may ask on the next.
                const closed = Effect.fail<StreamFault>({
                  outcome: "transient",
                  message: "The connection closed.",
                });
                for (const waiting of pendingOffers.values()) Deferred.doneUnsafe(waiting, closed);
                pendingOffers.clear();
              }),
            );
            if (first) yield* signal(key, ON_THE_SOCKET);
            asked.clear();
            // This segment's subscriptions read every scope anew.
            answering.clear();
            changed.clear();
            rereads.clear();
            // The last socket's asks end with it: a fenced scope waits for this one's ask.
            unended.clear();
            for (const scopeKey of fenced.keys()) fenced.set(scopeKey, "unasked");
            fencedPosition.clear();
            fencedPrices.clear();
            // What a socket asked for as it opened is this attempt's, as if subscribed here, before
            // anything HQ answered it is read.
            const askedAhead = new Set<string>();
            const askedAsItOpened = (registered: Registered) =>
              Effect.gen(function* () {
                const scopeKey = hqScopeKey(registered.wire);
                askedAhead.add(scopeKey);
                yield* register(registered);
                asked.add(scopeKey);
                if (fenced.has(scopeKey)) fenced.set(scopeKey, 0);
                asking(scopeKey);
              });
            if (opened.navigationAsked === true) yield* askedAsItOpened(nav);
            if (opened.detailAsked !== undefined) {
              const scope = hqAppDetailScope(orgId, opened.detailAsked);
              const release = demands.hold(scope);
              yield* Effect.addFinalizer(() => Effect.sync(release));
              yield* Effect.forkScoped(
                Effect.andThen(Effect.sleep(DETAIL_ASKED_HOLD_MS), Effect.sync(release)),
              );
              yield* askedAsItOpened(detailOf(scope)!);
            }
            const reading = yield* Effect.forkScoped(
              Stream.runForEachArray(opened.messages, onMessages),
            );
            // A new segment resumes every scope still observed from its position, in one ask.
            const resumed = [...subscribed.values()]
              .map(({ registered }) => registered)
              .filter((registered) => {
                const { phase } = streamOf(store.state(), registered.families[0]!.scope);
                return (
                  registered.wire.kind !== "discussion" &&
                  registered.wire.kind !== "app-work" &&
                  registered.wire.kind !== "mate-computers" &&
                  registered.wire.kind !== "other-waits" &&
                  !askedAhead.has(hqScopeKey(registered.wire)) &&
                  phase !== "refused" &&
                  phase !== "recovering"
                );
              });
            if (resumed.length > 0) {
              for (const registered of resumed) yield* register(registered);
              yield* subscribe(opened, resumed);
            }
            yield* tellOpens(opened);
            // Each joined room says now and then that its tab is still there, and what is unsent.
            yield* Effect.forkScoped(
              Effect.forever(
                Effect.gen(function* () {
                  yield* Effect.sleep(ROOM_STILL_HERE_MS);
                  for (const room of rooms.values()) {
                    if (!room.joined || open !== opened) continue;
                    room.unsent ??= {};
                    yield* tellHere(opened, room);
                  }
                }),
              ),
            );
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
        // HQ ended the segment as planned: the next resumes from the positions applied.
        Effect.andThen(Effect.forever(segment(false))),
        Effect.tapError((fault) =>
          Effect.sync(() => {
            if (accessEnded(fault) !== null) deny([...scopes, ...demands.scopes().flatMap(fedBy)]);
            else if (fault.outcome !== "transient" && fault.outcome !== "recoverable-session")
              forgetKept();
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
          message: "The connection is not open.",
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
    retryDetail: (demand) => {
      const scope = detailScopeOf(orgId, demand);
      void Effect.runFork(
        Effect.map(Clock.currentTimeMillis, (now) => refreshDetail(scope, now, "manual-retry")),
      );
    },
    readAfresh: (demand, { within, signal }) =>
      new Promise<ReadAfresh>((resolve) => {
        const scope = detailScopeOf(orgId, demand);
        const registered = detailOf(scope);
        const sampled = scopeSpec(scope).sampled !== undefined;
        if (stopped || signal?.aborted === true || (registered === null && !sampled))
          return resolve("unanswered");
        const release = demands.hold(scope);
        let asked: number | undefined;
        let answered = false;
        let stopHearing = () => {};
        const given = () => answer("unanswered");
        // Bounded: a scope this link never registers (Work before HQ serves it) is never read.
        const wait =
          linkClock === undefined ? Effect.sleep(within) : linkClock.sleep(Duration.millis(within));
        const bound = Effect.runFork(Effect.andThen(wait, Effect.sync(given)));
        const answer = (read: ReadAfresh) => {
          if (answered) return;
          answered = true;
          Effect.runFork(Fiber.interrupt(bound));
          signal?.removeEventListener("abort", given);
          stopHearing();
          release();
          resolve(read);
        };
        signal?.addEventListener("abort", given);
        const hear = () => {
          if (stopped) return answer("unanswered");
          if (asked === undefined) {
            // The ask waits for HQ's link: one not open yet, or lost, is no answer.
            if (streamOf(store.state(), key).phase !== "live") return;
            asked = streamOf(store.state(), scope).generation;
            // From no position: HQ answers with the scope whole, whatever this link holds of it.
            // A sampled read (a release review) holds none: it is read anew.
            if (registered !== null) positions.delete(hqScopeKey(registered.wire));
            refreshDetail(scope, Effect.runSync(Clock.currentTimeMillis), "manual-retry");
          }
          const stream = streamOf(store.state(), scope);
          // Only a read begun after the ask answers it; a refusal no retry lifts asks nothing.
          if (stream.generation <= asked) {
            if (stream.phase === "refused") answer("unanswered");
            return;
          }
          if (stream.phase === "live") return answer("answered");
          if (stream.phase === "refused") return answer("refused");
          // The read failed on its way; one waiting on HQ's link waits on.
          if (stream.phase === "recovering") answer("unanswered");
        };
        stopHearing = store.subscribe(hear);
        hear();
      }),
    accessChanged: (projects, membershipChanged = projects.length === 0) => {
      if (membershipChanged) store.dispatch({ kind: "forget-hq-prices", orgId });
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
      // A scope names a project, an application, or the whole organization.
      const ofMoved = (scope: HqScope) =>
        (membershipChanged && scope.kind === "app-detail") ||
        ("projectId" in scope
          ? moved.has(scope.projectId)
          : "appId" in scope
            ? apps.has(scope.appId)
            : true);
      // HQ reads the person afresh for a scope asked again, so a move is told by a `subscribe`:
      // HQ pushes only what moves after a position, and a `retry` only reconsiders a refusal. It names position 0, so HQ answers with the scope
      // whole: what moved since a later position cannot restore what a denial purged. So is each
      // position held of a moved scope dropped, the socket open or not, the detail held or let go
      // (kept on release): the next ask of it, on this socket or the next, is whole.
      for (const [positionKey, scope] of [
        ...positionScopes,
        ...[nav, ...held].map(({ wire }) => [hqScopeKey(wire), wire] as const),
      ]) {
        if (!ofMoved(scope)) continue;
        positions.delete(positionKey);
        positionScopes.delete(positionKey);
        fenced.set(positionKey, "unasked");
        fencedPosition.delete(positionKey);
        fencedPrices.delete(positionKey);
      }
      for (const registered of [nav, ...held]) {
        if (!ofMoved(registered.wire)) continue;
        // Without an open segment the next one asks every scope anew.
        if (open !== null) refresh.add(registered.families[0]!.scope);
        for (const { scope: fed } of registered.families)
          if (streamOf(store.state(), fed).phase === "refused")
            store.dispatch({ kind: "stream", key: fed, now, event: { kind: "input-changed" } });
      }
      wakeAttempt?.();
    },
    demandDetail: (demand) => {
      if (stopped) return () => {};
      const scope = detailScopeOf(orgId, demand);
      const { review, ownerId } = demand;
      if (demand.family === "hqReleaseReview" && review !== undefined) {
        const now = linkClock?.currentTimeMillisUnsafe() ?? Effect.runSync(Clock.currentTimeMillis);
        const held = readsOfState(store.state()).fact(
          "hqReleaseReview",
          releaseReviewId(orgId, ownerId),
        );
        if (review !== "open") {
          const request = releaseReviewRequest(ownerId);
          if (request?.request.candidateKey !== review.candidateKey) return () => {};
          const release = demands.hold(scope);
          if (preparedReviews.get(scope)?.readAt !== review.readAt) {
            const heldAt = held.kind === "known" ? Date.parse(held.value.plan.readAt ?? "") : NaN;
            const pending = !(heldAt >= Date.parse(review.readAt));
            preparedReviews.set(scope, { readAt: review.readAt, pending });
            if (pending) refreshDetail(scope, now, "input-changed");
          }
          return release;
        }
        const release = demands.hold(scope);
        if (held.kind === "known" && streamOf(store.state(), scope).phase !== "baselining") {
          const { readAt } = held.value.plan;
          if (readAt === undefined || now - Date.parse(readAt) >= 30_000)
            refreshDetail(scope, now, "manual-retry");
        }
        return release;
      }
      const release = demands.hold(scope);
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
      Effect.suspend(() =>
        open === null
          ? Effect.void
          : open
              .send({ type: "seen" as const, projectId, resultIds })
              .pipe(Effect.catch(() => Effect.void)),
      ),
    opened: (timed) =>
      Effect.suspend(() => {
        untoldOpens.push(timed);
        if (untoldOpens.length > OPENS_UNTOLD_MAX) untoldOpens.shift();
        return open === null ? Effect.void : tellOpens(open).pipe(Effect.catch(() => Effect.void));
      }),
    askAgain: (demand) => {
      rereads.add(detailScopeOf(orgId, demand));
      wakeAttempt?.();
    },
    room: (ask) => {
      const key = roomKey(ask.appId, ask.design);
      const known = rooms.get(key);
      const room: ShownRoom = known ?? {
        ask,
        shown: 0,
        said: {},
        unsent: null,
        joined: false,
        people: new Map(),
        mates: new Map(),
        listeners: new Set(),
        stepListeners: new Set(),
      };
      room.shown += 1;
      if (known === undefined) rooms.set(key, room);
      let left = false;
      return {
        join: Effect.suspend(() =>
          known === undefined && open !== null && !room.joined
            ? joinRoom(open, room).pipe(Effect.catch(() => Effect.void))
            : Effect.void,
        ),
        say: (here) =>
          Effect.suspend(() => {
            if (left) return Effect.void;
            const said: Record<string, unknown> = { ...room.said };
            for (const [member, value] of Object.entries(here)) {
              if (value === null) delete said[member];
              else said[member] = value;
            }
            room.said = said;
            room.unsent = { ...room.unsent, ...here };
            return open === null
              ? Effect.void
              : tellHere(open, room).pipe(Effect.catch(() => Effect.void));
          }),
        hear: (listener) => {
          room.listeners.add(listener);
          listener([...room.people.values()], [...room.mates.values()]);
          return () => {
            room.listeners.delete(listener);
          };
        },
        saySteps: (steps) =>
          Effect.suspend(() =>
            left ||
            steps.length === 0 ||
            room.ask.mate === undefined ||
            !stepsServed ||
            open === null ||
            !room.joined
              ? Effect.void
              : open
                  .send({
                    type: "room-steps" as const,
                    appId: room.ask.appId,
                    design: room.ask.design,
                    steps,
                  })
                  .pipe(Effect.catch(() => Effect.void)),
          ),
        hearSteps: (listener) => {
          room.stepListeners.add(listener);
          return () => {
            room.stepListeners.delete(listener);
          };
        },
        leave: () =>
          Effect.suspend(() => {
            if (left) return Effect.void;
            left = true;
            room.shown -= 1;
            if (room.shown > 0) return Effect.void;
            rooms.delete(key);
            const segment = open;
            if (segment === null || !room.joined) return Effect.void;
            return segment
              .send({ type: "room-leave" as const, appId: ask.appId, design: ask.design })
              .pipe(Effect.catch(() => Effect.void));
          }),
      };
    },
    rewire: (next) => {
      wire = next;
    },
    stop: () => {
      if (stopped) return null;
      const keeping = keepNavigation();
      stopped = true;
      confirmKept?.();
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
      return keeping;
    },
  };
}
