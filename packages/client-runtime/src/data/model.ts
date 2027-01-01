import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { MovedRecipe } from "@t3tools/shared/hqRecipe";
import type { HqCommitCursor, HqWriteCommit } from "@t3tools/shared/hqStream";
// Include every registered kind's declarations even for consumers that reach only a model leaf.
import type * as _RegisteredOperationKinds from "./operations/kinds.ts";
/**
 * The account's knowledge, as one store holds it: facts keyed by domain id, never
 * by the source that delivered them, each carrying its value, its owner's revision, the scope that
 * observed it (its coverage, and through that scope's stream its freshness) and its access state,
 * each apart. Memberships say which ids a scope admits; they never say an entity exists.
 *
 * Types only. The one writer is `reducer.ts`, looping over the families `families/` registers;
 * readers get {@link PublicRead}.
 *
 * @module data/model
 */
import type { PressedAt, ProjectPressKind } from "./operations/projectPress.ts";
import type { StreamState } from "./streamMachine.ts";

/** The sources the account reads, each the owner of its families. */
export type Source = "zerops" | "hq" | "mate";

/** A connection: one per source, organization (or Mate) and renderer. */
export type LinkKey = `${Source}:${string}`;

/** A logical scope one connection serves, named by its family's suffix; a child of the link's. */
export type ScopeKey = `${Source}:${string}:${string}`;

export type StreamKey = LinkKey | ScopeKey;

export const linkKeys = {
  zerops: (orgId: string): LinkKey => `zerops:${orgId}`,
  hq: (orgId: string): LinkKey => `hq:${orgId}`,
  mate: (projectId: string): LinkKey => `mate:${projectId}`,
} as const;

/** An owner's ordering of its own values. Revisions of different kinds never compare. */
export type Revision =
  | { readonly kind: "mate-browser-frame"; readonly callId: string; readonly revision: number }
  /** A Zerops entity row's `_version`; `null` where the row carried none. */
  | { readonly kind: "zerops"; readonly version: number | null }
  /**
   * HQ's order of a value inside one incarnation: the HQ link's own order of the deliveries it
   * applied (`data/adapters/hq`), or a reader's own sequence for what it reads of HQ.
   */
  | { readonly kind: "hq"; readonly incarnation: string; readonly revision: number }
  /** The Mate adapter orders readings of one Mate in this tab by its own sequence. */
  | { readonly kind: "mate-link"; readonly sequence: number }
  /**
   * An engine conversation's record: the Mate's start epoch it was served in, then the
   * conversation's gapless sequence of its last change. The sequence is durable, so a restart
   * shows only as a higher epoch; equal is not newer, so a record delivered again changes nothing.
   */
  | {
      readonly kind: "mate-conversation";
      readonly environmentId: string;
      readonly epoch: number;
      readonly seq: number;
    };

export type Authority = Source;
export type Delivery = "zerops-realtime" | "zerops-read" | "hq-stream" | "mate-direct";
export type Access = "allowed" | "unverified" | "denied";

/**
 * Each fact family's value, by its name. Empty here: every family module adds its own entry
 * (`declare module "../model.ts"`), so a new family touches no shared type.
 */
export interface FamilyValues {}
export type Family = keyof FamilyValues & string;

type FactContent<T> =
  | { readonly kind: "value"; readonly value: T }
  | { readonly kind: "deleted"; readonly evidence: string }
  /**
   * Authoritatively denied: the payload is gone, the entity is not claimed deleted. `removed` is
   * its source naming this record, never a refusal of its whole scope.
   */
  | { readonly kind: "purged"; readonly removed?: true };

export interface Fact<T> {
  /** Family-declared display identity; retained after payload deletion or denial. Never grants access. */
  readonly label?: string;
  readonly content: FactContent<T>;
  readonly revision: Revision;
  readonly authority: Authority;
  readonly via: Delivery;
  readonly method: "baseline" | "push" | "read";
  /** The scope that observed it: its coverage, and through its stream its freshness. */
  readonly scope: ScopeKey;
  readonly access: Access;
  /**
   * A relayed value's producer leg: whether its author's link to the relay is up. A healthy relay
   * cannot make a value whose producer is down live.
   */
  readonly producer?: "up" | "down";
}

export type MemberState =
  | "member"
  /** Left the scope or missing from a fresh baseline; deleted or inaccessible is not known yet. */
  | "absent-unverified"
  /** Left a scope whose leaving says nothing of existence (a process stopped running). */
  | "removed";

export interface MembershipDelta {
  readonly add: ReadonlyArray<string>;
  readonly remove: ReadonlyArray<string>;
}

export type Coverage = "unknown" | "complete" | "partial";

export interface Membership {
  /**
   * `complete` only once a baseline committed whole; deltas alone never complete a scope.
   * `partial`: a baseline committed that was cut at its page limit or held a row it could not
   * read — its absences say nothing.
   */
  readonly coverage: Coverage;
  readonly members: ReadonlyMap<string, MemberState>;
  /** Ids that only a family's `firstRead` has listed: no search has named them yet. */
  readonly unsearched?: ReadonlySet<string> | undefined;
  /** The owners of a set listing its last whole read did not list: it says nothing of theirs. */
  readonly unanswered?: ReadonlySet<string> | undefined;
  /** Owner-proven denial or deletion: ids retained for guards, without their payloads. */
  readonly excluded: ReadonlySet<string>;
  /** While a baseline is under way: the ids known when it began, and the deltas since. */
  readonly baseline: {
    readonly knownAtBegin: ReadonlySet<string>;
    readonly staged: ReadonlyArray<MembershipDelta>;
  } | null;
}

/**
 * Each operation's intent, by its kind. Empty here: every operation module adds its own entry
 * (`declare module "../model.ts"`).
 */
export interface OperationIntents {}
type DeclaredIntent = {
  readonly [Kind in keyof OperationIntents & string]: {
    readonly kind: Kind;
  } & OperationIntents[Kind];
}[keyof OperationIntents & string];
/** Every declared intent; until a kind declares one, an intent no value can be — but still has a kind. */
export type OperationIntent = [DeclaredIntent] extends [never]
  ? { readonly kind: never }
  : DeclaredIntent;

/**
 * What an owner answers an accepted operation with, by its kind — the project it made, the service
 * it imported. Empty here: a kind whose callers need its answer adds its own entry
 * (`declare module "../model.ts"`).
 */
export interface OperationResults {}
/** Every declared result; none until a kind declares one. */
export type OperationResult = OperationResults[keyof OperationResults];

/** The owner's word on a request: accepted or refused, and later how it ended. */
export interface OperationReceipt {
  readonly requestId: string;
  readonly operationId: string;
  readonly executor: Authority;
  readonly affected: ReadonlyArray<{ readonly family: Family; readonly id: string }>;
  /** The owner's external handles for it — a Zerops process id — to follow it and to ask by. */
  readonly handles: ReadonlyArray<string>;
  readonly acceptance:
    | {
        readonly kind: "accepted";
        /** What the owner answered with, where its kind declares a result. */
        readonly result?: OperationResult;
        /** The HQ deliveries that reflect this acceptance. */
        readonly committed?: HqWriteCommit["committed"];
      }
    | {
        readonly kind: "refused";
        readonly problems?: ReadonlyArray<HqProblem>;
        readonly reason: string;
        /** The owner's own code for the refusal (`projectEnvDuplicateKey`), where it named one. */
        readonly code?: string;
        /** The change the refusal waits on, by its number, where the owner named one. */
        readonly change?: number;
        /** What a Stage would be made from now, where its recipe moved since its person saw it. */
        readonly recipe?: MovedRecipe;
        /** The target write itself received a synchronous refusal from its owner. */
        readonly synchronousRefusal?: true;
        /** The target write was never sent, even if its preparation made other writes. */
        readonly writeNotSent?: true;
      };
  readonly outcome:
    | { readonly kind: "pending" }
    | { readonly kind: "succeeded" | "failed" | "cancelled"; readonly evidence: string };
}

/**
 * The owner can no longer observe an operation: who must act, and — where the owner names it — the
 * next action ("Start the Mate"), never one the client would take blindly.
 */
export interface Unobservable {
  readonly nextActor: string;
  readonly nextAction?: string;
  /** Why the owner stopped there, where it said: its words, shown as is. */
  readonly reason?: string;
}

/**
 * An operation as this account knows it: the intent and request id recorded before sending, the
 * owner's receipt once it answers, and how its observation stands. Acceptance, reflection and
 * outcome are separate: reflection is read from the affected facts, the outcome only from the owner.
 */
export interface OperationRecord {
  readonly requestId: string;
  readonly intent: OperationIntent;
  /**
   * Sent and its answer lost: ask the owner by this id. Only a kind the owner admits again by its
   * request id (`replayByRequestId`) is sent again, by itself for up to a minute and then at the
   * person's press, under the same id; any other is never resent.
   */
  readonly submission:
    | "recorded"
    /** Not taken (refused at the door, never arrived): send again under the same id. */
    | "unsent"
    /** Answer lost, the owner being asked by the id. */
    | "uncertain"
    /** Answer lost and the owner could not be asked: ask again, or resend a replayable kind. */
    | "uncertain-unasked"
    | "answered";
  readonly receipt: OperationReceipt | null;
  /**
   * The effect handles the owner's facts showed when it was sent (its kind's `effectHandles`):
   * none of these can be its own. `null` where it was not sent from here (resumed).
   */
  readonly before: ReadonlyArray<string> | null;
  /** When it was recorded for sending, by the account's clock; absent where it was resumed. */
  readonly sentAt?: number;
  /** The owner's handles this account knows for it — given on resume, or from a receipt. */
  readonly handles: ReadonlyArray<string>;
  /** The owner can no longer observe it: who must act next, never an invented failure. */
  readonly unresolved: Unobservable | null;
  /**
   * Its scope showed the write once (a kind that `endsReflected`): it has ended, whatever that
   * scope shows later (an ask taken back, or answered).
   */
  readonly shown?: true;
  /** Why it was not taken, where its owner or the door before it said: its words, shown as is. */
  readonly unsentBecause?: string;
  /** What the send said where its answer was lost: shown beside asking the owner again. */
  readonly uncertainBecause?: string;
  /**
   * The person let go of what it stopped on, or nobody pressed for it (a page asked by itself):
   * no surface says it again. It still stands, and still counts as maybe landed.
   */
  readonly dismissed?: true;
}

/** The result an accepted operation of `kind` was answered with; `undefined` before or without one. */
export function operationResult<Kind extends keyof OperationResults & string>(
  record: OperationRecord | undefined,
  kind: Kind,
): OperationResults[Kind] | undefined {
  if (record === undefined || record.intent.kind !== kind) return undefined;
  const acceptance = record.receipt?.acceptance;
  return acceptance?.kind === "accepted"
    ? (acceptance.result as OperationResults[Kind] | undefined)
    : undefined;
}

/** A fact's key in the one facts map: its family and its domain id. */
export type FactKey = `${Family}:${string}`;
export const factKey = (family: Family, id: string): FactKey => `${family}:${id}`;

export interface HqDeliveryPosition {
  readonly owner: ScopeKey;
  readonly cursor: HqCommitCursor;
}

/** A press on a project that nobody has answered, or that HQ refused after its answer was lost. */
export interface AccountPress {
  readonly kind: ProjectPressKind;
  readonly at: PressedAt & { readonly orgId: string };
  /** HQ's refusal, heard once no surface waited for it. */
  readonly refused?: string;
}

export interface AccountState {
  readonly streams: ReadonlyMap<StreamKey, StreamState>;
  readonly facts: ReadonlyMap<FactKey, Fact<unknown>>;
  readonly memberships: ReadonlyMap<ScopeKey, Membership>;
  /** Every family index, by `name:key`: the ids counted under that key, kept by the reducer. */
  readonly indexes: ReadonlyMap<string, ReadonlySet<string>>;
  readonly operations: ReadonlyMap<string, OperationRecord>;
  /** Positions of HQ deliveries admitted with their rows, keyed by organization and wire scope. */
  readonly hqDeliveries: ReadonlyMap<string, HqDeliveryPosition>;
  /** This window's presses on projects whose answer was lost, by the press's id. */
  readonly heldPresses: ReadonlyMap<string, AccountPress>;
}

export const emptyAccount: AccountState = {
  streams: new Map(),
  facts: new Map(),
  memberships: new Map(),
  indexes: new Map(),
  operations: new Map(),
  hqDeliveries: new Map(),
  heldPresses: new Map(),
};

/** What a reader gets for one fact: never a raw record, never a withheld payload. */
export type PublicRead<T> =
  | {
      readonly kind: "known";
      readonly value: T;
      readonly revision: Revision;
      readonly scope: ScopeKey;
      readonly producer?: "up" | "down";
    }
  | { readonly kind: "unknown" }
  | { readonly kind: "deleted"; readonly evidence: string; readonly label?: string }
  | {
      readonly kind: "withheld";
      readonly reason: "unverified" | "denied" | "removed";
      readonly label?: string;
    };

/** HQ removed this record for this person: a deletion and a lost grant read the same. */
export const removedForViewer = (fact: PublicRead<unknown>): boolean =>
  fact.kind === "withheld" && fact.reason === "removed";

/** The keys a reduction publishes: one per fact, membership, index and stream. */
export type ReadKey =
  | `${Family}:${string}`
  | `members:${ScopeKey}`
  | `coverage:${ScopeKey}`
  | `index:${string}`
  | `stream:${StreamKey}`
  | `operation:${string}`
  | `hq-delivery:${string}`
  | `covering:${string}`
  | `unanswered:${LinkKey}`;
