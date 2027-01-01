/**
 * What a fact family declares about itself, so the reducer, the store and the adapters loop over
 * families instead of naming them: its owner, the scope its members are listed in and what leaving
 * that scope means, the index it keeps, and — for a Zerops family — how it registers, decodes and
 * tells a deletion from lost access. A family is one module that exports one spec and adds its value
 * to `FamilyValues`; `families/index.ts` lists the specs.
 *
 * @module data/families/spec
 */
import type { HqScope } from "@t3tools/shared/hqStream";
import type * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { Authority, Family, FamilyValues, MemberState, ScopeKey, Source } from "../model.ts";

import type { Row } from "../reducer.ts";
import type { ProjectionReads } from "../store.ts";
import type { StreamFault } from "../streamMachine.ts";

export type SearchTerms = ReadonlyArray<Readonly<Record<string, unknown>>>;
export interface SearchSort {
  readonly name: string;
  readonly ascending: boolean;
}

/** A Zerops row as a family reads it; `null` for a row it cannot read. */
interface ZeropsRow<Value> {
  readonly id: string;
  readonly value: Value;
  readonly version: number | null;
}

/**
 * Whom a registration observes: the organization, and for a detail family the entity it is
 * demanded for (a project, for one project's services); `null` for a navigation family.
 */
export interface ScopeOwner {
  readonly orgId: string;
  readonly ownerId: string | null;
}

/** The viewer's active membership in the organization a first read lists. */
export interface FirstReadViewer {
  readonly orgId: string;
  readonly membershipId: string;
  readonly roleCode: string;
}

/** How a family is observed on Zerops: a registration pair per scope, and a decoder. */
interface ZeropsFamilySource<Value> {
  /** The REST entity: registrations and reads by id go to `/{entity}/search`. */
  readonly entity: string;
  /**
   * The `listStream` whose answer is the scope's baseline and whose deltas are its membership.
   * Absent: the family is observed by its updates alone — its scope is never listed, and each
   * pushed row is held as it says.
   */
  readonly membership?: (owner: ScopeOwner) => SearchTerms;
  /** The `updateStream` of whole rows. Absent: only the family's detail listings are observed. */
  readonly updates?: (owner: ScopeOwner) => SearchTerms;
  /**
   * Registers the updates over this many newest rows. Zerops pushes only rows its registration's
   * search found, and an entity past its 10,000 found rows (processes) is never heard unordered.
   */
  readonly updatesNewest?: number;
  /**
   * A pushed row of another family, or one its membership let go (as it was held), after which the
   * scope's membership is read again: a change Zerops pushes no listing for (an organization
   * promotion lists no project, ZEROPS-073).
   */
  readonly refreshOn?: (owner: ScopeOwner, row: Row, previous: ProjectionReads) => boolean;
  readonly decode: (raw: unknown) => ZeropsRow<Value> | null;
  /**
   * A plain `GET` of the scope's members, read as the link starts, because the search behind
   * `membership` may answer late. Its answer is the scope's first baseline until the registration's
   * replaces it; after that one it only adds what the search does not list yet. `items` keeps only what the search would list to `viewer`; `undefined` for an
   * answer it cannot judge.
   */
  readonly firstRead?: {
    readonly path: (owner: ScopeOwner) => string;
    readonly items: (
      answer: unknown,
      viewer: FirstReadViewer,
    ) => { readonly items: ReadonlyArray<unknown>; readonly whole: boolean } | undefined;
  };
  /**
   * Whether the organization's search may be refused to a viewer who reads the rest of it (a
   * member without organization read answers 401 or 403 there): that refusal is this scope's
   * alone — never the link's, never its session's — until the person tries again.
   */
  readonly refusedAlone?: true;
  /** The owner's answer to "gone or not yours?" (404 / 403), where leaving the scope asks it. */
  readonly verifyPath?: (id: string) => string;
  /** After the owner's not-found answer for a member, its id never returns. */
  readonly goneForGood?: true;
  /**
   * The organization the owner's answer to that read places the entity in: one that answers from
   * another organization left this one, though it exists and the viewer reads it.
   */
  readonly organizationOf?: (answer: unknown) => string | null;
}

/**
 * How a family is observed on HQ: the scope kind whose records it holds, which record keys are its
 * own, and how a record's value reads. A navigation family's records come with the organization's
 * one `navigation` scope; a detail family's with the scope a demand for one owner names.
 */
export interface HqFamilySource<Value> {
  readonly scope: HqScope["kind"];
  /** The id a record key names in this family; `null` for a key that is another family's. */
  readonly idOf: (key: string, owner: ScopeOwner) => string | null;
  /** The record key an id is held under: what a resume names as a retained key. */
  readonly keyOf: (id: string, owner: ScopeOwner) => string;
  /**
   * A record's value, its key naming which record it is (an application detail's `releases` or
   * `recipe:stage`); `null` for one this build cannot read, which then changes nothing. A part it cannot
   * read while the rest reads keeps the value read before it through the family's `keepUnsaid`.
   */
  readonly decode: (raw: unknown, key: string, owner?: ScopeOwner) => Value | null;
  /**
   * Whether a record says this family holds nothing of it (a Mate's `mate:<projectId>` without its
   * summary, for a reader who may not observe it): its value leaves, as HQ's removal takes it.
   */
  readonly absent?: (raw: unknown) => boolean;
  /**
   * The parts of a record this build could not read, by name, while the rest of it reads: the
   * adapter logs each once per record.
   */
  readonly unread?: (value: Value | null, raw: unknown) => ReadonlyArray<string>;
  /**
   * A detail family's scope for one owner (`DetailDemand.ownerId`). A family without one rides
   * the scope another family demands, from the records of the same kind of scope.
   */
  readonly wireScope?: (ownerId: string) => HqScope;
}

/**
 * A detail family Zerops observes as one query for its owner (one project's current use): a
 * registration whose answer is the scope's baseline. Its frames either list the whole scope again
 * (`listing`, `data.items`) or carry the rows that changed (`rows`, `data.update`). A row
 * without a `_version` replaces the one before.
 */
interface ZeropsQuerySource<Value> {
  readonly path: string;
  /** The search, without the receiver and the subscription the adapter adds. */
  readonly body: (owner: ScopeOwner) => Readonly<Record<string, unknown>>;
  readonly frames: "listing" | "rows";
  readonly decode: (raw: unknown) => ZeropsRow<Value> | null;
}

/**
 * A detail family read whole for its owner by plain reads by id, never by a search: the search runs
 * seconds behind what was written. Read when a screen demands it, again after our own write, and
 * again when a pushed row says it changed.
 */
interface ZeropsReadsSource<Value> {
  /**
   * Every item of the scope, over as many `GET`s as they take; `null` for an answer it cannot
   * read. `get` answers a body; one Zerops does not have is `missing` where it is given, and fails
   * the read otherwise.
   */
  readonly read: (
    owner: { readonly orgId: string; readonly ownerId: string },
    get: (
      path: string,
      missing?: { readonly body: unknown },
    ) => Effect.Effect<unknown, StreamFault>,
  ) => Effect.Effect<ReadonlyArray<unknown> | null, StreamFault>;
  readonly decode: (raw: unknown) => ZeropsRow<Value> | null;
  /** A pushed row, or one its membership let go (as it was held), after which it is read again. */
  readonly refreshOn: (owner: ScopeOwner, row: Row, previous: ProjectionReads) => boolean;
}

/**
 * A further listing of a family's members, observed only while a screen demands it for one owner
 * (one project's newest processes): its own scope under the link, `…:<suffix>:<ownerId>`. Its
 * baseline is one read; its members' later changes reach the family through its own scope's
 * updates, which observe them already.
 */
export interface DetailListing {
  readonly suffix: string;
  /** What leaving the listing says of a member. */
  readonly leaving: MemberState;
  /**
   * The listing reads one member by its own id (a project's own row): our own write to that
   * member reads it again while a screen holds it (`holdStandingDemands`).
   */
  readonly member?: true;
  /**
   * The member's own row says what its listing never does (everybody's grants), so nothing else
   * catches a change made between that read and the listing's registration: it is read again there.
   */
  readonly beyondListing?: true;
  /**
   * A member read by its id that has an end (`FamilySpec.ended`): while it is demanded and has not
   * ended it is read again after a fiftieth of the time it was followed, 1 to 10 s, until its end is
   * read — its owner's push may be a minute late. A hidden tab reads nothing and looks once when it
   * returns. Followed for `boundMs` without an end, the listing is refused with `overdue`: nobody
   * asks again but the person, and its reader says the end is not known.
   */
  readonly follow?: { readonly boundMs: number; readonly overdue: string };
  /**
   * A preview of what the family's own scope will say of one owner — the route's project, before
   * the organization's listing lands: read once per hold over plain REST (`ZeropsWire.read`),
   * outside the receiver, so neither its socket's login nor its family's registration holds it
   * back. Its rows carry no revision: a row the scope taking it over reads replaces one unless the
   * owner's clock says it is older (`FamilySpec.readIsNewer`), and that scope's whole read keeps
   * what it lists and forgets the rest (`aheadOf`).
   */
  readonly ahead?: true;
  /**
   * The listing of the same owner whose whole read takes over this read ahead, where the family has no
   * scope of its own; absent, the family's own scope does.
   */
  readonly aheadOf?: string;
  /**
   * The listing of one owner this listing reads for several at once, their ids joined by commas:
   * while a set is demanded, a listing never read whose owners it all names waits on the set's
   * answer (`listsAllOf`), never asking for the same members beside it.
   */
  readonly setOf?: string;
  /** The family's index that counts a set's members under their owner. */
  readonly ownerIndex?: string;
  /** Zerops: the `GET` whose answer is the listing's baseline, and the rows in that answer. */
  readonly zerops: {
    readonly path?: (owner: ScopeOwner) => string;
    readonly items?: (answer: unknown, owner?: ScopeOwner) => ReadonlyArray<unknown> | undefined;
    /** The rows one answer holds at most: one that full may lack some. */
    readonly limit?: number;
    /**
     * A project-filtered list/update pair, registered once the GET stands: its frames follow the
     * listing, its answer is no baseline. A listing with no GET is the pair alone: the pair
     * refused refuses it.
     */
    readonly subscription?: (owner: ScopeOwner) => SearchTerms;
    /** Owner evidence that reads the GET again while no subscription follows the listing. */
    readonly refreshOn?: (owner: ScopeOwner, row: Row, previous: ProjectionReads) => boolean;
  };
}

/**
 * A source without realtime: the owner's whole value, one read while a screen demands it
 * for one owner, read again while it stays demanded on the stream machine's sampled cadence (unless
 * time never ages it), and at once after our own write. Its scope is never claimed live. Its one
 * fact is keyed by the owner it is read for.
 */
export interface SampledSource<Value> {
  readonly path: (owner: { readonly orgId: string; readonly ownerId: string }) => string;
  /** With a search, the read is a `POST` of it to the path, never a `GET`: only the rows asked. */
  readonly search?: (owner: {
    readonly orgId: string;
    readonly ownerId: string;
  }) => Readonly<Record<string, unknown>>;
  /** The value the answer says, stripped to what a screen needs; `null` for one it cannot read. */
  readonly decode: (answer: unknown) => Value | null;
  /**
   * A new demand reads it again once its last read is this old, and a demanded one is read again
   * then; `0`: on every new demand, and on the sampled cadence while demanded. `null`: time never
   * ages it — read once, and again only on our write or the person's again; no cadence.
   */
  readonly freshMs: number | null;
  /**
   * A pushed row of another family, or one its membership let go (as it was held), that says this
   * value changed: it is read again at once while demanded, and on its next demand whatever its age.
   */
  readonly refreshOn?: (owner: ScopeOwner, row: Row, previous: ProjectionReads) => boolean;
}

/** An index the reducer keeps for the family: under which key a fact counts now, if any. */
export interface FamilyIndex<Value> {
  readonly name: string;
  readonly keyOf: (value: Value, listed: MemberState | undefined) => string | null;
}

/**
 * Where a row came from: a member's own row read by its id, a listing's update frame, or a
 * listing's read or baseline.
 */
export type RowSource = "own" | "push" | "listing";

export interface FamilySpec<F extends Family> {
  /** Nonsensitive content that remains public while access is unverified; denial still purges it. */
  readonly retainUnverified?: true;
  /** Display identity safe to retain when protected content is purged, for named recovery notices. */
  readonly labelOf?: (value: FamilyValues[F]) => string;
  readonly family: F;
  readonly authority: Authority;
  /**
   * The one kind of scope this family's members are listed in: what leaving it says of them, and
   * when it is observed — `navigation`, always, once per organization; `detail`, only while
   * demanded, once per owner id. Values may arrive through other scopes (HQ relays a Mate's
   * attention); the listing, its leaving and the index read this one alone.
   */
  readonly scope: {
    readonly source: Source;
    readonly suffix: string;
    readonly leaving: MemberState;
    readonly demand: "navigation" | "detail";
    /** How a Mate scope is observed while demanded: pushes, repeated reads or one answer. */
    readonly mode?: "realtime" | "sampled" | "once";
    /**
     * What a detail scope's last release leaves: by default its facts are forgotten, back to
     * unknown. `kept` leaves the decision to its adapter. `forgotten` also drops a sampled answer.
     */
    readonly released?: "kept" | "forgotten";
  };
  /**
   * The indexes the reducer keeps for it. A member's `listed` is how this family's own scope lists
   * it, whichever listing last delivered its value.
   */
  readonly indexes?: ReadonlyArray<FamilyIndex<FamilyValues[F]>>;
  readonly zerops?: ZeropsFamilySource<FamilyValues[F]>;
  readonly hq?: HqFamilySource<FamilyValues[F]>;
  /** For a detail family Zerops observes as one query per owner, instead of `zerops`. */
  readonly zeropsQuery?: ZeropsQuerySource<FamilyValues[F]>;
  /** For a detail family of several members read whole per owner by plain reads. */
  readonly zeropsReads?: ZeropsReadsSource<FamilyValues[F]>;
  /** A family read whole per owner, never registered: its scope's demand is `detail`. */
  readonly sampled?: SampledSource<FamilyValues[F]>;
  /**
   * Whether a value is its entity's end, after which it never changes (a process finished): an
   * end that a read or a baseline brings replaces a value that is no end, though the read carries
   * no revision to compare — the end is the evidence. A push never needs it: it carries one. An
   * end held yields to no value that is no end, a late push's included.
   */
  readonly ended?: (value: FamilyValues[F]) => boolean;
  /**
   * The members of another family an ended value deleted, by its owner's word (a finished service
   * deletion): once that end lands, each one the store still holds is asked of its own owner
   * (`verify-absence`), whose not-found takes it out. No push is promised to say it left.
   */
  readonly deletedMembers?: (
    value: FamilyValues[F],
  ) => { readonly family: Family; readonly ids: ReadonlyArray<string> } | undefined;
  /**
   * How a pushed row folds into the value held for it, where a push may name only part of a row
   * (a service's update frames, as recorded, carry its identity and status alone): the fields it
   * names replace the held ones, the rest stay. Without it, a push replaces the value whole.
   */
  readonly merge?: (held: FamilyValues[F], pushed: FamilyValues[F]) => FamilyValues[F];
  /**
   * What a row of any kind — a push, a read, a baseline — says, by where it came from
   * ({@link RowSource}): `own`, the member's own row read by its id (a `member` detail listing),
   * Zerops' whole word on it; `push`, a listing's update frame; else a listing's row, which may
   * leave unsaid what the value held says (a project's listing never names everybody's grants).
   * `held` is the value held, if any. Without it, a row that is not merged replaces the value whole.
   */
  readonly keepUnsaid?: (
    held: FamilyValues[F] | undefined,
    row: FamilyValues[F],
    from: RowSource,
  ) => FamilyValues[F];
  /**
   * The owner's own ordering of a read that carries no revision (a by-id read, or a detail
   * listing's baseline): whether the value it read is
   * newer than the one held (a service's `lastUpdate`, on Zerops' clock). Without it, such a read
   * never replaces a revisioned value.
   */
  readonly readIsNewer?: (held: FamilyValues[F], read: FamilyValues[F]) => boolean;
  readonly details?: ReadonlyArray<DetailListing>;
  /**
   * A Mate's further listings of the family's members: each read by its adapter when asked, into
   * its link's own scopes; the listing's stream says only where that read stands (an engine
   * conversation's older pages).
   */
  readonly mateDetails?: ReadonlyArray<MateDetailListing>;
}

/** A further listing a Mate's adapter reads when asked: `…:<suffix>:<ownerId>` under its link. */
interface MateDetailListing {
  readonly suffix: string;
  readonly leaving: MemberState;
}

export type AnyFamilySpec = { readonly [F in Family]: FamilySpec<F> }[Family];

/**
 * The family's scope under a link (an organization, or a Mate's project), and for a detail family
 * the entity it observes: `zerops:org:projects`, `zerops:org:services:p1`. The first two parts
 * name the link the scope is a child of.
 */
export const scopeOf = (spec: AnyFamilySpec, linkOwner: string, ownerId?: string): ScopeKey =>
  ownerId === undefined
    ? `${spec.scope.source}:${linkOwner}:${spec.scope.suffix}`
    : `${spec.scope.source}:${linkOwner}:${spec.scope.suffix}:${ownerId}`;

/** How a scope of the whole organization is observed: one record per id, keyed `<prefix><id>`. */
export const organizationRecords = <Value>(
  kind: "mate-computers" | "other-waits" | "repositories",
  prefix: string,
  decode: (raw: unknown) => Option.Option<Value>,
): HqFamilySource<Value> => ({
  scope: kind,
  wireScope: () => ({ kind }),
  idOf: (key) => (key.startsWith(prefix) ? key.slice(prefix.length) : null),
  keyOf: (id) => `${prefix}${id}`,
  decode: (raw) => Option.getOrNull(decode(raw)),
});
