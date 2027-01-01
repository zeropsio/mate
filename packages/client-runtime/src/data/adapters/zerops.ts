/**
 * Zerops, a fixed source: one receiver per account, organization and renderer
 * carries the organization's navigation registrations (`demand.ts`). An attempt opens the
 * receiver, starts reading frames before it registers anything, then registers each scope alone:
 * updates first, then the membership answer commits as that scope's baseline. Frames that arrive
 * while a baseline is read are staged by the reducer and replayed after it. The link is live once
 * its receiver is open: a search that fails leaves its own scope to ask again, on the one retry
 * policy, and holds back no other scope and no read by id. A family with a `firstRead` is read as
 * the attempt starts, before the receiver opens. After an outage of the socket
 * nothing is replayed by Zerops: the next attempt registers again and its answers are the truth;
 * what went missing meanwhile is not invented.
 *
 * The credential is proven by answers, never by the socket: a socket outlives a revoked token and
 * its pongs go on. A read the attempt makes that answers 401 ends the
 * attempt, and the supervisor repairs the session; the same scope answering 401 again after that
 * repair is refused alone. A project taken from the viewer ends it too,
 * for the other scopes never say what it took away: the next attempt registers every scope again
 * and its answers are the truth.
 *
 * The adapter only translates and classifies; an attempt ends by failing, and the supervisor
 * decides what follows.
 *
 * @module data/adapters/zerops
 */
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import type { ZeropsUser } from "../../zerops/api/account.ts";
import {
  detailScopeOf,
  makeDetailDemands,
  ORGANIZATION_SEARCH_LIMIT,
  zeropsNavigation,
  type DetailDemand,
  type Registration,
} from "../demand.ts";
import {
  clientUserFamily,
  viewerMembershipChanged,
  viewerMembershipMissed,
} from "../families/clientUser.ts";
import {
  aheadTakerOf,
  familySpec,
  listsAllOf,
  scopeListing,
  scopeSpec,
} from "../families/index.ts";
import { organizationUserFamily } from "../families/organizationUser.ts";
import { projectsScope } from "../families/project.ts";
import { projectListingCovers } from "../projections/services.ts";
import {
  factKey,
  linkKeys,
  type Family,
  type LinkKey,
  type Membership,
  type ScopeKey,
} from "../model.ts";
import {
  factOf,
  isFinalDeletion,
  streamOf,
  type AccountInput,
  type Row,
  type RuntimeDirective,
} from "../reducer.ts";
import { readsOfState, type AccountStore, type ProjectionReads } from "../store.ts";
import { scopeOf, type FirstReadViewer, type ScopeOwner } from "../families/spec.ts";
import { retryDelayMs, type StreamEvent, type StreamFault } from "../streamMachine.ts";
import type { LinkOptions } from "../supervisor.ts";

/**
 * How many query registrations one receiver may have let go: the platform cannot unsubscribe
 * them, so their frames go on arriving. Past it, the receiver is opened afresh.
 */
const RELEASED_QUERIES_PER_RECEIVER = 256;

/** A demanded query's registration on the receiver; `held` its frames until its answer lands. */
interface QuerySubscription {
  readonly scope: ScopeKey;
  readonly generation: number;
  held: Array<unknown> | null;
}

/** One open receiver: its frames, and requests made on its behalf. */
interface ZeropsLink {
  readonly receiverId: string;
  /** Every JSON-decoded frame from open on; fails with the classified fault when the socket breaks. */
  readonly frames: Stream.Stream<unknown, StreamFault>;
  readonly post: (
    path: string,
    body: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<unknown, StreamFault>;
  readonly get: (
    path: string,
  ) => Effect.Effect<{ readonly status: number; readonly body: unknown }, StreamFault>;
}

declare const checked: unique symbol;
type MembershipWord = "member" | "elsewhere" | "unknown";
export type MembershipVerification = {
  [W in MembershipWord]: {
    readonly kind: "membership-checked";
    readonly scope: ScopeKey;
    readonly generation: number;
    readonly id: string;
    readonly word: W;
    readonly [checked]: W;
  };
}[MembershipWord];

/** Today's receiver (socket, web-socket login, REST client) behind the adapter, or a fixture. */
export interface ZeropsWire {
  /** Opens a receiver. */
  readonly open: () => Effect.Effect<ZeropsLink, StreamFault, Scope.Scope>;
  /**
   * The read this session verifies itself with (`/user/info`), answered or still under way: its
   * answer, and when (wall ms).
   */
  readonly held?: (
    path: string,
  ) => Effect.Effect<{ readonly body: unknown; readonly atMs: number }, StreamFault> | undefined;
  /**
   * A plain REST `GET` on the session's own client, with no receiver opened — a `POST` with
   * `search`: what a detail read ahead (`DetailListing.ahead`) and a value read whole are sent over,
   * so the socket's login never holds them back. A 403 or 404 is a status, as `ZeropsLink.get`
   * answers it. Absent, those details are read on the link.
   */
  readonly read?: (
    path: string,
    search?: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<{ readonly status: number; readonly body: unknown }, StreamFault>;
}

/** A plain first read ends here, unanswered: its scope, asked again, may then make another. */
const PLAIN_READ_LIMIT_MS = 10_000;
/** How often a plain first read whose connection dropped is asked again, and after how long. */
const PLAIN_READ_RETRIES = 2;
const PLAIN_READ_RETRY_MS = 500;

/**
 * The handshake of the link and of every scope on its receiver: none has a deadline of its own.
 * While the receiver answers its heartbeat, a listing not answered yet is slow, not gone: given up,
 * it would be asked for again, of a platform already slow.
 * The receiver's end, or the request's own failure, ends the wait.
 */
const ON_OPEN_RECEIVER: StreamEvent = {
  kind: "handshake",
  baselineWithinMs: Number.POSITIVE_INFINITY,
};

/**
 * How an HTTP answer classifies, by its status alone; the wire applies it to every failed request.
 * The message is what the person reads: the platform's own words where it gave any, else the
 * API client's words for the status.
 */
export function classifyHttp(
  status: number,
  retryAfterMs?: number,
  message: string = status === 403
    ? "This Zerops account is not allowed to do that."
    : `Zerops API request failed (${status}).`,
): StreamFault {
  if (status === 401) return { outcome: "recoverable-session", message };
  if (status === 403) return { outcome: "authoritative-denial", message };
  if (status === 429 || status >= 500)
    return {
      outcome: "transient",
      message,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  return { outcome: "definitive-refusal", message };
}

/** A member read's 404 can be final for its family. */
const detailNotFound = (final: boolean): StreamFault => ({
  ...classifyHttp(404),
  ...(final ? { final: true as const } : {}),
});

const Frame = Schema.Struct({
  type: Schema.String,
  subscriptionName: Schema.optionalKey(Schema.String),
  data: Schema.optionalKey(Schema.Unknown),
});
const MembershipData = Schema.Struct({
  add: Schema.optionalKey(Schema.Array(Schema.String)),
  update: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  delete: Schema.optionalKey(Schema.Array(Schema.String)),
});
const UpdateData = Schema.Struct({ update: Schema.Array(Schema.Unknown) });
const ListAnswer = Schema.Struct({
  items: Schema.Array(Schema.Unknown),
  totalHits: Schema.optionalKey(Schema.Number),
});
/** A member's identity alone: a row too damaged to read still names its id. */
const Identified = Schema.Struct({ id: Schema.String });

const decodeFrame = Schema.decodeUnknownOption(Frame);
const decodeMembership = Schema.decodeUnknownOption(MembershipData);
const decodeUpdates = Schema.decodeUnknownOption(UpdateData);
const decodeList = Schema.decodeUnknownOption(ListAnswer);
const decodeIdentified = Schema.decodeUnknownOption(Identified);

/**
 * When a sampled value read at `readAt` stops being fresh: its family's age, where it names one;
 * the sampled cadence otherwise.
 */
function freshUntil(
  sampled: { readonly freshMs: number | null },
  readAt: number,
): number | undefined {
  return sampled.freshMs !== null && sampled.freshMs > 0 ? readAt + sampled.freshMs : undefined;
}

/** How many plain reads of one set go at once. */
const SET_READS_AT_ONCE = 8;

/**
 * The plain read of a listing that also names a registration: such a listing stands from it, never
 * from Zerops' search. A set is read as its owners' own listings are.
 */
function plainPathOf(scope: ScopeKey) {
  const { detail } = scopeListing(scope);
  if (detail?.zerops.subscription === undefined) return undefined;
  return detail.setOf === undefined
    ? detail.zerops.path
    : scopeListing(`zerops::${detail.setOf}:`).detail?.zerops.path;
}

/** How soon a followed member is read again, at least and at most (`DetailListing.follow`). */
const FOLLOW_MIN_MS = 1_000;
const FOLLOW_MAX_MS = 10_000;
/** How long a listing's first read waits for its registrations: Zerops' search may be seconds late. */
const FOLLOW_BEFORE_READ_MS = 500;
/** How long what a read ahead answered still is the first read of the listing taking it over. */
const AHEAD_ANSWERS_MS = 5_000;

/** What a set's reads listed, and the owners whose own read did not list theirs whole. */
interface SetAnswer {
  readonly items: ReadonlyArray<unknown>;
  readonly unanswered: ReadonlySet<string>;
}

/** Each row its family decodes; a damaged row is refused alone, its neighbours admitted. */
function rowsOf(family: Family, raw: ReadonlyArray<unknown>): ReadonlyArray<Row> {
  const spec = familySpec(family);
  const decode = spec.zerops?.decode ?? spec.zeropsQuery?.decode ?? spec.zeropsReads?.decode;
  if (decode === undefined) return [];
  return raw.flatMap((input): Row[] => {
    const row = decode(input);
    return row === null
      ? []
      : [
          {
            family,
            id: row.id,
            value: row.value,
            revision: { kind: "zerops", version: row.version },
          } as Row,
        ];
  });
}

const corrupt = (message: string): StreamFault => ({ outcome: "transient", message });

/** The viewer's access changed: the scopes never say all it took or gave, so all are asked again. */
const ACCESS_CHANGED: StreamFault = {
  outcome: "transient",
  message: "The viewer's access changed: every scope is registered again.",
};

/** Each item's id: a row too damaged to read still names its member. */
const membersOf = (items: ReadonlyArray<unknown>): ReadonlyArray<string> =>
  items.flatMap((item) =>
    Option.match(decodeIdentified(item), { onNone: () => [], onSome: ({ id }) => [id] }),
  );

/** Whether a search or its push, not only a `firstRead`, lists the id now. */
const searchLists = (membership: Membership | undefined, id: string): boolean =>
  membership?.members.get(id) === "member" && membership.unsearched?.has(id) !== true;

/**
 * Whether an answer lists less than the whole: cut at its page limit, or holding a row its family
 * could not read. Its absences then say nothing, and it never completes its scope.
 */
const partialAnswer = (
  items: ReadonlyArray<unknown>,
  rows: ReadonlyArray<Row>,
  totalHits: number | undefined,
): boolean => rows.length < items.length || (totalHits !== undefined && totalHits > items.length);

/** Whether a listing's answer is as full as its page can be. */
const cutAtLimit = (items: ReadonlyArray<unknown>, limit: number | undefined): boolean =>
  limit !== undefined && items.length >= limit;

export function zeropsNavigationLink(options: {
  readonly orgId: string;
  readonly wire: ZeropsWire;
  readonly store: AccountStore;
  readonly verifiedUser?: ZeropsUser | undefined;
  /** Whether the tab is hidden as the link starts (`visibility` tells it from then on). */
  readonly hidden?: boolean;
  /** A fresh subscription name. */
  readonly makeId: () => string;
}): Pick<LinkOptions, "key" | "scopes" | "details" | "attempt" | "childMoved"> & {
  /** A screen's hold on a detail; the release lets it go once no screen holds it. */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /**
   * A detail's value changed (our own write, a push that says so), or a caller needs the owner's
   * facts as they are now: read it again now while it is demanded, and on its next demand
   * whatever its age.
   */
  readonly revalidate: (demand: DetailDemand) => void;
  /**
   * The read a `revalidate` still owes this detail: resolves once a read begun after it was asked
   * has ended, or the detail was let go; `null` when none is owed.
   */
  readonly owedRead: (demand: DetailDemand) => Promise<void> | null;
  /** The person's "try again" on one detail: a failed or refused read is read again. */
  readonly retryDetail: (demand: DetailDemand) => void;
  /** Renew a held own row without reviving a refusal. */
  readonly renew: (demand: DetailDemand) => void;
  /** Refresh the project and service memberships on the open receiver. */
  readonly reread: () => void;
  /** The tab was hidden or shown: hidden, it follows no process (`DetailListing.follow`). */
  readonly visibility: (hidden: boolean) => void;
} {
  const { orgId, store } = options;
  // Catalogue verification, route previews and detail holds all read the same member's fact.
  const getMember = (get: ZeropsLink["get"], scope: ScopeKey, id: string, path: string) =>
    Effect.gen(function* () {
      const { spec } = scopeListing(scope);
      const { family } = spec;
      if (isFinalDeletion(family, factOf(store.state(), family, id)))
        return { status: 404, body: null };
      const answer = yield* get(path);
      if (answer.status === 404)
        store.dispatch({
          kind: "proven-deletion",
          family,
          id,
          scope,
          evidence: `GET ${path} answered 404`,
        });
      return answer;
    });
  /** What a read ahead answered for the listing that takes it over (`aheadTakerOf`), and when. */
  const answeredAhead = new Map<ScopeKey, { readonly body: unknown; readonly atMs: number }>();
  /** Each detail read ahead over plain REST, by scope, while its read is under way. */
  const readingAhead = new Map<
    ScopeKey,
    { readonly token: object; fiber: Fiber.Fiber<void> | null }
  >();
  const demands = makeDetailDemands({
    demanded: (scope, demanded) => {
      Effect.runSync(
        Effect.map(Clock.currentTimeMillis, (now) =>
          store.dispatch(
            demanded
              ? { kind: "stream", key: scope, now, event: { kind: "demand", demanded } }
              : { kind: "release", scopes: [scope], now },
          ),
        ),
      );
      if (demanded) {
        const token = {};
        const read = readAhead(scope, token);
        if (read === null) return;
        const reading: { readonly token: object; fiber: Fiber.Fiber<void> | null } = {
          token,
          fiber: null,
        };
        readingAhead.set(scope, reading);
        const fiber = Effect.runFork(read);
        // A read that answered at once has already let its handle go.
        if (readingAhead.get(scope) === reading) reading.fiber = fiber;
      } else {
        const reading = readingAhead.get(scope);
        readingAhead.delete(scope);
        if (reading?.fiber != null) Effect.runFork(Fiber.interrupt(reading.fiber));
      }
    },
  });
  /**
   * A detail read ahead (`DetailListing.ahead`), once per hold, over the wire's plain REST read:
   * no receiver, no registration and no attempt waits before it, and none fences it. Its rows
   * carry no revision: whatever the family's own scope reads replaces them, and that scope's whole
   * read forgets the rest (`reducer.ts`). An answer that lands once that scope is read whole says
   * nothing it does not. The owner's 404 proves its row gone and its 403 withholds it, purging
   * what the read ahead wrote; any other failure leaves the scope unread, for the listing to say.
   */
  const readAhead = (scope: ScopeKey, token: object): Effect.Effect<void> | null => {
    const read = options.wire.read;
    const { spec, detail } = scopeListing(scope);
    const forgetReading = Effect.sync(() => {
      // Only this read's own handle: a later hold's read is never let go by this one's end.
      if (readingAhead.get(scope)?.token === token) readingAhead.delete(scope);
    });
    // A value read whole needs no receiver: while one still opens, its first read is under way, and
    // the receiver's own first read takes the answer (`takenAhead`), asking nothing again.
    const sampled = detail === null ? spec.sampled : undefined;
    if (sampled !== undefined) {
      if (
        read === undefined ||
        wakeAttempt !== null ||
        scope === membershipScope ||
        sampledAt.has(scope)
      )
        return null;
      const owner = { orgId, ownerId: ownerOf(scope) };
      const answer = read(sampled.path(owner), sampled.search?.(owner));
      return Effect.timeout(answer, PLAIN_READ_LIMIT_MS).pipe(
        Effect.flatMap((answer) =>
          Effect.map(Clock.currentTimeMillis, (atMs) => {
            if (answer.status === 200) answeredAhead.set(scope, { body: answer.body, atMs });
          }),
        ),
        Effect.ignore,
        Effect.ensuring(forgetReading),
      );
    }
    const get = detail?.zerops.path;
    const items = detail?.zerops.items;
    if (read === undefined || detail?.ahead !== true || get === undefined || items === undefined)
      return null;
    const owner = { orgId, ownerId: scope.split(":").slice(3).join(":") };
    // Read whole, the family's own scope says what this read would only if it was read with the
    // owner in it: a project just made, which the search still trails, is new here.
    const coveredWhole = () => {
      const read = readsOfState(store.state());
      // A project's services: its own listing. Else the read names its owner.
      if (spec.family === "service" && detail.member !== true)
        return projectListingCovers(read, orgId, owner.ownerId);
      const members = read.members(scopeOf(spec, orgId));
      // A project's routings: the listing names every routing, never the project.
      if (spec.family === "publicRouting") return members.coverage === "complete";
      return (
        members.coverage === "complete" &&
        (members.ids.includes(owner.ownerId) || members.unverified.includes(owner.ownerId))
      );
    };
    return Effect.gen(function* () {
      // Answered already, the listing is not asked again about one of its own.
      if (coveredWhole()) return;
      const generation = streamOf(store.state(), scope).generation;
      const path = get(owner);
      const answer = yield* detail.member === true
        ? getMember(read, scope, owner.ownerId, path)
        : read(path);
      // Refused a project's routings, the viewer may still read the project.
      if (spec.family === "publicRouting" && answer.status !== 200) return;
      if (answer.status === 403 || (answer.status === 404 && detail.member !== true)) {
        // A member read names that family's row; a project-scoped listing names its project.
        const family = detail.member === true ? spec.family : "project";
        store.dispatch({ kind: "forget", scopes: [scope] });
        store.dispatch(
          answer.status === 404
            ? {
                kind: "proven-deletion",
                family,
                id: owner.ownerId,
                scope,
                evidence: `GET ${path} answered 404`,
              }
            : { kind: "access", family, id: owner.ownerId, scope, access: "denied" },
        );
        return;
      }
      if (answer.status === 200 && detail.aheadOf !== undefined)
        answeredAhead.set(aheadTakerOf(scope)!, {
          body: answer.body,
          atMs: yield* Clock.currentTimeMillis,
        });
      if (answer.status !== 200 || coveredWhole()) return;
      const listed = items(answer.body, owner);
      if (listed === undefined) return;
      const rows = rowsOf(spec.family, listed).map(
        (row): Row => ({ ...row, revision: { kind: "zerops", version: null } }) as Row,
      );
      store.dispatch({ kind: "baseline-begin", scope, generation });
      store.dispatch({
        kind: "baseline-commit",
        scope,
        generation,
        via: "zerops-read",
        members: membersOf(listed),
        rows,
        partial: partialAnswer(listed, rows, undefined),
      });
    }).pipe(
      Effect.catch(() => Effect.void),
      Effect.ensuring(forgetReading),
    );
  };
  const key: LinkKey = linkKeys.zerops(orgId);
  const registrations = zeropsNavigation(orgId);
  const scopes = [...new Set(registrations.map((registration) => registration.scope))];
  const familyOf = (scope: ScopeKey) => scopeSpec(scope).family;
  /** Looks at the demanded details again in the attempt under way, if one is. */
  let wakeAttempt: (() => void) | null = null;
  /** Refreshes inventory under the registrations of the open attempt, if one is. */
  let rereadAttempt: (() => void) | null = null;
  /**
   * When each sampled detail was last read whole, across attempts: a new demand inside its
   * family's `freshMs` reads nothing. Our own write forgets it, and so does a push that says its
   * value changed or, for one a push reads again, an attempt that ended, whatever ended it
   * (Zerops replays nothing pushed while no socket was registered).
   */
  const sampledAt = new Map<ScopeKey, number>();
  /** Our own write or a push may have moved a sampled value: what was read of it answers no demand. */
  const forgetSample = (scope: ScopeKey) => {
    sampledAt.delete(scope);
    answeredAhead.delete(scope);
    if (scope === membershipScope) verifying = undefined;
  };
  // The membership the session shows arrives before either the receiver or the REST roster. Commit
  // it first, so the first roster already has a viewer. The detail's first read replaces it.
  const membership = organizationUserFamily.sampled;
  const membershipScope = detailScopeOf(orgId, { family: "organizationUser", ownerId: orgId });
  /** The read the session verifies itself with: the membership's first read waits on it. */
  let verifying =
    membership === undefined
      ? undefined
      : options.wire.held?.(membership.path({ orgId, ownerId: orgId }));
  const membershipStream = streamOf(store.state(), membershipScope);
  if (
    membership !== undefined &&
    membershipStream.phase !== "refused" &&
    !store.state().facts.has(factKey("organizationUser", orgId))
  ) {
    const user = membership.decode(options.verifiedUser);
    if (user !== null) {
      store.dispatch({
        kind: "baseline-commit",
        scope: membershipScope,
        generation: membershipStream.generation,
        via: "zerops-read",
        members: [orgId],
        rows: [
          {
            family: "organizationUser",
            id: orgId,
            value: user,
            revision: { kind: "zerops", version: null },
          },
        ],
      });
    }
  }
  /** The sampled scopes a read stands for, or is under way for (`verifying`). */
  const sampledScopes = (): ReadonlyArray<ScopeKey> =>
    verifying === undefined ? [...sampledAt.keys()] : [...sampledAt.keys(), membershipScope];
  /** Those of `scopes` that are sampled details a push reads again, each once, whatever their age. */
  const pushKeptSamples = (scopes: Iterable<ScopeKey>) =>
    [...new Set(scopes)].filter((scope) => {
      const { spec, detail } = scopeListing(scope);
      return detail === null && spec.sampled?.refreshOn !== undefined;
    });
  /** A sampled detail whose value may have moved: read again now if demanded, else on its next demand. */
  const readSampledAgain = (scope: ScopeKey, demanded: ReadonlySet<ScopeKey>) => {
    if (demanded.has(scope)) revalidateScope(scope);
    else forgetSample(scope);
  };
  /**
   * Details asked to be read afresh (`revalidate`) while a read was under way or the detail stood
   * live: each is read once more, and its promise resolves when the first read forked after the
   * ask has ended, or the detail is let go.
   */
  const owedAfresh = new Map<
    ScopeKey,
    { readonly read: Promise<void>; readonly ended: () => void }
  >();
  const oweAfresh = (scope: ScopeKey) => {
    if (owedAfresh.has(scope)) return;
    let ended = () => {};
    const read = new Promise<void>((resolve) => {
      ended = resolve;
    });
    owedAfresh.set(scope, { read, ended });
  };
  const tellScope = (scope: ScopeKey, event: StreamEvent) => {
    Effect.runSync(
      Effect.map(Clock.currentTimeMillis, (now) =>
        store.dispatch({ kind: "stream", key: scope, now, event }),
      ),
    );
    wakeAttempt?.();
  };
  /**
   * A detail's value changed — our own write, or a push that says so — or a caller needs it as
   * the owner has it now: read it again now while it is demanded, and on its next demand whatever
   * its age. A read under way may predate the ask, a realtime detail standing live is not read
   * again by the stream itself, and a failing one waits out its backoff, so each is owed one read
   * begun after the ask.
   */
  const revalidateScope = (scope: ScopeKey) => {
    forgetSample(scope);
    const { phase, mode } = streamOf(store.state(), scope);
    // A detail read ahead over plain REST is read outside every attempt: no read is owed to it.
    const readAhead = scopeListing(scope).detail?.ahead === true && options.wire.read !== undefined;
    if (
      !readAhead &&
      (phase === "connecting" ||
        phase === "baselining" ||
        phase === "recovering" ||
        (phase === "live" && mode === "realtime"))
    )
      oweAfresh(scope);
    tellScope(scope, { kind: "revalidate" });
  };
  let hiddenTab = options.hidden === true;
  /** Since when each member that has not ended is followed (`DetailListing.follow`). */
  const followedSince = new Map<ScopeKey, number>();
  /**
   * When a member just read is read again: `null` once it ended (or is not followed), `overdue`
   * past its bound.
   */
  const followedNext = (scope: ScopeKey, id: string, now: number): number | "overdue" | null => {
    const { spec, detail } = scopeListing(scope);
    const fact = store.state().facts.get(factKey(spec.family, id));
    const ended = spec.ended as ((value: unknown) => boolean) | undefined;
    if (
      detail?.follow === undefined ||
      fact?.content.kind !== "value" ||
      ended?.(fact.content.value) !== false
    ) {
      followedSince.delete(scope);
      return null;
    }
    const since = followedSince.get(scope) ?? now;
    if (now - since >= detail.follow.boundMs) {
      followedSince.delete(scope);
      return "overdue";
    }
    followedSince.set(scope, since);
    return now + Math.min(Math.max((now - since) / 50, FOLLOW_MIN_MS), FOLLOW_MAX_MS);
  };
  /** The entity a detail scope observes: `zerops:org:services:p1` → `p1`. */
  const ownerOf = (scope: ScopeKey) => scope.split(":").slice(3).join(":");

  // A refused filtered pair stays refused across remounts and receiver rotations. Only a
  // changed generation of its navigation scope (manual retry / changed input) permits it again.
  const refusedPairs = new Map<ScopeKey, number>();

  /** The viewer's active membership here, as their own `/user/info` says it; `null` without one. */
  const activeViewer = (): FirstReadViewer | null => {
    const user = readsOfState(store.state()).fact("organizationUser", orgId);
    if (user.kind !== "known") return null;
    const membership = user.value.clientUserList?.find(
      (entry) => (entry.clientId ?? entry.client?.id) === orgId,
    );
    return membership?.status === "ACTIVE" && membership.roleCode !== undefined
      ? { orgId, membershipId: membership.id, roleCode: membership.roleCode }
      : null;
  };

  /**
   * The plain first read of a navigation scope whose family declares one
   * (`ZeropsFamilySource.firstRead`), beside its registration: whichever answers first is drawn.
   * Before the registration's answer it is the scope's first baseline; after it, it only adds what
   * the search, which trails Zerops, does not list yet. It never makes a scope live, and a failure
   * says nothing. `null` if the scope was read before, or if the viewer, who
   * decides which rows are theirs, is not known.
   */
  const readPlainFirst = (scope: ScopeKey): Effect.Effect<void> | null => {
    const read = options.wire.read;
    const { family, zerops } = scopeSpec(scope);
    const first = zerops?.firstRead;
    const viewer = activeViewer();
    const { phase } = streamOf(store.state(), scope);
    if (
      read === undefined ||
      first === undefined ||
      viewer === null ||
      phase === "refused" ||
      (store.state().memberships.get(scope)?.coverage ?? "unknown") !== "unknown"
    )
      return null;
    return read(first.path({ orgId, ownerId: null })).pipe(
      // A read the network dropped is asked again; every answer, a refusal too, stands.
      Effect.retry({
        times: PLAIN_READ_RETRIES,
        while: (fault) => fault.outcome === "transient",
        schedule: Schedule.spaced(PLAIN_READ_RETRY_MS),
      }),
      Effect.map((answer) => {
        const list = answer.status === 200 ? first.items(answer.body, viewer) : undefined;
        const now = streamOf(store.state(), scope);
        if (list === undefined || now.phase === "refused") return;
        const rows = rowsOf(family, list.items);
        store.dispatch({
          kind: "baseline-commit",
          scope,
          generation: now.generation,
          via: "zerops-read",
          members: membersOf(list.items),
          rows,
          partial: !list.whole || partialAnswer(list.items, rows, undefined),
          unsearched: true,
        });
      }),
      Effect.timeout(PLAIN_READ_LIMIT_MS),
      Effect.ignore,
    );
  };

  /**
   * The scopes whose last answer was a 401 the session was repaired for: another is about that
   * scope, not the session (a member without organization read), and repairs nothing.
   */
  const unauthorized = new Set<ScopeKey>();
  const attempt = (): Effect.Effect<never, StreamFault, Scope.Scope> =>
    Effect.gen(function* () {
      const attemptScope = yield* Effect.scope;
      /** Each plain first read this attempt began, by the scope it reads. */
      const firstReads = new Map<ScopeKey, Fiber.Fiber<void>>();
      yield* Effect.forEach(
        scopes,
        (scope) => {
          const read = readPlainFirst(scope);
          return read === null
            ? Effect.void
            : Effect.map(
                Effect.forkIn(read, attemptScope),
                (fiber) => void firstReads.set(scope, fiber),
              );
        },
        { discard: true },
      );
      const link = yield* options.wire.open();
      const signal = (target: LinkKey | ScopeKey, event: StreamEvent) =>
        Effect.map(Clock.currentTimeMillis, (now) =>
          store.dispatch({ kind: "stream", key: target, now, event }),
        );
      // Each scope's generation as this attempt registered it: input of a registration the scope
      // has since replaced carries the old one, and the reducer fences it out.
      const generations = new Map<ScopeKey, number>();
      const generationOf = (scope: ScopeKey) => generations.get(scope) ?? -1;
      /** Settled once a navigation scope's registration first stands, or is refused. */
      const navigationReady = new Map(scopes.map((scope) => [scope, Deferred.makeUnsafe<void>()]));
      /** Wakes a navigation scope's own loop (`observeNavigation`), to look whether it is asked. */
      const asks = new Map(
        yield* Effect.forEach(scopes, (scope) =>
          Effect.map(Queue.sliding<void>(1), (queue) => [scope, queue] as const),
        ),
      );
      const askAgain = (scope: ScopeKey) => {
        const queue = asks.get(scope);
        if (queue !== undefined) Queue.offerUnsafe(queue, undefined);
      };
      /** What ends this attempt from its side work: the credential refused, or access changed. */
      const ended = yield* Deferred.make<never, StreamFault>();
      /**
       * A read for `scope` that failed. A credential that no longer passes ends the attempt, for the
       * session is the link's; the same scope answering so again after that repair is refused
       * alone, as any other refusal is. A transient failure leaves the scope to ask again alone.
       */
      const failed = (scope: ScopeKey, fault: StreamFault): Effect.Effect<void> =>
        Effect.gen(function* () {
          if (fault.outcome === "recoverable-session" && !unauthorized.has(scope)) {
            unauthorized.add(scope);
            return yield* Deferred.fail(ended, fault);
          }
          yield* signal(scope, {
            kind: "fault",
            fault:
              fault.outcome === "recoverable-session"
                ? { outcome: "authoritative-denial", message: fault.message }
                : fault,
            jitter: yield* Random.next,
          });
          askAgain(scope);
        });

      /**
       * The runtime work a reduction asks for, run beside the frames, never blocking them. A read
       * the credential no longer passes ends the attempt; any other failure leaves it to the next
       * baseline. Access found changed ends the attempt once, unless `denial` is `kept`: the
       * attempt's own registration baselines, which every scope was just registered under.
       */
      const carryOut = (
        directives: ReadonlyArray<RuntimeDirective>,
        denial: "ends" | "kept" = "ends",
      ): Effect.Effect<void> =>
        Effect.forEach(directives, (directive) => {
          if (directive.kind === "resolve-rows")
            return resolveRows(directive.key, directive.ids).pipe(
              Effect.catch((fault) => failed(directive.key, fault)),
            );
          if (directive.kind === "verify-absence")
            return Effect.flatMap(
              verifyUntilDenied(directive.key, directive.ids, denial === "ends"),
              (denied) =>
                denied && denial === "ends" ? Deferred.fail(ended, ACCESS_CHANGED) : Effect.void,
            ).pipe(Effect.catch((fault) => failed(directive.key, fault)));
          return Effect.void;
        }).pipe(Effect.forkIn(attemptScope), Effect.asVoid);
      /**
       * Members gone from a scope, asked about one at a time until the first refusal of access:
       * the viewer's access changed, so the rest are withheld without a read, in one publication.
       * When the refusal `ends` the attempt, that publication also marks each demanded membership
       * its pushes keep fresh as read under way: the next registration reads it, and until then
       * no reading of the person's access is taken from the old one. Whether access was refused.
       */
      const verifyUntilDenied = (
        scope: ScopeKey,
        ids: ReadonlyArray<string>,
        ends: boolean,
      ): Effect.Effect<boolean, StreamFault> =>
        Effect.gen(function* () {
          for (const [index, id] of ids.entries()) {
            if (!(yield* verifyAbsence(scope, id))) continue;
            const family = familyOf(scope);
            const settle = store.gather();
            yield* Effect.sync(() => {
              for (const rest of ids.slice(index + 1))
                store.dispatch({ kind: "access", family, id: rest, access: "denied" });
              if (ends)
                for (const sample of pushKeptSamples(demands.scopes()))
                  store.dispatch({
                    kind: "baseline-begin",
                    scope: sample,
                    generation: streamOf(store.state(), sample).generation,
                  });
            }).pipe(Effect.ensuring(Effect.sync(settle)));
            return true;
          }
          return false;
        });

      /**
       * A read by id that fails transiently is tried again alone, on the one retry policy with
       * `Retry-After` as its floor, for as long as the attempt lasts: the link and its
       * registrations stay.
       */
      const readAgain = <A>(
        read: Effect.Effect<A, StreamFault>,
        failures = 0,
      ): Effect.Effect<A, StreamFault> =>
        read.pipe(
          Effect.catch((fault) =>
            fault.outcome !== "transient"
              ? Effect.fail(fault)
              : Effect.flatMap(Random.next, (jitter) =>
                  Effect.andThen(
                    Effect.sleep(retryDelayMs(failures + 1, jitter, fault.retryAfterMs)),
                    readAgain(read, failures + 1),
                  ),
                ),
          ),
        );

      /**
       * Each member whose row is being read, by scope, generation and id, only while that read
       * runs: listed again meanwhile, it is not read twice. Once the read ends, a later listing of
       * a still-unresolved member reads again (the search may trail a brand-new row).
       */
      const resolving = new Set<string>();
      const resolveRows = (
        scope: ScopeKey,
        ids: ReadonlyArray<string>,
      ): Effect.Effect<void, StreamFault> =>
        Effect.suspend(() => {
          const generation = generationOf(scope);
          const keyOf = (id: string) => JSON.stringify([scope, generation, id]);
          const asked = ids.filter((id) => !resolving.has(keyOf(id)));
          if (asked.length === 0) return Effect.void;
          for (const id of asked) resolving.add(keyOf(id));
          return Effect.gen(function* () {
            // A damaged fallback row cannot be resolved through the search already refused to
            // this viewer. Keep it unknown until the next owner-triggered project read.
            const family = familyOf(scope);
            const verifyPath = familySpec(family).zerops?.verifyPath;
            if (plainPathOf(scope) !== undefined) {
              // The search trails a row just made: it is read by its id, else with its listing.
              const owner = { orgId, ownerId: ownerOf(scope) };
              const items =
                verifyPath === undefined
                  ? scopeListing(scope).detail?.zerops.items?.(
                      (yield* readAgain(link.get(plainPathOf(scope)?.(owner) ?? ""))).body,
                      owner,
                    )
                  : (yield* Effect.forEach(
                      asked,
                      (id) => readAgain(getMember(link.get, scope, id, verifyPath(id))),
                      { concurrency: SET_READS_AT_ONCE },
                    )).flatMap(({ status, body }) => (status === 200 ? [body] : []));
              yield* carryOut(
                store.dispatch({
                  kind: "rows",
                  scope,
                  generation: generationOf(scope),
                  method: "read",
                  via: "zerops-read",
                  rows: rowsOf(family, items ?? []).filter(({ id }) => asked.includes(id)),
                }),
              );
              return;
            }
            const entity = familySpec(family).zerops?.entity;
            if (entity === undefined) return;
            const ownerId = scope.split(":").slice(3).join(":");
            const filter = scopeListing(scope).detail?.zerops.subscription?.({
              orgId,
              ownerId,
            }) ?? [{ name: "clientId", operator: "eq", value: orgId }];
            const answer = yield* readAgain(
              link.post(`/${entity}/search`, {
                search: [...filter, { name: "id", operator: "in", value: asked }],
                sort: [],
                limit: asked.length,
              }),
            );
            const items = Option.getOrUndefined(decodeList(answer))?.items ?? [];
            // A list frame names a new row by its id alone, and the update frame of the same row
            // may find it held already: what else the row changes is read again from here.
            yield* acceptRows(scope, generation, rowsOf(family, items), {
              method: "read",
              via: "zerops-read",
            });
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                for (const id of asked) resolving.delete(keyOf(id));
              }),
            ),
          );
        });

      const membershipAfterRead = (scope: ScopeKey, id: string, body: unknown): MembershipWord => {
        const placed = scopeSpec(scope).zerops?.organizationOf?.(body);
        if (placed == null || Option.getOrUndefined(decodeIdentified(body))?.id !== id)
          return "unknown";
        if (placed !== orgId) return "elsewhere";
        // A service listing can cover only one project. Its organization alone proves less.
        return scope === projectsScope(orgId) ? "member" : "unknown";
      };

      /** Whether the owner refused access to a member that left the listing. */
      const verifyAbsence = (scope: ScopeKey, id: string): Effect.Effect<boolean, StreamFault> =>
        Effect.gen(function* () {
          const family = familyOf(scope);
          const source = familySpec(family).zerops;
          const path = source?.verifyPath?.(id);
          if (path === undefined) return false;
          const generation = generationOf(scope);
          const { status, body } = yield* getMember(link.get, scope, id, path);
          if (status === 200) {
            const word = membershipAfterRead(scope, id, body);
            store.dispatch({
              kind: "membership-checked",
              scope,
              generation,
              id,
              word,
            } as MembershipVerification);
          }
          // The viewer's access changed; what else it took, only a fresh baseline says.
          if (status === 403) store.dispatch({ kind: "access", family, id, access: "denied" });
          return status === 403;
        });

      const subscriptions = new Map<
        string,
        Pick<Registration, "scope" | "family" | "role"> & { readonly generation: number }
      >();
      const dirtyDetails = new Set<ScopeKey>();
      /** Each plainly read listing whose registrations were asked for, and those that stand. */
      const following = new Map<ScopeKey, object>();
      const followed = new Set<ScopeKey>();
      const acceptRows = (
        scope: ScopeKey,
        generation: number,
        rows: ReadonlyArray<Row>,
        from: Pick<Extract<AccountInput, { kind: "rows" }>, "method" | "via"> = {
          method: "push",
          via: "zerops-realtime",
        },
      ) => {
        const before = store.state();
        const directives = store.dispatch({ kind: "rows", scope, generation, ...from, rows });
        const changed = rows.filter(
          (row) => factOf(before, row.family, row.id) !== factOf(store.state(), row.family, row.id),
        );
        return Effect.andThen(carryOut(directives), followChanges(changed, readsOfState(before)));
      };
      /**
       * What another family's change reads again: each scope whose `refreshOn` the changed rows
       * name (a pushed row whose fact moved, or a row a membership let go, as it was), against what
       * was held before the change. Its sampled and detail reads start now; navigation memberships
       * are read again in the effect returned. `only`, when given, names the families whose
       * scopes the change may read again.
       */
      const followChanges = (
        changed: ReadonlyArray<Row>,
        previous: ProjectionReads,
        only?: ReadonlySet<Family>,
      ) => {
        if (changed.length === 0) return Effect.void;
        const says = (
          scope: ScopeKey,
          refresh:
            | ((owner: ScopeOwner, row: Row, previous: ProjectionReads) => boolean)
            | undefined,
          ownerId: string | null,
        ) =>
          refresh !== undefined &&
          (only === undefined || only.has(familyOf(scope))) &&
          changed.some((row) => refresh({ orgId, ownerId }, row, previous));
        for (const detailScope of demands.scopes()) {
          const { spec, detail } = scopeListing(detailScope);
          const refreshOn =
            detail === null
              ? spec.zeropsReads?.refreshOn
              : followed.has(detailScope)
                ? undefined
                : detail.zerops.refreshOn;
          if (says(detailScope, refreshOn, ownerOf(detailScope))) {
            dirtyDetails.add(detailScope);
            wakeAttempt?.();
          }
        }
        // A sampled value the push says changed: read again now if demanded, else on its next demand.
        const demanded = new Set(demands.scopes());
        for (const detailScope of new Set([...demanded, ...sampledScopes()])) {
          const { spec, detail } = scopeListing(detailScope);
          if (detail !== null || !says(detailScope, spec.sampled?.refreshOn, ownerOf(detailScope)))
            continue;
          readSampledAgain(detailScope, demanded);
        }
        return Effect.forEach(
          scopes.filter((navigation) =>
            says(navigation, scopeSpec(navigation).zerops?.refreshOn, null),
          ),
          (scope) => rereadMembership(scope).pipe(Effect.forkIn(attemptScope), Effect.asVoid),
          { discard: true },
        );
      };
      /**
       * The person's `/user/info` read before Zerops answered the registration of the
       * organization's memberships (the session's own read among them) may predate a change of
       * their membership whose frame went before that registration and never comes. Once both are
       * held, the listing's word on their membership, where it differs, is read as that frame.
       */
      const membershipsScope = scopeOf(clientUserFamily, orgId);
      let membershipsListed = false;
      const followMissedMembership = () => {
        if (!membershipsListed) return Effect.void;
        const held = readsOfState(store.state());
        const missed = viewerMembershipMissed(orgId, held);
        return missed === null ? Effect.void : followChanges([missed], held);
      };
      /** Concurrent requests share their read, with one further read if asked during it. */
      const rereading = new Map<ScopeKey, { again: boolean; done: Deferred.Deferred<void> }>();
      /**
       * Reads a navigation scope's membership again, its answer the scope's baseline under the
       * registrations it has: the frames arriving meanwhile wait behind it. One at a time; a push
       * asking again meanwhile reads once more after it. A read that cannot finish is the scope's own
       * failure (`failed`).
       */
      const rereadMembership = (scope: ScopeKey): Effect.Effect<void> =>
        Effect.suspend(() => {
          const current = rereading.get(scope);
          if (current !== undefined) {
            current.again = true;
            return Deferred.await(current.done);
          }
          const registration = registrations.find(
            (entry) => entry.scope === scope && entry.role === "membership",
          );
          if (registration === undefined || streamOf(store.state(), scope).phase !== "live")
            return Effect.void;
          const pending = {
            again: false,
            done: Deferred.makeUnsafe<void>(),
          };
          rereading.set(scope, pending);
          const generation = generationOf(scope);
          const read = Effect.gen(function* () {
            do {
              pending.again = false;
              store.dispatch({ kind: "baseline-begin", scope, generation });
              const answer = yield* readAgain(
                link.post(registration.path, {
                  search: registration.search,
                  sort: [],
                  limit: ORGANIZATION_SEARCH_LIMIT,
                }),
              );
              const list = Option.getOrUndefined(decodeList(answer));
              if (list === undefined)
                return yield* Effect.fail(corrupt("A baseline answer is malformed."));
              const rows = rowsOf(registration.family, list.items);
              yield* carryOut(
                store.dispatch({
                  kind: "baseline-commit",
                  scope,
                  generation,
                  via: "zerops-read",
                  members: membersOf(list.items),
                  rows: baselineRows(registration.family, rows),
                  partial: partialAnswer(list.items, rows, list.totalHits),
                }),
              );
            } while (pending.again);
            rereading.delete(scope);
          });
          return Effect.gen(function* () {
            yield* Effect.forkIn(
              Effect.gen(function* () {
                const result = yield* Effect.exit(
                  read.pipe(Effect.catch((fault) => failed(scope, fault))),
                );
                if (rereading.get(scope) === pending) rereading.delete(scope);
                yield* Deferred.done(pending.done, result);
              }),
              attemptScope,
            );
            yield* Deferred.await(pending.done);
          });
        });
      /** Resolve a returned project beside the baseline, so its service read holds no other row. */
      const baselineRows = (family: Family, rows: ReadonlyArray<Row>): ReadonlyArray<Row> =>
        family === "project"
          ? rows.filter((row) => factOf(store.state(), family, row.id)?.content.kind !== "purged")
          : rows;
      /**
       * Each demanded query's registration, by its subscription: the scope and generation it was
       * made for, and its frames held back until its answer is the scope's baseline. A released
       * one is forgotten — the platform cannot unsubscribe, so its frames go on arriving on this
       * receiver and are dropped here.
       */
      const queries = new Map<string, QuerySubscription>();
      const onQueryFrame = (query: QuerySubscription, data: unknown): Effect.Effect<void> => {
        if (query.held !== null) {
          query.held.push(data);
          return Effect.void;
        }
        const { family, zeropsQuery } = scopeListing(query.scope).spec;
        if (zeropsQuery?.frames === "listing") {
          const listing = Option.getOrUndefined(decodeList(data));
          return listing === undefined ? Effect.void : commitQuery(query, listing.items);
        }
        const updates = Option.getOrUndefined(decodeUpdates(data));
        if (updates === undefined) return Effect.void;
        const rows = rowsOf(family, updates.update);
        const accepted = acceptRows(query.scope, query.generation, rows);
        // A bucket the window did not hold yet joins it: the hour that began.
        const joined = store.dispatch({
          kind: "membership",
          scope: query.scope,
          generation: query.generation,
          delta: { add: rows.map((row) => row.id), remove: [] },
        });
        return Effect.andThen(accepted, carryOut(joined));
      };
      /** A query's whole answer, or a frame listing it again, as the scope's baseline. */
      const commitQuery = (
        query: QuerySubscription,
        items: ReadonlyArray<unknown>,
      ): Effect.Effect<void> => {
        const rows = rowsOf(scopeListing(query.scope).spec.family, items);
        store.dispatch({
          kind: "baseline-begin",
          scope: query.scope,
          generation: query.generation,
        });
        return carryOut(
          store.dispatch({
            kind: "baseline-commit",
            scope: query.scope,
            generation: query.generation,
            via: "zerops-realtime",
            members: rows.map((row) => row.id),
            rows,
            // A row it cannot read is refused alone: what it lacks has not left the scope.
            partial: rows.length < items.length,
          }),
        );
      };
      const onFrame = (decoded: unknown): Effect.Effect<void> =>
        Effect.suspend(() => {
          const frame = Option.getOrUndefined(decodeFrame(decoded));
          if (frame === undefined || frame.type !== "search") return Effect.void;
          const query = queries.get(frame.subscriptionName ?? "");
          if (query !== undefined) return onQueryFrame(query, frame.data);
          const registration = subscriptions.get(frame.subscriptionName ?? "");
          if (registration === undefined) return Effect.void;
          const { scope } = registration;
          if (registration.role === "membership") {
            const delta = Option.getOrUndefined(decodeMembership(frame.data));
            if (delta === undefined) return Effect.void;
            const addedProjects =
              scope === projectsScope(orgId) &&
              registration.generation === streamOf(store.state(), scope).generation &&
              new Set(
                (delta.add ?? []).filter(
                  (id) => !searchLists(store.state().memberships.get(scope), id),
                ),
              );
            // Some listStream frames carry rows too; admit them before resolving id-only adds.
            const rows = rowsOf(registration.family, delta.update ?? []);
            const admittedRows = addedProjects
              ? rows.filter(
                  (row) =>
                    !addedProjects.has(row.id) ||
                    factOf(store.state(), "project", row.id) !== undefined,
                )
              : rows;
            store.dispatch({
              kind: "rows",
              scope,
              generation: registration.generation,
              method: "push",
              via: "zerops-realtime",
              rows: admittedRows,
            });
            // A row let go names no value: what it was is what another family's `refreshOn` reads.
            const before = store.state();
            const left = (delta.delete ?? []).flatMap((id): Row[] => {
              const fact = factOf(before, registration.family, id);
              return fact?.content.kind === "value"
                ? [
                    {
                      family: registration.family,
                      id,
                      value: fact.content.value,
                      revision: fact.revision,
                    } as Row,
                  ]
                : [];
            });
            const directives = store.dispatch({
              kind: "membership",
              scope,
              generation: registration.generation,
              delta: { add: delta.add ?? [], remove: delta.delete ?? [] },
            });
            // The person's own membership leaving reads their membership alone: Zerops refuses
            // the projects and the member list to someone no longer in the organization.
            const held = readsOfState(before);
            const ownLeft = left.filter((row) => viewerMembershipChanged(orgId, row, held));
            return carryOut(directives).pipe(
              Effect.andThen(
                followChanges(
                  left.filter((row) => !ownLeft.includes(row)),
                  held,
                ),
              ),
              Effect.andThen(followChanges(ownLeft, held, new Set(["organizationUser"]))),
            );
          }
          const updates = Option.getOrUndefined(decodeUpdates(frame.data));
          if (updates === undefined) return Effect.void;
          return acceptRows(
            scope,
            registration.generation,
            rowsOf(registration.family, updates.update),
          );
        });

      yield* signal(key, ON_OPEN_RECEIVER);
      yield* signal(key, { kind: "baseline-committed" });
      const frames = yield* Effect.forkIn(Stream.runForEach(link.frames, onFrame), attemptScope);

      /**
       * One demanded detail listing, read while the receiver is up: its answer is the scope's
       * baseline. The owner refusing that one read refuses that scope alone; a transient failure,
       * or an answer it cannot read, leaves that scope to retry alone on the one policy; a session
       * that ended ends the attempt.
       */
      /**
       * A demanded detail family Zerops observes as one query: registered on this receiver, its
       * answer the scope's baseline. The owner refusing it refuses that scope alone; a session that
       * ended ends the attempt.
       */
      const observeQuery = (scope: ScopeKey): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          const source = scopeListing(scope).spec.zeropsQuery;
          if (source === undefined) return;
          yield* signal(scope, { kind: "attempt" });
          const generation = streamOf(store.state(), scope).generation;
          generations.set(scope, generation);
          yield* signal(scope, ON_OPEN_RECEIVER);
          yield* forgetQueries(scope);
          const subscriptionName = options.makeId();
          const query: QuerySubscription = { scope, generation, held: [] };
          queries.set(subscriptionName, query);
          const ownerId = scope.split(":").slice(3).join(":");
          const answer = yield* link
            .post(source.path, {
              ...source.body({ orgId, ownerId }),
              receiverId: link.receiverId,
              subscriptionName,
            })
            .pipe(
              Effect.catchIf((fault) => fault.outcome !== "recoverable-session", Effect.succeed),
            );
          const listing =
            typeof answer === "object" && answer !== null && "outcome" in answer
              ? (answer as StreamFault)
              : (Option.getOrUndefined(decodeList(answer)) ??
                corrupt("Zerops answered with something this app cannot read."));
          if ("outcome" in listing) {
            queries.delete(subscriptionName);
            return yield* signal(scope, {
              kind: "fault",
              fault: listing,
              jitter: yield* Random.next,
            });
          }
          yield* commitQuery(query, listing.items);
          yield* signal(scope, { kind: "baseline-committed" });
          // Drained in order: a frame arriving meanwhile waits behind the older ones.
          const held = query.held ?? [];
          while (held.length > 0) yield* onQueryFrame({ ...query, held: null }, held.shift());
          query.held = null;
        });
      /**
       * A demanded detail family read whole by plain reads: their rows are the scope's baseline.
       * What it was refused, refuses that scope alone; a session that ended ends the attempt.
       */
      const observeReads = (scope: ScopeKey): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          const source = scopeListing(scope).spec.zeropsReads;
          if (source === undefined) return;
          yield* signal(scope, { kind: "attempt" });
          const generation = streamOf(store.state(), scope).generation;
          generations.set(scope, generation);
          yield* signal(scope, ON_OPEN_RECEIVER);
          store.dispatch({ kind: "baseline-begin", scope, generation });
          const get = (path: string, missing?: { readonly body: unknown }) =>
            Effect.flatMap(link.get(path), ({ status, body }) =>
              status === 404 && missing !== undefined
                ? Effect.succeed(missing.body)
                : status === 403 || status === 404
                  ? Effect.fail(status === 404 ? detailNotFound(false) : classifyHttp(status))
                  : Effect.succeed(body),
            );
          const answer = yield* source
            .read({ orgId, ownerId: scope.split(":").slice(3).join(":") }, get)
            .pipe(
              Effect.map((items) => items ?? corrupt("A detail baseline answer is malformed.")),
              Effect.catchIf((fault) => fault.outcome !== "recoverable-session", Effect.succeed),
            );
          if ("outcome" in answer)
            return yield* signal(scope, {
              kind: "fault",
              fault: answer,
              jitter: yield* Random.next,
            });
          const rows = rowsOf(scopeListing(scope).spec.family, answer);
          yield* carryOut(
            store.dispatch({
              kind: "baseline-commit",
              scope,
              generation,
              via: "zerops-read",
              members: membersOf(answer),
              rows,
              partial: partialAnswer(answer, rows, undefined),
            }),
          );
          yield* signal(scope, { kind: "baseline-committed" });
        });
      /** The query registrations this receiver let go, still subscribed on the platform. */
      let released = 0;
      /**
       * Forgets a scope's query registrations: their frames are dropped from now on. Past the
       * receiver's bound of them, the attempt ends and the next one opens a fresh receiver.
       */
      const forgetQueries = (scope: ScopeKey): Effect.Effect<void> =>
        Effect.suspend(() => {
          following.delete(scope);
          followed.delete(scope);
          for (const [name, query] of queries)
            if (query.scope === scope) {
              queries.delete(name);
              released += 1;
            }
          for (const [name, registration] of subscriptions)
            if (registration.scope === scope) {
              subscriptions.delete(name);
              released += 1;
            }
          return released > RELEASED_QUERIES_PER_RECEIVER
            ? Effect.asVoid(
                Deferred.fail(ended, {
                  outcome: "transient",
                  message: "The connection to Zerops is opened afresh.",
                }),
              )
            : Effect.void;
        });

      /**
       * Several owners' listing: each owner's own plain read. One refused, gone, unreadable or cut
       * at its limit leaves that owner unanswered, never listed as having nothing.
       */
      const readSet = (scope: ScopeKey, one: string) =>
        Effect.gen(function* () {
          const { spec, detail } = scopeListing(`zerops:${orgId}:${one}:`);
          const listing = detail?.zerops;
          const answers = yield* Effect.forEach(
            ownerOf(scope).split(","),
            (ownerId) =>
              Effect.map(
                link.get(listing?.path?.({ orgId, ownerId }) ?? ""),
                ({ status, body }) => {
                  const items =
                    (status === 200 ? listing?.items?.(body, { orgId, ownerId }) : undefined) ??
                    null;
                  const whole =
                    items !== null &&
                    !cutAtLimit(items, listing?.limit) &&
                    rowsOf(spec.family, items).length === items.length;
                  return { status, ownerId, items: items ?? [], whole };
                },
              ),
            { concurrency: SET_READS_AT_ONCE },
          );
          const body: SetAnswer = {
            items: answers.flatMap(({ items }) => items),
            unanswered: new Set(answers.flatMap(({ ownerId, whole }) => (whole ? [] : [ownerId]))),
          };
          return { status: answers.every(({ status }) => status === 403) ? 403 : 200, body };
        });
      /**
       * Registers a listing's updates and its membership: Zerops' search is seconds late, so its
       * answer is no baseline and only says the frames come from now on. The plain read after that
       * is the listing; one that began before it (`begun`) is read once more. The registrations
       * outlive the later reads, until the listing is let go; refused, it is left to its reads
       * (`refreshOn`).
       */
      const followListing = (
        scope: ScopeKey,
        entity: string,
        search: Registration["search"],
        begun: () => boolean,
      ): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          if (following.has(scope)) return;
          const token = {};
          following.set(scope, token);
          const { family } = scopeListing(scope).spec;
          const own = scopeOf(familySpec(family), orgId);
          const ready = navigationReady.get(own);
          if (ready !== undefined) yield* Deferred.await(ready);
          const navigation = ready === undefined ? projectsScope(orgId) : own;
          const navigationGeneration = streamOf(store.state(), navigation).generation;
          if (refusedPairs.get(scope) === navigationGeneration) return;
          refusedPairs.delete(scope);
          const path = `/${entity}/search`;
          for (const role of ["updates", "membership"] as const) {
            if (following.get(scope) !== token) return;
            const subscriptionName = options.makeId();
            subscriptions.set(subscriptionName, {
              scope,
              family,
              role,
              get generation() {
                return generationOf(scope);
              },
            });
            const held = Effect.suspend(() =>
              following.get(scope) === token
                ? link.post(path, {
                    search,
                    sort: [],
                    receiverId: link.receiverId,
                    subscriptionName,
                    ...(role === "membership"
                      ? { wsOutputType: "listStream", limit: ORGANIZATION_SEARCH_LIMIT }
                      : { wsOutputType: "updateStream" }),
                    // The plain read is the listing: this answer would be thrown away.
                    disableOutput: true,
                  })
                : Effect.succeed(null),
            );
            const refused = yield* readAgain(held).pipe(
              Effect.as(false),
              Effect.catch(() => Effect.succeed(true)),
            );
            if (following.get(scope) !== token) return;
            if (refused) {
              yield* forgetQueries(scope);
              following.set(scope, token);
              refusedPairs.set(scope, navigationGeneration);
              break;
            }
          }
          if (!refusedPairs.has(scope)) followed.add(scope);
          if (!begun()) return;
          dirtyDetails.add(scope);
          wake();
        });

      /** What the same read, sent ahead, just answered or is about to: the listing's first read. */
      const takenAhead = (scope: ScopeKey) =>
        Effect.gen(function* () {
          for (const [ahead, { fiber }] of readingAhead)
            if ((ahead === scope || aheadTakerOf(ahead) === scope) && fiber !== null)
              yield* Fiber.await(fiber);
          const answered = answeredAhead.get(scope);
          answeredAhead.delete(scope);
          return answered !== undefined &&
            (yield* Clock.currentTimeMillis) - answered.atMs < AHEAD_ANSWERS_MS
            ? answered
            : undefined;
        });
      const observeDetail = (scope: ScopeKey, owed: boolean): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          const { spec, detail } = scopeListing(scope);
          const sampled = detail === null ? spec.sampled : undefined;
          if (detail === null && spec.zeropsReads !== undefined) return yield* observeReads(scope);
          if (detail === null && sampled === undefined) return yield* observeQuery(scope);
          yield* signal(scope, { kind: "attempt" });
          const generation = streamOf(store.state(), scope).generation;
          generations.set(scope, generation);
          yield* signal(scope, ON_OPEN_RECEIVER);
          const ownerId = scope.split(":").slice(3).join(":");
          const readAt = sampledAt.get(scope);
          const now = yield* Clock.currentTimeMillis;
          // A sampled value read within its freshness is the answer to a new demand: nothing is
          // read, and its next revalidation comes when that read stops being fresh.
          const held = store.state().facts.get(factKey(spec.family, ownerId));
          if (
            sampled !== undefined &&
            readAt !== undefined &&
            (sampled.freshMs === null || now - readAt < sampled.freshMs) &&
            held !== undefined
          )
            return yield* signal(scope, {
              kind: "baseline-committed",
              freshUntil: held.content.kind === "value" ? freshUntil(sampled, readAt) : undefined,
              readAt,
            });
          store.dispatch({ kind: "baseline-begin", scope, generation: generationOf(scope) });
          const search = detail?.zerops.subscription?.({ orgId, ownerId });
          const plain = plainPathOf(scope) !== undefined;
          if (search !== undefined && !plain && spec.zerops !== undefined) {
            yield* forgetQueries(scope);
            for (const role of ["updates", "membership"] as const) {
              const subscriptionName = options.makeId();
              const path = `/${spec.zerops.entity}/search`;
              subscriptions.set(subscriptionName, {
                scope,
                generation,
                family: spec.family,
                role,
              });
              const answer = yield* link
                .post(path, {
                  search,
                  sort: [],
                  receiverId: link.receiverId,
                  subscriptionName,
                  ...(role === "membership"
                    ? { wsOutputType: "listStream", limit: ORGANIZATION_SEARCH_LIMIT }
                    : { wsOutputType: "updateStream", disableOutput: true }),
                })
                .pipe(Effect.catch(Effect.succeed));
              if (typeof answer === "object" && answer !== null && "outcome" in answer) {
                yield* forgetQueries(scope);
                return yield* signal(scope, {
                  kind: "fault",
                  fault: answer as StreamFault,
                  jitter: yield* Random.next,
                });
              }
              if (role !== "membership") continue;
              const list = Option.getOrUndefined(decodeList(answer));
              if (list === undefined)
                return yield* signal(scope, {
                  kind: "fault",
                  fault: corrupt("A detail baseline answer is malformed."),
                  jitter: yield* Random.next,
                });
              const rows = rowsOf(spec.family, list.items);
              yield* carryOut(
                store.dispatch({
                  kind: "baseline-commit",
                  scope,
                  generation,
                  via: "zerops-realtime",
                  members: membersOf(list.items),
                  rows,
                  partial: partialAnswer(list.items, rows, list.totalHits),
                }),
              );
              return yield* signal(scope, { kind: "baseline-committed" });
            }
          }
          const owner = { orgId, ownerId };
          const path =
            sampled !== undefined ? sampled.path(owner) : (detail?.zerops.path?.(owner) ?? "");
          const sampledSearch = sampled?.search?.(owner);
          // A search is a POST of it: its answer is the rows asked for, never a whole set.
          // A read begun before the memberships' registration can predate a frame that never comes.
          const beforeMemberships = !membershipsListed;
          // The session's own read is the first answer, under way or not; failed, it is read here.
          const session = scope === membershipScope ? verifying : undefined;
          if (session !== undefined) verifying = undefined;
          const verified =
            session === undefined
              ? undefined
              : Option.getOrUndefined(yield* Effect.option(session));
          const answered = verified ?? (owed ? undefined : yield* takenAhead(scope));
          // Nothing read yet: read once the registrations stand, or without them where they are late.
          let begun = answered !== undefined;
          if (search !== undefined && spec.zerops !== undefined) {
            const follow = yield* Effect.forkIn(
              followListing(scope, spec.zerops.entity, search, () => begun).pipe(
                Effect.catch((fault) => failed(scope, fault)),
              ),
              attemptScope,
            );
            if (!begun)
              yield* Fiber.await(follow).pipe(Effect.timeoutOption(FOLLOW_BEFORE_READ_MS));
            begun = true;
          }
          const read =
            answered !== undefined
              ? Effect.succeed({ status: 200, body: answered.body })
              : sampledSearch !== undefined
                ? link.post(path, sampledSearch).pipe(Effect.map((body) => ({ status: 200, body })))
                : detail?.member === true
                  ? getMember(link.get, scope, ownerId, path)
                  : detail?.setOf !== undefined
                    ? readSet(scope, detail.setOf)
                    : link.get(path);
          const answer = yield* read.pipe(
            Effect.map((read) => {
              if (detail?.member === true && read.status === 403)
                store.dispatch({
                  kind: "access",
                  family: spec.family,
                  id: ownerId,
                  scope,
                  access: "denied",
                });
              return read.status === 403
                ? classifyHttp(403)
                : read.status === 404
                  ? detailNotFound(detail?.member === true && spec.zerops?.goneForGood === true)
                  : read;
            }),
            Effect.catchIf((fault) => fault.outcome !== "recoverable-session", Effect.succeed),
          );
          if ("outcome" in answer) {
            if (answer.outcome !== "transient") yield* forgetQueries(scope);
            return yield* signal(scope, {
              kind: "fault",
              fault: answer,
              jitter: yield* Random.next,
            });
          }
          const malformed = Effect.flatMap(Random.next, (jitter) =>
            signal(scope, {
              kind: "fault",
              fault: corrupt("A detail baseline answer is malformed."),
              jitter,
            }),
          );
          if (sampled !== undefined) {
            const value = sampled.decode(answer.body);
            if (value === null) return yield* malformed;
            const row = {
              family: spec.family,
              id: ownerId,
              value,
              revision: { kind: "zerops", version: null },
            } as Row;
            store.dispatch({
              kind: "baseline-commit",
              scope,
              generation: generationOf(scope),
              via: "zerops-read",
              members: [ownerId],
              rows: [row],
            });
            const answeredAt = answered?.atMs ?? (yield* Clock.currentTimeMillis);
            sampledAt.set(scope, answeredAt);
            if (spec.family === "organizationUser" && (beforeMemberships || verified !== undefined))
              yield* followMissedMembership();
            return yield* signal(scope, {
              kind: "baseline-committed",
              freshUntil: freshUntil(sampled, answeredAt),
              readAt: answeredAt,
            });
          }
          const set = detail?.setOf === undefined ? undefined : (answer.body as SetAnswer);
          const items = set?.items ?? detail?.zerops.items?.(answer.body, owner);
          if (items === undefined) return yield* malformed;
          const rows = rowsOf(spec.family, items);
          const unanswered = set !== undefined && set.unanswered.size > 0 ? set.unanswered : null;
          const { ownerIndex } = detail ?? {};
          // What an unanswered owner had stays listed: this read says nothing of it.
          const kept =
            unanswered === null || ownerIndex === undefined
              ? []
              : [...unanswered].flatMap((id) => [
                  ...readsOfState(store.state()).index(ownerIndex, id),
                ]);
          yield* carryOut(
            store.dispatch({
              kind: "baseline-commit",
              scope,
              generation,
              via: "zerops-read",
              members: [...new Set([...membersOf(items), ...kept])],
              rows,
              ...(unanswered === null ? {} : { unanswered }),
              // A set says of each owner alone whether its answer is whole.
              partial:
                set === undefined &&
                (partialAnswer(items, rows, undefined) || cutAtLimit(items, detail?.zerops.limit)),
            }),
          );
          // An unanswered owner's own listing, held already, is asked now (`listedInSet`).
          if (unanswered !== null) wake();
          const next = followedNext(scope, ownerId, yield* Clock.currentTimeMillis);
          if (next === "overdue")
            return yield* signal(scope, {
              kind: "fault",
              fault: { outcome: "definitive-refusal", message: detail?.follow?.overdue ?? "" },
              jitter: 0,
            });
          yield* signal(scope, {
            kind: "baseline-committed",
            ...(next === null ? {} : { freshUntil: next }),
          });
        });

      /**
       * Every detail demanded now is read once in this attempt, and each one demanded later. One
       * whose own read failed is read again when its retry comes due; one refused is never read
       * again by itself — only the person's try again or a changed input moves it (to a new
       * generation), and then it is read again.
       */
      const observed = new Map<ScopeKey, number>();
      const inFlight = new Set<ScopeKey>();
      const wakes = yield* Queue.sliding<void>(1);
      const wake = () => Queue.offerUnsafe(wakes, undefined);
      const stopListening = demands.onChange(wake);
      const wakeAll = () => {
        wake();
        for (const scope of scopes) askAgain(scope);
      };
      wakeAttempt = wakeAll;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          stopListening();
          if (wakeAttempt === wakeAll) wakeAttempt = null;
        }),
      );
      /**
       * Whether a listing never read has its members in a larger set demanded now: its readers
       * take that set's answer (`covering`), so it asks nothing. A set refused, or answered in
       * part, speaks for no owner, nor for one its read could not list; one let go wakes this again.
       */
      const listedInSet = (scope: ScopeKey, demanded: ReadonlySet<ScopeKey>) => {
        const coverageOf = (of: ScopeKey) =>
          store.state().memberships.get(of)?.coverage ?? "unknown";
        if (coverageOf(scope) !== "unknown") return false;
        for (const set of demanded)
          if (
            listsAllOf(set, scope) &&
            streamOf(store.state(), set).phase !== "refused" &&
            coverageOf(set) !== "partial" &&
            store.state().memberships.get(set)?.unanswered?.has(ownerOf(scope)) !== true
          )
            return true;
        return false;
      };
      const observeDemanded = Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const demanded = new Set(demands.scopes());
        for (const scope of observed.keys())
          if (!demanded.has(scope)) {
            observed.delete(scope);
            followedSince.delete(scope);
            dirtyDetails.delete(scope);
            yield* forgetQueries(scope);
          }
        // A write to a detail no longer demanded is read by its next demand anyway.
        for (const [scope, owed] of owedAfresh)
          if (!demanded.has(scope)) {
            owedAfresh.delete(scope);
            forgetSample(scope);
            owed.ended();
          }
        const fresh: Array<ScopeKey> = [];
        let wakeAt = Number.POSITIVE_INFINITY;
        for (const scope of demanded) {
          const renewed = demands.takeRenewal(scope);
          const ahead = scopeListing(scope).detail?.ahead === true;
          // A detail read ahead over plain REST is read outside every attempt (`readAhead`).
          if (ahead && options.wire.read !== undefined) continue;
          const stream = streamOf(store.state(), scope);
          if (stream.phase === "refused") continue;
          // A read that passed its deadline may still hang: its retry does not wait for it, and
          // its late answer is fenced out by the new generation. A read asked afresh is that retry,
          // now: the ask does not wait out the backoff.
          if (stream.phase === "recovering" && stream.next.kind === "retry") {
            if (stream.next.at > now && !owedAfresh.has(scope)) {
              wakeAt = Math.min(wakeAt, stream.next.at);
              continue;
            }
            yield* signal(scope, { kind: "retry-due" });
            fresh.push(scope);
            continue;
          }
          if (inFlight.has(scope)) continue;
          // Asked afresh while its last read was under way or while it stood live: read it now.
          if (
            stream.phase === "live" &&
            (owedAfresh.has(scope) || (renewed && observed.has(scope)))
          ) {
            forgetSample(scope);
            yield* signal(scope, { kind: "revalidate" });
            fresh.push(scope);
            continue;
          }
          // A sampled detail's revalidation comes due on its cadence while it stays demanded.
          if (stream.phase === "live" && stream.next.kind === "revalidate") {
            // A hidden tab follows nothing; its return looks once (`visibility`).
            if (hiddenTab && scopeListing(scope).detail?.follow !== undefined) continue;
            if (stream.next.at > now) wakeAt = Math.min(wakeAt, stream.next.at);
            else fresh.push(scope);
            continue;
          }
          const seen = observed.get(scope);
          if (seen === undefined && !owedAfresh.has(scope) && listedInSet(scope, demanded))
            continue;
          if (
            seen === undefined ||
            dirtyDetails.has(scope) ||
            stream.phase === "stale" ||
            (stream.phase === "connecting" && stream.generation !== seen)
          )
            fresh.push(scope);
        }
        for (const scope of fresh) {
          inFlight.add(scope);
          dirtyDetails.delete(scope);
          // This read answers whatever was asked of the detail before it left.
          const owed = owedAfresh.get(scope);
          owedAfresh.delete(scope);
          // A sample a read under way at the ask still stamped is no read begun after it.
          if (owed !== undefined) forgetSample(scope);
          yield* observeDetail(scope, owed !== undefined).pipe(
            Effect.tap(() => Effect.sync(() => unauthorized.delete(scope))),
            Effect.catch((fault) => failed(scope, fault)),
            Effect.ensuring(
              Effect.sync(() => {
                owed?.ended();
                inFlight.delete(scope);
                // The generation this read took up: one the detail moved to since (asked again, tried again) is unread.
                observed.set(scope, generationOf(scope));
                wake();
              }),
            ),
            Effect.forkIn(attemptScope),
          );
        }
        return wakeAt;
      });
      /** The navigation registrations standing on this receiver: their frames follow every retry. */
      const standing = new Set<Registration>();
      /**
       * One navigation scope registered: updates first, then its membership baseline. The pair
       * stays in order: the platform answers a registration once it holds it, so a membership read
       * sent after the updates registration answered snapshots rows whose later changes that
       * registration delivers. Sent together, the platform may snapshot first, and a row changed
       * between the two would keep its old value until it changes again. A registration that stands
       * already is not made twice: its membership is read again without the receiver.
       */
      const register = (scope: ScopeKey): Effect.Effect<void, StreamFault> =>
        Effect.gen(function* () {
          yield* signal(scope, { kind: "attempt" });
          // A scope refused alone stays so until the person tries again: nothing registers it.
          if (streamOf(store.state(), scope).phase === "refused") return;
          const generation = streamOf(store.state(), scope).generation;
          generations.set(scope, generation);
          yield* signal(scope, ON_OPEN_RECEIVER);
          store.dispatch({ kind: "baseline-begin", scope, generation });
          for (const registration of registrations.filter((entry) => entry.scope === scope)) {
            const { role, path, search, sort, limit } = registration;
            const stands = standing.has(registration);
            if (stands && role === "updates") continue;
            const subscriptionName = options.makeId();
            if (!stands)
              subscriptions.set(subscriptionName, {
                ...registration,
                get generation() {
                  return generationOf(scope);
                },
              });
            const answer = yield* link
              .post(path, {
                search,
                sort,
                ...(limit === undefined ? {} : { limit }),
                ...(stands
                  ? {}
                  : {
                      receiverId: link.receiverId,
                      subscriptionName,
                      ...(role === "membership"
                        ? { wsOutputType: "listStream" }
                        : { wsOutputType: "updateStream", disableOutput: true }),
                    }),
              })
              .pipe(
                Effect.onError(() => Effect.sync(() => subscriptions.delete(subscriptionName))),
              );
            standing.add(registration);
            if (role === "updates")
              for (const detail of demands.scopes())
                if (
                  familyOf(detail) === registration.family &&
                  scopeListing(detail).detail?.beyondListing === true
                ) {
                  dirtyDetails.add(detail);
                  wake();
                }
            if (role !== "membership") continue;
            const list = Option.getOrUndefined(decodeList(answer));
            if (list === undefined)
              return yield* Effect.fail(corrupt("A baseline answer is malformed."));
            const rows = rowsOf(registration.family, list.items);
            // Access found changed here was registered under already: it ends nothing.
            yield* carryOut(
              store.dispatch({
                kind: "baseline-commit",
                scope,
                generation,
                via: "zerops-realtime",
                // Membership is every item's id: a damaged row keeps its member and its last value.
                members: membersOf(list.items),
                rows: baselineRows(registration.family, rows),
                partial: partialAnswer(list.items, rows, list.totalHits),
              }),
              "kept",
            );
            if (scope === membershipsScope) {
              membershipsListed = true;
              yield* followMissedMembership();
            }
          }
          unauthorized.delete(scope);
          yield* signal(scope, { kind: "baseline-committed" });
        });
      /** Until a navigation scope is due to be asked again: its retry's time, or the person's. */
      const untilAsked = (scope: ScopeKey): Effect.Effect<void> =>
        Effect.gen(function* () {
          const asked = Queue.take(asks.get(scope)!);
          while (true) {
            const { phase, generation, next } = streamOf(store.state(), scope);
            if (phase === "connecting" && generation !== generationOf(scope)) return;
            if (phase !== "recovering" || next.kind !== "retry") {
              yield* asked;
              continue;
            }
            const wait = next.at - (yield* Clock.currentTimeMillis);
            if (wait <= 0) return;
            yield* Effect.raceFirst(asked, Effect.sleep(wait));
          }
        });
      /**
       * Each navigation scope is registered, and asked again, alone: one slow or failing holds back
       * neither another scope nor a detail.
       */
      const observeNavigation = (scope: ScopeKey): Effect.Effect<never> =>
        Effect.gen(function* () {
          // Its plain first read, still under way, is neither waited for nor cut: of a large
          // organization it takes longer than the login and the registration together.
          let plain = firstReads.get(scope);
          while (true) {
            yield* register(scope).pipe(
              Effect.catch((fault) =>
                fault.outcome === "recoverable-session" &&
                scopeSpec(scope).zerops?.refusedAlone === true
                  ? signal(scope, {
                      kind: "fault",
                      fault: { outcome: "authoritative-denial", message: fault.message },
                      jitter: 0,
                    })
                  : failed(scope, fault),
              ),
            );
            const { phase } = streamOf(store.state(), scope);
            if (phase === "live" || phase === "refused")
              yield* Deferred.succeed(navigationReady.get(scope)!, undefined);
            yield* untilAsked(scope);
            // A list never read is read by its plain path again beside its search.
            if (plain !== undefined && plain.pollUnsafe() === undefined) continue;
            const again = readPlainFirst(scope);
            if (again !== null) plain = yield* Effect.forkIn(again, attemptScope);
          }
        });
      const observeForever = Effect.forever(
        Effect.gen(function* () {
          const wakeAt = yield* observeDemanded;
          const now = yield* Clock.currentTimeMillis;
          yield* Number.isFinite(wakeAt)
            ? Effect.raceFirst(Queue.take(wakes), Effect.sleep(Math.max(0, wakeAt - now)))
            : Queue.take(wakes);
        }),
      );
      // Details wait for no navigation scope: a read by id answers whatever the searches do.
      const details = yield* Effect.forkIn(observeForever, attemptScope);
      const projects = projectsScope(orgId);
      const refreshInventory = Deferred.await(navigationReady.get(projects)!).pipe(
        Effect.andThen(rereadMembership(projects)),
        Effect.forkIn(attemptScope),
      );
      const run = Effect.runForkWith(yield* Effect.context());
      const reread = () => void run(refreshInventory);
      rereadAttempt = reread;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          if (rereadAttempt === reread) rereadAttempt = null;
        }),
      );
      yield* Effect.raceAllFirst([
        Effect.andThen(
          Effect.forEach(scopes, observeNavigation, { concurrency: "unbounded", discard: true }),
          Effect.never,
        ),
        Fiber.join(frames),
        Fiber.join(details),
        Deferred.await(ended),
      ]);
      return yield* Effect.fail(corrupt("The receiver's socket closed."));
    });

  return {
    key,
    scopes,
    details: demands.scopes,
    // A sampled detail a push reads again missed whatever was pushed while no socket was
    // registered: it is read again under the next registration, after every end of an attempt.
    // The adapter's own end on a refusal of access counts too: the person's own frame may not
    // have come before it, and Zerops never pushes it again.
    attempt: () =>
      attempt().pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            const demanded = new Set(demands.scopes());
            for (const scope of pushKeptSamples([...demanded, ...sampledScopes()]))
              readSampledAgain(scope, demanded);
          }),
        ),
      ),
    // A detail the person tried again, or whose read passed its deadline: look at it now.
    childMoved: () => wakeAttempt?.(),
    demandDetail: (demand) => demands.hold(detailScopeOf(orgId, demand)),
    revalidate: (demand) => revalidateScope(detailScopeOf(orgId, demand)),
    owedRead: (demand) => owedAfresh.get(detailScopeOf(orgId, demand))?.read ?? null,
    retryDetail: (demand) => {
      const scope = detailScopeOf(orgId, demand);
      const { phase } = streamOf(store.state(), scope);
      // A sampled value that arrived may be a part of the whole, and nothing but the ask reads it again.
      if (scopeListing(scope).detail === null && phase === "live") return revalidateScope(scope);
      forgetSample(scope);
      tellScope(scope, { kind: "manual-retry" });
    },
    renew: (demand) => demands.renew(detailScopeOf(orgId, demand)),
    reread: () => rereadAttempt?.(),
    visibility: (hidden) => {
      if (hiddenTab === hidden) return;
      hiddenTab = hidden;
      // The time nobody looked is no time followed.
      followedSince.clear();
      if (!hidden) wakeAttempt?.();
    },
  };
}
