import * as Schema from "effect/Schema";

import { EnvironmentId, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const ExecutionEnvironmentPlatformOs = Schema.Literals([
  "darwin",
  "linux",
  "windows",
  "unknown",
]);
export type ExecutionEnvironmentPlatformOs = typeof ExecutionEnvironmentPlatformOs.Type;

export const ExecutionEnvironmentPlatformArch = Schema.Literals(["arm64", "x64", "other"]);
export type ExecutionEnvironmentPlatformArch = typeof ExecutionEnvironmentPlatformArch.Type;

export const ExecutionEnvironmentPlatform = Schema.Struct({
  os: ExecutionEnvironmentPlatformOs,
  arch: ExecutionEnvironmentPlatformArch,
});

export type ExecutionEnvironmentPlatform = typeof ExecutionEnvironmentPlatform.Type;

/** The Mate engine's wire protocol this build speaks (`capabilities.mateEngine`). */
export const MATE_ENGINE_PROTOCOL = 1;

export const ExecutionEnvironmentCapabilities = Schema.Struct({
  /** The conversation runs on the Mate engine, speaking this protocol.
      Absent: the orchestration (V1) wire owns the conversation. */
  mateEngine: Schema.optionalKey(Schema.Struct({ protocol: Schema.Int })),
  /** `zerops.mate.update` is offered (spec-mate.md §2.9 MU-2): inside a
      Zerops project with `zcp` on PATH. Absent everywhere else, so a client
      renders the Update verb only where the RPC would actually work. */
  mateUpdate: Schema.optionalKey(Schema.Boolean),
  /** `zerops.mate.checkUpdate` is offered (spec-mate.md §2.9 step 5). Absent
      on servers from before the on-demand check existed, which still offer
      `mateUpdate`; a client never sends the check without this flag. */
  mateUpdateCheck: Schema.optionalKey(Schema.Boolean),
  /** Server hosts the Zerops data console and understands
      `zerops.dataConsole.call`. Absent on older servers, so clients never
      send the call and offer the Data surface as unsupported under version
      skew. */
  dataConsole: Schema.optionalKey(Schema.Boolean),
  /** Server understands `zerops.agentLogin.submitCode`, so the sign-in dialog
      takes Claude's code in a field. Absent on older servers, where the code
      is pasted into the login terminal instead. */
  agentLoginCode: Schema.optionalKey(Schema.Boolean),
  /** Server understands `zerops.agentLogin.signOut`: inside a Zerops project,
      any client can sign an agent out (cancel its login session, stop its
      live provider sessions, run the CLI's own logout, clear the platform
      flag). Absent everywhere else, so a client offers the action only
      where the RPC would actually work. */
  agentSignOut: Schema.optionalKey(Schema.Boolean),
  /** Server keeps more than the two default logins (crew mode's *Runs on*):
      it lists every login on the agent-auth feed, understands
      `zerops.login.add`/`zerops.login.remove` and a `loginId` on the agent
      login RPCs. Absent on older servers, so a client offers *Add another
      login* only where it would work. */
  mateLogins: Schema.optionalKey(Schema.Boolean),
  /** Server understands `mcp.servers.awaitSignIn`, so a sign-in that lands on
      the Mate's own page tells the waiting client when it finished. Absent on
      older servers, where the client waits for its next read of the list. */
  mcpSignInAwait: Schema.optionalKey(Schema.Boolean),
  /** The server assigns a new crew its id and returns it from `zerops.crew.files.put`. */
  crewIds: Schema.optionalKey(Schema.Boolean),
  /** The server runs the presses in a crew file put and removes a new home if the first press fails. */
  crewCreate: Schema.optionalKey(Schema.Boolean),
  /** The server starts the crew that a Take names (`HqTakeTaskRequest.crew`, Board protocol 6). */
  crewTake: Schema.optionalKey(Schema.Boolean),
  /** Server's engine continue takes `on` (another agent or model) and goes on there in one step.
      Absent on older servers, which drop it and go on on the old agent, so a client switches
      the agent first there. */
  continueOn: Schema.optionalKey(Schema.Boolean),
  /** Server's engine send and steer take `settings` (agent, model, mode) and set them in the
      message's own step. Absent on older servers, which drop them, so a client sets them first. */
  sendSettings: Schema.optionalKey(Schema.Boolean),
  /** Server keeps whose words came back (a message's `back`) and takes a TakeBack for them. Absent
      on older servers, which refuse it, so a client asks none there. */
  wordsBack: Schema.optionalKey(Schema.Boolean),
  sendInto: Schema.optionalKey(Schema.Boolean),
  settle: Schema.optionalKey(Schema.Boolean),
  /** Server takes a direct crew press that names itself (`pressId`) once, however often it comes.
      Absent on older servers, which take each copy, so a client never sends one again there. */
  crewPressIds: Schema.optionalKey(Schema.Boolean),
  /** Server's settings write takes `keybindings` (shortcuts to remove and one to set) and writes
      them in the same request. Absent on older servers, which drop them, so a client writes the
      shortcuts after the settings, as requests of their own. */
  settingsKeybindings: Schema.optionalKey(Schema.Boolean),
  /** Server's settings write takes one coding agent's or one action's edit (`providerInstance`,
      `projectScript`). Absent on older servers, so a client asks for the Mate's update there. */
  settingsEdits: Schema.optionalKey(Schema.Boolean),
  /** Server answers a conversation's origin and mirror asks from HQ's origin of the repository
      itself, once HQ keeps it. Absent on older servers, which wait on a client's answer. */
  originTold: Schema.optionalKey(Schema.Boolean),
  /** The Mate checks HQ when an origin or mirror ask opens and when the link opens. */
  originOnAsk: Schema.optionalKey(Schema.Boolean),
  /**
   * The Mate answers its board ask from HQ's `board-put` delivery, so a put that names the ask
   * (`from.ask`) is told by HQ and the tab tells nothing after it.
   */
  boardPutTold: Schema.optionalKey(Schema.Boolean),
  /**
   * The Mate answers its vault and secret asks from HQ's `vault-restarted` delivery, so a save
   * with restarts started at HQ with `tell` is answered by the Mate, not by the tab.
   */
  vaultRestartedTold: Schema.optionalKey(Schema.Boolean),
  /** Server understands `designs.readPage`: its own browser reads a page for a change's review on
      the canvas. Absent on older servers, so a client asks for the Mate's update there instead. */
  pageRead: Schema.optionalKey(Schema.Boolean),
  /** Server gives its person's page what a call is told to be, and HQ opens the call. Absent on
      older servers, which opened calls on a key of their own: they are asked to update. */
  voiceSession: Schema.optionalKey(Schema.Boolean),
  /** Server takes `wordsOnly` for the person's computers. Absent on older servers, which would send
      the open app's window to every call, so no call asks them. */
  computersInWords: Schema.optionalKey(Schema.Boolean),
  /** Server tells `subscribeDesignWriting`: the pages agents' calls are writing in a design, as
      they grow. Absent on older servers, so a client never asks them. */
  designWriting: Schema.optionalKey(Schema.Boolean),
  /** Server makes pictures and videos into a design's boxes on HQ's key (`designs.make`) and tells
      `subscribeDesignMaking`. Absent on older servers, so a client offers no make there. */
  designMaking: Schema.optionalKey(Schema.Boolean),
});
export type ExecutionEnvironmentCapabilities = typeof ExecutionEnvironmentCapabilities.Type;

/**
 * Whether the Mate's own key currently proves anyone's identity, as of the
 * last own-project read the door or the membership watch actually made
 * (never a probe the descriptor triggers on its own). `"unknown"` before
 * either has run once — briefly at boot, or on a server too old to report
 * this at all (the whole field is optional for exactly that reason).
 */
export const ExecutionEnvironmentZeropsIdentity = Schema.Literals(["unknown", "ok", "failed"]);
export type ExecutionEnvironmentZeropsIdentity = typeof ExecutionEnvironmentZeropsIdentity.Type;

/** Which of the two places the key that read answered with came from. */
export const ExecutionEnvironmentZeropsKeySource = Schema.Literals(["store", "snapshot"]);
export type ExecutionEnvironmentZeropsKeySource = typeof ExecutionEnvironmentZeropsKeySource.Type;

/**
 * The Zerops project this container belongs to — a fact the env contract
 * already owns (`T3CODE_ZEROPS_PROJECT_ID`, spec-mate.md §2.3) and states
 * non-secretly here. Present only in Zerops mode; absent everywhere else,
 * including on a server too old to have this field at all.
 */
export const ExecutionEnvironmentZerops = Schema.Struct({
  projectId: TrimmedNonEmptyString,
  /** See {@link ExecutionEnvironmentZeropsIdentity}. Never the key itself. */
  identity: Schema.optionalKey(ExecutionEnvironmentZeropsIdentity),
  /** ISO instant of the read {@link identity} reports. Absent before the first one. */
  identityCheckedAt: Schema.optionalKey(TrimmedNonEmptyString),
  /** See {@link ExecutionEnvironmentZeropsKeySource}. Absent before the first read. */
  keySource: Schema.optionalKey(ExecutionEnvironmentZeropsKeySource),
  /** ISO instant this container's env was last captured for that read — today
      the same instant as {@link identityCheckedAt}, since both come off the
      one own-project read; a distinct capture step would diverge them later. */
  envCapturedAt: Schema.optionalKey(TrimmedNonEmptyString),
});
export type ExecutionEnvironmentZerops = typeof ExecutionEnvironmentZerops.Type;

/**
 * What `zcp mate status` last answered, relayed through the descriptor
 * (spec-mate.md §2.9): the one reader of "is there a newer Mate" in the
 * whole product. Absent, never fabricated, when `zcp` cannot be run (MU-3)
 * — a standalone server or one outside a Zerops project.
 */
/** The container's zcp as zcp reads itself (`zcp mate status --json`'s `zcp`). */
export const ExecutionEnvironmentZcp = Schema.Struct({
  installed: TrimmedNonEmptyString,
  /** Empty when zcp has no release evidence. */
  latest: Schema.String,
  behind: Schema.Boolean,
});

/** What the release loader says of one component of one request (design section 21, C2). */
export const ExecutionEnvironmentLoaderOutcome = Schema.Struct({
  state: Schema.Literals(["committed", "failed", "waiting", "held"]),
  why: Schema.optionalKey(Schema.String),
  version: Schema.optionalKey(Schema.String),
});
export type ExecutionEnvironmentLoaderOutcome = typeof ExecutionEnvironmentLoaderOutcome.Type;

/**
 * The release loader's word on this container, from its `state.json` (design section 21, C2):
 * present only when the loader runs the Mate. A person's Update settles on its own request's
 * receipt here, by the request id the browser gave, never on a version change.
 */
export const ExecutionEnvironmentLoader = Schema.Struct({
  phase: Schema.Literals(["idle", "starting", "exiting", "go", "committing", "off"]),
  policy: Schema.Literals(["hold", "auto", "unknown"]),
  /** False after an `off` request until an `on`. */
  enabled: Schema.Boolean,
  /** When the loader last asked for releases; absent until it first asked. */
  lastAsk: Schema.optionalKey(Schema.String),
  /** Per component, why what is available waits (a running turn, the policy). */
  waiting: Schema.Record(Schema.String, Schema.String),
  /** Per component, the newest version newer than the committed one that the loader judged bad
      and will not install (`until` absent) or tries again after its backoff (`until`). */
  failed: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        version: Schema.String,
        why: Schema.String,
        class: Schema.String,
        at: Schema.optionalKey(Schema.String),
        until: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
  /** The attended requests (update, restart), newest last, at most ten. */
  requests: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      kind: Schema.String,
      targets: Schema.Array(Schema.String),
      done: Schema.Boolean,
      outcome: Schema.Record(Schema.String, ExecutionEnvironmentLoaderOutcome),
      /** Component to the version the loader chose. */
      resolved: Schema.Record(Schema.String, Schema.String),
      /** The request's real end. */
      result: Schema.Literals(["pending", "committed", "failed", "partial", "held", "done"]),
    }),
  ),
});
export type ExecutionEnvironmentLoader = typeof ExecutionEnvironmentLoader.Type;

export const ExecutionEnvironmentUpdate = Schema.Struct({
  installed: TrimmedNonEmptyString,
  /** Empty when zcp has no manifest evidence; availability is unknown. */
  latest: Schema.String,
  available: Schema.Boolean,
  /** When zcp's answer last said something new; a re-read with the same answer keeps it. */
  checkedAt: TrimmedNonEmptyString,
  /** The container's zcp, as zcp reads itself; absent when zcp does not say (an older zcp). */
  zcp: Schema.optionalKey(ExecutionEnvironmentZcp),
  /** See {@link ExecutionEnvironmentLoader}; absent when the loader does not run this Mate. */
  loader: Schema.optionalKey(ExecutionEnvironmentLoader),
});
export type ExecutionEnvironmentUpdate = typeof ExecutionEnvironmentUpdate.Type;

export const ExecutionEnvironmentDescriptor = Schema.Struct({
  environmentId: EnvironmentId,
  label: TrimmedNonEmptyString,
  platform: ExecutionEnvironmentPlatform,
  serverVersion: TrimmedNonEmptyString,
  /** This server process, a new value at every start: the same version on another boot is a
      restart that kept it, so a client can tell an update that did not take from a server not
      restarted yet. Absent from older servers. */
  bootId: Schema.optionalKey(TrimmedNonEmptyString),
  capabilities: ExecutionEnvironmentCapabilities,
  /** The public path prefix this server is published under (`/mate`), absent at
      an origin root and on older servers. A client that loaded the app from a
      different prefix is talking to a server that answers but is not the one it
      thinks — the SPA catch-all makes that silent, so the prefix is stated. */
  basePath: Schema.optionalKey(Schema.String),
  /** See {@link ExecutionEnvironmentZerops}. */
  zerops: Schema.optionalKey(ExecutionEnvironmentZerops),
  /** See {@link ExecutionEnvironmentUpdate}. */
  update: Schema.optionalKey(ExecutionEnvironmentUpdate),
  /** Absent when the server does not report whether the update read answered. */
  updateRead: Schema.optionalKey(Schema.Literals(["answered", "failed"])),
});
export type ExecutionEnvironmentDescriptor = typeof ExecutionEnvironmentDescriptor.Type;

export const RepositoryIdentityLocator = Schema.Struct({
  source: Schema.Literal("git-remote"),
  remoteName: TrimmedNonEmptyString,
  remoteUrl: TrimmedNonEmptyString,
});
export type RepositoryIdentityLocator = typeof RepositoryIdentityLocator.Type;

/**
 * The checkout's own remote when it names a different repository than the canonical one, such as
 * a fork that tracks its upstream. Clients group and label by it so a fork stays distinct from the
 * repository it forked, while pull request features keep the canonical identity.
 */
export const RepositoryOrigin = Schema.Struct({
  canonicalKey: TrimmedNonEmptyString,
  displayName: Schema.optionalKey(TrimmedNonEmptyString),
});
export type RepositoryOrigin = typeof RepositoryOrigin.Type;

export const RepositoryIdentity = Schema.Struct({
  canonicalKey: TrimmedNonEmptyString,
  locator: RepositoryIdentityLocator,
  /** Repository browser URL resolved from the server's configured hosting account. */
  webUrl: Schema.optionalKey(TrimmedNonEmptyString),
  rootPath: Schema.optionalKey(TrimmedNonEmptyString),
  displayName: Schema.optionalKey(TrimmedNonEmptyString),
  provider: Schema.optionalKey(TrimmedNonEmptyString),
  owner: Schema.optionalKey(TrimmedNonEmptyString),
  name: Schema.optionalKey(TrimmedNonEmptyString),
  origin: Schema.optionalKey(RepositoryOrigin),
});
export type RepositoryIdentity = typeof RepositoryIdentity.Type;

/** Key clients group checkouts by: a fork's own remote, otherwise the canonical repository. */
export function repositoryGroupingKeyOf(identity: RepositoryIdentity): string {
  return identity.origin?.canonicalKey ?? identity.canonicalKey;
}

/** Label clients show for a checkout's repository, matching `repositoryGroupingKeyOf`. */
export function repositoryGroupingDisplayNameOf(identity: RepositoryIdentity): string | undefined {
  return identity.origin
    ? (identity.origin.displayName ?? identity.origin.canonicalKey)
    : identity.displayName;
}

export const ScopedProjectRef = Schema.Struct({
  environmentId: EnvironmentId,
  projectId: ProjectId,
});
export type ScopedProjectRef = typeof ScopedProjectRef.Type;

export const ScopedThreadRef = Schema.Struct({
  environmentId: EnvironmentId,
  threadId: ThreadId,
});
export type ScopedThreadRef = typeof ScopedThreadRef.Type;
