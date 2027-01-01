import { DesignMakes } from "./design/designMakesLayer.ts";
import { type ConnectionSubject, ZeropsConnections } from "./ZeropsConnections.ts";
import { ZeropsComputerDoors } from "./ZeropsComputerDoors.ts";
import { ZeropsTicketDoor } from "./ZeropsTicketDoor.ts";
import { awaitUpdateCommitted } from "../update/UpdateCandidate.ts";
import { ZeropsToldToStop, type StopCause } from "./ZeropsToldToStop.ts";
// @effect-diagnostics nodeBuiltinImport:off -- the link's socket resolves HQ through `node:dns`.
/**
 * The Mate's link to its HQ (mate-hq `spec/protocol.md`, "Mate link"; `@t3tools/shared/mateLink`, the keys model): one
 * outbound WebSocket, kept open for as long as this server runs.
 *
 * - **Who it is:** the project's key (`ZeropsMateKey`), read afresh before every dial and sent as
 *   the first frame (`hello`, with the service's label); nothing goes in the URL. The HQ is the one
 *   the server was started with (`ZeropsEnvironment.hqOrigin`). While the container holds no key,
 *   nothing is dialled and the link waits for one, never on a timer: a key arrives as a write to its
 *   env store (a birth's configure, a pool claim) or, before that, from HQ itself (`hqKeyHttp.ts`).
 * - **Up values:** once HQ answered the hello with its `welcome` and named what it holds of
 *   this server run (`acked`, by the hello's `run`), the values HQ does not hold, each with a
 *   version raised within the run: the overview (`summary`, `summaryOutbox.ts`): whole when HQ
 *   holds none of the run's, else only the sections that changed, at most once per
 *   `MATE_OVERVIEW_EVERY_MS`, looked at again when something it is made of moves — a domain
 *   event, the crew's snapshot, a login, the update line — and never on a timer; the Mate's
 *   attention and health (`ZeropsMateAttention`) at each new revision, the first ones beside the
 *   link's first overview, so a relink is one frame HQ stores at once; and the inventory, after
 *   the overview, read from zcp once in the run and at each lease answer. What only HQ's operator
 *   reads (`operator`) goes beside the overview, whole at each new version; what runs for the
 *   application (`runs`, zcp's status file's), whole each time it differs, its `at` later than any
 *   before it in the run.
 * - **Up deliveries,** each told again on each link of the run until HQ answers `delivery-ack`:
 *   a sign-in this run watched, as `signed-in`, and an attempt at one that ended, as
 *   `sign-in-ended`, of an earlier run too (`ZeropsSignInAttempts`). `pong` to each of HQ's pings.
 * - **Down values:** the Mate's owner (`owner`, handed to `ZeropsMateOwner`), its Chief mark
 *   (`chief`, to `ZeropsChiefRestart`, which rotates every session when this Mate becomes or stops being the Chief), the
 *   credentials and an automated Mate's keys, each held at its version (`ZeropsLinkValues`) once
 *   its writer kept it; the hello names those versions, and HQ sends only another.
 * - **Opening:** HQ's `welcome` names the admission of the key the link presented, its ping
 *   period and the link's usage sender (handed to the usage lane); from it the link is up, and the
 *   welcome, decoded or not, marks it up in `ZeropsMateStateFile`, a change on which zcp asks HQ
 *   nothing. A `state` an HQ still sends is read for the same fields alone. The Mate's state
 *   itself is HQ's, asked by whoever needs it (`ZeropsMateState`); the link asks it at an opening only while the Mate holds
 *   no word on whether it is automated (`ZeropsAutomation`).
 * - **Down deliveries,** each acted on, then answered `delivery-ack`: a Preview build HQ queued
 *   (`build`), named in the state file, which wakes zcp to take it; a merge that moved `main`
 *   (`merged`), named there by its delivery, which wakes zcp and the conflict notices; a change
 *   that left `open` (`change-ended`), a change's previews stopping (`preview-closed`) and a
 *   person opening a change's asleep previews or its Draft's asleep dev copies (`wake`), named
 *   there by their deliveries, which wake zcp's preview pass; a session HQ ended
 *   (`close-session`), whose connections end.
 * - **Down:** an automated Mate's keys (`provider-keys`), handed on to `ZeropsAutomation`, never
 *   logged; and the tasks HQ hands an automated Mate (`task`), the
 *   follow-ups people say on them (`task-message`) and their stops (`task-stop`), worked by
 *   `ZeropsTasks`, whose reports go up as `task-state` — the latest task's first on every link —
 *   each frame HQ sent as a delivery answered `delivery-ack` once worked (a follow-up's once
 *   recorded, a stop's once the crews let go of the task, with its `task-stop-ack`),
 *   and only on a link of a Mate HQ said is automated. A `task` with
 *   `taken:true` goes through the person's main conversation, which tells HQ when its brief
 *   reaches the agent. If the Mate cannot take the brief yet, this link retries it
 *   ({@link TAKEN_AGAIN}) until a stop or until HQ no longer lists it as taken here.
 *   Task frames wait for HQ's welcome ({@link HQ_TASK_HOLD}). The
 *   messages the person's other Mates send (`message`), held the same way, are worked by
 *   `ZeropsMateMessages`, which answers `message-taken` once it kept one, and whose ends go up
 *   as `message-ended`, and an answered ask's follow-ups as `message-follow-up` once HQ
 *   acknowledged its end, every one HQ has not acknowledged (`message-ack`) told again on each
 *   link from its welcome. The
 *   operator's command (`command`) is run aside (`zeropsLinkCommand.ts`) and its output
 *   (`command-output`, asked for parts) and `command-result` go up the link stated when each is
 *   sent, or nowhere. An older
 *   HQ's `access` frame is read past like any frame this build cannot decode.
 * - **Designs:** where the `welcome` offers it (`moves`), which of the project's designs are open
 *   here goes up (`designs-open`) and word of a moved branch (`designs-moved`) comes down; with
 *   `rooms` each write of one does too, both ways (`design-change`, `DesignLink`): never a
 *   delivery, since git is their record; with `hands`, who of the Mate draws in each design goes
 *   up (`design-hands`) for the design's room.
 * - **Closed:** the Mate is not linked until HQ's welcome on the next link. HQ names why
 *   (`MateLinkClosed`). A refused key (`4401`) or one HQ does not admit
 *   (`4403`, its code the reason) is the Mate's standing until HQ next welcomes a link, and so is
 *   an admission that could not resolve the key (`1011`, {@link KEY_UNRESOLVED}) unless a refusal
 *   stands; a link superseded by the Mate's own newer one (`4409`) is expected.
 * - **A dead key:** each welcome names the admission of the key its link presented. Zerops refusing
 *   that key (`401`) to a request started under the admission HQ last named, while the env still
 *   holds it, is told to HQ (`key-refused`) on the link that named it, one report per
 *   {@link KEY_REFUSED_PAUSE}, and again on each welcome naming that admission. Until Zerops takes the
 *   key again the Mate also asks Zerops itself, and tells each refusal the same way. It ends nobody:
 *   HQ asks Zerops, and only HQ closing `4401 key_refused` ends everyone's connections
 *   (`ZeropsConnections`). A refusal from before HQ's first welcome names no admission and is dropped.
 *
 * A link HQ admitted and then handed over (`1001`, `1012`: HQ going away or restarting) is dialled
 * again after a random wait within the relink spread HQ's welcome named (none: at once, at most 30 s),
 * and one that dropped (`1006`) waits at least as long; a link that closes otherwise is tried again after a growing wait,
 * one superseded (`4409`) after the shortest. A dial that never opened did not reach HQ: until HQ first
 * admits this run it repeats at the shortest wait for a minute ({@link UNREACHED_FAST_MS}), else after the growing one.
 *
 * A change to the env store wakes a refused Mate immediately. After a `4401` or
 * `4403 key_without_project`, it also asks Zerops for its project after 1, 2, 4, 8 and then
 * every ten minutes. It dials HQ once Zerops accepts the key. If HQ keeps refusing it,
 * the waits between dials double up to an hour. HQ is reached over IPv6 only.
 *
 * @module ZeropsHqLink
 */
import { ProviderInstances } from "../spi/providerInstances.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import * as NodeDns from "node:dns";
import * as NodeNet from "node:net";

import * as NodeWS from "@effect/platform-node/NodeWS";
import type { MateAttention, MateHealth, MateHqKey, MateTaskBrief } from "@t3tools/contracts";
import {
  InventoryValue,
  KeyLinkDown,
  LinkUsageSender,
  type UpValueKind,
  KeyLinkUp,
  LinkStore,
  type KeyNotAdmitted,
  type HqMateState,
  KEY_UNRESOLVED,
  linkFrameBytes,
  LINK_COMMAND_PROTOCOL,
  type LinkCommandDown,
  type LinkCommandOutputUp,
  type LinkCommandResultUp,
  MATE_INVENTORY_LINES_MAX,
  MATE_LINK_FRAME_MAX,
  MATE_OVERVIEW_EVERY_MS,
  MateLinkClosed,
  MateOperator,
  RunsValue,
  type ValuesUp,
} from "@t3tools/shared/mateLink";
import { PAGES_UNKNOWN, ServicePages, type HqRun } from "@t3tools/shared/hqChanges";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FiberHandle from "effect/FiberHandle";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Ref from "effect/Ref";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import type * as SqlClient from "effect/sql/SqlClient";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as BackgroundPolicy from "../background/BackgroundPolicy.ts";
import { ServerConfig } from "../config.ts";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import { ZeropsAgentAuth } from "./ZeropsAgentAuth.ts";
import { ZeropsAgentLogin } from "./ZeropsAgentLogin.ts";
import { type SignInAttemptStore, ZeropsSignInAttempts } from "./zeropsSignInAttempts.ts";
import { type SignInStore, ZeropsSignIns } from "./zeropsSignIns.ts";
import {
  type LinkValues,
  memoryLinkValues,
  type VersionOnlyKind,
  ZeropsLinkValues,
} from "./ZeropsLinkValues.ts";
import { type MateOwner, ownerLetsAct, ZeropsMateOwner } from "./ZeropsMateOwner.ts";
import {
  type LinkReport,
  mateOverviewFeed,
  type OverviewSources,
} from "./hqOverview/mateOverviewFeed.ts";
import { emptySummaryOutbox, summaryFrameOf } from "./hqOverview/summaryOutbox.ts";
import { hasSetupMarker, readServiceVariableKeys } from "./zeropsSetupMarker.ts";
import { makeRecords } from "../engine/wire/records.ts";
import { MateEngine, unkeptRefusal } from "../engine/MateEngine.ts";
import { chatsSource, inventoryWritersOf } from "./engineOverview.ts";
import { composeInventory, type InventoryWriters } from "./hqInventory/composeInventory.ts";
import { ZeropsCli, type ZcpInventory } from "./ZeropsCli.ts";
import type { MateStatusResult } from "./zeropsMateUpdateParse.ts";
import { ZeropsLogins } from "./ZeropsLogins.ts";
import { ZeropsMateAttention } from "./ZeropsMateAttention.ts";
import { ZeropsMateUpdate } from "./ZeropsMateUpdate.ts";
import { ZeropsZcpStatus } from "./ZeropsZcpStatus.ts";
import { makeChiefRestart } from "./ZeropsChiefRestart.ts";
import { makeMateStateFile, type MateLinkEnd, type MateStateFile } from "./ZeropsMateStateFile.ts";
import { ZeropsObserveCredentialFile } from "./ZeropsObserveCredentialFile.ts";
import { ZeropsProjectFeed } from "./ZeropsProjectFeed.ts";
import { untilContainerKey, ZeropsMateKey, type ZeropsMateKeyReader } from "./ZeropsMateKey.ts";
import type { KeyRefusal, ZeropsKeyRefusal } from "./ZeropsKeyRefusal.ts";
import { ZeropsAutomation } from "./ZeropsAutomation.ts";
import { ZeropsOffboarding } from "./ZeropsOffboarding.ts";
import { ZeropsMateState } from "./ZeropsMateState.ts";
import { makeDraftMerged, type DraftMerged } from "./draftMerged.ts";
import { makeAskedValues, mainRunsKey } from "./ZeropsAskedValues.ts";
import { makeOriginRecovery, type OriginRecoveryDeps } from "./ZeropsOriginTold.ts";
import { makeBoardPut } from "./ZeropsBoardPut.ts";
import { makeVaultRestarted } from "./ZeropsVaultRestarted.ts";
import { ZeropsTasks } from "./ZeropsTasks.ts";
import type { TakenCrewGive, TakenCrewGiveInput, TakenHeard } from "./ZeropsTakenTasks.ts";
import { DesignLink, type DesignRelays } from "./design/designLink.ts";
import { ZeropsMateMessages } from "./ZeropsMateMessages.ts";
import { makeLinkCommands } from "./zeropsLinkCommand.ts";
import {
  MATE_MESSAGES_PROTOCOL,
  MATE_BOARD_PROTOCOL,
  type TaskHeldByCrew,
  type MateTaskReport,
  TakeNumber,
  type SessionSubject,
  TrimmedNonEmptyString,
  type ZeropsUserId,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import type { UsageLink } from "../usage/UsageLink.ts";
import { makeUsageCapture } from "../usage/UsageCapture.ts";
import * as ProcessRunner from "../processRunner.ts";
import { makeLoaderWake } from "../update/LoaderWake.ts";
import { loaderAttempt } from "../update/UpdateCandidate.ts";
import { loaderMissedHq } from "./loaderState.ts";

/** The part of a WebSocket the link uses; the global `WebSocket` is one. */
export interface LinkSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "open" | "error", listener: () => void): void;
  addEventListener(
    type: "close",
    listener: (event: { readonly code: number; readonly reason: unknown }) => void,
  ): void;
  addEventListener(type: "message", listener: (event: { readonly data: unknown }) => void): void;
}

type ConnectLinkSocket = (url: string, headers: Readonly<Record<string, string>>) => LinkSocket;

/** A Mate with no crews holds no Board task. */
const NO_HELD_TASKS: Effect.Effect<ReadonlyMap<string, TaskHeldByCrew>> = Effect.succeed(new Map());
/** A Mate with no crews has no hold to let go of. */
const NOTHING_TO_LET_GO = () => Effect.succeed(true);
/** A taken frame's brief with the take number HQ sent beside it. */
const takenBrief = ({
  task,
  take,
}: {
  readonly task: MateTaskBrief;
  readonly take?: number;
}): TakenCrewGiveInput["task"] => (take === undefined ? task : { ...task, take });
/** A taken frame's crew, given to the Mate's crews once the Mate knows its main conversation and owner. */
const crewTakeOf =
  (give: TakenCrewGive, task: TakenCrewGiveInput["task"], crew: unknown) =>
  (main: string, startedBy: ZeropsUserId) =>
    give({ task, crew, main, startedBy });

/** How a link closed: HQ's code and reason, or none where the socket failed without one. */
interface LinkClose {
  readonly keyChanged?: true;
  readonly code?: number;
  readonly reason?: string;
}

/**
 * Where the Mate stands with its HQ. `unresolved`: the latest link HQ closed because its admission
 * could not resolve the key ({@link KEY_UNRESOLVED}); never beside a refusal, which it does not
 * displace.
 */
export type HqStanding =
  /**
   * No link has heard HQ's welcome: none is up yet or the last one ended; or HQ refused the key, why
   * as HQ's close reason; or the Mate does not dial because it does not know its public origin
   * (`withheld`).
   */
  | {
      readonly kind: "not-linked";
      readonly refusal?: string;
      readonly withheld?: "no_public_origin";
      readonly unresolved?: true;
    }
  /** A link HQ welcomed is up. */
  | { readonly kind: "linked" };

/** HQ's word on the key at the latest admission that closed a link, until HQ next welcomes one. */
type KeyVerdict = { readonly refusal: string } | { readonly unresolved: true };

/** The close code HQ supersedes a link with: the Mate's own newer link took over. */
const SUPERSEDED = 4409;
/** `1001` and `1012`: HQ is going away or restarting (a rolling deploy); the Mate relinks to its other container. */
const PLANNED_HANDOVER: ReadonlySet<number> = new Set([1001, 1012]);
/** `1006`: the socket went away without a close frame (a dropped network); the code is the Mate's own, never HQ's. */
const ABNORMAL = 1006;
/** `4012`: the Mate closes its link for its release loader's switch in place; HQ says it is updating. */
const HQ_LINK_UPDATE_CLOSE = 4012;

const decodeClosed = Schema.decodeUnknownOption(MateLinkClosed);

/**
 * HQ's word on the key a link closed with: refused (`4401`, `4403`), its reason; not resolved
 * (`1011` {@link KEY_UNRESOLVED}); none for any other close.
 */
const verdictOf = (close: LinkClose | undefined): KeyVerdict | undefined => {
  const closed = decodeClosed(close);
  if (Option.isNone(closed) || !("reason" in closed.value)) return undefined;
  return closed.value.reason === KEY_UNRESOLVED
    ? { unresolved: true }
    : { refusal: closed.value.reason };
};

/** HQ's `4401 key_refused`: the key the link presented is dead (no other close says so). */
const keyRefused = (close: LinkClose | undefined): boolean => {
  const closed = decodeClosed(close);
  return Option.isSome(closed) && closed.value.code === 4401;
};

/** Why the Mate is not linked after one attempt: why none was dialled, or HQ's word on the key. */
const linkEndOf = (ended: MateLinkEnd | undefined, heard: KeyVerdict | undefined): MateLinkEnd => {
  if (ended !== undefined) return ended;
  if (heard === undefined) return "closed";
  return "refusal" in heard ? "key_refused" : "key_unresolved";
};

/** HQ's refusals of the Mate's key for a safety rule: while one stands, nobody acts in the Mate. */
export type KeyUnsafe = Exclude<KeyNotAdmitted, "not_a_mate">;
const KEY_UNSAFE: ReadonlyArray<string> = [
  "key_too_wide",
  "key_not_sensitive",
  "key_without_project",
] satisfies ReadonlyArray<KeyUnsafe>;
const keyUnsafe = (reason: string | undefined): reason is KeyUnsafe =>
  reason !== undefined && KEY_UNSAFE.includes(reason);

/**
 * What the session's person may do in this Mate: act, only read along, or nothing while HQ refuses
 * its key for a safety rule (why, as HQ named it).
 */
export type MateActing = "acts" | "reads-along" | KeyUnsafe;

/**
 * What the session's `subject` may do in this Mate (`MateActing`). A Zerops person other than the
 * owner HQ last named (`ZeropsMateOwner`, kept across link loss and refusal) reads along; any
 * Zerops person does nothing while HQ refuses the key for a safety rule. Any other refusal, a dead
 * key among them, changes nobody's standing: Zerops refuses each of the key's calls by itself.
 * Everyone acts while HQ has named no owner since the server started, as the client opens its
 * composer then.
 */
export const actingIn = (
  owner: MateOwner,
  standing: HqStanding,
  subject: SessionSubject,
): MateActing => {
  const person = zeropsUserIdOf(subject);
  if (person === undefined) return "acts";
  if (standing.kind === "not-linked" && keyUnsafe(standing.refusal)) return standing.refusal;
  return ownerLetsAct(owner, person) ? "acts" : "reads-along";
};

/** What the people in the Mate are told of HQ's word on its key (`ServerConfig.hqKey`); none while none stands. */
export const hqKeyOf = (standing: HqStanding): MateHqKey | null => {
  if (standing.kind === "linked") return null;
  if (standing.refusal !== undefined) return { state: "refused", reason: standing.refusal };
  return standing.unresolved === true ? { state: "unresolved" } : null;
};

interface InventorySource {
  readonly status: Effect.Effect<Pick<MateStatusResult, "capabilities"> | undefined>;
  readonly read: Effect.Effect<ZcpInventory | undefined>;
  readonly writers: Effect.Effect<InventoryWriters | undefined>;
  readonly changes: Stream.Stream<"refresh" | "writers" | "settled">;
}

const isLinkStore = Schema.is(LinkStore);

const readLinkStore = Effect.gen(function* () {
  const records = yield* makeRecords;
  const read = yield* Effect.result(records.origin);
  if (Result.isFailure(read)) {
    // HQ keeps the name it holds while a hello names none.
    yield* Effect.logWarning("Mate could not read its store's name for HQ", read.failure);
    return undefined;
  }
  const origin = read.success;
  return isLinkStore(origin) ? origin : undefined;
});

interface ZeropsHqLinkOptions {
  readonly closeForBrowser?: Effect.Effect<void>;
  /** Where the update drain asks HQ's policy: this link installs its ask from its welcome. */
  readonly health?: Stream.Stream<MateHealth>;
  readonly usage?: UsageLink;
  /** The HQ the Mate links to, as `https://host`. */
  readonly hqOrigin: string;
  /** The label HQ shows the link by: this container's service. */
  readonly serviceId: string;
  /** The version the dial names; none: no version header. */
  readonly serverVersion?: string;
  /** This container's public origin, told to HQ in the hello; none: the Mate does not link. */
  readonly publicOrigin: string | undefined;
  /** The project's key as it stands now, read afresh for every dial; none while there is none. */
  readonly readKey: Effect.Effect<string | undefined>;
  readonly keyRefusal?: ZeropsKeyRefusal;
  /** When the store the key is read from changes (`ZeropsMateKey`); none: it never does. */
  readonly keyStore?: Pick<ZeropsMateKeyReader, "lastSource" | "revision" | "changedSince">;
  /** Whether Zerops takes the key now (`ZeropsProjectFeed`); none: a refused key waits for its store. */
  readonly zeropsTakesKey?: Effect.Effect<boolean>;
  readonly connect: ConnectLinkSocket;
  /**
   * Whether the process was told to stop, and why (`ZeropsToldToStop`): the link then closes `1012`
   * `restart`, so HQ reads a restart, or `4012` `update` for the release loader's switch in place,
   * so HQ says the Mate is updating (`restartFor: "update"`); otherwise (the Mate's own reconnect)
   * it closes bare.
   */
  readonly toldToStop?: Effect.Effect<StopCause | null>;
  /** The Mate's report as it stands now; none when it cannot be read, tried again at the next change. */
  readonly report: Effect.Effect<Option.Option<LinkReport>>;
  /** A new delivery's id, a UUID. */
  readonly deliveryId: Effect.Effect<string>;
  /** Fires whenever the report may have changed. */
  readonly changes: Stream.Stream<unknown>;
  readonly inventory?: InventorySource;
  /** The Board tasks the Mate's crews hold now, and how; none: the Mate has no crews. */
  readonly crewsHold?: Effect.Effect<ReadonlyMap<string, TaskHeldByCrew>>;
  /** The Mate's crews let go of a task HQ stopped; whether every crew recorded it. */
  readonly crewsLetGo?: (taskId: string, take?: number) => Effect.Effect<boolean>;
  /** A person's Take onto a crew: the crew starts on it; none: the Mate takes every Take itself. */
  readonly crewTakes?: TakenCrewGive;
  /** The Mate's attention now, then each new revision (`ZeropsMateAttention.changes`). */
  readonly attention: Stream.Stream<MateAttention>;
  /** Ends a session HQ closed, or everyone's once the key is dead (`ZeropsConnections.end`). */
  readonly end?: (subject: ConnectionSubject) => Effect.Effect<void>;
  /**
   * Runs at each welcome of HQ's with the admission it names, never waiting on HQ: it may bring new
   * ticket keys (`ZeropsTicketDoor.refreshKeys`) or another owner (`ZeropsConnections.welcomed`).
   */
  readonly welcomed?: (admission: string) => Effect.Effect<unknown>;
  /**
   * Takes the organization HQ's welcome names, before anything else of that welcome. Answers what a
   * move to it still has to end, which runs beside the link and before usage goes to it.
   */
  readonly organization?: (orgId: string) => Effect.Effect<Effect.Effect<void> | undefined>;
  /** Hands on whom HQ's `owner` value names, `null` for none (`ZeropsMateOwner.named`). */
  readonly owner?: (userId: ZeropsUserId | null) => Effect.Effect<void>;
  /** The down values the Mate holds, by HQ's version (`ZeropsLinkValues`); none: held in memory. */
  readonly values?: Pick<LinkValues, "acked" | "holdOwner" | "holdChief" | "held">;
  /** This server run, one per process, named in every hello. */
  readonly run: string;
  /** The sign-ins this server watched, each a `signed-in` delivery (`ZeropsSignIns`). */
  readonly signIns?: Pick<SignInStore, "lastSigners" | "signedAt" | "changes">;
  /** The attempts at a sign-in that ended, each a `sign-in-ended` delivery until HQ acknowledges it. */
  readonly signInAttempts?: Pick<SignInAttemptStore, "ended" | "told" | "changes">;
  /** Writes or removes the explicit personal Observe credential, returning its durable receipt. */
  readonly observeCredential?: (credential: string | null) => Effect.Effect<boolean>;
  /** The fingerprint of the Observe credential held now, read afresh for every dial; HQ mints none while it names a live one. */
  readonly observeFingerprint?: Effect.Effect<Option.Option<string>>;
  /**
   * Keeps how the link stands, the builds, merges, ended changes, closed previews and wakes HQ
   * delivered, and whether a turn works, where zcp wakes; none: no file.
   */
  readonly mateState?: MateStateFile;
  /** Wakes the conversation that handed over a Draft HQ says merged once main's previews run it (`draftMerged`). */
  readonly draftMerged?: DraftMerged;
  /**
   * What people's values depend on moved (a merge, a Stage's target): the open asks for a value are
   * checked again (`ZeropsAskedValues`). It returns at once. None: they are not.
   */
  readonly valuesMoved?: Effect.Effect<void>;
  readonly origins?: OriginRecoveryDeps;
  /**
   * Answers the board ask HQ's `board-put` names (`ZeropsBoardPut`); true once the delivery may be
   * acked. None: the delivery is left unacked, as a Mate before it leaves it.
   */
  readonly boardPut?: (
    put: Omit<Extract<KeyLinkDown, { type: "board-put" }>, "type">,
  ) => Effect.Effect<boolean>;
  /**
   * Takes a picture or video HQ made for the Mate (`DesignMakes.delivered`): its file into its
   * design and box; true once the delivery may be acked, which says the file was taken.
   */
  readonly made?: (
    made: Omit<Extract<KeyLinkDown, { type: "made" }>, "type">,
  ) => Effect.Effect<boolean>;
  /**
   * Answers the vault or secret ask HQ's `vault-restarted` names (`ZeropsVaultRestarted`); true
   * once the delivery may be acked. None: the delivery is left unacked.
   */
  readonly vaultRestarted?: (
    told: Omit<Extract<KeyLinkDown, { type: "vault-restarted" }>, "type">,
  ) => Effect.Effect<boolean>;
  /** Hands on HQ's `chief` value at its version: the project its mark names, or none. */
  readonly chief?: (version: number, projectId: string | null) => Effect.Effect<void>;
  /** Hands on HQ's word on the Mate and the organization's keys (`ZeropsAutomation`). */
  readonly automation?: Pick<
    ZeropsAutomation["Service"],
    "automated" | "known" | "heard" | "keysHeard"
  >;
  /** The Mate's state as HQ answers now, `null` while silent (`ZeropsMateState`). */
  readonly mateRecord?: Effect.Effect<Pick<HqMateState, "automated"> | null>;
  /** Works the tasks HQ hands an automated Mate, and says how each stands (`ZeropsTasks`). */
  readonly tasks?: ZeropsTasks["Service"];
  /** Works the messages the person's other Mates send, and says how each ended (`ZeropsMateMessages`). */
  readonly messages?: ZeropsMateMessages["Service"];
  /** Tells what is drawn in the project's designs here, and hears it of its other Mates. */
  readonly designs?: Pick<DesignLink["Service"], "relay" | "heard">;
  /**
   * Runs the operator's command HQ sent and says how it went (`zeropsLinkCommand.ts`); none: the
   * frame is passed by.
   */
  readonly command?: (
    frame: LinkCommandDown,
    send: (part: LinkCommandOutputUp) => Effect.Effect<void>,
  ) => Effect.Effect<LinkCommandResultUp>;
  /** Starts the release loader's wake on HQ's `release` frame (`update/LoaderWake.ts`); none: passed by. */
  readonly loaderWake?: Effect.Effect<void>;
  /** Whether the loader's last ask of HQ went unanswered: HQ's welcome then wakes it; none: never. */
  readonly loaderMissedHq?: Effect.Effect<boolean>;
  /** The waits before each next attempt; the last one repeats. */
  readonly reconnectDelaysMs?: ReadonlyArray<number>;
  /** The least time between two frames of the overview (`MATE_OVERVIEW_EVERY_MS`). */
  readonly overviewEveryMs?: number;
}

export class ZeropsHqLink extends Context.Service<
  ZeropsHqLink,
  {
    /** Where the Mate stands with its HQ now. */
    readonly standing: Effect.Effect<HqStanding>;
    /** Fires whenever `standing` may have moved: each welcome HQ sends, each link's end, each word it closes on the key. */
    readonly changes: Stream.Stream<void>;
  }
>()("t3/zerops/ZeropsHqLink") {}

const DEFAULT_RECONNECT_DELAYS_MS: ReadonlyArray<number> = [1_000, 2_000, 5_000, 10_000, 30_000];

// An IPv4-mapped IPv6 address still opens an IPv4 connection.
const mappedIpv4 = new NodeNet.BlockList();
mappedIpv4.addSubnet("::ffff:0:0", 96, "ipv6");
const nativeIpv6 = (address: string) =>
  NodeNet.isIP(address) === 6 && !mappedIpv4.check(address, "ipv6");

/** HQ's shared IPv4 cuts a WebSocket at 120 s; its IPv6 holds (verified.md, 2026-10-03). */
export const lookupIpv6 =
  (lookup: NodeNet.LookupFunction): NodeNet.LookupFunction =>
  (hostname, options, callback) =>
    lookup(hostname, { ...options, family: 6 }, (error, address, version) => {
      if (error) return callback(error, address, version);
      const usable = Array.isArray(address)
        ? address.filter((item) => nativeIpv6(item.address))
        : nativeIpv6(address)
          ? address
          : "";
      if (usable.length === 0) {
        const failure = Object.assign(new Error("HQ has no usable IPv6 address"), {
          code: "ENOTFOUND",
        });
        return callback(failure, usable);
      }
      return callback(null, usable, 6);
    });

const dialHeadersOf = (
  version: string | undefined,
  service: string,
): Readonly<Record<string, string>> => {
  const headers: Record<string, string> = {};
  for (const [name, value] of [
    ["X-Mate-Version", version],
    ["X-Mate-Service", service],
  ] as const) {
    const trimmed = value?.trim();
    if (trimmed !== undefined && /^[A-Za-z0-9._+-]{1,64}$/u.test(trimmed)) {
      headers[name] = trimmed;
    }
  }
  return headers;
};

/** The link's socket (`ws`) uses only IPv6, including for an address supplied directly. */
const connectLinkSocket: ConnectLinkSocket = (url, headers) => {
  const host = new URL(url).hostname;
  const address = host.startsWith("[") ? host.slice(1, -1) : host;
  if (NodeNet.isIP(address) !== 0 && !nativeIpv6(address)) {
    throw new Error("HQ link requires an IPv6 address");
  }
  // ws passes these options to Node's socket, although its types omit auto-selection.
  const socketOptions = {
    lookup: lookupIpv6(NodeDns.lookup),
    autoSelectFamily: false,
    headers,
  };
  return new NodeWS.WebSocket(url, socketOptions) as unknown as LinkSocket;
};

const decodeDown = Schema.decodeUnknownResult(Schema.fromJsonString(KeyLinkDown));
const encodeUp = Schema.encodeSync(Schema.fromJsonString(KeyLinkUp));

/** The up values of one burst, each a `values` frame's member. */
type UpValues = Omit<ValuesUp, "type">;

/**
 * A burst's up values as the frames that carry them: one `values` frame, or as few as hold its
 * members in order when together they do not fit one; a member that alone does not fit is left
 * out, logged.
 */
const valuesFrames = Effect.fnUntraced(function* (values: UpValues) {
  const members = Object.entries(values).filter(([, member]) => member !== undefined);
  if (members.length === 0) return [];
  const whole = encodeUp({ type: "values", ...values });
  if (linkFrameBytes(whole) <= MATE_LINK_FRAME_MAX) return [whole];
  const frames: Array<string> = [];
  let filling: { readonly members: UpValues; readonly frame: string } | undefined;
  for (const [kind, member] of members) {
    const alone = encodeUp({ type: "values", [kind]: member });
    const size = linkFrameBytes(alone);
    if (size > MATE_LINK_FRAME_MAX) {
      yield* Effect.logWarning("Mate up value exceeds the link's byte limit", kind, size);
      continue;
    }
    const joined: UpValues = { ...filling?.members, [kind]: member };
    const frame = encodeUp({ type: "values", ...joined });
    if (linkFrameBytes(frame) <= MATE_LINK_FRAME_MAX) {
      filling = { members: joined, frame };
      continue;
    }
    if (filling !== undefined) frames.push(filling.frame);
    filling = { members: { [kind]: member }, frame: alone };
  }
  if (filling !== undefined) frames.push(filling.frame);
  return frames;
});
const encodeOperator = Schema.encodeSync(Schema.fromJsonString(MateOperator));
const encodeRuns = Schema.encodeSync(Schema.fromJsonString(RunsValue.fields.runs));
const encodePages = Schema.encodeSync(Schema.fromJsonString(ServicePages));

/** A run whose pages are sent as left out for size, with no commit they were read at. */
const pagesLeftOut = ({ pagesAt: _readAt, ...run }: HqRun): HqRun => ({
  ...run,
  pages: PAGES_UNKNOWN,
});

/**
 * The runs report as it fits a frame (HQ's protocol, Runs): whole, or with the largest pages sent
 * as `unknown` first, one at a time, never leaving out a run; none where even that does not fit.
 */
const runsWithin = (
  runs: ReadonlyArray<HqRun>,
  fits: (runs: ReadonlyArray<HqRun>) => boolean,
): ReadonlyArray<HqRun> | undefined => {
  if (fits(runs)) return runs;
  const largestFirst = runs
    .flatMap((run, index) =>
      run.pages === undefined || run.pages.state === "unknown"
        ? []
        : [{ index, bytes: linkFrameBytes(encodePages(run.pages)) }],
    )
    .sort((a, b) => b.bytes - a.bytes);
  const trimmed = [...runs];
  for (const { index } of largestFirst) {
    trimmed[index] = pagesLeftOut(trimmed[index]!);
    if (fits(trimmed)) return trimmed;
  }
  return undefined;
};
const sameInventoryContents = Schema.toEquivalence(
  Schema.Struct({
    lines: InventoryValue.fields.lines,
    unobserved: InventoryValue.fields.unobserved,
  }),
);

/** What HQ holds of this run's up values on one link, by kind: filled from its `acked`. */
type HqHolds = Map<UpValueKind, number>;

/** An up delivery: told on each link until HQ answers `delivery-ack` with its `delivery`. */
type UpDelivery = Extract<KeyLinkUp, { type: "signed-in" }>;

/**
 * The inventory, kept by this server run: zcp's whole report read once, then again at each lease
 * answer, and the writers at each change; a link hears the composed report only when HQ does not
 * hold its version.
 */
const makeInventoryReporter = (source: InventorySource) =>
  Effect.gen(function* () {
    // HQ orders a Mate's reports across links. Only one link reports at a time.
    let lastSentAt = Number.NEGATIVE_INFINITY;
    let observed: ZcpInventory | undefined;
    let held:
      | { readonly version: number; readonly value: ReturnType<typeof composeInventory> }
      | undefined;
    let link:
      | { readonly send: (frame: string) => Effect.Effect<void>; readonly hq: HqHolds }
      | undefined;
    const publishing = yield* Semaphore.make(1);
    const publish = Effect.fnUntraced(function* () {
      const to = link;
      if (to === undefined || observed === undefined) return;
      const writers = yield* source.writers;
      if (writers === undefined) return;
      const value = composeInventory(observed, writers);
      if (value.lines.length > MATE_INVENTORY_LINES_MAX) {
        yield* Effect.logWarning(
          "Mate inventory exceeds the link's line limit",
          value.lines.length,
        );
        return;
      }
      const same = held !== undefined && sameInventoryContents(value, held.value);
      if (same && to.hq.get("inventory") === held?.version) return;
      const version = same && held !== undefined ? held.version : (held?.version ?? 0) + 1;
      const now = yield* Clock.currentTimeMillis;
      const at = Math.max(now, lastSentAt + 1);
      const frame = encodeUp({
        type: "values",
        inventory: { version, at: DateTime.formatIso(DateTime.makeUnsafe(at)), ...value },
      });
      const bytes = linkFrameBytes(frame);
      if (bytes > MATE_LINK_FRAME_MAX) {
        yield* Effect.logWarning("Mate inventory exceeds the link's byte limit", bytes);
        return;
      }
      yield* to.send(frame).pipe(
        Effect.andThen(
          Effect.sync(() => {
            lastSentAt = at;
            held = { version, value };
            to.hq.set("inventory", version);
          }),
        ),
        Effect.uninterruptible,
      );
    }, publishing.withPermits(1));
    /** Whether zcp reports copies; not known until its status answered once. */
    let reports: boolean | undefined;
    const follow = Effect.gen(function* () {
      yield* Stream.merge(source.changes, Stream.make("refresh" as const)).pipe(
        Stream.runForEach(
          Effect.fnUntraced(function* (change) {
            const known = reports !== undefined;
            if (reports === undefined) {
              const status = yield* source.status;
              if (status === undefined) {
                yield* Effect.logWarning(
                  "Mate inventory: zcp's status was not read; asked again at the next change",
                );
                return;
              }
              reports = status.capabilities?.includes("inventory") === true;
            }
            if (!reports) return;
            if (change !== "refresh") yield* publish();
            // The change zcp's first answer came at reads the copies, whatever changed.
            if (change === "writers" && known) return;
            const read = yield* source.read;
            if (read === undefined) return;
            observed = read;
            yield* publish();
          }),
        ),
      );
    });
    return {
      follow,
      /** A link HQ answered with its `acked`: it hears the report while it lasts. */
      open: (send: (frame: string) => Effect.Effect<void>, hq: HqHolds) =>
        Effect.acquireUseRelease(
          Effect.sync(() => {
            link = { send, hq };
          }).pipe(Effect.andThen(publish())),
          () => Effect.never,
          () =>
            Effect.sync(() => {
              if (link?.send === send) link = undefined;
            }),
        ),
    };
  });

/** HQ's opening of a link, its `welcome`, read past what of it this build cannot decode. */
const decodeHeardOpening = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ type: Schema.Literal("welcome") })),
);
/** The task a `task` frame names, read past what of it the Mate cannot decode. */
const decodeNamedTask = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.Literal("task"),
      task: Schema.Struct({ id: TrimmedNonEmptyString }),
      taken: Schema.optionalKey(Schema.Never),
      take: Schema.optionalKey(TakeNumber),
    }),
  ),
);
/** The message a `message` frame names, its kind and about, read past what of it the Mate cannot decode. */
const decodeNamedMessage = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.Literal("message"),
      message: Schema.Struct({
        id: TrimmedNonEmptyString,
        kind: Schema.optionalKey(Schema.String),
        about: Schema.optionalKey(Schema.Unknown),
      }),
    }),
  ),
);
/** The most of what a refused message's about held that the Mate tells HQ. */
const REFUSED_ABOUT_MAX = 200;
/** What a message the Mate could not read held: its kind and its about's members ("notice: appId, …"). */
export const refusedAboutOf = (kind: string | undefined, about: unknown): string => {
  const members =
    typeof about === "object" && about !== null ? Object.keys(about).toSorted().join(", ") : "";
  return `${kind ?? "message"}: ${members}`.slice(0, REFUSED_ABOUT_MAX);
};
/** What HQ hears of a task the Mate could not read, and passes on to where it came from. */
const UNREAD_TASK = "This Mate could not read the task as it was sent.";

/** A frame answered this long after it was heard is logged. */
const SLOW_FRAME_MS = 150;

type SocketEvent =
  | { readonly _tag: "open" }
  | {
      readonly _tag: "message";
      readonly raw: string;
      readonly frame: ReturnType<typeof decodeDown>;
      readonly at: number;
    }
  | { readonly _tag: "close"; readonly close: LinkClose | undefined };

type HandshakeSignals = {
  readonly opened: Deferred.Deferred<void>;
  readonly welcomed: Deferred.Deferred<void>;
};

/** How one link closed, once it does. */
type Link = Effect.Effect<LinkClose | undefined>;

export const makeZeropsHqLink = (
  options: ZeropsHqLinkOptions,
): Effect.Effect<ZeropsHqLink["Service"], never, Scope.Scope | SqlClient.SqlClient> =>
  Effect.gen(function* () {
    const origins =
      options.origins === undefined
        ? undefined
        : yield* makeOriginRecovery(options.origins, options.deliveryId);
    // Whether a link is up: from a link's decoded welcome to that link's end.
    const up = yield* SubscriptionRef.make(false);
    const keyVerdict = yield* SubscriptionRef.make<KeyVerdict | undefined>(undefined);
    // The admission HQ last named in a welcome, and the key the link presented for it: kept across
    // this process's links. Once Zerops refused its key, `refused` names it until a welcome names another.
    let admitted: { readonly admission: string; readonly key: string } | undefined;
    let refused: string | undefined;
    // HQ closed on the refused key: until its next welcome the dial loop alone asks about it, and a
    // further refusal, also that loop's own, says nothing new.
    let closedOnKey = false;
    let stopAsking: Effect.Effect<void> = Effect.void;
    // The relink spread the latest welcome named (`relinkSpreadMs`), bounded: 0 while none did.
    let relinkSpreadMs = 0;
    /**
     * Completes once Zerops takes the key HQ did not admit `count` times in a row. The first
     * question waits by that count, up to `bound`, so a key only HQ refuses is dialled ever more
     * rarely; each further one waits twice as long, up to ten minutes. Each wait is 5 to 30 %
     * shorter: Mates refused in one second do not ask together, and the longest leaves time for the
     * question and the dial within its ten minutes.
     */
    const zeropsTakesRefusedKey = (count: number, bound: number) =>
      Effect.gen(function* () {
        const takesKey = options.zeropsTakesKey;
        if (takesKey === undefined) return yield* Effect.never;
        let wait = Math.min(REFUSED_FIRST_ASK_MS * 2 ** (count - 1), bound);
        for (;;) {
          yield* Effect.sleep(
            Duration.millis(
              yield* Random.nextIntBetween(Math.floor(wait * 0.7), Math.floor(wait * 0.95)),
            ),
          );
          if (yield* Effect.catchCause(takesKey, () => Effect.succeed(false))) return;
          wait = Math.min(wait * 2, REFUSED_ASK_BOUND_MS);
        }
      });

    // The link that heard the latest welcome, until it ends: where `key-refused` goes.
    let reportTo: ((message: KeyLinkUp) => Effect.Effect<void>) | undefined;
    if (options.keyRefusal !== undefined) {
      const keyRefusal = options.keyRefusal;
      yield* keyRefusal.installAdmission(() => admitted?.admission);
      // Only a refusal of the key HQ admitted, which the env still holds, by a request started
      // under that admission: one from before HQ's first welcome, of an older admission or of a
      // key rotated meanwhile accuses nobody.
      const accused = (notice: KeyRefusal) =>
        !closedOnKey &&
        admitted !== undefined &&
        notice.admission === admitted.admission &&
        notice.refusedKey === admitted.key &&
        notice.currentKey === admitted.key;
      // HQ says nothing when it could not ask Zerops, and no further request may use a dead key: the
      // Mate asks Zerops itself until it takes the key, and each refusal is told to HQ above.
      let askingFor: string | undefined;
      const asking = yield* FiberHandle.make<void>();
      stopAsking = Effect.suspend(() => {
        closedOnKey = true;
        refused = askingFor = undefined;
        return FiberHandle.clear(asking);
      });
      const askWhileRefused = Effect.suspend(() => {
        if (refused === askingFor) return Effect.void;
        askingFor = refused;
        return zeropsTakesRefusedKey(1, REFUSED_ASK_BOUND_MS).pipe(
          Effect.andThen(
            Effect.sync(() => {
              refused = askingFor = undefined;
            }),
          ),
          FiberHandle.run(asking),
        );
      });
      yield* keyRefusal.changes.pipe(
        Stream.filter(accused),
        Stream.tap((notice) =>
          Effect.sync(() => {
            refused = notice.admission;
          }),
        ),
        Stream.tap(() => askWhileRefused),
        // Every refused request says it again: HQ hears the first at once and the latest after a pause.
        Stream.buffer({ capacity: 1, strategy: "sliding" }),
        Stream.runForEach((notice) =>
          Effect.suspend(() =>
            reportTo === undefined || !accused(notice)
              ? Effect.void
              : Effect.andThen(reportTo({ type: "key-refused" }), Effect.sleep(KEY_REFUSED_PAUSE)),
          ),
        ),
        Effect.forkScoped,
      );
    }
    const delays = options.reconnectDelaysMs ?? DEFAULT_RECONNECT_DELAYS_MS;
    const keyStore = options.keyStore ?? {
      lastSource: Effect.succeed("snapshot" as const),
      revision: Effect.succeed(0),
      changedSince: () => Effect.never,
    };
    const overviewEvery = Duration.millis(options.overviewEveryMs ?? MATE_OVERVIEW_EVERY_MS);
    // A command outlives the link it came on: its result goes up the link stated when it ends.
    const commands = yield* Effect.scope;
    const valuesMoved = options.valuesMoved ?? Effect.void;
    let stated: ((message: KeyLinkUp) => Effect.Effect<void>) | undefined;
    const reportInventory =
      options.inventory === undefined ? undefined : yield* makeInventoryReporter(options.inventory);
    if (reportInventory !== undefined) yield* Effect.forkScoped(reportInventory.follow);
    const values = options.values ?? (yield* memoryLinkValues());
    const store = yield* readLinkStore;
    const run = options.run;
    // What this run sent of each up value but the overview and inventory: its version and JSON.
    const upSent = new Map<UpValueKind, { readonly version: number; readonly json: string }>();
    // What this run sent of the overview, the summary up value.
    const summary = emptySummaryOutbox();
    // Each up delivery this run made that HQ has not acknowledged, by its id, in the order made.
    const upUnacked = new Map<string, UpDelivery>();
    // When this run last sent `runs`: each report is later than the one before, across links.
    let runsSentAt = Number.NEGATIVE_INFINITY;
    // Each sign-in this run made a delivery of, by login: when it was; the ones before the run
    // are not told.
    const toldSignIns = new Map(
      Object.entries(options.signIns === undefined ? {} : yield* options.signIns.signedAt),
    );
    // Why the newest dial failed before its socket opened (DNS, refused, TLS): HQ never heard it.
    let dialError: string | undefined;
    // Whether the newest dial's socket opened, and since when no dial's has.
    let dialOpened = false;
    let unreachedSince: number | undefined;
    const url = `${options.hqOrigin.replace(/^http/u, "ws").replace(/\/+$/u, "")}/api/mate/link`;

    /**
     * Whether dials that do not reach HQ repeat at the shortest wait: only until HQ first admits
     * this run, so a whole fleet does not dial an HQ that went away each second.
     */
    const dialsFast = Effect.map(
      Clock.currentTimeMillis,
      (now) =>
        admitted === undefined &&
        (unreachedSince === undefined || now - unreachedSince < UNREACHED_FAST_MS),
    );

    /**
     * One link, opened with the project's key in its first frame, then relayed in the scope's
     * lifetime until it closes: the overview up once HQ answered, pongs and HQ's frames down. Fails with why when there is no key or public origin,
     * or the socket never opened.
     */
    const openLink = Effect.fnUntraced(function* (handshake: HandshakeSignals) {
      dialError = undefined;
      dialOpened = false;
      const key = yield* options.readKey;
      if (options.publicOrigin === undefined) return Result.fail("no_public_origin" as const);
      if (key === undefined || key === "") return Result.fail("no_key" as const);
      const origin = options.publicOrigin;
      const events = yield* Queue.unbounded<SocketEvent>();
      const clock = yield* Clock.Clock;
      const pingInterval = yield* Deferred.make<number>();
      let lastInboundAt = clock.monotonicTimeNanosUnsafe();
      const socket = yield* Effect.acquireRelease(
        Effect.sync(() =>
          options.connect(url, dialHeadersOf(options.serverVersion, options.serviceId)),
        ),
        (socket) =>
          Effect.flatMap(options.toldToStop ?? Effect.succeed(null), (toldToStop) =>
            Effect.sync(() => {
              try {
                if (toldToStop !== null)
                  socket.close(toldToStop === "update" ? HQ_LINK_UPDATE_CLOSE : 1012, toldToStop);
                else socket.close();
              } catch {
                // Gone already.
              }
            }),
          ),
      );
      socket.addEventListener("open", () => {
        dialOpened = true;
        Deferred.doneUnsafe(handshake.opened, Effect.void);
        Queue.offerUnsafe(events, { _tag: "open" });
      });
      socket.addEventListener("message", (event) => {
        // Ingress is liveness even while a consumer waits, or this build cannot read the frame.
        lastInboundAt = clock.monotonicTimeNanosUnsafe();
        const raw = String(event.data);
        const frame = decodeDown(raw);
        if (Result.isSuccess(frame) && frame.success.type === "welcome") {
          Deferred.doneUnsafe(handshake.welcomed, Effect.void);
          // The first announcement owns this generation's cadence.
          Deferred.doneUnsafe(pingInterval, Effect.succeed(frame.success.pingIntervalMs));
        }
        Queue.offerUnsafe(events, {
          _tag: "message",
          raw,
          frame,
          at: clock.currentTimeMillisUnsafe(),
        });
      });
      socket.addEventListener("close", (event) =>
        Queue.offerUnsafe(events, {
          _tag: "close",
          close: { code: event.code, reason: String(event.reason ?? "") },
        }),
      );
      // Node's socket says why it failed; the type of a socket that does not is `() => void`.
      socket.addEventListener("error", (event?: { readonly message?: unknown }) => {
        if (!Deferred.isDoneUnsafe(handshake.opened))
          dialError ??= String(event?.message ?? "") || "the socket failed";
        Queue.offerUnsafe(events, { _tag: "close", close: undefined });
      });
      const sendFrame = (encode: () => string) =>
        Effect.sync(() => {
          try {
            socket.send(encode());
          } catch {
            // A socket going away: its close is on its way.
          }
        });
      const send = (message: KeyLinkUp) => sendFrame(() => encodeUp(message));
      const silence = Effect.gen(function* () {
        const period = yield* Deferred.await(pingInterval);
        for (;;) {
          const elapsed = Number(clock.monotonicTimeNanosUnsafe() - lastInboundAt) / 1_000_000;
          const remaining = 3 * period - elapsed;
          if (remaining <= 0) {
            return undefined;
          }
          yield* Effect.sleep(Duration.millis(remaining));
        }
      });
      const openWithin = (yield* dialsFast) ? FAST_DIAL_OPENS_WITHIN : HQ_HANDSHAKE_BUDGET;
      const first = yield* Queue.take(events).pipe(Effect.timeoutOption(openWithin));
      if (Option.isNone(first)) {
        dialError ??= `HQ did not answer within ${Duration.toSeconds(openWithin)} s`;
        return Result.fail("closed" as const);
      }
      if (first.value._tag !== "open") return Result.fail("closed" as const);
      const acked = yield* values.acked;
      const observeFingerprint = yield* (
        options.observeFingerprint ?? Effect.succeed(Option.none<string>())
      );
      yield* send({
        type: "hello",
        key,
        serviceId: options.serviceId,
        origin,
        run,
        ...(store === undefined ? {} : { store }),
        acked,
        ...(Option.isSome(observeFingerprint)
          ? { observeFingerprint: observeFingerprint.value }
          : {}),
      });
      // The Mate ends this link itself: its key changed.
      const ending = yield* Deferred.make<LinkClose>();
      // GAP-RIGHTS-7: nothing pushes a key's deletion or edit; the Mate learns of it at its next own
      // call; see docs/architecture/identity-and-access.md#gap-rights (mate-hq).
      // A refusal is where the env is read again: one that moved on dials with its new key.
      const keyRefusals = options.keyRefusal
        ? Stream.runForEach(options.keyRefusal.changes, () =>
            Effect.gen(function* () {
              if ((yield* options.readKey) !== key)
                yield* Deferred.succeed(ending, { keyChanged: true });
            }),
          )
        : Effect.never;

      const usage = options.usage ? yield* options.usage.open(send) : undefined;
      // Whether HQ said the Mate is automated, as the Mate holds it once this link asked HQ where
      // it held no word: only then are tasks reported on it.
      const automatedHere = yield* Ref.make(false);
      const automationRead = yield* Deferred.make<boolean>();
      const reportTask = (report: MateTaskReport) =>
        Effect.flatMap(Ref.get(automatedHere), (automated) =>
          automated ? send({ type: "task-state", report }) : Effect.void,
        );
      const tasks = options.tasks ? yield* options.tasks.open(reportTask, send) : undefined;
      const messages = options.messages
        ? yield* options.messages.open(send, SubscriptionRef.get(up))
        : undefined;

      const answered = yield* Deferred.make<void>();
      // HQ counts nothing the Mate says before it admitted the key with its welcome.
      const onceAnswered = <A, E>(effect: Effect.Effect<A, E>) =>
        Deferred.await(answered).pipe(Effect.andThen(effect));
      // What HQ holds of this run's up values, from its `acked`: nothing goes up before it.
      const hq: HqHolds = new Map();
      const hqAcked = yield* Deferred.make<void>();
      const onceAcked = <A, E>(effect: Effect.Effect<A, E>) =>
        Deferred.await(hqAcked).pipe(Effect.andThen(effect));
      /**
       * The version the latest value of `kind` goes up at, taken as sent, or none when HQ holds it; a
       * new one raises its version.
       */
      const offered = (kind: UpValueKind, json: string) => {
        const last = upSent.get(kind);
        const version =
          last !== undefined && last.json === json ? last.version : (last?.version ?? 0) + 1;
        if (hq.get(kind) === version) return undefined;
        upSent.set(kind, { version, json });
        hq.set(kind, version);
        return version;
      };
      /** One burst's up values, together. */
      const sendValues = (values: UpValues) =>
        valuesFrames(values).pipe(
          Effect.flatMap((frames) =>
            Effect.forEach(frames, (frame) => sendFrame(() => frame), { discard: true }),
          ),
        );
      // The up deliveries told on this link: one HQ has not acknowledged goes on each link once.
      const toldHere = new Set<string>();
      /** Every up delivery HQ has not acknowledged and this link has not told. */
      const tellUnacked = Effect.suspend(() =>
        Effect.forEach(
          [...upUnacked.values()].filter(({ delivery }) => !toldHere.has(delivery)),
          (frame) => {
            toldHere.add(frame.delivery);
            return send(frame);
          },
          { discard: true },
        ),
      );
      /**
       * zcp's runs, whole, unless HQ holds them; over a frame, the largest pages go as left out
       * (`runsWithin`), and a report that fits no frame even so is not sent.
       */
      const runsValue = (runs: RunsValue["runs"] | undefined) =>
        Effect.gen(function* () {
          if (runs === undefined) return undefined;
          const json = encodeRuns(runs);
          const last = upSent.get("runs");
          const version =
            last !== undefined && last.json === json ? last.version : (last?.version ?? 0) + 1;
          if (hq.get("runs") === version) return undefined;
          const at = Math.max(yield* Clock.currentTimeMillis, runsSentAt + 1);
          const stamp = { version, at: DateTime.formatIso(DateTime.makeUnsafe(at)) };
          const bytesOf = (sent: ReadonlyArray<HqRun>) =>
            linkFrameBytes(encodeUp({ type: "values", runs: { ...stamp, runs: sent } }));
          const sent = runsWithin(runs, (candidate) => bytesOf(candidate) <= MATE_LINK_FRAME_MAX);
          if (sent === undefined) {
            yield* Effect.logWarning("Mate runs exceed the link's byte limit", bytesOf(runs));
            return undefined;
          }
          if (sent !== runs) yield* Effect.logInfo("Mate runs sent with pages left out for size");
          const value = { ...stamp, runs: sent };
          upSent.set("runs", { version, json });
          hq.set("runs", version);
          runsSentAt = at;
          return value;
        });
      /** Says HQ's delivery `id` was worked, where it was one. */
      const ackDelivery = (id: string | undefined) =>
        id === undefined ? Effect.void : send({ type: "delivery-ack", id });
      const overviewSent = yield* Deferred.make<void>();
      const inventory =
        reportInventory === undefined
          ? Effect.never
          : Deferred.await(overviewSent).pipe(
              Effect.andThen(reportInventory.open((frame) => sendFrame(() => frame), hq)),
            );
      // Each sign-in this run watched and made no delivery of yet, then every one unacknowledged.
      const tellSignIns = (signIns: NonNullable<ZeropsHqLinkOptions["signIns"]>) =>
        Effect.gen(function* () {
          const by = yield* signIns.lastSigners;
          for (const [login, at] of Object.entries(yield* signIns.signedAt)) {
            const userId = by[login];
            if (userId === undefined || toldSignIns.get(login) === at) continue;
            const delivery = yield* options.deliveryId;
            upUnacked.set(delivery, { type: "signed-in", delivery, login, userId, at });
            toldSignIns.set(login, at);
          }
          yield* tellUnacked;
        });
      const signedIn =
        options.signIns === undefined
          ? Effect.never
          : onceAcked(
              tellSignIns(options.signIns).pipe(
                Effect.andThen(
                  Stream.runForEach(options.signIns.changes, () => tellSignIns(options.signIns!)),
                ),
              ),
            );
      const tellAttempts = (attempts: NonNullable<ZeropsHqLinkOptions["signInAttempts"]>) =>
        Effect.gen(function* () {
          for (const { id, agentId, reached, ended } of yield* attempts.ended) {
            if (toldHere.has(id)) continue;
            toldHere.add(id);
            yield* send({
              type: "sign-in-ended",
              delivery: id,
              login: agentId,
              reached,
              ended: ended.how,
              ms: ended.ms,
            });
          }
        });
      const attemptsEnded =
        options.signInAttempts === undefined
          ? Effect.never
          : onceAcked(
              tellAttempts(options.signInAttempts).pipe(
                Effect.andThen(
                  Stream.runForEach(options.signInAttempts.changes, () =>
                    tellAttempts(options.signInAttempts!),
                  ),
                ),
              ),
            );
      // HQ's word on whether the Mate is automated, asked once its welcome came while the Mate
      // holds none: a Mate made automated says so at its first link, and never asks again.
      const learnAutomated = onceAnswered(
        Effect.gen(function* () {
          const automation = options.automation;
          if (automation !== undefined && !(yield* automation.known)) {
            const record = yield* options.mateRecord ?? Effect.succeed(null);
            if (record !== null) yield* automation.heard(record);
          }
          const automated = automation === undefined ? false : yield* automation.automated;
          yield* Ref.set(automatedHere, automated);
          yield* Deferred.succeed(automationRead, automated);
        }),
      );
      // The tasks' reports, from HQ's welcome on, on the link of a Mate HQ said is automated.
      const reporting =
        tasks === undefined
          ? Effect.never
          : Deferred.await(automationRead).pipe(
              Effect.flatMap((automated) => (automated ? tasks.run : Effect.never)),
            );
      // A wake per change, the ones heard while the overview is read or held back folded into one;
      // the first looks at what HQ lacks of it.
      const woken = yield* Queue.dropping<void>(1);
      yield* Queue.offer(woken, undefined);
      // What attention and health say while the link's first report is read: it goes in the first
      // frame, beside the overview. None once that frame went; from then on each value goes at once.
      let ready: { -readonly [K in keyof UpValues]: UpValues[K] } | undefined = {};
      const telling = yield* Semaphore.make(1);
      /** One value: in the link's first frame, or at once after it. */
      const tell = (values: UpValues) =>
        Effect.suspend(() => {
          if (ready === undefined) return sendValues(values);
          Object.assign(ready, values);
          return Effect.void;
        }).pipe(telling.withPermit);
      /** What a look at the report gave, with what waited for the link's first frame. */
      const tellReport = (values: UpValues) =>
        Effect.suspend(() => {
          const waited = ready;
          ready = undefined;
          return sendValues({ ...waited, ...values });
        }).pipe(telling.withPermit);
      const overviews = Effect.forever(
        Effect.gen(function* () {
          yield* Queue.take(woken);
          const report = yield* options.report;
          // Unread, it is read again at the next change; what waited for it goes without it.
          if (Option.isNone(report)) return yield* tellReport({});
          const { summary: overview, operator, runs } = report.value;
          // One read is one burst: what moved of the summary, the operator and the runs, together.
          const values: { -readonly [K in keyof UpValues]: UpValues[K] } = {};
          const frame = summaryFrameOf(overview, summary, hq.get("summary"));
          if (frame !== undefined) {
            hq.set("summary", frame.version);
            const { type: _overview, ...member } = frame;
            values.overview = member;
          }
          const operatorVersion =
            operator === undefined ? undefined : offered("operator", encodeOperator(operator));
          if (operator !== undefined && operatorVersion !== undefined)
            values.operator = { operator, version: operatorVersion };
          const told = yield* runsValue(runs);
          if (told !== undefined) values.runs = told;
          yield* tellReport(values);
          yield* Deferred.succeed(overviewSent, undefined);
          // At most one frame per window: a change inside it waits for its end.
          yield* Effect.sleep(overviewEvery);
        }),
      );
      const heard = Stream.runForEach(options.changes, () => Queue.offer(woken, undefined));
      const health =
        options.health === undefined
          ? Effect.never
          : Stream.runForEach(options.health, (value) => {
              const version = offered("health", JSON.stringify(value));
              return version === undefined
                ? Effect.void
                : tell({ health: { health: value, version } });
            });
      const attention = Stream.runForEach(options.attention, (value) => {
        const version = offered("attention", JSON.stringify(value));
        return version === undefined
          ? Effect.void
          : tell({ attention: { attention: value, version } });
      });
      const afterState = <A>(heard: Effect.Effect<A>, wait = HQ_TASK_HOLD) =>
        Deferred.await(answered).pipe(
          Effect.timeoutOrElse({ duration: wait, orElse: () => Effect.void }),
          Effect.andThen(Deferred.isDone(answered)),
          Effect.flatMap((stated): Effect.Effect<A | undefined> =>
            stated ? heard : Effect.undefined,
          ),
        );
      const onceStated = (heard: Effect.Effect<void>) =>
        Effect.asVoid(Effect.forkChild(afterState(heard)));
      const taskFrames = yield* Semaphore.make(1);
      // Observe credentials are written in their own lane, in socket order: each one's
      // acknowledgement waits on its own file, while the frames after it do not.
      const observeFrames = yield* Semaphore.make(1);
      // Join this lane in socket order, even while waiting for HQ's welcome. Pictures or
      // receipts can wait here while the link keeps handling its welcome, pings and other frames.
      const inTaskLane = <A>(heard: Effect.Effect<A>) =>
        Effect.gen(function* () {
          const expires = (yield* Clock.currentTimeMillis) + Duration.toMillis(HQ_TASK_HOLD);
          return yield* Effect.gen(function* () {
            const remaining = expires - (yield* Clock.currentTimeMillis);
            return yield* afterState(heard, Duration.millis(Math.max(0, remaining)));
          }).pipe(taskFrames.withPermit);
        });
      const taskFrame = (heard: Effect.Effect<void>) =>
        Effect.asVoid(Effect.forkChild(inTaskLane(heard), { startImmediately: true }));
      // A stop or a newer brief invalidates even a retry that already waits in the lane.
      const awaited = new Map<
        string,
        { readonly take: number | undefined; readonly stopped: Deferred.Deferred<void> }
      >();
      const takenFrame = (
        taskId: string,
        take: number | undefined,
        receive: (again: boolean) => Effect.Effect<TakenHeard>,
      ) => {
        const brief = { take, stopped: Deferred.makeUnsafe<void>() };
        const current = () => awaited.get(taskId) === brief;
        // A stop ends one at work too, wherever it may be interrupted, before the lane goes on.
        const unlessStopped = (heard: Effect.Effect<TakenHeard>) =>
          Effect.gen(function* () {
            const working = yield* Effect.forkChild(heard, { startImmediately: true });
            const exit = yield* Effect.raceFirst(
              Fiber.await(working),
              Deferred.await(brief.stopped).pipe(
                Effect.andThen(Fiber.interrupt(working)),
                Effect.as(undefined),
              ),
            );
            return exit === undefined || !current() ? undefined : yield* exit;
          });
        const tries = Effect.gen(function* () {
          for (let tried = 0; ; tried += 1) {
            const answer = yield* inTaskLane(
              Effect.suspend((): Effect.Effect<TakenHeard | undefined> =>
                current() ? unlessStopped(receive(tried > 0)) : Effect.undefined,
              ),
            );
            if (!current()) return;
            if (answer === undefined) {
              awaited.delete(taskId);
              return;
            }
            if (answer.heard !== "not-now") {
              awaited.delete(taskId);
              if (tried > 0)
                yield* Effect.logInfo("zerops hq link: finished retrying a taken task", {
                  taskId,
                  heard: answer.heard,
                  tries: tried + 1,
                });
              return;
            }
            if (tried === 0)
              yield* Effect.logWarning("zerops hq link: retrying a taken task", {
                taskId,
                why: answer.why,
              });
            yield* Effect.sleep(TAKEN_AGAIN[Math.min(tried, TAKEN_AGAIN.length - 1)]!);
          }
        });
        return Effect.suspend(() => {
          const older = awaited.get(taskId);
          awaited.set(taskId, brief);
          if (older !== undefined && older.take !== take)
            Deferred.doneUnsafe(older.stopped, Effect.void);
          return Effect.asVoid(Effect.forkChild(tries, { startImmediately: true }));
        });
      };
      /** Ends the brief a stop is for, before the stop's turn in the lane comes. */
      const endAwaited = (taskId: string, take: number | undefined) =>
        Effect.suspend(() => {
          const brief = awaited.get(taskId);
          if (brief === undefined || (take !== undefined && brief.take !== take))
            return Effect.void;
          awaited.delete(taskId);
          return Effect.asVoid(Deferred.succeed(brief.stopped, undefined));
        });
      // A task's follow-ups enter the lane one after another, in socket order: one that waits for
      // another task's run waits here, so no stop or brief waits behind it.
      const followUps = new Map<string, Semaphore.Semaphore>();
      const followUp = (
        taskId: string,
        message: ReturnType<NonNullable<typeof tasks>["message"]>,
        delivery: Parameters<typeof ackDelivery>[0],
      ) => {
        const turn = followUps.get(taskId) ?? Semaphore.makeUnsafe(1);
        followUps.set(taskId, turn);
        return Effect.gen(function* () {
          for (;;) {
            const heard = yield* inTaskLane(message);
            // One not recorded stays owed in HQ's mailbox and is told again on the next link.
            if (heard === undefined || heard === "unrecorded") return;
            if (heard === "recorded") return yield* ackDelivery(delivery);
            yield* heard.after;
          }
        }).pipe(turn.withPermit, Effect.forkChild({ startImmediately: true }), Effect.asVoid);
      };
      // What HQ relays of the project's designs on this link: a welcome without either gets no
      // design frame.
      const relaysDesigns = yield* Deferred.make<DesignRelays>();
      const heldAt = (kind: VersionOnlyKind, version: number | undefined) =>
        version === undefined ? Effect.void : values.held(kind, version);
      const wakeLoader =
        options.loaderWake === undefined
          ? Effect.void
          : options.loaderWake.pipe(Effect.forkIn(commands), Effect.asVoid);
      /** The usage lane takes its sender once what a move of organization owes has had its pass. */
      const namesOrganization = (sender: LinkUsageSender | undefined) =>
        Effect.gen(function* () {
          const takeSender = usage?.sender(sender) ?? Effect.void;
          const leaving =
            sender?.orgId === undefined
              ? undefined
              : yield* options.organization?.(sender.orgId) ?? Effect.succeed(undefined);
          yield* leaving === undefined
            ? takeSender
            : leaving.pipe(Effect.andThen(takeSender), Effect.forkIn(commands));
        });
      /** HQ opened this link: its `welcome`. */
      const opening = (frame: Extract<KeyLinkDown, { type: "welcome" }>) =>
        // One naming the refused admission may not have heard of it: it is told again. One naming
        // another is a new admission, even of the same key.
        Effect.sync(() => {
          admitted = { admission: frame.admission, key };
          relinkSpreadMs = Math.min(frame.relinkSpreadMs, RELINK_SPREAD_BOUND_MS);
          closedOnKey = false;
          reportTo = send;
          if (refused !== frame.admission) refused = undefined;
          return refused !== undefined;
        }).pipe(
          Effect.flatMap((untold) => (untold ? send({ type: "key-refused" }) : Effect.void)),
          Effect.andThen(SubscriptionRef.set(up, true)),
          Effect.andThen(namesOrganization(frame.usage)),
          Effect.andThen(origins?.open ?? Effect.void),
          Effect.andThen(options.welcomed?.(frame.admission) ?? Effect.void),
          Effect.andThen(SubscriptionRef.set(keyVerdict, undefined)),
          Effect.andThen(Deferred.succeed(answered, undefined)),
          // HQ's standing is readable again: a change's notice that waited for it while the link
          // was down is looked at now, not at the next merge.
          Effect.andThen(messages?.standingChanged ?? Effect.void),
          // An update pressed while HQ was away waits in the loader: it goes on now, not at its timer.
          Effect.andThen(options.loaderMissedHq ?? Effect.succeed(false)),
          Effect.flatMap((missed) => (missed ? wakeLoader : Effect.void)),
          Effect.andThen(
            frame.rooms === 1 || frame.moves === 1
              ? Deferred.succeed(relaysDesigns, {
                  writes: frame.rooms === 1,
                  moves: frame.moves === 1,
                  hands: frame.rooms === 1 && frame.hands === 1,
                })
              : Effect.void,
          ),
          Effect.andThen(tasks === undefined ? Effect.void : taskFrame(tasks.letGoEnded)),
        );
      const receive = (frame: KeyLinkDown): Effect.Effect<void> => {
        switch (frame.type) {
          case "ping":
            return send({ type: "pong" }).pipe(
              Effect.andThen(origins?.ping ?? Effect.void),
              Effect.andThen(usage?.ping ?? Effect.void),
            );
          case "welcome":
            return opening(frame);
          case "owner":
            return values
              .holdOwner(frame.version, frame.userId)
              .pipe(Effect.andThen(options.owner?.(frame.userId) ?? Effect.void));
          case "chief": {
            const projectId = frame.chief?.projectId ?? null;
            // Named in the file, then rotated, then held: each rotated session's zcp reads the new
            // Chief, and a stop before the hold rotates again, never misses it.
            return (options.mateState?.chief(projectId) ?? Effect.void).pipe(
              Effect.andThen(options.chief?.(frame.version, projectId) ?? Effect.void),
              Effect.andThen(values.holdChief(frame.version, projectId)),
            );
          }
          case "delivery-ack":
            return Effect.andThen(
              Effect.sync(() => void upUnacked.delete(frame.id)),
              options.signInAttempts?.told(frame.id) ?? Effect.void,
            );
          case "build":
            // Named in the file first: the new id wakes zcp to take the build; one the file
            // could not name, or a Mate that keeps no file, is told again on the next link.
            return (
              options.mateState?.build({ id: frame.id, delivery: frame.delivery }) ??
              Effect.succeed(false)
            ).pipe(
              // Told as it is queued: a repair's build may settle the notice of what it repaired.
              Effect.tap(() => messages?.standingChanged ?? Effect.void),
              Effect.flatMap((named) => (named ? ackDelivery(frame.delivery) : Effect.void)),
            );
          case "merged":
            // Named in the file first: what moved is HQ's to answer, which zcp, woken by the new
            // id, asks, and so does a conflict notice; one the file could not name is told again.
            return (
              options.mateState?.merged({
                delivery: frame.delivery,
                repo: frame.repo,
                sha: frame.sha,
                ...(frame.stageHead === undefined ? {} : { stageHead: frame.stageHead }),
              }) ?? Effect.succeed(false)
            ).pipe(
              Effect.tap(() => messages?.standingChanged ?? Effect.void),
              Effect.tap(() => valuesMoved),
              Effect.flatMap((woken) => (woken ? ackDelivery(frame.delivery) : Effect.void)),
            );
          case "change-ended":
            // Named in the file first: zcp's preview pass, woken by the new id, deletes the change's
            // previews and releases its copies; one the file could not name is told again.
            return (
              options.mateState?.ended({
                delivery: frame.delivery,
                number: frame.number,
                state: frame.state,
              }) ?? Effect.succeed(false)
            ).pipe(
              Effect.tap(() => messages?.standingChanged ?? Effect.void),
              Effect.tap(() => options.designs?.heard(frame) ?? Effect.void),
              Effect.flatMap((woken) => {
                const draftMerged = options.draftMerged;
                if (frame.state !== "merged" || draftMerged === undefined) {
                  return woken ? ackDelivery(frame.delivery) : Effect.void;
                }
                // Off the frame loop, which its reads of HQ and the record would hold up; acked
                // once its wake is armed, and one it could not arm is told again on the next link.
                const armed = draftMerged
                  .merged(frame.number)
                  .pipe(
                    Effect.flatMap((done) =>
                      woken && done ? ackDelivery(frame.delivery) : Effect.void,
                    ),
                  );
                return Effect.asVoid(Effect.forkChild(armed, { startImmediately: true }));
              }),
            );
          case "stage":
            // Carried in the file first: zcp's preview pass, woken by the replacement, deploys the
            // commit or leaves the held stage; one the file could not carry is told again.
            return (
              options.mateState?.stage({
                delivery: frame.delivery,
                repo: frame.repo,
                stageHead: frame.stageHead,
              }) ?? Effect.succeed(false)
            ).pipe(
              Effect.tap(() => valuesMoved),
              Effect.flatMap((woken) => (woken ? ackDelivery(frame.delivery) : Effect.void)),
            );
          case "origin": {
            // Told to each conversation holding an open ask of the repository first, off the frame
            // loop, which its reads of every conversation's record would hold up; one a
            // conversation could not record, or a record unread, is told again on the next link.
            const { repo, origin, delivery } = frame;
            const told = (
              origins?.delivery({ repo, origin, delivery }) ?? Effect.succeed(false)
            ).pipe(Effect.flatMap((recorded) => (recorded ? ackDelivery(delivery) : Effect.void)));
            return Effect.asVoid(Effect.forkChild(told, { startImmediately: true }));
          }
          case "board-put": {
            // Told to its conversation off the frame loop, as the person who put it; one the
            // conversation could not record, or put before the owner was heard, is told again.
            const { type: _, ...put } = frame;
            const told = (options.boardPut?.(put) ?? Effect.succeed(false)).pipe(
              Effect.flatMap((recorded) => (recorded ? ackDelivery(frame.delivery) : Effect.void)),
            );
            return Effect.asVoid(Effect.forkChild(told, { startImmediately: true }));
          }
          case "made": {
            // Fetched, written and put in its box off the frame loop; one not taken is told again.
            const { type: _, ...made } = frame;
            const taken = (options.made?.(made) ?? Effect.succeed(false)).pipe(
              Effect.flatMap((took) => (took ? ackDelivery(frame.delivery) : Effect.void)),
            );
            return Effect.asVoid(Effect.forkChild(taken, { startImmediately: true }));
          }
          case "vault-restarted": {
            // Told to its conversation off the frame loop, as the person who saved; one the
            // conversation could not record, or told before the owner was heard, is told again.
            const { type: _, ...restarted } = frame;
            const told = (options.vaultRestarted?.(restarted) ?? Effect.succeed(false)).pipe(
              Effect.flatMap((recorded) => (recorded ? ackDelivery(frame.delivery) : Effect.void)),
            );
            return Effect.asVoid(Effect.forkChild(told, { startImmediately: true }));
          }
          case "preview-closed":
            // Named in the file first: zcp's preview pass, woken by the new id, stops the change's
            // previews; one the file could not name is told again.
            return (
              options.mateState?.closed({
                delivery: frame.delivery,
                number: frame.number,
                version: frame.version,
              }) ?? Effect.succeed(false)
            ).pipe(Effect.flatMap((woken) => (woken ? ackDelivery(frame.delivery) : Effect.void)));
          case "wake": {
            // Named in the file first: zcp's preview pass, woken by the new delivery, starts the
            // change's asleep previews or its Draft's asleep dev pools; one the file could not name
            // is told again.
            const { number, delivery, previews, branch } = frame;
            return (
              options.mateState?.wake({
                delivery,
                number,
                previews,
                branch,
              }) ?? Effect.succeed(false)
            ).pipe(Effect.flatMap((woken) => (woken ? ackDelivery(delivery) : Effect.void)));
          }
          case "acked":
            // Another run's versions name nothing this run sent.
            return Effect.suspend(() => {
              if (frame.run === run)
                for (const [kind, version] of Object.entries(frame.values))
                  hq.set(kind as UpValueKind, version);
              return Deferred.succeed(hqAcked, undefined);
            });
          case "observe-credential":
            return (options.observeCredential?.(frame.credential) ?? Effect.succeed(false)).pipe(
              Effect.tap((ok) => (ok ? heldAt("observe-credential", frame.version) : Effect.void)),
              Effect.flatMap((ok) => send({ type: "observe-credential-ack", id: frame.id, ok })),
              observeFrames.withPermit,
              Effect.forkChild({ startImmediately: true }),
              Effect.asVoid,
            );
          case "provider-keys":
            return (options.automation?.keysHeard(frame.keys, frame.model) ?? Effect.void).pipe(
              Effect.andThen(heldAt("provider-keys", frame.version)),
            );
          case "task":
            return tasks === undefined
              ? Effect.void
              : frame.taken === true
                ? takenFrame(frame.task.id, frame.take, (again) =>
                    tasks.receiveTaken(
                      takenBrief(frame),
                      options.crewsHold ?? NO_HELD_TASKS,
                      frame.crew === undefined || options.crewTakes === undefined
                        ? undefined
                        : crewTakeOf(options.crewTakes, takenBrief(frame), frame.crew),
                      again,
                    ),
                  )
                : frame.take === undefined
                  ? taskFrame(
                      tasks.receive(frame.task).pipe(Effect.andThen(ackDelivery(frame.delivery))),
                    )
                  : takenFrame(frame.task.id, frame.take, () =>
                      Effect.gen(function* () {
                        if ((yield* tasks.receive(frame.task, frame.take)) === "retry")
                          return {
                            heard: "not-now",
                            why: "the assignment is unconfirmed",
                          } as const;
                        yield* ackDelivery(frame.delivery);
                        return { heard: "sent" } as const;
                      }),
                    );
          case "task-message":
            return tasks === undefined
              ? Effect.void
              : followUp(
                  frame.taskId,
                  tasks.message(
                    frame.taskId,
                    frame.message,
                    frame.change,
                    frame.take,
                    frame.limits,
                  ),
                  frame.delivery,
                );
          case "task-stop":
            return tasks === undefined
              ? Effect.void
              : Effect.andThen(
                  endAwaited(frame.taskId, frame.take),
                  taskFrame(
                    tasks
                      .stop(frame, options.crewsLetGo ?? NOTHING_TO_LET_GO)
                      // One not ended stays owed in HQ's mailbox and is told again on the next link.
                      .pipe(
                        Effect.flatMap((ended) =>
                          ended ? ackDelivery(frame.delivery) : Effect.void,
                        ),
                      ),
                  ),
                );
          case "message":
            return messages === undefined
              ? Effect.void
              : onceStated(messages.receive(frame.message));
          case "design-change":
          case "designs-moved":
            return options.designs?.heard(frame) ?? Effect.void;
          case "message-ack":
            return messages?.ack(frame.id) ?? Effect.void;
          case "close-computers":
            return options.closeForBrowser === undefined
              ? Effect.void
              : Effect.andThen(options.closeForBrowser, ackDelivery(frame.delivery));
          case "close-session": {
            // Acknowledged once the session's connections closed.
            const ended = options.end?.({ session: frame.sessionId }) ?? Effect.void;
            return Effect.andThen(ended, ackDelivery(frame.delivery));
          }
          case "release":
            // The loader asks HQ itself; run aside, so the frames after it are not held back.
            return wakeLoader;
          case "command":
            // Run aside, past this link's end, so pings and the frames after it are not held back.
            return options.command === undefined
              ? Effect.void
              : options
                  .command(frame, (part) => stated?.(part) ?? Effect.void)
                  .pipe(
                    Effect.flatMap((result) => stated?.(result) ?? Effect.void),
                    Effect.forkIn(commands),
                    Effect.asVoid,
                  );
          default:
            return usage?.receive(frame) ?? Effect.void;
        }
      };
      /**
       * A frame the Mate cannot decode: one of a newer HQ's it reads past, but a task's is logged
       * with why and answered `failed`, so HQ and the task's source hear it was not worked, and a
       * message's is logged with what its about held and answered `message-refused`, so HQ stops
       * sending it on every link until this Mate's messages protocol rises.
       */
      const undecoded = (raw: string, error: Schema.SchemaError): Effect.Effect<void> => {
        const message = decodeNamedMessage(raw);
        if (Option.isSome(message)) {
          const { id, kind, about } = message.value.message;
          const read = refusedAboutOf(kind, about);
          return Effect.logWarning("zerops hq link: could not read a message HQ sent", {
            messageId: id,
            about: read,
            error: error.message,
          }).pipe(Effect.andThen(send({ type: "message-refused", id, about: read })));
        }
        const named = decodeNamedTask(raw);
        if (Option.isNone(named)) return Effect.void;
        const {
          task: { id: taskId },
          take,
        } = named.value;
        return Effect.logWarning("zerops hq link: could not read a task HQ sent", {
          taskId,
          error: error.message,
        }).pipe(
          Effect.andThen(
            onceStated(
              reportTask({
                taskId,
                ...(take === undefined ? {} : { take }),
                state: "failed",
                detail: UNREAD_TASK,
              }),
            ),
          ),
        );
      };
      const relay = Effect.gen(function* () {
        for (;;) {
          const event = yield* Queue.take(events);
          if (event._tag === "close") return event.close;
          if (event._tag !== "message") continue;
          const frame = event.frame;
          // The raw frame, ahead of the decode: an opening a newer HQ sent still says the link is
          // up.
          const stated =
            Result.isFailure(frame) || frame.success.type === "welcome"
              ? decodeHeardOpening(event.raw)
              : Option.none();
          if (Option.isSome(stated) && options.mateState !== undefined) {
            // zcp asks HQ at this write and not again, so it waits for the key zcp asks with.
            yield* Effect.forkScoped(
              Effect.andThen(untilContainerKey(keyStore), options.mateState.linked),
              { startImmediately: true },
            );
          }
          const takenAt = yield* Clock.currentTimeMillis;
          if (Result.isSuccess(frame)) {
            yield* receive(frame.success);
            // Where a frame's answer waits: the frames ahead of it, or its own handling.
            const doneAt = yield* Clock.currentTimeMillis;
            if (doneAt - event.at >= SLOW_FRAME_MS)
              yield* Effect.logInfo("zerops hq link: a frame was slow", {
                type: frame.success.type,
                queuedMs: takenAt - event.at,
                handledMs: doneAt - takenAt,
              });
          } else if (Option.isSome(stated)) {
            yield* Effect.logWarning("zerops hq link: could not read HQ's opening", {
              error: frame.failure.message,
            });
          } else yield* undecoded(event.raw, frame.failure);
        }
      });
      // This link carries the commands' results from HQ's welcome until it ends.
      const carrying = onceAnswered(
        Effect.acquireUseRelease(
          Effect.sync(() => {
            stated = send;
          }),
          () => Effect.never,
          () =>
            Effect.sync(() => {
              if (stated === send) stated = undefined;
            }),
        ),
      );
      const relayed = yield* Effect.forkScoped(
        Effect.raceFirst(
          Effect.raceFirst(Effect.raceFirst(relay, silence), Deferred.await(ending)),
          Effect.all(
            [
              // Before the overview: what they hold already goes in its first frame.
              onceAcked(attention),
              onceAcked(health),
              onceAcked(overviews),
              heard,
              inventory,
              signedIn,
              attemptsEnded,
              ...(usage ? [onceAnswered(usage.run)] : []),
              learnAutomated,
              // If HQ could not confirm a commit, unchanged runs give the Draft no further event.
              onceAnswered(options.draftMerged?.runsChanged ?? Effect.void),
              reporting,
              // Ends HQ has not acknowledged, from its welcome. Ends that cannot be read end this
              // link: the next one tells them again.
              ...(messages === undefined
                ? []
                : [
                    onceAnswered(messages.run).pipe(
                      Effect.catchTags({
                        EngineStoreError: () =>
                          Effect.andThen(Deferred.succeed(ending, {}), Effect.never),
                      }),
                    ),
                  ]),
              keyRefusals,
              carrying,
              ...(options.designs === undefined
                ? []
                : [Effect.flatMap(Deferred.await(relaysDesigns), options.designs.relay(send))]),
            ],
            { concurrency: "unbounded" },
          ).pipe(Effect.as(undefined)),
        ).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              if (reportTo === send) reportTo = undefined;
            }),
          ),
        ),
      );
      return Result.succeed<Link>(Fiber.join(relayed));
    });

    /** Whether a link opened, and how it closed. */
    const runOnce = Effect.scoped(
      Effect.gen(function* () {
        const opened = yield* Deferred.make<void>();
        const welcomed = yield* Deferred.make<void>();
        const run = Effect.gen(function* () {
          const link = yield* openLink({ opened, welcomed });
          if (Result.isFailure(link)) return { opened: false, ended: link.failure } as const;
          const close = yield* link.success;
          return { opened: true, close, stated: yield* Deferred.isDone(welcomed) } as const;
        });
        const handshake = Deferred.await(opened).pipe(
          Effect.andThen(Deferred.await(welcomed).pipe(Effect.timeoutOption(HQ_HANDSHAKE_BUDGET))),
          Effect.flatMap((received) =>
            Option.isSome(received)
              ? Effect.never
              : Effect.succeed({ opened: true, close: undefined, stated: false } as const),
          ),
        );
        return yield* Effect.raceFirst(run, handshake);
      }),
    );

    yield* Effect.forkScoped(
      Effect.gen(function* () {
        // A dark candidate links nothing until the loader commits it (C3c).
        yield* awaitUpdateCommitted;
        let attempt = 0;
        // The close HQ was last logged for while the Mate has not linked since, so a refused hello
        // retried forever writes one line, not one per retry.
        let warned: string | undefined;
        // Consecutive refusals since this key first needed a fresh project read.
        let refused: { count: number; revision: number; dead: boolean } | undefined;
        for (;;) {
          // A link that failed, whatever failed in it, is tried again after a growing wait: the loop
          // never ends.
          const began = yield* Clock.currentTimeMillis;
          // The store as it stood before this link read its key.
          const mark = yield* keyStore.revision;
          const ran = yield* runOnce.pipe(
            Effect.catchCause((cause) =>
              Effect.succeed({ opened: false, failed: String(Cause.squash(cause)) } as const),
            ),
          );
          if (dialOpened) unreachedSince = undefined;
          const close = "close" in ran ? ran.close : undefined;
          const heard = verdictOf(close);
          yield* SubscriptionRef.set(up, false);
          const dead = keyRefused(close);
          const recheck =
            dead ||
            (heard !== undefined && "refusal" in heard && heard.refusal === "key_without_project");
          if (dead) yield* options.end?.({ everyone: true }) ?? Effect.void;
          if (recheck) yield* stopAsking;
          const ended = "ended" in ran ? ran.ended : undefined;
          // A try that failed before HQ heard it leaves HQ nothing to log and the standing only
          // "closed": the container's log says why, once per cause.
          const unheard =
            "failed" in ran
              ? `the link failed: ${ran.failed}`
              : close === undefined && !("stated" in ran && ran.stated) && dialError !== undefined
                ? `the dial failed: ${dialError}`
                : undefined;
          if (unheard !== undefined && unheard !== warned) {
            warned = unheard;
            yield* Effect.logWarning(`zerops hq link: ${unheard}`);
          }
          yield* options.mateState?.notLinked(linkEndOf(ended, heard)) ?? Effect.void;
          if (close?.keyChanged) {
            attempt = 0;
            continue;
          }
          const planned =
            close?.code === SUPERSEDED ||
            (close?.code !== undefined && PLANNED_HANDOVER.has(close.code));
          if (ran.opened && ran.stated) warned = undefined;
          // HQ closed the link for something other than the key (a malformed hello, `1007`): the
          // standing cannot say why, so the container's log does.
          if (
            heard === undefined &&
            close?.code !== undefined &&
            close.code !== ABNORMAL &&
            !planned
          ) {
            const said = `${close.code} ${close.reason ?? ""}`;
            if (said !== warned) {
              warned = said;
              yield* Effect.logWarning("zerops hq link: HQ closed the link", {
                code: close.code,
                reason: close.reason ?? "",
              });
            }
          }
          // No answer on the key says nothing against a refusal that stands.
          if (heard !== undefined)
            yield* SubscriptionRef.update(keyVerdict, (held) =>
              "unresolved" in heard && held !== undefined && "refusal" in held ? held : heard,
            );
          const now = yield* Clock.currentTimeMillis;
          const lived = ran.opened && ran.stated ? now - began : 0;
          if (refused?.revision !== mark || lived >= REFUSED_ASK_BOUND_MS) refused = undefined;
          if (ended === "no_key") {
            // No key dialled nothing: a key comes as a write to the store or from HQ
            // (`hqKeyHttp.ts`), so the link dials the moment it lands, never after a growing wait
            // that would leave a new Mate unlinked for seconds.
            yield* keyStore.changedSince(mark);
            attempt = 0;
            continue;
          }
          if (heard !== undefined && ("refusal" in heard || refused !== undefined)) {
            // Only a 4401 keeps rechecks running through a different safety refusal.
            if (!recheck && "refusal" in heard && !refused?.dead) refused = undefined;
            if (refused !== undefined || recheck)
              refused = {
                count: (refused?.count ?? 0) + 1,
                revision: mark,
                dead: dead || refused?.dead === true,
              };
            yield* Effect.logWarning("zerops hq link: HQ did not admit the key", {
              said: "refusal" in heard ? heard.refusal : "unresolved",
              inARow: refused?.count ?? 1,
            });
            const changed = Effect.as(keyStore.changedSince(mark), false);
            const bound = "refusal" in heard ? REFUSED_DIAL_BOUND_MS : REFUSED_ASK_BOUND_MS;
            const taken = yield* refused === undefined
              ? changed
              : Effect.raceFirst(
                  changed,
                  Effect.as(zeropsTakesRefusedKey(refused.count, bound), true),
                );
            if (taken)
              yield* Effect.logInfo("zerops hq link: Zerops takes the refused key, dialling HQ");
            attempt = 0;
            continue;
          }
          // HQ handed over a link it admitted: nothing failed, so the Mate dials its other process
          // after a random wait within the relink spread HQ's welcome named, so a drain's Mates do not
          // reach the new process at once.
          if (ran.opened && ran.stated && planned && close?.code !== SUPERSEDED) {
            attempt = 0;
            yield* Effect.sleep(Duration.millis(yield* Random.nextIntBetween(0, relinkSpreadMs)));
            continue;
          }
          if (!dialOpened && ended !== "no_public_origin") {
            unreachedSince ??= began;
            if (yield* dialsFast) {
              const shortest = delays[0] ?? 1_000;
              const spread = yield* Random.nextIntBetween(0, Math.floor(shortest / 4));
              yield* Effect.sleep(Duration.millis(Math.max(0, shortest - (now - began)) + spread));
              continue;
            }
          }
          // Only an admitted link that stayed up, or one the Mate's own newer link superseded, resets
          // the wait. A handover of a link HQ never admitted climbs like a failure: an HQ that keeps
          // closing links must not be redialled by every Mate at the shortest wait.
          attempt = close?.code === SUPERSEDED || lived >= LINK_STABLE_MS ? 0 : attempt + 1;
          const delay = delays[Math.min(Math.max(attempt - 1, 0), delays.length - 1)] ?? 1_000;
          // Up to a quarter more, so Mates that lost one HQ do not all knock on the next at once; an
          // admitted link that dropped (a balancer's cut ends every Mate's at once) up to the relink spread.
          const dropped = ran.opened && ran.stated && close?.code === ABNORMAL;
          const spread = yield* Random.nextIntBetween(
            0,
            Math.max(Math.floor(delay / 4), dropped ? relinkSpreadMs : 0),
          );
          yield* Effect.sleep(Duration.millis(delay + spread));
        }
      }),
    );

    return ZeropsHqLink.of({
      standing: Effect.gen(function* () {
        if (options.publicOrigin === undefined) {
          return { kind: "not-linked", withheld: "no_public_origin" } as const;
        }
        const word = yield* SubscriptionRef.get(keyVerdict);
        if (word !== undefined && "refusal" in word)
          return { kind: "not-linked", refusal: word.refusal } as const;
        if (yield* SubscriptionRef.get(up)) return { kind: "linked" } as const;
        return word === undefined
          ? ({ kind: "not-linked" } as const)
          : ({ kind: "not-linked", unresolved: true } as const);
      }),
      changes: Stream.merge(
        Stream.map(SubscriptionRef.changes(up), () => undefined),
        Stream.map(SubscriptionRef.changes(keyVerdict), () => undefined),
      ),
    });
  });

/** The longest relink spread the Mate takes from a welcome: within HQ's 60 s relink grace. */
const RELINK_SPREAD_BOUND_MS = 30_000;
/** Between two `key-refused` reports: HQ asks Zerops on each, and a dead key fails every request. */
const KEY_REFUSED_PAUSE = Duration.seconds(10);
/** How long dials that never reach HQ repeat at the shortest wait. */
const UNREACHED_FAST_MS = 60_000;
/** Time for such a dial's socket to open; after that minute it is {@link HQ_HANDSHAKE_BUDGET}. */
const FAST_DIAL_OPENS_WITHIN = Duration.seconds(4);
/** Time after the socket opens for HQ to admit the key and send its welcome. */
const HQ_HANDSHAKE_BUDGET = Duration.seconds(30);
/** How long an admitted link must stay up before the next reconnect starts from the shortest wait. */
const LINK_STABLE_MS = 30_000;
/** The wait before a Mate whose key HQ refused first asks Zerops whether it takes the key. */
const REFUSED_FIRST_ASK_MS = 60_000;
/** The longest wait between two of those questions while Zerops does not take it; a link that stood as long starts the waits over. */
const REFUSED_ASK_BOUND_MS = 10 * 60_000;
/** The longest wait between two dials of a key Zerops takes and HQ refuses. */
const REFUSED_DIAL_BOUND_MS = 60 * 60_000;
/**
 * How long a task told before HQ's welcome on a link waits for it; HQ tells a task again
 * when the Mate has not answered it.
 */
const HQ_TASK_HOLD = Duration.seconds(30);
/** The waits between the tries of a taken brief the Mate cannot take in now; the last one repeats. */
const TAKEN_AGAIN = [Duration.seconds(5), Duration.seconds(30), Duration.minutes(1)];
/** How long the policy question waits; past it the update is postponed. */

/**
 * The link inside a Zerops container; elsewhere, none: the Mate is never linked. The overview is of the project at the workspace root (the threads the
 * stand-up and every client open the Mate to), looked at again whenever one of its feeds moves. The crew
 * engine's snapshot is handed in by the layer that composes crew mode (`zeropsFeedsLayer.ts`): only
 * the wiring reaches into `zerops/crew`.
 */
export const layer = (
  crew: OverviewSources["crew"] & {
    /** The Board tasks the Mate's crews hold now, and how (`CrewEngine.heldTasks`). */
    readonly heldTasks?: Effect.Effect<ReadonlyMap<string, TaskHeldByCrew>>;
    /** The Mate's crews let go of a task HQ stopped (`CrewEngine.letGoOfTask`). */
    readonly letGoOfTask?: (task: string, take?: number) => Effect.Effect<boolean>;
    /** A person's Take onto a crew starts that crew on it (`CrewEngine.giveTakenTask`). */
    readonly giveTakenTask?: TakenCrewGive;
  },
) =>
  Layer.effect(
    ZeropsHqLink,
    Effect.gen(function* () {
      const config = yield* ServerConfig;
      const paths = yield* Path.Path;
      const fs = yield* FileSystem.FileSystem;
      const providers = yield* ProviderInstances;
      const settings = yield* ServerSettingsService;
      // Separate home database: capture IO cannot lock the orchestration event store.
      // Admission waits for a subscribed capture service, including across storage recovery.
      const usage = yield* makeUsageCapture(paths.join(config.stateDir, "usage.sqlite"));
      const zerops = config.zerops;
      if (zerops === undefined) {
        return ZeropsHqLink.of({
          standing: Effect.succeed({ kind: "not-linked" }),
          changes: Stream.empty,
        });
      }
      const key = yield* ZeropsMateKey;
      const connections = yield* ZeropsConnections;
      const observeCredential = yield* ZeropsObserveCredentialFile;
      const signIns = yield* ZeropsSignIns;
      const signInAttempts = yield* ZeropsSignInAttempts;
      const owner = yield* ZeropsMateOwner;
      const linkValues = yield* ZeropsLinkValues;
      const secureRandom = yield* SecureRandom.SecureRandom;
      // The engine's conversations are the chats: V1's projections (a thread left running at the
      // flip among them) are never read.
      const attention = yield* ZeropsMateAttention;
      const engine = yield* MateEngine;
      const cli = yield* ZeropsCli;
      const chats = chatsSource(
        engine,
        // The revision an engine row carries: the attention's source, as the engine wire's.
        Effect.map(attention.current, ({ source }) => source),
      );
      const descriptor = yield* (yield* ServerEnvironment).getDescriptor;
      const update = yield* ZeropsMateUpdate;
      const zcpStatus = yield* ZeropsZcpStatus;
      // Whether a run or a crew's work on a copy works and since when, from the engine's record, read
      // again each time a run starts, waits on its person, resumes or settles, and each time a crew
      // asks for work or records its outcome; the file carries it from its first write.
      const turn = engine.turn;
      const mateState =
        zerops.mateStateFile === undefined
          ? undefined
          : yield* makeMateStateFile(
              zerops.mateStateFile,
              turn === undefined ? undefined : yield* turn,
              linkValues.kept.chief?.projectId,
            );
      if (mateState !== undefined && turn !== undefined)
        // Read once more as it subscribes: a run that started or settled since the first read.
        yield* Stream.merge(Stream.succeed(undefined), engine.turnChanges ?? Stream.empty).pipe(
          Stream.mapEffect(() => turn),
          Stream.runForEach((read) => (read === undefined ? Effect.void : mateState.turn(read))),
          Effect.forkScoped,
        );
      const relaysRuns = zcpStatus.named;
      const hqState = yield* ZeropsMateState;
      const draftMerged = yield* makeDraftMerged({
        engine,
        state: hqState.current,
        mainBranches: hqState.mainBranches,
        runs: Effect.map(zcpStatus.current, (status) => status?.runs),
      });
      if (relaysRuns) {
        // Read once as it subscribes: main's previews that settled while the server was down.
        const runsMoved = yield* zcpStatus.changes;
        yield* Stream.merge(
          Stream.succeed(undefined),
          Stream.fromEffectRepeat(runsMoved.next),
        ).pipe(
          Stream.runForEach(() => draftMerged.runsChanged),
          Effect.forkScoped,
        );
      }
      // The open asks for a value, checked when what they depend on moved and as a person opens one.
      const valuesMoved = yield* Queue.sliding<void>(1);
      if (engine.valueAsks !== undefined) {
        const checkValues = makeAskedValues({
          asks: engine.valueAsks,
          held: cli.askHeld,
          deliver: engine.deliver,
        });
        yield* Stream.merge(
          Stream.map(Stream.fromQueue(valuesMoved), () => undefined),
          engine.opened ?? Stream.empty,
        ).pipe(Stream.runForEach(checkValues), Effect.forkScoped);
        if (relaysRuns) {
          // Read once as it subscribes: what moved while the server was down.
          const runsMoved = yield* zcpStatus.changes;
          yield* Stream.merge(
            Stream.succeed(undefined),
            Stream.fromEffectRepeat(runsMoved.next),
          ).pipe(
            Stream.mapEffect(() => Effect.map(zcpStatus.current, (now) => mainRunsKey(now?.runs))),
            Stream.changes,
            Stream.runForEach(() => Queue.offer(valuesMoved, undefined)),
            Effect.forkScoped,
          );
        }
      }
      const messages = yield* ZeropsMateMessages;
      const computers = yield* ZeropsComputerDoors;
      const feed = yield* mateOverviewFeed({
        computers,
        providers: {
          probes: providers.probes,
          // Unread, the overview is not sent: never a Mate told to wait for its person's sign-in.
          defaultModel: settings.getSettings.pipe(
            Effect.map((current) => current.defaultModelSelection),
          ),
          changes: Stream.mergeAll<unknown, never, never>(
            [providers.changes, providers.probeChanges, settings.streamChanges],
            { concurrency: "unbounded" },
          ),
        },
        environmentId: descriptor.environmentId,
        serverVersion: descriptor.serverVersion,
        chats: chats.current,
        crew,
        agentAuth: yield* ZeropsAgentAuth,
        agentLogin: yield* ZeropsAgentLogin,
        lastSigners: signIns.lastSigners,
        signedAt: signIns.signedAt,
        logins: yield* ZeropsLogins,
        update,
        domainEvents: chats.domainEvents,
        connections,
        engine: chats.engine,
        ...(!relaysRuns
          ? {}
          : {
              zcpStatus: {
                read: Effect.map(zcpStatus.current, (status) => status ?? null),
                changes: Stream.fromEffectRepeat((yield* zcpStatus.changes).next),
              },
            }),
        setupMarker: readServiceVariableKeys(zerops.envStorePath).pipe(
          Effect.map(hasSetupMarker),
          Effect.provideService(FileSystem.FileSystem, fs),
        ),
        // Here `runExecCommand` runs: the link exists only in a Zerops environment.
        command: { protocol: LINK_COMMAND_PROTOCOL },
        messages: { protocol: MATE_MESSAGES_PROTOCOL },
        answersMates: { read: messages.answersMates, changes: owner.changes },
        board: { protocol: MATE_BOARD_PROTOCOL },
        // Previews only while zcp reads HQ's deliveries from the state file and its runs go up.
        ...(mateState === undefined || !relaysRuns
          ? {}
          : { previews: Effect.map(update.observation, ({ previews }) => previews) }),
        changesProtocol: Effect.map(update.observation, ({ changesProtocol }) => changesProtocol),
      });
      const ticketDoor = yield* ZeropsTicketDoor;
      const automation = yield* ZeropsAutomation;
      const offboarding = yield* ZeropsOffboarding;
      const makes = yield* DesignMakes;
      /** The organization a move there was last forgotten for: a repeated welcome keeps its keys. */
      let forgottenFor: string | undefined;
      return yield* makeZeropsHqLink({
        hqOrigin: zerops.hqOrigin,
        serviceId: zerops.serviceId ?? zerops.hostname ?? "",
        serverVersion: descriptor.serverVersion,
        publicOrigin: zerops.publicOrigin,
        // Read past the cache on every dial: a key zcp rewrote is the one the next link presents.
        readKey: Effect.andThen(key.invalidate, key.read),
        ...(key.refusal === undefined ? {} : { keyRefusal: key.refusal }),
        keyStore: key,
        zeropsTakesKey: (yield* ZeropsProjectFeed).takesKey,
        connect: connectLinkSocket,
        toldToStop: (yield* ZeropsToldToStop).told,
        end: connections.end,
        closeForBrowser: computers.closeForBrowser,
        welcomed: (admission) =>
          Effect.andThen(connections.welcomed(admission), ticketDoor.refreshKeys).pipe(
            // What HQ makes for the Mate is read again on every link: a long HQ stop loses no box.
            Effect.andThen(Effect.forkDetach(makes.restore)),
          ),
        organization: (orgId) =>
          offboarding.organizationHeard(orgId).pipe(
            Effect.tap((leaving) => {
              if (leaving === undefined || forgottenFor === orgId) return Effect.void;
              forgottenFor = orgId;
              return automation.forget;
            }),
          ),
        // HQ's `owner` value is where the Mate learns whose it is: the one source behind `ZeropsMateOwner`.
        owner: owner.named,
        values: linkValues,
        run: yield* secureRandom.uuidV4().pipe(Effect.orDie),
        deliveryId: secureRandom.uuidV4().pipe(Effect.orDie),
        signIns,
        signInAttempts,
        observeCredential: observeCredential.write,
        ...(mateState === undefined ? {} : { mateState }),
        draftMerged,
        valuesMoved: Effect.asVoid(Queue.offer(valuesMoved, undefined)),
        ...(engine.originAsks === undefined
          ? {}
          : {
              origins: {
                asks: engine.originAsks,
                opened: engine.originOpened ?? Stream.empty,
                current: hqState.current,
                deliver: engine.deliver,
                unkept: unkeptRefusal,
              },
            }),
        boardPut: makeBoardPut({ owner: owner.owner, deliver: engine.deliver }),
        made: makes.delivered,
        vaultRestarted: makeVaultRestarted({
          owner: owner.owner,
          projectId: zerops.projectId,
          deliver: engine.deliver,
        }),
        observeFingerprint: observeCredential.fingerprint,
        // Becoming or no longer being the Chief rotates every session, so each runs a fresh zcp.
        chief: (yield* makeChiefRestart({
          conversations: Effect.map(engine.conversations, ({ views, unread, complete }) => {
            const ids = [...views.map((view) => view.conversationId), ...unread];
            return ids.length === 0 && !complete ? undefined : ids;
          }),
          commits: engine.changes,
          deliver: engine.deliver,
          projectId: zerops.projectId,
          kept: Option.fromNullishOr(linkValues.kept.chief),
        })).heard,
        automation,
        mateRecord: hqState.current,
        tasks: yield* ZeropsTasks,
        crewsHold: crew.heldTasks ?? NO_HELD_TASKS,
        crewsLetGo: crew.letGoOfTask ?? NOTHING_TO_LET_GO,
        ...(crew.giveTakenTask === undefined ? {} : { crewTakes: crew.giveTakenTask }),
        messages,
        designs: yield* DesignLink,
        command: yield* makeLinkCommands,
        loaderWake: makeLoaderWake(yield* ProcessRunner.ProcessRunner),
        loaderMissedHq: loaderMissedHq(loaderAttempt()?.statePath),
        attention: attention.changes,
        health: attention.healthChanges,
        inventory: {
          // zcp's answers start a process each: they wait for the server to accept commands.
          status: (yield* BackgroundPolicy.BackgroundPolicy).startupSettled.pipe(
            Effect.andThen(cli.mateStatus({ local: true })),
            Effect.orElseSucceed(() => undefined),
          ),
          read: cli.inventory,
          writers: inventoryWritersOf(engine, crew.inventory?.snapshot ?? Effect.succeed([])),
          changes: Stream.mergeAll(
            [
              engine.inventoryChanges ?? Stream.empty,
              crew.inventory?.changes ?? Stream.empty,
              Stream.as(cli.leaseAnswers, "refresh" as const),
            ],
            { concurrency: "unbounded" },
          ),
        },
        usage,
        ...feed,
      });
    }),
  ).pipe(Layer.provide(ProcessRunner.layer));
