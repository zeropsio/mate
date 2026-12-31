/**
 * Zerops feeds — the additive contract slice the Zerops-aware client renders from.
 *
 * **lifecycle** (`ZeropsLifecycle`) — where the agent is, reduced per thread
 * from the `workflow.StateEnvelope` that zcp's workflow-aware tool results
 * carry. One per thread. What exists in the Zerops project is no longer a
 * server feed: the client reads it directly with its own Zerops token and
 * projects it client-side (`packages/client-runtime/src/zerops/topology.ts`).
 *
 * Nothing here mutates: the client renders state, the agent mutates through MCP.
 *
 * ## Why the enum-shaped fields are plain strings
 *
 * `ZeropsStateEnvelope` mirrors a Go type owned by another repo (`zcp`,
 * `internal/workflow/envelope.go`) that gains values independently of this
 * build — `phase` gained `launch-production-active` that way. A
 * `Schema.Literals` union would make the *whole* envelope undecodable the first
 * time zcp ships a new value, taking the strip down over a field the client
 * could have ignored. So every open vocabulary decodes as a string and the
 * known values ship beside it as a `KNOWN_*` const array for the client to
 * switch on with a default branch. Same reasoning for the timestamps zcp
 * produces: they stay strings (`IsoDateTime`), while timestamps this server
 * mints are `Schema.DateTimeUtc`.
 */
import * as Schema from "effect/Schema";

import {
  ForwardCompatibleArray,
  ForwardCompatibleOptional,
  IsoDateTime,
  PositiveInt,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ZeropsUserId } from "./auth.ts";
import { ChangeStartVersion, LeaseAlias } from "./orchestration.ts";
import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ProviderInstanceId,
} from "./providerInstance.ts";
import { ServerProviderAuthStatus } from "./server.ts";
import { TerminalSessionInput } from "./terminal.ts";

// ---------------------------------------------------------------------------
// StateEnvelope mirror — zcp `internal/workflow/envelope.go`
// ---------------------------------------------------------------------------

export const ZeropsEnvelopeProject = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
export type ZeropsEnvelopeProject = typeof ZeropsEnvelopeProject.Type;

export const ZeropsEnvelopeSelfService = Schema.Struct({
  hostname: Schema.String,
});
export type ZeropsEnvelopeSelfService = typeof ZeropsEnvelopeSelfService.Type;

/** One stage of a dev service's pair — zcp `docs/spec-mate.md` §2.8a.3. */
export const ZeropsStageRef = Schema.Struct({
  hostname: Schema.String,
  /** Absent while zcp has not resolved the stage's setup. */
  setup: Schema.optional(Schema.String),
  /** The application part the stage serves ("box"), as its leases name it; absent from older zcp. */
  part: Schema.optional(Schema.String),
});
export type ZeropsStageRef = typeof ZeropsStageRef.Type;

/**
 * One dev server as zcp read it from the dev service's supervisor —
 * zcp `docs/spec-mate.md` §2.8a.3.
 */
export const ZeropsDevServer = Schema.Struct({
  name: Schema.String,
  /** Absent for a server without a listener (a worker). */
  port: Schema.optional(Schema.Number),
  /** Only when the dev setup's port has HTTP support and the subdomain is enabled. */
  url: Schema.optional(Schema.String),
  status: Schema.String,
  readAt: IsoDateTime,
  /** zcp's HTTP probe of this port, only when the call that read it probed it. */
  verify: Schema.optional(
    Schema.Struct({
      ok: Schema.Boolean,
      httpStatus: Schema.optional(Schema.Number),
      at: IsoDateTime,
    }),
  ),
  /** The supervisor's last process end, when set. */
  lastExit: Schema.optional(
    Schema.Struct({
      code: Schema.optional(Schema.Number),
      signal: Schema.optional(Schema.String),
      at: IsoDateTime,
    }),
  ),
});
export type ZeropsDevServer = typeof ZeropsDevServer.Type;

/**
 * A dev service zcp holds in place while work moves around it — `for` names
 * the work (`pool-migrate`: a repository moving onto dev pools). Nothing is
 * meant to run on it while it is held.
 */
export const ZeropsStandIn = Schema.Struct({ for: Schema.String });
export type ZeropsStandIn = typeof ZeropsStandIn.Type;

/**
 * The ACTIVE app version a pair's stage runs, on a Mate's envelope only — zcp `docs/spec-mate.md`
 * §1.7. Never a version building, waiting or failed.
 */
export const ZeropsStageVersion = Schema.Struct({
  id: Schema.String,
  /** The whole commit a zcp commit deploy built it from; absent on every other version. */
  commit: Schema.optional(Schema.String),
  /** When Zerops created it (RFC 3339). */
  at: IsoDateTime,
});
export type ZeropsStageVersion = typeof ZeropsStageVersion.Type;

/** One service's point-in-time lifecycle state — `workflow.ServiceSnapshot`. */
export const ZeropsServiceSnapshot = Schema.Struct({
  hostname: Schema.String,
  typeVersion: Schema.String,
  runtimeClass: Schema.String,
  status: Schema.String,
  bootstrapped: Schema.Boolean,
  deployed: Schema.optional(Schema.Boolean),
  resumable: Schema.optional(Schema.Boolean),
  mode: Schema.optional(Schema.String),
  closeDeployMode: Schema.optional(Schema.String),
  gitPushState: Schema.optional(Schema.String),
  buildIntegration: Schema.optional(Schema.String),
  remoteUrl: Schema.optional(Schema.String),
  feedsProduction: Schema.optional(Schema.Array(Schema.String)),
  setupName: Schema.optional(Schema.String),
  /**
   * The pair's stages. Mate pairs from them only on a pool's snapshot, a part
   * migrated to a dev pool; a dev service's pair comes from the tier (§2.8a.3).
   */
  stages: Schema.optional(Schema.Array(ZeropsStageRef)),
  /**
   * The dev servers zcp read in this call. Absent means not read, never none
   * running; a server this build cannot read is dropped, not the snapshot.
   */
  devServers: Schema.optional(ForwardCompatibleArray(ZeropsDevServer)),
  /** Present while zcp holds this dev service as a stand-in; absent otherwise. */
  standIn: Schema.optional(ZeropsStandIn),
  /**
   * A stage's running version. Absent means not read (no ACTIVE version with code, Zerops did not
   * answer, an older zcp); one this build cannot read is dropped, not the snapshot.
   */
  version: ForwardCompatibleOptional(ZeropsStageVersion),
});
export type ZeropsServiceSnapshot = typeof ZeropsServiceSnapshot.Type;

export const ZeropsWorkSession = Schema.Struct({
  intent: Schema.String,
  services: Schema.Array(Schema.String),
  /** hostname → `required | deferred | out-of-scope`. Absent entry means required. */
  roles: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  createdAt: IsoDateTime,
  closedAt: Schema.optional(IsoDateTime),
  closeReason: Schema.optional(Schema.String),
});
export type ZeropsWorkSession = typeof ZeropsWorkSession.Type;

export const ZeropsRecipeMatch = Schema.Struct({
  slug: Schema.String,
  title: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  confidence: Schema.Number,
  importYaml: Schema.optional(Schema.String),
  mode: Schema.optional(Schema.String),
  repo: Schema.optional(Schema.String),
  guiSlug: Schema.optional(Schema.String),
});
export type ZeropsRecipeMatch = typeof ZeropsRecipeMatch.Type;

export const ZeropsBootstrapSession = Schema.Struct({
  route: Schema.String,
  step: Schema.optional(Schema.String),
  intent: Schema.optional(Schema.String),
  recipeMatch: Schema.optional(ZeropsRecipeMatch),
  closed: Schema.optional(Schema.Boolean),
});
export type ZeropsBootstrapSession = typeof ZeropsBootstrapSession.Type;

/** The states of a lease zcp no longer holds: released, lost, or reserved with no record of zcp's. */
const ENDED_ZEROPS_LEASE_STATES: ReadonlySet<string> = new Set([
  "released",
  "lost",
  "unknown-holder",
]);

/** Whether zcp still holds a lease in this state: any state but an ended one, a new one included. */
export const isZeropsLeaseHeld = (state: string): boolean => !ENDED_ZEROPS_LEASE_STATES.has(state);

/**
 * The branch whose group a lease is of: the leases zcp holds of one repository and branch are one
 * group, one per part's pool (zcp `docs/spec-workflows.md` §8 DP-17), and a lease of no branch is
 * of `main`'s.
 */
export const zeropsLeaseGroupBranch = (branch: string | null | undefined): string =>
  branch === null || branch === undefined || branch === "" ? "main" : branch;

/** A repository's address as zcp keys it (`topology.CanonicalRepoURL`): no `.git`, no trailing slash. */
const canonicalZeropsRepo = (address: string): string =>
  address
    .trim()
    .replace(/\/$/u, "")
    .replace(/\.git$/u, "")
    .replace(/\/$/u, "");

/**
 * Whether two addresses name one repository, as zcp compares them (`topology.SameRepoURL`): equal in
 * canonical form but for case, which hosts like GitHub ignore in the host, owner and name.
 */
export const sameZeropsRepo = (left: string, right: string): boolean => {
  const canonical = canonicalZeropsRepo(left);
  return canonical !== "" && canonical.toLowerCase() === canonicalZeropsRepo(right).toLowerCase();
};

/** What a lease's group is keyed by: its branch, and the repository zcp names (`repo`) when it does. */
export interface ZeropsLeaseGroupKey {
  readonly branch?: string | null | undefined;
  readonly repo?: string | undefined;
}

const namedRepo = (repo: string | undefined): string | undefined =>
  repo === undefined || repo.trim() === "" ? undefined : repo;

/**
 * Whether two leases, or a binding and a lease, are of one group — the leases zcp holds of one
 * repository and branch (zcp `docs/spec-workflows.md` §8 DP-17): two apps of one Mate both on
 * `main` hold two groups. One that names no repository (a zcp, a record or a binding older than
 * `repo`) is grouped by its branch alone.
 */
export const sameZeropsLeaseGroup = (
  left: ZeropsLeaseGroupKey,
  right: ZeropsLeaseGroupKey,
): boolean => {
  if (zeropsLeaseGroupBranch(left.branch) !== zeropsLeaseGroupBranch(right.branch)) return false;
  const leftRepo = namedRepo(left.repo);
  const rightRepo = namedRepo(right.repo);
  return leftRepo === undefined || rightRepo === undefined || sameZeropsRepo(leftRepo, rightRepo);
};

/**
 * What zcp read of a lease's checkout and preview — zcp `topology.LeaseActivity` (zcp
 * `docs/spec-workflows.md` §8 DP-21). Times are RFC 3339 UTC. A fact zcp did not read is absent,
 * never a zero, and `note` says why; one with no `readAt` is a lease zcp did not read at all.
 */
export const ZeropsLeaseActivity = Schema.Struct({
  /** The checkout's last change: a commit, a checkout, or a modified or untracked file. */
  lastChangeAt: Schema.optional(IsoDateTime),
  /** When the preview took its last connection; absent until one came. */
  previewLastConnAt: Schema.optional(IsoDateTime),
  /** The preview's open connections at `readAt`; above 0, someone may be looking at it. */
  previewOpenConns: Schema.optional(Schema.Number),
  acquiredAt: Schema.optional(IsoDateTime),
  /** When zcp read these facts. */
  readAt: Schema.optional(IsoDateTime),
  /** What could not be read, and why. */
  note: Schema.optional(Schema.String),
});
export type ZeropsLeaseActivity = typeof ZeropsLeaseActivity.Type;

/**
 * What releasing a lease would lose, as zcp's release guard reads it — zcp `topology.LeaseUnsaved`:
 * uncommitted and untracked files git does not ignore, and commits on no remote branch. Files git
 * ignores and stashes are never in it.
 */
export const ZeropsLeaseUnsaved = Schema.Struct({
  /** The first `git status --porcelain` lines; absent for a clean checkout. */
  files: Schema.optional(ForwardCompatibleArray(Schema.String)),
  /** Every `git status --porcelain` line, `files` included. */
  fileCount: Schema.Number,
  unpushedCommits: Schema.Number,
});
export type ZeropsLeaseUnsaved = typeof ZeropsLeaseUnsaved.Type;

/** Where zcp cut a new branch and which accepted changes it left out. */
export const ZeropsLeaseStart = Schema.Struct({
  base: Schema.optionalKey(ChangeStartVersion),
  without: Schema.Array(PositiveInt),
});
export type ZeropsLeaseStart = typeof ZeropsLeaseStart.Type;

/**
 * One pool container this project's zcp holds a lease on (`zerops_lease`) — zcp
 * `workflow.LeaseSnapshot`. zcp mounts it at `/var/www/<alias>` and checks `branch` out there.
 */
export const ZeropsLease = Schema.Struct({
  alias: LeaseAlias,
  pool: Schema.String,
  /** Absent for a lease acquired for no branch. */
  branch: Schema.optional(Schema.String),
  containerHostname: Schema.optional(Schema.String),
  state: Schema.String,
  /** The state is zcp's own record's: the pool's orchestrator did not answer. */
  unverified: Schema.optional(Schema.Boolean),
  /** When `unverified` was said: only a later word of zcp's status file clears it. */
  unverifiedAt: Schema.optional(Schema.String),
  /**
   * When zcp acquired the lease (RFC 3339), from its record; absent for one it has no record of.
   * Of the leases of one repository and branch, the earliest acquired is the one a conversation is
   * bound to next when the lease it was bound to ends.
   */
  acquiredAt: Schema.optional(Schema.String),
  /**
   * The repository the lease's group is keyed by beside `branch`, canonical and credential-free;
   * absent for one zcp has no record of, or a record older than it. Two apps of one Mate both on
   * `main` hold leases of one branch: their repositories tell the groups apart.
   */
  repo: Schema.optional(Schema.String),
  /** The task zcp keeps on this lease after the Mate tells it. */
  task: Schema.optional(TrimmedNonEmptyString),
  start: ForwardCompatibleOptional(ZeropsLeaseStart),
  /**
   * The dev servers zcp read on the lease's supervisor, only on a `zerops_dev_server` call for its
   * alias (the preview server's `url` is the pool's per-port subdomain). Absent means not read in
   * this call, never none running; a server this build cannot read is dropped, not the lease.
   */
  devServers: Schema.optional(ForwardCompatibleArray(ZeropsDevServer)),
  /**
   * When zcp last read the lease's dev servers (RFC 3339): from zcp's release that sends their last
   * read on every call, where a newer read is told from an older one. Absent from an older zcp.
   */
  devServersReadAt: Schema.optional(Schema.String),
  /** The application part the lease serves ("web"); absent where zcp names none. */
  part: Schema.optional(Schema.String),
  /** The hostname of that part's stage, which runs what is merged; absent where zcp names none. */
  stage: Schema.optional(Schema.String),
  /**
   * What zcp read of the lease's checkout and preview, and what a release would lose there — only
   * on a `zerops_lease` call that read them (`action=status`). Absent means not read in this call,
   * never no activity or nothing unsaved; one this build cannot read is dropped, not the lease.
   */
  activity: ForwardCompatibleOptional(ZeropsLeaseActivity),
  unsaved: ForwardCompatibleOptional(ZeropsLeaseUnsaved),
  /**
   * Why the lease's container did not answer a call's read over ssh — its process limit, or ssh
   * not reaching it — as zcp says it (zcp `docs/spec-workflows.md` §8 DP-21). Absent when it
   * answered or was not read; it is still zcp's lease.
   */
  notAnswering: Schema.optional(Schema.String),
});
export type ZeropsLease = typeof ZeropsLease.Type;

export const LeaseTaskRefusal = Schema.Literals(["lease_not_found", "task_differs"]);

/** What one tell of a lease's task established. A saved task can outlast an unconfirmed open. */
export type LeaseTaskResult =
  | {
      readonly outcome: "told";
      readonly opened?: { readonly repo: string; readonly number: number };
      readonly openUnconfirmed?: true;
    }
  | { readonly outcome: "refused"; readonly code: typeof LeaseTaskRefusal.Type }
  | { readonly outcome: "failed"; readonly reason: string }
  | { readonly outcome: "unreachable"; readonly reason: string };

/**
 * What one tell of an origin kept in Mate outside GitHub established (`zcp origin answered`):
 * `ended` false when zcp held no open ask of it, the answer kept either way; zcp's refusal code
 * (`on_github`, `ask_differs`).
 */
export type OriginAnsweredResult =
  | { readonly outcome: "told"; readonly ended: boolean }
  | { readonly outcome: "refused"; readonly code: string }
  | { readonly outcome: "failed"; readonly reason: string }
  | { readonly outcome: "unreachable"; readonly reason: string };

/**
 * What one tell of a declined value established (`zcp ask declined`): `declined` false when zcp
 * held no open ask of it. An older zcp, which knows no such call, is `failed`.
 */
export type ValueDeclinedResult =
  | { readonly outcome: "told"; readonly declined: boolean }
  | { readonly outcome: "failed"; readonly reason: string }
  | { readonly outcome: "unreachable"; readonly reason: string };

/**
 * `workflow.StateEnvelope` — the state zcp computes once per workflow-aware
 * tool result and ships inside the result text as a fenced `json zcp-envelope`
 * block. Contract: zcp `docs/spec-mate.md` §1.
 *
 * `services` decodes through {@link ForwardCompatibleArray}: a snapshot this
 * build cannot decode is dropped rather than failing the envelope, so one
 * unfamiliar service never blanks the whole strip.
 */
export const ZeropsStateEnvelope = Schema.Struct({
  phase: Schema.String,
  environment: Schema.String,
  idleScenario: Schema.optional(Schema.String),
  exportStatus: Schema.optional(Schema.String),
  selfService: Schema.optional(ZeropsEnvelopeSelfService),
  project: ZeropsEnvelopeProject,
  services: ForwardCompatibleArray(ZeropsServiceSnapshot),
  /**
   * The pool containers zcp holds leases on. Absent means not read (a zcp that predates leases),
   * never none; `[]` is none. A lease this build cannot read is dropped, not the envelope.
   */
  leases: Schema.optional(ForwardCompatibleArray(ZeropsLease)),
  workSession: Schema.optional(ZeropsWorkSession),
  bootstrap: Schema.optional(ZeropsBootstrapSession),
  generated: IsoDateTime,
});
export type ZeropsStateEnvelope = typeof ZeropsStateEnvelope.Type;

/** The conversation's part of an envelope. Container and working-copy facts belong to the Mate. */
export const ZeropsConversationEnvelope = Schema.Struct({
  phase: Schema.String,
  environment: Schema.String,
  idleScenario: Schema.optional(Schema.String),
  exportStatus: Schema.optional(Schema.String),
  selfService: Schema.optional(ZeropsEnvelopeSelfService),
  project: ZeropsEnvelopeProject,
  workSession: Schema.optional(ZeropsWorkSession),
  bootstrap: Schema.optional(ZeropsBootstrapSession),
  generated: IsoDateTime,
});
export type ZeropsConversationEnvelope = typeof ZeropsConversationEnvelope.Type;

/** A classic dev half as zcp's status file last read its working copy. */
export const ZeropsClassicCopy = Schema.Struct({
  hostname: Schema.String,
  branch: Schema.optional(Schema.NullOr(Schema.String)),
  branchReadAt: Schema.optional(Schema.String),
  devServers: Schema.optional(ForwardCompatibleArray(ZeropsDevServer)),
  devServersReadAt: Schema.optional(Schema.String),
});
export type ZeropsClassicCopy = typeof ZeropsClassicCopy.Type;

/** zcp's Mate-wide copy section: null is unread, an empty list is a read of none. */
export const ZeropsCopyStatus = Schema.Struct({
  leases: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        alias: LeaseAlias,
        pool: Schema.String,
        containerHostname: Schema.String,
        branch: Schema.String,
        /** zcp's word of the copy and its servers, any string; absent from an older zcp. */
        state: Schema.optional(Schema.String),
        /** When zcp came to that word. */
        stateAt: Schema.optional(Schema.String),
        repo: Schema.optional(Schema.String),
        acquiredAt: Schema.String,
        devServers: Schema.optional(ForwardCompatibleArray(ZeropsDevServer)),
        devServersReadAt: Schema.optional(Schema.String),
      }),
    ),
  ),
  devServices: Schema.NullOr(Schema.Array(ZeropsClassicCopy)),
});
export type ZeropsCopyStatus = typeof ZeropsCopyStatus.Type;

/** One Mate's working copies and service facts. */
export const ZeropsMateCopies = Schema.Struct({
  leases: Schema.optional(Schema.Array(ZeropsLease)),
  devServices: Schema.optional(Schema.Array(ZeropsClassicCopy)),
  services: Schema.optional(Schema.Array(ZeropsServiceSnapshot)),
});
export type ZeropsMateCopies = typeof ZeropsMateCopies.Type;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export const ZeropsToolStatus = Schema.Literals(["inProgress", "completed", "failed"]);
export type ZeropsToolStatus = typeof ZeropsToolStatus.Type;

/**
 * One `zerops_*` tool call, for the strip's "last action".
 *
 * Recorded for EVERY Zerops tool, whether or not it carries an envelope. The
 * envelope says where the agent IS; it cannot say what is happening right now —
 * a tool still running has no result yet, and a failed one carries no envelope
 * by design — and the strip still has to be able to read "deploying".
 * This is a log, not a state machine: the envelope stays the state.
 */
export const ZeropsRecentTool = Schema.Struct({
  toolName: TrimmedNonEmptyString,
  status: ZeropsToolStatus,
  at: Schema.DateTimeUtc,
  /**
   * The runtime item this call belongs to. Lets a client link a strip entry to
   * its row in the thread timeline, and is what turns a started-then-completed
   * tool into one entry that changes status rather than two rows.
   */
  itemId: Schema.optional(Schema.String),
});
export type ZeropsRecentTool = typeof ZeropsRecentTool.Type;

/** How many `recentTools` entries a thread keeps. */
export const ZEROPS_RECENT_TOOLS_LIMIT = 8;

export const ZeropsLifecycle = Schema.Struct({
  threadId: ThreadId,
  /** Absent until this thread's agent has run a tool that carries an envelope. */
  envelope: Schema.optional(ZeropsConversationEnvelope),
  recentTools: Schema.Array(ZeropsRecentTool),
  /** Absent when nothing has been recorded for this thread yet. */
  updatedAt: Schema.optional(Schema.DateTimeUtc),
});
export type ZeropsLifecycle = typeof ZeropsLifecycle.Type;

// ---------------------------------------------------------------------------
// The pooled stand-up's verdict
// ---------------------------------------------------------------------------

/**
 * zcp's class of a failure (`platform.ErrorClass`): whether waiting can change it. The Mate's
 * server reads zcp's status file tolerantly and passes on only the words it knows, so these are
 * closed vocabularies on this wire.
 */
export const ZcpErrorClass = Schema.Literals(["unreachable", "refused", "failed"]);
export type ZcpErrorClass = typeof ZcpErrorClass.Type;

/** The pooled stand-up's one word for itself, derived by zcp: "ready" is "ready to work". */
export const StandUpHeadline = Schema.Literals(["building", "ready", "done", "failed"]);
export type StandUpHeadline = typeof StandUpHeadline.Type;

export const StandUpRowKind = Schema.Literals(["pool", "stage"]);
export type StandUpRowKind = typeof StandUpRowKind.Type;

export const StandUpRowState = Schema.Literals(["building", "done", "failed"]);
export type StandUpRowState = typeof StandUpRowState.Type;

/** One pooled service's line of the verdict (zcp `mate.StandupRow`), as zcp wrote it. */
export const StandUpRow = Schema.Struct({
  hostname: Schema.String,
  kind: StandUpRowKind,
  commit: Schema.String,
  state: StandUpRowState,
  appVersionId: Schema.String,
  /** The build-and-deploy process; its build log is a failure's evidence. */
  processId: Schema.String,
  /** Set on a failed row only. */
  class: Schema.optionalKey(ZcpErrorClass),
  /** The source's own words, verbatim. */
  cause: Schema.String,
  /** What to do about a failed row, in zcp's words, verbatim; empty where zcp names none. */
  next: Schema.String,
});
export type StandUpRow = typeof StandUpRow.Type;

/**
 * The pooled stand-up's verdict (zcp `mate.StandupVerdict`, the status file's `standup.verdict`):
 * shown and woken by as zcp wrote it, never re-derived by the Mate or a client.
 */
export const StandUpVerdict = Schema.Struct({
  headline: StandUpHeadline,
  rows: Schema.Array(StandUpRow),
});
export type StandUpVerdict = typeof StandUpVerdict.Type;

/**
 * Whether a verdict is handed to an agent: zcp says the stand-up failed and no row still builds —
 * the run has ended. The Mate's server answers the hand-over by it; a client offers it by it.
 */
export const standUpVerdictHandsOver = (verdict: StandUpVerdict): boolean =>
  verdict.headline === "failed" && !verdict.rows.some((row) => row.state === "building");

/** Where a failed verdict's hand-over to an agent stands, as the Mate's own runs say. */
export const StandUpHandedOver = Schema.Union([
  /** The agent has it: its turn waits, works on it, or did. */
  Schema.Struct({ kind: Schema.Literal("went") }),
  /** Its turn ended before it reached the agent: nothing was handed over, and why. */
  Schema.Struct({ kind: Schema.Literal("failed"), words: Schema.String }),
]);
export type StandUpHandedOver = typeof StandUpHandedOver.Type;

/**
 * The verdict as the Mate's server reads it now (`subscribeZeropsStandUpVerdict`): `null` where
 * zcp wrote none — a tier without a pooled part, or a zcp from before the verdict.
 */
export const StandUpVerdictReading = Schema.Struct({
  verdict: Schema.NullOr(StandUpVerdict),
  /** When the call it judges started: the same rows of a later one are another verdict. */
  startedAt: Schema.optionalKey(Schema.String),
  /** Its hand-over (`null`: none), once it failed; absent while the Mate cannot say. */
  handedOver: Schema.optionalKey(Schema.NullOr(StandUpHandedOver)),
});
export type StandUpVerdictReading = typeof StandUpVerdictReading.Type;

// ---------------------------------------------------------------------------
// RPC payloads
// ---------------------------------------------------------------------------

export const ZeropsLifecycleSubscribeInput = Schema.Struct({
  threadId: ThreadId,
});
export type ZeropsLifecycleSubscribeInput = typeof ZeropsLifecycleSubscribeInput.Type;

// ---------------------------------------------------------------------------
// Agent authorization
// ---------------------------------------------------------------------------

/**
 * The agents Mate signs people in to: each one the person runs on an account
 * of their own. The ids are zcp's launcher registry's
 * (`zeropsio/zcp:internal/ops/agent_oauth.go`), whose platform flags
 * (`ZCP_AGENT_OAUTH_<SUFFIX>`) every surface reads. OpenCode is not one: it
 * runs on free models with no account. A closed union, unlike
 * {@link ZeropsAdoptionState}: a new agent changes this, the server and the
 * client together.
 */
export const ZeropsAgentId = Schema.Literals(["claude-code", "codex", "antigravity", "grok"]);
export type ZeropsAgentId = typeof ZeropsAgentId.Type;

export const isZeropsAgentId = Schema.is(ZeropsAgentId);

/**
 * The driver an agent runs on (`apps/server/src/provider/Drivers/*Driver.ts`'s
 * own `DRIVER_KIND`): Claude Code's is `claudeAgent`, not `claude-code` or
 * `claude`; every other agent's is its id. The inverse of
 * {@link agentIdForDriverKind}.
 */
export const driverKindForAgent = (agentId: ZeropsAgentId): ProviderDriverKind =>
  ProviderDriverKind.make(agentId === "claude-code" ? "claudeAgent" : agentId);

/**
 * The provider instance an agent's own sign-in belongs to: its driver's
 * default instance. Every further login is an instance of its own. The
 * inverse of {@link agentIdForProviderInstance} for the default instances.
 */
export const defaultInstanceIdForAgent = (agentId: ZeropsAgentId): ProviderInstanceId =>
  defaultInstanceIdForDriver(driverKindForAgent(agentId));

/**
 * Which agent a provider instance is, when it is one Mate signs people in to.
 *
 * Two vocabularies meet here: a thread routes by `ProviderInstanceId`, whose
 * default for a built-in driver is the driver kind (`claudeAgent`, `codex`),
 * while the welcome flow and the agent-auth feed name Claude Code
 * `claude-code`. Both spellings arrive on real threads, so both resolve; the
 * other agents' driver kinds and ids are the same word.
 *
 * `undefined` for every other driver, and that is the answer: an agent this
 * product never signs anybody in to has no recorded signer, so there is
 * nothing to compare a caller against and nothing to refuse (D6).
 */
export const agentIdForProviderInstance = (
  instanceId: string | undefined,
): ZeropsAgentId | undefined => {
  switch (instanceId) {
    case "claudeAgent":
    case "claude-code":
      return "claude-code";
    case "codex":
    case "antigravity":
    case "grok":
      return instanceId;
    default:
      return undefined;
  }
};

/**
 * Which agent a provider instance is, by the driver that runs it
 * (`ServerProvider.driver`). A second instance of a driver — `claudeAgent_work`
 * beside `claudeAgent` — runs the same agent CLI, so it is the same agent to
 * D6: {@link agentIdForProviderInstance} knows only the default ids and would
 * let it through unchecked.
 */
export const agentIdForDriverKind = (driver: string | undefined): ZeropsAgentId | undefined => {
  switch (driver) {
    case "claudeAgent":
      return "claude-code";
    case "codex":
    case "antigravity":
    case "grok":
      return driver;
    default:
      return undefined;
  }
};

/**
 * The §3 W-STATE matrix, five values, mirrored verbatim from
 * `vscode-bootstrap-welcome.js`'s `computeAgentState` (docs/spec-welcome-mode.md
 * §3): the platform flag and the local credential artifact are two
 * INDEPENDENT inputs that compose a matrix, never a boolean union. Unlike
 * {@link ZeropsAdoptionState}/the envelope's `phase`, this value is computed
 * by mate itself (never received verbatim from zcp on the wire), so a closed
 * union is safe here.
 */
export const ZeropsAgentAuthState = Schema.Literals([
  "authorized-token",
  "authorized",
  "reconnect",
  "local-only",
  "not-authorized",
]);
export type ZeropsAgentAuthState = typeof ZeropsAgentAuthState.Type;

/**
 * Where a server-driven login attempt currently stands, reduced from the
 * agent CLI's own terminal output (S7 follow-up F8 — `ZeropsAgentLogin`,
 * ported from the Zerops GUI's `zcp-agent-auth-dialog` walker):
 *
 * - `starting` — the terminal is being opened; the login command has not
 *   been written yet.
 * - `menu` — the command is running; the server is auto-navigating whatever
 *   the CLI prints (a Y/N confirmation, a login-method picker, or any other
 *   unrecognized screen) the same way a user pressing Enter through it
 *   would, until a URL, a "paste code" prompt, success, or failure appears.
 * - `awaiting-browser` — an auth URL (and, for Codex, its device code) was
 *   found; the user needs to open it (or copy the code) in their own
 *   browser.
 * - `awaiting-code` — the CLI is showing a "paste code here" prompt and no
 *   URL was recognized (Claude only). Claude prints its prompt right under
 *   the URL, so `awaiting-browser` takes a code too.
 * - `verifying-code` — a code was submitted (`zerops.agentLogin.submitCode`)
 *   and the CLI is exchanging it with the provider.
 * - `succeeded` / `failed` / `cancelled` — terminal states.
 */
export const ZeropsAgentLoginPhase = Schema.Literals([
  "starting",
  "menu",
  "awaiting-browser",
  "awaiting-code",
  "verifying-code",
  "succeeded",
  "failed",
  "cancelled",
]);
export type ZeropsAgentLoginPhase = typeof ZeropsAgentLoginPhase.Type;

export const ZeropsAgentLoginState = Schema.Struct({
  phase: ZeropsAgentLoginPhase,
  /** The auth URL, once the terminal has printed a complete one. */
  url: Schema.optional(Schema.String),
  /** The device code the person confirms on the provider's page (Codex's device-auth flow). */
  code: Schema.optional(Schema.String),
  /** A human-readable detail for `failed` — never a credential value. */
  message: Schema.optional(Schema.String),
  /** Once opened, the terminal address returned by start, also available when viewing an existing attempt. */
  terminal: Schema.optional(TerminalSessionInput),
  startedAt: Schema.DateTimeUtc,
  /**
   * The Zerops user id of the person who started this login, from their
   * authenticated session. The client that is that person records the signer
   * (`authorizedBy`) from it once the login succeeds, whichever screen it
   * started on and whether or not that screen is still open. Absent on older
   * servers — a Mate keeps its own version while the hosted client moves on —
   * where the client records on a success it watched happen instead.
   */
  startedBy: Schema.optional(ZeropsUserId),
  /**
   * The latest attempt before this one that succeeded, where this one has not: an attempt
   * started, cancelled or failed after a sign-in leaves who signed in known, to the turn gate
   * and to the client that records the signer. Absent on older servers.
   */
  lastSucceeded: Schema.optional(
    Schema.Struct({
      startedAt: Schema.DateTimeUtc,
      startedBy: Schema.optional(ZeropsUserId),
    }),
  ),
});
export type ZeropsAgentLoginState = typeof ZeropsAgentLoginState.Type;

/** One login check, including an inconclusive ending; timestamps describe the source read. */
export const ZeropsAuthVerification = Schema.Struct({
  status: Schema.Literals(["checking", "authenticated", "unauthenticated", "unknown"]),
  reason: Schema.optional(Schema.String),
  checkedAt: Schema.optional(Schema.Number),
  generation: Schema.optional(Schema.Number),
});
export type ZeropsAuthVerification = typeof ZeropsAuthVerification.Type;

/** Local sign-in and platform registration are separate outcomes. Accepted writes retain their handle. */
export const ZeropsAuthRegistration = Schema.Struct({
  status: Schema.Literals(["pending", "accepted", "registered", "failed"]),
  reason: Schema.optional(Schema.String),
  process: Schema.optional(
    Schema.Struct({
      id: Schema.String,
      status: Schema.optional(Schema.String),
      reason: Schema.optional(Schema.String),
    }),
  ),
});
export type ZeropsAuthRegistration = typeof ZeropsAuthRegistration.Type;

export const ZeropsAgentAuth = Schema.Struct({
  agentId: ZeropsAgentId,
  /** Whether the local credential artifact exists. Presence only — its contents are never read. */
  credPresent: Schema.Boolean,
  /** `ZCP_AGENT_OAUTH_<SUFFIX>=true` in the zembed env store. */
  flagOAuth: Schema.Boolean,
  /** The agent runs on the project's token: `ZCP_AGENT_TOKEN_<SUFFIX>` in the zembed env store, and the token in its process. */
  flagToken: Schema.Boolean,
  /**
   * The project sets a token no run here uses: it came with the project from another organization.
   * Absent: none, or a Mate that does not say.
   */
  tokenLeftOut: Schema.optional(Schema.Literal(true)),
  /**
   * The provider's own authentication probe for this agent's default
   * instance ({@link ServerProviderAuth.status}), refreshed (coalesced,
   * targeted to this one provider) whenever the credential artifact appears
   * or is replaced. `"unknown"` before the first check has run. Presence of
   * the credential FILE is not proof of a working login — a stale or
   * unusable credential can exist on disk — so this is the field that
   * actually gates the flag write, never `credPresent` alone.
   */
  providerAuth: ServerProviderAuthStatus,
  verification: Schema.optional(ZeropsAuthVerification),
  registration: Schema.optional(ZeropsAuthRegistration),
  state: ZeropsAgentAuthState,
  /** A server-driven login attempt in progress (or just finished) for this agent — see {@link ZeropsAgentLoginState}. Absent when none has ever run this process's lifetime. */
  login: Schema.optional(ZeropsAgentLoginState),
  /**
   * Which Zerops user signed this agent in (D6): the person whose door session
   * started the sign-in the Mate's server saw succeed, kept by the server
   * across restarts. The subject is the Zerops user id — the same value the
   * door puts on the session grant.
   *
   * This exists because an agent CLI's credential is a *personal* one. Under
   * Anthropic's consumer terms a subscription login is yours to use on your
   * own machines and nobody else's, so a project member who did not authorize
   * this container must be told whose identity they are about to spend, not
   * silently handed it.
   *
   * A personal credential without a signer counts as signed out in Mate.
   * This field records provenance without reading the credential itself.
   */
  authorizedBy: Schema.optional(
    Schema.Struct({
      /** The signer's Zerops user id (the wire name predates the type). */
      subject: ZeropsUserId,
      /** When the sign-in happened, if anything recorded it: the fact the product needs is whose login it is. */
      at: Schema.optional(Schema.DateTimeUtc),
    }),
  ),
});
export type ZeropsAgentAuth = typeof ZeropsAgentAuth.Type;

// ---------------------------------------------------------------------------
// Logins — crew mode's *Runs on* (PRD §2.3)
// ---------------------------------------------------------------------------

/**
 * A login's id: the provider instance it is. The two defaults keep the
 * driver's default instance ids (`claudeAgent`, `codex`); another login is a
 * further instance of the same driver with its own home. The slug rules of
 * `ProviderInstanceId`, unbranded: the id is also the key its signer is kept
 * under.
 */
export const ZeropsLoginId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[a-zA-Z][a-zA-Z0-9_-]*$/),
);
export type ZeropsLoginId = typeof ZeropsLoginId.Type;

/** How a login signs in: an account, through the CLI's own login, or an API key stored for that login alone. */
export const ZeropsLoginKind = Schema.Literals(["subscription", "apiKey"]);
export type ZeropsLoginKind = typeof ZeropsLoginKind.Type;

/**
 * Whether a login can run a turn — the answers of `classifyZeropsAgentAuth`
 * (`@t3tools/shared/zeropsAgentAuth`). A default login is classified from its
 * agent row; another login has no platform flag, so its own CLI check decides
 * (`registering`: the check has not answered yet).
 */
export const ZeropsLoginState = Schema.Literals([
  "authorized",
  "registering",
  "reconnect",
  "needs-reauth",
  "not-authorized",
]);
export type ZeropsLoginState = typeof ZeropsLoginState.Type;

/**
 * The account a login last said it is, as its agent reported it while signed in: kept with its
 * sign-in's record, so a login whose sign-in ended is still named by it.
 */
export const ZeropsLoginAccount = Schema.Struct({
  email: Schema.optional(TrimmedNonEmptyString),
  /** The plan as its agent names it ("Claude Max Subscription"). */
  plan: Schema.optional(TrimmedNonEmptyString),
});
export type ZeropsLoginAccount = typeof ZeropsLoginAccount.Type;

/**
 * One coding agent signed in to one account in this project. The defaults
 * mirror {@link ZeropsAgentAuth}'s rows; every other login is a provider
 * instance whose home is `~/.mate/logins/<id>` and whose signer is its own
 * (D6 per login: a second Claude login never inherits the default's signer).
 */
export const ZeropsLogin = Schema.Struct({
  id: ZeropsLoginId,
  agent: ZeropsAgentId,
  /** What the person named it ("work"); empty for the defaults. */
  label: Schema.String,
  kind: ZeropsLoginKind,
  /** One of the two default instances, whose sign-in is the agent row's. */
  default: Schema.Boolean,
  state: ZeropsLoginState,
  verification: Schema.optional(ZeropsAuthVerification),
  registration: Schema.optional(ZeropsAuthRegistration),
  /** A project token authorizes it (a default only): it is nobody's login, and D6 does not apply. */
  token: Schema.Boolean,
  /** The Zerops user id of whoever signed it in (or stored its key), as the Mate's server saw them. */
  signedInBy: Schema.optional(ZeropsUserId),
  /** Its server-driven login, while one runs or just finished. */
  login: Schema.optional(ZeropsAgentLoginState),
  /** Its account as last reported; absent from a server before it, or before its first report. */
  account: Schema.optional(ZeropsLoginAccount),
});
export type ZeropsLogin = typeof ZeropsLogin.Type;

/**
 * `available: false` means this is not a Zerops environment — the feed is off
 * and that is not an error.
 */
export const ZeropsAgentAuthSnapshot = Schema.Struct({
  available: Schema.Boolean,
  /** Why the feed is unavailable. Absent when it is available. */
  reason: Schema.optional(Schema.String),
  /**
   * One row per agent the server signs people in to: a client offers a sign-in
   * for exactly these. Forward compatible: a row for an agent this client does
   * not know yet is dropped, not the snapshot.
   */
  agents: ForwardCompatibleArray(ZeropsAgentAuth),
  /**
   * Every login, each agent's default first. Optional on the wire: a Mate keeps
   * its installed version while the hosted client moves on, and a required
   * field an older server does not send would fail the whole snapshot.
   */
  logins: Schema.optional(ForwardCompatibleArray(ZeropsLogin)),
});
export type ZeropsAgentAuthSnapshot = typeof ZeropsAgentAuthSnapshot.Type;

// ---------------------------------------------------------------------------
// Agent login — S7 follow-up F8
// ---------------------------------------------------------------------------

/**
 * The command each agent CLI runs to start an interactive login, typed into
 * its dedicated terminal by the SERVER (`ZeropsAgentLogin`, ported from the
 * Zerops GUI's `zcp-agent-auth-dialog` walker) — never by the client. Moved
 * here (off the web-only `agentLogin.ts` this replaces) because the value
 * now belongs to whichever side actually runs the command.
 */
export const ZEROPS_AGENT_LOGIN_COMMANDS: Readonly<Record<ZeropsAgentId, string>> = {
  "claude-code": "claude /login",
  codex: "codex login --device-auth",
  // `agy acp --login` is the ACP server's own terminal sign-in, the one Mate's
  // Antigravity driver (`agy acp`) reads; plain `agy` would start its TUI.
  antigravity: "agy acp --login",
  // Device auth: the loopback login (`--oauth`) waits on a port the person's browser cannot reach.
  // Grok Build prints its Cursor sign-in link and waits for the approval by itself.
  grok: "grok login --device-auth",
};

/**
 * Which login an agent-login RPC acts on: absent, the agent's default login;
 * present, another login of that agent ({@link ZeropsLogin}). A server that
 * predates logins does not decode the field, so a client sends it only where
 * the environment advertises `capabilities.mateLogins`.
 */
const loginTarget = { loginId: Schema.optional(ZeropsLoginId) } as const;

export const ZeropsAgentLoginStartInput = Schema.Struct({
  agentId: ZeropsAgentId,
  ...loginTarget,
});
export type ZeropsAgentLoginStartInput = typeof ZeropsAgentLoginStartInput.Type;

export const ZeropsAgentLoginStartResult = Schema.Struct({
  terminal: TerminalSessionInput,
});
export type ZeropsAgentLoginStartResult = typeof ZeropsAgentLoginStartResult.Type;

export const ZeropsAgentLoginCancelInput = Schema.Struct({
  agentId: ZeropsAgentId,
  ...loginTarget,
});
export type ZeropsAgentLoginCancelInput = typeof ZeropsAgentLoginCancelInput.Type;

/**
 * An authorization code as the provider's page shows it: one run of printable
 * ASCII, no whitespace. It is typed into the login terminal, so a control
 * character or a line break could run something else there — the shape
 * refuses both before the server sees it.
 */
export const ZeropsAgentLoginCode = TrimmedNonEmptyString.check(
  Schema.isMaxLength(4096),
  Schema.isPattern(/^[\x21-\x7e]+$/),
);

export const ZeropsAgentLoginSubmitCodeInput = Schema.Struct({
  agentId: ZeropsAgentId,
  code: ZeropsAgentLoginCode,
  ...loginTarget,
});
export type ZeropsAgentLoginSubmitCodeInput = typeof ZeropsAgentLoginSubmitCodeInput.Type;

/** `zerops.agentLogin.signOut` — any client can sign an agent out. */
export const ZeropsAgentSignOutInput = Schema.Struct({
  agentId: ZeropsAgentId,
  ...loginTarget,
});
export type ZeropsAgentSignOutInput = typeof ZeropsAgentSignOutInput.Type;

/**
 * `zerops.login.add` — *Add another login*: a second account of an agent
 * (signed in afterwards through `zerops.agentLogin.start` with the new id), or
 * a Claude API key. The key crosses the wire here once and is stored for that
 * login alone; no feed, span or log carries it.
 */
export const ZeropsLoginAddInput = Schema.Struct({
  agent: ZeropsAgentId,
  kind: ZeropsLoginKind,
  /** What the rows show beside the agent ("work"); may be empty for an API key. */
  label: Schema.String.check(Schema.isMaxLength(32)),
  apiKey: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(4096))),
});
export type ZeropsLoginAddInput = typeof ZeropsLoginAddInput.Type;

export const ZeropsLoginAddResult = Schema.Struct({ id: ZeropsLoginId });
export type ZeropsLoginAddResult = typeof ZeropsLoginAddResult.Type;

/** `zerops.login.remove` — signs the login out, then forgets it: its instance, its key and its home. */
export const ZeropsLoginRemoveInput = Schema.Struct({ id: ZeropsLoginId });
export type ZeropsLoginRemoveInput = typeof ZeropsLoginRemoveInput.Type;

export const ZeropsAgentLoginErrorReason = Schema.Literals([
  /** The act is not offered here, or did not go through: `detail` says why. */
  "unavailable",
  /** No login of this agent is waiting for a code right now. */
  "not-awaiting-code",
  /**
   * `zerops.agentLogin.signOut` refused a token-authorized agent: a project
   * API key belongs to the project, not to a person, so there is nobody's
   * sign-in to end.
   */
  "token-authorized",
  /** No login of this agent carries that id. */
  "unknown-login",
  /** A default login cannot be removed: it is the agent's own. */
  "default-login",
  /** A login this build does not make: an API key for anything but Claude, or an API key without one. */
  "invalid-login",
  /** An automated Mate runs on its organization's API key: nobody signs in to it. */
  "automated",
]);
export type ZeropsAgentLoginErrorReason = typeof ZeropsAgentLoginErrorReason.Type;

/** Mirrors `ExecError` (`exec.ts`) — this RPC performs a real action, so "not a Zerops environment" is a failure, not a feed value. */
export class ZeropsAgentLoginError extends Schema.TaggedError<ZeropsAgentLoginError>()(
  "ZeropsAgentLoginError",
  {
    reason: ZeropsAgentLoginErrorReason,
    detail: Schema.String,
  },
) {
  override get message(): string {
    return this.detail;
  }
}

// ---------------------------------------------------------------------------
// Browser surface (S8b) — the live view of the agent-browser daemon
// ---------------------------------------------------------------------------

/**
 * `no-browser` — the daemon's published port file is absent or unparsable
 * (no session, or the container restarted). `connecting` — a port was read
 * and a socket to the daemon is being opened/re-opened. `live` — frames are
 * flowing. Never a fourth "error" value: a socket failure re-reads the port
 * and retries with backoff, landing back on one of these three (spec-mate.md
 * §0 rule 3 — zcp sets nothing here; the port file is the only signal).
 */
export const ZeropsBrowserStreamStatus = Schema.Literals(["no-browser", "connecting", "live"]);
export type ZeropsBrowserStreamStatus = typeof ZeropsBrowserStreamStatus.Type;

/**
 * One relayed frame, verbatim — the server never re-encodes the daemon's own
 * JPEG. `width`/`height` are the captured image's own pixel dimensions (for
 * the panel's canvas); `pageScaleFactor` is the page's current zoom level —
 * dividing a click's image-pixel position by it gives the CSS-viewport
 * coordinates CDP's `Input.dispatchMouseEvent` expects (defaults to `1` when
 * absent, i.e. no zoom). `scrollX`/`scrollY` are the page's current scroll
 * offset, carried for display/telemetry only — CDP's own input dispatch is
 * viewport-relative and never needs them added to a click's coordinates.
 */
export const ZeropsBrowserFrame = Schema.Struct({
  type: Schema.Literal("frame"),
  /**
   * The card the image belongs to, as the record names it: the item of the call zcp names as
   * holding the browser, whose result may carry it, and that item's conversation.
   */
  callId: Schema.optional(Schema.String),
  threadId: Schema.optional(Schema.String),
  /** Monotonically increasing within this call, retained across relay reconnects. */
  revision: Schema.optional(Schema.Int),
  completeness: Schema.optional(Schema.Literals(["complete", "partial"])),
  /** The daemon uses JPEG; an identified tool result can carry another image format. */
  mimeType: Schema.optional(Schema.String),
  /** Base64 image, relayed as received. */
  data: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
  pageScaleFactor: Schema.optional(Schema.Number),
  scrollX: Schema.optional(Schema.Number),
  scrollY: Schema.optional(Schema.Number),
});
export type ZeropsBrowserFrame = typeof ZeropsBrowserFrame.Type;

/**
 * A state transition, published on first subscribe and whenever the relay's
 * connection to the daemon, or the daemon's own reported tab, changes. `url`/
 * `title` ride along once known (the daemon's own `tabs`/`url` messages) so
 * the panel can say what page the agent is looking at without a second read.
 */
export const ZeropsBrowserStateEvent = Schema.Struct({
  type: Schema.Literal("state"),
  status: ZeropsBrowserStreamStatus,
  url: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
});
export type ZeropsBrowserStateEvent = typeof ZeropsBrowserStateEvent.Type;

/** A call's final image slot. Only complete evidence replaces it; null proves that slot empty. */
export const ZeropsBrowserCallResult = Schema.Struct({
  type: Schema.Literal("call-result"),
  callId: Schema.String,
  threadId: Schema.String,
  revision: Schema.Int,
  completeness: Schema.Literals(["complete", "partial"]),
  frame: Schema.optional(Schema.NullOr(ZeropsBrowserFrame)),
});
export type ZeropsBrowserCallResult = typeof ZeropsBrowserCallResult.Type;

/** State transitions, live frames and source-proven call results share one subscription. */
export const ZeropsBrowserStreamEvent = Schema.Union([
  ZeropsBrowserFrame,
  ZeropsBrowserStateEvent,
  ZeropsBrowserCallResult,
]);
export type ZeropsBrowserStreamEvent = typeof ZeropsBrowserStreamEvent.Type;

/**
 * The person's own computers, connected to this Mate (the Your computers tab): each a Mac, a Windows
 * PC or a Linux machine the Mate runs things on in a folder of its own.
 */
export const ZeropsComputerSystem = Schema.Literals(["mac", "windows", "linux"]);
export type ZeropsComputerSystem = typeof ZeropsComputerSystem.Type;

/**
 * Whether the Mate may see and use apps there. `none`: this system has no such thing yet. `off`: not
 * allowed. `asking`: the person is asked on the computer itself. `blocked`: allowed, and the system
 * still withholds the permissions in `missing`. `on`: everything works.
 */
export const ZeropsComputerApps = Schema.Literals(["none", "off", "asking", "blocked", "on"]);
export type ZeropsComputerApps = typeof ZeropsComputerApps.Type;

/**
 * What the person lets the Mate do there, kept on the computer and asked there before each act: only
 * exchange files in its folder; or also what the person's own account can, programs, files and
 * sign-ins. `before`: connected before anyone was asked, so it goes on as it was. Seeing and using
 * apps comes on top (`apps`).
 */
export const ZeropsComputerLevel = Schema.Literals(["before", "files", "programs"]);
export type ZeropsComputerLevel = typeof ZeropsComputerLevel.Type;

/**
 * For how long the person lent the computer. `always`: until they end it. `work`: until two hours after
 * the Mate's last work there, and never past `until`. Only at the computer is it lent anew.
 */
export const ZeropsComputerLoan = Schema.Struct({
  /** Text, so that a word from a newer connector closes nobody's list. */
  kind: Schema.String,
  /** Who lent it, by their name on the computer, and when. */
  by: Schema.optional(Schema.String),
  at: Schema.optional(Schema.Number),
  until: Schema.optional(Schema.Number),
  /** When it ended; 0 where the computer cannot say. The connection stays. */
  over: Schema.optional(Schema.Number),
  /** Connected before anyone was asked for how long, so it goes on as it was. */
  before: Schema.optional(Schema.Literal(true)),
});
export type ZeropsComputerLoan = typeof ZeropsComputerLoan.Type;

/** Something that closed a computer: somebody came into the Mate's server, or a change nobody could watch. */
export const ZeropsComputerDoorReason = Schema.Struct({
  /** HQ's number of it. */
  number: Schema.Number,
  /** Text, so that a word from a newer HQ still asks. */
  kind: Schema.String,
  at: Schema.String,
  /** When it ended; with a time nobody watched, the end of it. */
  until: Schema.optional(Schema.NullOr(Schema.String)),
  way: Schema.optional(Schema.String),
  /** Who did it, as Zerops names them; the person's id where it was one. */
  by: Schema.optional(
    Schema.Struct({ kind: Schema.String, userId: Schema.optional(Schema.NullOr(Schema.String)) }),
  ),
  /** What Mate's own people said they came for. */
  why: Schema.optional(Schema.String),
  visits: Schema.optional(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        address: Schema.NullOr(Schema.String),
        began: Schema.String,
        seen: Schema.String,
        newest: Schema.optional(Schema.Number),
        /** The VPN key of the one device that made all its connections; null where nobody can say. */
        key: Schema.optional(Schema.NullOr(Schema.String)),
      }),
    ),
  ),
  visitsMore: Schema.optional(Schema.Boolean),
  browser: Schema.optional(
    Schema.Struct({
      key: Schema.optional(Schema.String),
      name: Schema.optional(Schema.String),
      standing: Schema.String,
      number: Schema.optional(Schema.String),
      yesKey: Schema.optional(Schema.String),
      yesSignature: Schema.optional(Schema.String),
    }),
  ),
  undecided: Schema.optional(Schema.Boolean),
});
export type ZeropsComputerDoorReason = typeof ZeropsComputerDoorReason.Type;

/** What a yes there says yes to, whole: the browser signs exactly this (`computerDoorYesText`). */
export const ZeropsComputerDoorAsked = Schema.Struct({
  random: Schema.String,
  numbers: Schema.Array(Schema.Number),
  /** As HQ sent them, whole: a field this page doesn't know is signed too. */
  reasons: Schema.Array(Schema.Unknown),
  /** The Stop it lifts too, by its name. */
  stopped: Schema.NullOr(Schema.Number),
  rights: Schema.Unknown,
  end: Schema.Unknown,
  /** The VPN key all of it came with, where they may say it was them from another computer of theirs. */
  device: Schema.optional(Schema.String),
});
export type ZeropsComputerDoorAsked = typeof ZeropsComputerDoorAsked.Type;

/** Whether the computer lets the Mate begin anything, as the computer itself says it. */
export const ZeropsComputerDoor = Schema.Struct({
  /** `open`, `judging`, `asking`, `closed` or `cannot`; text, for a newer connector's own. */
  state: Schema.String,
  /** Why it is not open, in the computer's words. */
  words: Schema.optional(Schema.String),
  /** False while it only counts: nothing is closed and nobody is asked. */
  inForce: Schema.Boolean,
  reasons: Schema.Array(ZeropsComputerDoorReason),
  /** There while a yes could open it. */
  asked: Schema.optional(ZeropsComputerDoorAsked),
  /** The browsers it takes a yes from, by their public keys. */
  knows: Schema.Array(Schema.String),
  /** The Mate asked for the computer since it closed. */
  wanted: Schema.optional(Schema.Literal(true)),
  /** The person keeps it open for entries and changes; a new browser still closes it. */
  keptOpen: Schema.optional(Schema.Literal(true)),
  /** How many other computers of theirs come and go unasked, by their word. */
  devices: Schema.optional(Schema.Number),
});
export type ZeropsComputerDoor = typeof ZeropsComputerDoor.Type;

export const ZeropsComputer = Schema.Struct({
  name: Schema.String,
  system: ZeropsComputerSystem,
  /** The system's version, as it names itself ("26.5.2"). */
  version: Schema.String,
  /** The system's sandbox starts what the Mate runs there. No promise about the person's other files. */
  confined: Schema.Boolean,
  apps: ZeropsComputerApps,
  /** With `asking`: the person allowed everything, and the computer still gets ready for it. */
  settingUp: Schema.optional(Schema.Boolean),
  /** With `blocked`: the permissions the system withholds, in its own words. */
  missing: Schema.Array(Schema.String),
  /** macOS asks the person once more for what they allowed, since the connector is signed another way. */
  asksAgain: Schema.optional(Schema.Boolean),
  /** With `off`: the computer could not save it yet, so a restart may turn it on again. */
  appsOffUnkept: Schema.optional(Schema.Boolean),
  /** Stop Sharing in the Mac's menu bar turns `apps` off; a program from before ended only the picture. */
  stopSharing: Schema.optional(Schema.Boolean),
  /** The program's name in the system's own lists; a Mac without it still lists `node`. */
  listedAs: Schema.optional(Schema.String),
  /**
   * A `ZeropsComputerLevel`, absent from a program from before levels, which is `before`. Read as plain
   * words, so a newer program's own level reaches the page, which says it can't tell.
   */
  level: Schema.optional(Schema.String),
  /** Who said yes to `programs` in the computer's terminal, by their name there, and when. */
  allowed: Schema.optional(Schema.Struct({ by: Schema.String, at: Schema.Number })),
  /** With `files`: the computer could not save it yet, and keeps trying. */
  levelUnkept: Schema.optional(Schema.Boolean),
  /** It started again before it could save the last change: nothing is lent, and all but `files` is asked anew. */
  lostChange: Schema.optional(Schema.Boolean),
  /** With `files`: what a Mate ran there before still ends. */
  levelEnding: Schema.optional(Schema.Boolean),
  /** With `files`: a Mate ran programs there once, and what those left on the computer may go on. */
  ran: Schema.optional(Schema.Boolean),
  /** The person stopped the Mate there, by the name of that Stop: nothing starts until they let it. */
  stopped: Schema.optional(Schema.Number),
  /** They pressed it at the computer itself. */
  stoppedHere: Schema.optional(Schema.Literal(true)),
  /** Absent from a connector from before loans, which is lent always. */
  loan: Schema.optional(ZeropsComputerLoan),
  /** Absent from a connector from before it. */
  door: Schema.optional(ZeropsComputerDoor),
});
export type ZeropsComputer = typeof ZeropsComputer.Type;

/** Something the Mate has running on the computer now. */
export const ZeropsComputerRun = Schema.Struct({
  id: Schema.String,
  /** What it is, in a word or two: the program's name, or what the Mate called it. */
  label: Schema.String,
  startedAt: Schema.Number,
});
export type ZeropsComputerRun = typeof ZeropsComputerRun.Type;

/** A file the Mate's work made on the computer, newest first. */
export const ZeropsComputerMade = Schema.Struct({
  /** Its path inside the Mate's folder there. */
  path: Schema.String,
  name: Schema.String,
  kind: Schema.Literals(["picture", "video", "model"]),
  at: Schema.Number,
  size: Schema.Number,
  /** A small JPEG of a picture, base64; absent for the other kinds and for one that cannot be read. */
  preview: Schema.optional(Schema.String),
});
export type ZeropsComputerMade = typeof ZeropsComputerMade.Type;

/** The one line that connects a computer, for each system. */
export const ZeropsComputerConnect = Schema.Struct({
  mac: Schema.String,
  windows: Schema.String,
  linux: Schema.String,
});
export type ZeropsComputerConnect = typeof ZeropsComputerConnect.Type;

/**
 * Whether a computer answers. `asking`: the Mate has yet to hear from it. `here`: it answers. `away`:
 * it does not (asleep, off, or with no network); it comes back by itself.
 */
export const ZeropsComputerPresence = Schema.Literals(["asking", "here", "away"]);
export type ZeropsComputerPresence = typeof ZeropsComputerPresence.Type;

/**
 * The person's word that the Mate may click and type while they use the computer. `said`: their own
 * message, and it ends with the turn they said it for; absent where they pressed it on the page, and then
 * it ends once the Mate has left the apps alone a while.
 */
export const ZeropsComputerGoAhead = Schema.Struct({
  said: Schema.optional(Schema.String),
});
export type ZeropsComputerGoAhead = typeof ZeropsComputerGoAhead.Type;

/** One of this Mate's computers as it is now; `runs`, `inUse` and `app` are of one that is `here`. */
export const ZeropsConnectedComputer = Schema.Struct({
  id: Schema.String,
  computer: ZeropsComputer,
  presence: ZeropsComputerPresence,
  runs: Schema.Array(ZeropsComputerRun),
  /** Someone is working on the computer now, so the Mate's clicks wait. */
  inUse: Schema.Boolean,
  /** The person can let the Mate click and type while they use it; one from before it does not say so. */
  takesGoAhead: Schema.optional(Schema.Literal(true)),
  /** They did, and it holds now. */
  goAhead: Schema.optional(ZeropsComputerGoAhead),
  /** A newer connector is ready and starts once nothing of the person's Mates runs there. */
  updateWaits: Schema.optional(Schema.Literal(true)),
  /** Its connector can't close for whoever comes in, and somebody may have: the Mate leaves it alone. */
  updateNeeded: Schema.optional(Schema.Literal(true)),
  /** The app the Mate opened last, whose window the frames show. */
  app: Schema.optional(Schema.String),
  /**
   * It still reaches the Mate over the computer's own VPN and can take a way of its own: the public
   * half of the key it made for that. The person lets the key in, then presses `move`.
   */
  moves: Schema.optional(Schema.String),
});
export type ZeropsConnectedComputer = typeof ZeropsConnectedComputer.Type;

/** A computer that asks to be let into the project's network, as it names itself: anybody's word. */
export const ZeropsComputerAsk = Schema.Struct({
  /** The public half of its key; the person compares the word made of it (`computerKeyWord`). */
  key: Schema.String,
  name: Schema.String,
  system: ZeropsComputerSystem,
  /** The person let it in and it has not come yet; `refuse` takes its key back off Zerops. */
  in: Schema.optional(Schema.Literal(true)),
});
export type ZeropsComputerAsk = typeof ZeropsComputerAsk.Type;

export const ZeropsComputersState = Schema.Struct({
  type: Schema.Literal("state"),
  computers: Schema.Array(ZeropsConnectedComputer),
  /** What the person pastes on a computer to connect it. */
  connect: ZeropsComputerConnect,
  /** The Mate cannot read all it keeps of its computers, so there may be more than these. */
  unreadable: Schema.Boolean,
  /** The Mate knows `stop-all` and `go-on`; one from before them does not say it. */
  stops: Schema.optional(Schema.Literal(true)),
  /** The Mate knows levels and `files-only`; from one before them the page offers no choice of a level. */
  levels: Schema.optional(Schema.Literal(true)),
  /**
   * How a computer gets a way of its own into the project's network: the word its line carries, good
   * for one computer and a short time, and those that ask now. Absent from a Mate from before that.
   */
  entry: Schema.optional(
    Schema.Struct({ word: Schema.String, asks: Schema.Array(ZeropsComputerAsk) }),
  ),
});
export type ZeropsComputersState = typeof ZeropsComputersState.Type;

export const ZeropsComputerMadeEvent = Schema.Struct({
  type: Schema.Literal("made"),
  /** The computer's id. */
  computer: Schema.String,
  items: Schema.Array(ZeropsComputerMade),
});
export type ZeropsComputerMadeEvent = typeof ZeropsComputerMadeEvent.Type;

/** A window's rect on the computer's screen, in points: where a click on the image lands. */
export const ZeropsComputerWindowBounds = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  /** The window's own number there: another one may stand in the very same place. */
  window: Schema.optionalKey(Schema.Number),
});
export type ZeropsComputerWindowBounds = typeof ZeropsComputerWindowBounds.Type;

/** The open app's window, captured; `width` and `height` are the image's pixels. */
export const ZeropsComputerFrame = Schema.Struct({
  type: Schema.Literal("frame"),
  /** The computer's id. */
  computer: Schema.String,
  mimeType: Schema.String,
  data: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
  bounds: ZeropsComputerWindowBounds,
});
export type ZeropsComputerFrame = typeof ZeropsComputerFrame.Type;

export const ZeropsComputerEvent = Schema.Union([
  ZeropsComputersState,
  ZeropsComputerMadeEvent,
  ZeropsComputerFrame,
]);
export type ZeropsComputerEvent = typeof ZeropsComputerEvent.Type;

const ComputerImagePixel = Schema.Number.check(Schema.isGreaterThanOrEqualTo(0));
/** The app and its window's place in the picture a press was made on: it goes there or nowhere. */
const ComputerPressedOn = Schema.optionalKey(
  Schema.Struct({ app: Schema.String, bounds: ZeropsComputerWindowBounds }),
);

/**
 * What the person presses in the tab, on one computer. `click` and `text` go to the open app,
 * `stop` ends a run, `stop-all` ends everything and lets nothing start until `go-on`, which names
 * the Stop the person saw. `files-only` ends everything and leaves the Mate only its folder there;
 * more is allowed again only at the computer. `lend-less` turns always into this work only, and nothing
 * here lends for longer. `ask-on-entry` ends that it stays open when somebody comes into the Mate, and `forget-devices` that
 * their other computers do so unasked. `go-ahead` lets it click and type while the person uses the
 * computer, or ends that. `apps` asks on the computer to let the Mate see and use apps (or takes that
 * back), `move` puts it on a way of its own, whose key the person has let in; `forget` ends the
 * connection from both sides. `let-in` and `refuse` are of a key, which `computer` then is: the person
 * lets it in, before Zerops gets it, or turns it away, also after they let it in.
 */
export const ZeropsComputerAct = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("click"),
    x: ComputerImagePixel,
    y: ComputerImagePixel,
    on: ComputerPressedOn,
  }),
  Schema.Struct({
    kind: Schema.Literal("text"),
    text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2000)),
    on: ComputerPressedOn,
  }),
  Schema.Struct({ kind: Schema.Literal("stop"), run: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("apps"),
    on: Schema.Boolean,
    /** What the page calls this Mate, for the question on the computer. */
    mate: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({ kind: Schema.Literal("stop-all") }),
  Schema.Struct({ kind: Schema.Literal("go-on"), stopped: Schema.Number }),
  /** The yes to a computer that closed, signed by this browser under `computerDoorYesText`. */
  Schema.Struct({
    kind: Schema.Literal("open-door"),
    random: Schema.String,
    key: Schema.String,
    signature: Schema.String,
    /** It was them, from another computer of theirs: signed as such, and that one is asked about no more. */
    device: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({ kind: Schema.Literal("go-ahead"), on: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literal("files-only") }),
  Schema.Struct({ kind: Schema.Literal("lend-less") }),
  Schema.Struct({ kind: Schema.Literal("ask-on-entry") }),
  Schema.Struct({ kind: Schema.Literal("forget-devices") }),
  Schema.Struct({ kind: Schema.Literal("move") }),
  Schema.Struct({ kind: Schema.Literal("let-in") }),
  Schema.Struct({ kind: Schema.Literal("refuse") }),
  Schema.Struct({ kind: Schema.Literal("forget") }),
]);
export type ZeropsComputerAct = typeof ZeropsComputerAct.Type;

/** `zerops.computer.act`: a press, and the id of the computer it is for. */
export const ZeropsComputerActInput = Schema.Struct({
  computer: Schema.String,
  act: ZeropsComputerAct,
  /** The page reads `ZeropsComputerActed`. One from before it reads no answer and is sent none. */
  readsAnswer: Schema.optionalKey(Schema.Literal(true)),
});
export type ZeropsComputerActInput = typeof ZeropsComputerActInput.Type;

/**
 * `zerops.computer.act`'s answer: why the computer took neither the click nor the words, nor a Stop, a
 * go-on, `files-only` or `lend-less`, in a sentence. Nothing says only that it was not kept back: the computer may be away, or
 * the Mate from before this answer.
 */
export const ZeropsComputerActed = Schema.Union([
  Schema.Struct({
    refused: Schema.String,
    /** Words not to be sent again: their window is gone, or they may have gone in already. */
    drop: Schema.optionalKey(Schema.Literal(true)),
    /** What it says is about a Stop, a `files-only` or a `lend-less` that holds all the same. */
    stopHolds: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Void,
]);
export type ZeropsComputerActed = typeof ZeropsComputerActed.Type;

/** `zerops.computer.picture`: one picture made there, large enough to look at. */
export const ZeropsComputerPictureInput = Schema.Struct({
  computer: Schema.String,
  path: Schema.String,
});
export type ZeropsComputerPictureInput = typeof ZeropsComputerPictureInput.Type;
export const ZeropsComputerPicture = Schema.Struct({
  /** A JPEG, base64; absent when the computer is away or the picture is gone. */
  data: Schema.optional(Schema.String),
});
export type ZeropsComputerPicture = typeof ZeropsComputerPicture.Type;

/**
 * `zerops.mate.update`'s success result (spec-mate.md §2.9 MU-2): the
 * decoded `zcp mate update --json` answer, plus the server's own version
 * before the update ran — the version the client's container machine
 * waits to see change once the Mate answers again.
 */
export const ZeropsMateUpdateAction = Schema.Literals(["none", "installed", "updated"]);
export type ZeropsMateUpdateAction = typeof ZeropsMateUpdateAction.Type;

export const ZeropsMateUpdateResult = Schema.Struct({
  action: ZeropsMateUpdateAction,
  // Absent on a refusal that read no versions; its `error` says why.
  from: Schema.optional(Schema.String),
  to: Schema.optional(Schema.String),
  restarted: Schema.Boolean,
  started: Schema.optional(Schema.Boolean),
  error: Schema.optional(Schema.String),
  /** The boot of the server that answered: a reboot is judged against it. */
  bootId: Schema.optional(Schema.String),
  serverVersion: Schema.String,
});
export type ZeropsMateUpdateResult = typeof ZeropsMateUpdateResult.Type;

/** A component a person's Update asks for. */
export const ZeropsMateUpdateTarget = Schema.Literals(["mate", "zcp"]);
export type ZeropsMateUpdateTarget = typeof ZeropsMateUpdateTarget.Type;

/**
 * `zerops.mate.update`'s input. `request` is the browser's request id: under the release loader it
 * names the loader's request (a file name there), so a retry with the same id finds the same
 * request. Older clients send neither field.
 */
export const ZeropsMateUpdateInput = Schema.Struct({
  request: Schema.optionalKey(
    Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u)),
  ),
  targets: Schema.optionalKey(Schema.Array(ZeropsMateUpdateTarget)),
});
export type ZeropsMateUpdateInput = typeof ZeropsMateUpdateInput.Type;

/**
 * `zerops.mate.update`'s answer under the release loader (design section 21, C4): the request is
 * durable in the loader's record. What became of it is its receipt in the descriptor's
 * `update.loader.requests`, by this id.
 */
export const ZeropsMateUpdateAccepted = Schema.Struct({
  request: Schema.String,
  accepted: Schema.Literal(true),
  bootId: Schema.optional(Schema.String),
  serverVersion: Schema.String,
});
export type ZeropsMateUpdateAccepted = typeof ZeropsMateUpdateAccepted.Type;

/** Either answer of `zerops.mate.update`: zcp's own run, or the loader's acceptance. */
export const ZeropsMateUpdateAnswer = Schema.Union([
  ZeropsMateUpdateResult,
  ZeropsMateUpdateAccepted,
]);
export type ZeropsMateUpdateAnswer = typeof ZeropsMateUpdateAnswer.Type;

/**
 * `zerops.mate.update`'s domain error: `zcp` itself could not be run or did
 * not answer, as distinct from {@link EnvironmentAuthorizationError} (the RPC
 * is not offered here, or the caller lacks `exec:operate`). A `zcp mate
 * update` that ran and reported its own failure is neither of these — it is
 * a normal {@link ZeropsMateUpdateResult} carrying that failure's detail.
 */
export const ZeropsMateUpdateErrorReason = Schema.Literals([
  "zcp-not-found",
  "zcp-failed",
  "timed-out",
]);
export type ZeropsMateUpdateErrorReason = typeof ZeropsMateUpdateErrorReason.Type;

export class ZeropsMateUpdateError extends Schema.TaggedError<ZeropsMateUpdateError>()(
  "ZeropsMateUpdateError",
  {
    reason: ZeropsMateUpdateErrorReason,
    message: Schema.String,
  },
) {}

/**
 * How long the connection that presented a fresh HQ ticket may now stay open: the seconds left of
 * the grant, counted from when the Mate asked HQ about the ticket.
 */
export const ZeropsGrantExtension = Schema.Struct({
  grantSeconds: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
});
export type ZeropsGrantExtension = typeof ZeropsGrantExtension.Type;

/**
 * `zerops.grant.extend` refused the ticket. One error whatever the cause: the caller's only move
 * is to reconnect with a new ticket.
 */
export class ZeropsGrantExtensionError extends Schema.TaggedError<ZeropsGrantExtensionError>()(
  "ZeropsGrantExtensionError",
  { message: Schema.String },
) {}

/**
 * `zerops.grant.extend` left the grant unchanged. A fresh ticket may extend the connection
 * while it remains open, even after the grant expires.
 */
export class ZeropsGrantExtensionUnansweredError extends Schema.TaggedError<ZeropsGrantExtensionUnansweredError>()(
  "ZeropsGrantExtensionUnansweredError",
  { message: Schema.String },
) {}

// ---------------------------------------------------------------------------
// Data Console surface — read-only slice 1 (spec-dataconsole.md §4.3)
// ---------------------------------------------------------------------------

/**
 * `idle` — no console process spawned yet. `starting` — spawned, waiting on
 * its stdout ready-line. `ready` — ready-line read, requests can be brokered.
 * `unavailable` — the child did not start: it exited or failed before
 * printing a ready-line (sanitized one-line `reason` rides along, never the
 * raw stderr). The next call starts it again from `starting`.
 */
export const ZeropsDataConsoleStatus = Schema.Literals([
  "idle",
  "starting",
  "ready",
  "unavailable",
]);
export type ZeropsDataConsoleStatus = typeof ZeropsDataConsoleStatus.Type;

/** One session-status transition, published by `subscribeZeropsDataConsole`. */
export const ZeropsDataConsoleSessionEvent = Schema.Struct({
  status: ZeropsDataConsoleStatus,
  reason: Schema.optional(Schema.String),
  allowWrites: Schema.optional(Schema.Boolean),
});
export type ZeropsDataConsoleSessionEvent = typeof ZeropsDataConsoleSessionEvent.Type;

/** Addresses one node in a service's tree — schema/table, kv key, or object-storage prefix, family-specific. */
export const ZeropsDataConsolePath = Schema.Struct({
  service: Schema.String,
  segments: Schema.Array(Schema.String),
});
export type ZeropsDataConsolePath = typeof ZeropsDataConsolePath.Type;

/** Cursor-based paging, shared by every listing request (console `dataconsole-api.md` §3). */
export const ZeropsDataConsolePage = Schema.Struct({
  cursor: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.Number),
  sort: Schema.optional(Schema.String),
  direction: Schema.optional(Schema.Literals(["asc", "desc"])),
});
export type ZeropsDataConsolePage = typeof ZeropsDataConsolePage.Type;

/** One entry of a service's `actions[]` — the sole source of truth for which affordance to render/enable (never infer from `family`/`support`). */
export const ZeropsDataConsoleServiceAction = Schema.Struct({
  id: Schema.String,
  enabled: Schema.Boolean,
  readOnly: Schema.Boolean,
  reason: Schema.String,
});
export type ZeropsDataConsoleServiceAction = typeof ZeropsDataConsoleServiceAction.Type;

export const ZeropsDataConsoleSummary = Schema.Struct({
  maskedConnection: Schema.String,
  bucket: Schema.optional(Schema.String),
  size: Schema.optional(Schema.Number),
});
export type ZeropsDataConsoleSummary = typeof ZeropsDataConsoleSummary.Type;

export const ZeropsDataConsoleService = Schema.Struct({
  hostname: Schema.String,
  type: Schema.String,
  family: Schema.String,
  support: Schema.String,
  actions: Schema.Array(ZeropsDataConsoleServiceAction),
  status: Schema.String,
});
export type ZeropsDataConsoleService = typeof ZeropsDataConsoleService.Type;

/** Optional per-node metadata (console `NodeMeta`) — every field is family-specific and may be absent. */
export const ZeropsDataConsoleNodeMeta = Schema.Struct({
  size: Schema.optional(Schema.Number),
  modified: Schema.optional(Schema.String),
  contentType: Schema.optional(Schema.String),
  etag: Schema.optional(Schema.String),
  entryType: Schema.optional(Schema.String),
  count: Schema.optional(Schema.Number),
  ttlSeconds: Schema.optional(Schema.Number),
  ttlState: Schema.optional(Schema.Literals(["expires", "persistent", "unknown"])),
});
export type ZeropsDataConsoleNodeMeta = typeof ZeropsDataConsoleNodeMeta.Type;

export const ZeropsDataConsoleNode = Schema.Struct({
  name: Schema.String,
  kind: Schema.Literals(["container", "tabular", "blob"]),
  path: ZeropsDataConsolePath,
  hasChildren: Schema.Boolean,
  // The console's Go `Node.Meta` is a `*NodeMeta` with `omitempty` — absent
  // entirely from the wire (not `null`) whenever a provider set no metadata.
  meta: Schema.optional(ZeropsDataConsoleNodeMeta),
});
export type ZeropsDataConsoleNode = typeof ZeropsDataConsoleNode.Type;

export const ZeropsDataConsoleColumn = Schema.Struct({
  name: Schema.String,
  dataType: Schema.String,
  pk: Schema.Boolean,
  editable: Schema.Boolean,
  reason: Schema.String,
  sortable: Schema.Boolean,
  sortReason: Schema.String,
});
export type ZeropsDataConsoleColumn = typeof ZeropsDataConsoleColumn.Type;

/**
 * `rows` are positional, parallel to `columns`. A cell value is left
 * `Schema.Unknown` — the console sends exact-decimal JSON numbers (big ints
 * included) that would round through `number`, so the client-runtime formats
 * cells from the raw JSON value rather than this schema coercing it.
 * `rowKeyCols` empty ⇒ not row-addressable (view-only, e.g. a query result).
 */
export const ZeropsDataConsoleTablePage = Schema.Struct({
  columns: Schema.Array(ZeropsDataConsoleColumn),
  rows: Schema.Array(Schema.Array(Schema.Unknown)),
  nextCursor: Schema.String,
  rowKeyCols: Schema.Array(Schema.String),
  bestEffort: Schema.Boolean,
  numbered: Schema.Boolean,
});
export type ZeropsDataConsoleTablePage = typeof ZeropsDataConsoleTablePage.Type;

/**
 * A `blob` request's response — always a bounded preview, server-capped at
 * 256 KiB regardless of the value's real size (`size` carries the true
 * pre-truncation byte count). `vector`/`streamMetadata` tell the panel to
 * collapse an embedding array or label the body as generated stream
 * metadata rather than real message content (console §3 headers).
 */
export const ZeropsDataConsoleBlob = Schema.Struct({
  /** Base64, already capped server-side. */
  data: Schema.String,
  contentType: Schema.String,
  truncated: Schema.Boolean,
  size: Schema.Number,
  vector: Schema.Boolean,
  streamMetadata: Schema.Boolean,
  ttlSeconds: Schema.optional(Schema.Number),
});
export type ZeropsDataConsoleBlob = typeof ZeropsDataConsoleBlob.Type;

/**
 * `zeropsDataConsoleCall`'s payload — one typed request per allowlisted
 * console route (read-only slice 1, `dataconsole-api.md` §3):
 * services/refresh/tree/stat/blob/table/tableCount/query/search. `refresh`
 * re-runs discovery and answers with the same shape as `services`.
 */
export const ZeropsDataConsoleRequest = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("services") }),
  Schema.Struct({ kind: Schema.Literal("refresh") }),
  Schema.Struct({ kind: Schema.Literal("summary"), service: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("tree"),
    path: ZeropsDataConsolePath,
    page: Schema.optional(ZeropsDataConsolePage),
  }),
  Schema.Struct({ kind: Schema.Literal("stat"), path: ZeropsDataConsolePath }),
  Schema.Struct({ kind: Schema.Literal("blob"), path: ZeropsDataConsolePath }),
  Schema.Struct({
    kind: Schema.Literal("table"),
    path: ZeropsDataConsolePath,
    page: Schema.optional(ZeropsDataConsolePage),
  }),
  Schema.Struct({ kind: Schema.Literal("tableCount"), path: ZeropsDataConsolePath }),
  Schema.Struct({
    kind: Schema.Literal("query"),
    service: Schema.String,
    stmt: Schema.String,
    page: Schema.optional(ZeropsDataConsolePage),
  }),
  Schema.Struct({
    kind: Schema.Literal("search"),
    path: ZeropsDataConsolePath,
    q: Schema.String,
    page: Schema.optional(ZeropsDataConsolePage),
  }),
]);
export type ZeropsDataConsoleRequest = typeof ZeropsDataConsoleRequest.Type;

/**
 * `zeropsDataConsoleCall`'s success payload, one variant per request `kind`
 * (`refresh` answers as `services`). `search` gets its own tag rather than
 * reusing `tree`'s — every other kind here answers under its own tag even
 * when the shape is shared (e.g. `count`), so `search` follows the same rule:
 * `nodes`/`nextCursor`, identical to the `tree` variant's fields.
 */
export const ZeropsDataConsoleResponse = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("summary"), ...ZeropsDataConsoleSummary.fields }),
  Schema.Struct({
    kind: Schema.Literal("services"),
    project: Schema.Struct({ id: Schema.String, name: Schema.String }),
    services: Schema.Array(ZeropsDataConsoleService),
    allowWrites: Schema.Boolean,
  }),
  Schema.Struct({
    kind: Schema.Literal("tree"),
    nodes: Schema.Array(ZeropsDataConsoleNode),
    nextCursor: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("node"), node: ZeropsDataConsoleNode }),
  Schema.Struct({ kind: Schema.Literal("blob"), ...ZeropsDataConsoleBlob.fields }),
  Schema.Struct({ kind: Schema.Literal("table"), page: ZeropsDataConsoleTablePage }),
  Schema.Struct({ kind: Schema.Literal("count"), count: Schema.Number }),
  Schema.Struct({
    kind: Schema.Literal("search"),
    nodes: Schema.Array(ZeropsDataConsoleNode),
    nextCursor: Schema.String,
  }),
]);
export type ZeropsDataConsoleResponse = typeof ZeropsDataConsoleResponse.Type;

/**
 * Mirrors the console's error envelope (`dataconsole-api.md` §3 sentinel
 * table) verbatim, plus `session_unavailable` for a broker-side failure
 * before any HTTP request reached the console (no session started).
 */
export const ZeropsDataConsoleErrorCode = Schema.Literals([
  "not_found",
  "read_only",
  "needs_confirm",
  "conflict",
  "wrong_type",
  "too_large",
  "unsupported",
  "unreachable",
  "upstream",
  "invalid",
  "timeout",
  "internal",
  "session_unavailable",
  "denied",
  // The console could not get the service's credentials from the container's env store: the
  // service's variables are not shared with the Mate. The envelope's `service` names it.
  "no_credentials",
]);
export type ZeropsDataConsoleErrorCode = typeof ZeropsDataConsoleErrorCode.Type;

export class ZeropsDataConsoleError extends Schema.TaggedError<ZeropsDataConsoleError>()(
  "ZeropsDataConsoleError",
  {
    code: ZeropsDataConsoleErrorCode,
    message: Schema.String,
    service: Schema.optional(Schema.String),
    family: Schema.optional(Schema.String),
    action: Schema.optional(Schema.String),
    requestId: Schema.optional(Schema.String),
  },
) {}

/**
 * Whether a repository's remote actually answers — `git ls-remote` run now,
 * through `zcp git`, with the Mate's own credential (guide 4.5).
 *
 * The Git tab may not infer this from the last push, from the presence of a
 * token or from a remote being configured at all: every one of those is true
 * of a checkout whose remote refuses its credential, or that holds none, and
 * a tab that mixes them shows "configured" for a setup that cannot push.
 */
export const ZeropsGitRemoteProbeInput = Schema.Struct({
  /** The checkout, as every other `vcs.*` call names it. */
  cwd: TrimmedNonEmptyString,
  /** Which remote to ask; `origin` when the caller does not say. */
  remote: Schema.optional(TrimmedNonEmptyString),
});
export type ZeropsGitRemoteProbeInput = typeof ZeropsGitRemoteProbeInput.Type;

/**
 * How much of git's diagnostic leaves the container.
 *
 * A block's trouble line is one line in a panel, and `ls-remote`'s stderr can
 * run to a paragraph; the server cuts it here and the tab shows what arrives.
 */
export const ZEROPS_GIT_REMOTE_DETAIL_MAX_CHARS = 200;

/**
 * What the probe found. `reachable: false` carries the first line of git's own
 * diagnostic, sanitized to one line and capped at
 * {@link ZEROPS_GIT_REMOTE_DETAIL_MAX_CHARS} — never a URL with credentials in
 * it, because the remote this runs against carries none (`zcp git` answers
 * git's credential request over its session; the URL holds no token).
 */
export const ZeropsGitRemoteProbeResult = Schema.Struct({
  reachable: Schema.Boolean,
  /** The remote's name as asked for. */
  remote: Schema.String,
  /** How many refs it advertised; `0` for a remote that answered empty. */
  refCount: Schema.Number,
  /** Git's first diagnostic line when it refused; `null` when it answered. */
  detail: Schema.NullOr(Schema.String),
});
export type ZeropsGitRemoteProbeResult = typeof ZeropsGitRemoteProbeResult.Type;

/** The probe could not be run at all — no git, no checkout, or it timed out. */
export class ZeropsGitRemoteProbeError extends Schema.TaggedError<ZeropsGitRemoteProbeError>()(
  "ZeropsGitRemoteProbeError",
  { reason: Schema.String },
) {
  override get message(): string {
    return `The remote could not be probed: ${this.reason}`;
  }
}

/**
 * `zerops.frame.check`'s input: the exact address Mate's pane is about to frame, and the origin
 * the pane stands on (the page's own `window.location.origin`), which the page's framing headers
 * are compared with.
 */
export const ZeropsFrameCheckInput = Schema.Struct({
  url: TrimmedNonEmptyString,
  origin: TrimmedNonEmptyString,
});
export type ZeropsFrameCheckInput = typeof ZeropsFrameCheckInput.Type;

/**
 * Why the Mate did not check an address: it is none of the Mate's own project's addresses (or no
 * project names them here), a redirect led out of them, or the page did not answer in time.
 */
export const ZeropsFrameUnchecked = Schema.Literals([
  "not-own",
  "left-own",
  "unanswered",
  "failed",
]);
export type ZeropsFrameUnchecked = typeof ZeropsFrameUnchecked.Type;

/**
 * Whether the page lets the pane frame it, as its own answer's headers say (Karel 12-17 #904):
 * `frames`, `refuses` with the header that refuses (`X-Frame-Options: DENY`), or `unchecked`,
 * where the pane frames the page as it always has. `frames` says the final answer's HTTP `status`
 * too: a design's canvas shows a page that answers with an error as its own calm state, never the
 * server's error page. Absent from an older Mate.
 */
export const ZeropsFrameCheckResult = Schema.Union([
  Schema.Struct({ verdict: Schema.Literal("frames"), status: Schema.optionalKey(Schema.Number) }),
  Schema.Struct({ verdict: Schema.Literal("refuses"), header: Schema.String }),
  Schema.Struct({ verdict: Schema.Literal("unchecked"), reason: ZeropsFrameUnchecked }),
]);
export type ZeropsFrameCheckResult = typeof ZeropsFrameCheckResult.Type;

/**
 * Another Mate of the organization as HQ lists it to this Mate (`GET /api/mate/peers`, read under
 * this Mate's key): its project, name, and owner (`ownerName` "" when HQ does not know it).
 */
export const ZeropsMatePeer = Schema.Struct({
  projectId: TrimmedNonEmptyString,
  projectName: Schema.String,
  mateName: Schema.String,
  ownerUserId: Schema.String,
  ownerName: Schema.String,
});
export type ZeropsMatePeer = typeof ZeropsMatePeer.Type;

/**
 * A Mate this one cannot ask straight (mate-hq spec/mate-link.md Who may ask): `send`, the ask
 * waits for one person's Send because `lacking` cannot open its project; `owner_only`, its owner
 * lets only their own Mates ask it. `words`: HQ's sentence for a person.
 */
export const ZeropsMatePeerUnreached = Schema.Struct({
  ...ZeropsMatePeer.fields,
  reason: Schema.Literals(["send", "owner_only"]),
  lacking: Schema.Array(Schema.String),
  words: Schema.String,
});
export type ZeropsMatePeerUnreached = typeof ZeropsMatePeerUnreached.Type;

/**
 * The Mates this Mate may name with `@`, as HQ answers now: `answered` with the ones it asks
 * straight and the ones it cannot; `silent` where HQ could not say (no key, no answer, an old HQ),
 * when the menu offers the person's own Mates only.
 */
export const ZeropsMatePeersResult = Schema.Union([
  Schema.Struct({
    read: Schema.Literal("answered"),
    mates: Schema.Array(ZeropsMatePeer),
    unreached: Schema.Array(ZeropsMatePeerUnreached),
  }),
  Schema.Struct({ read: Schema.Literal("silent") }),
]);
export type ZeropsMatePeersResult = typeof ZeropsMatePeersResult.Type;
