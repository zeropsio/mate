/**
 * A Mate's changes in HQ (SPEC §3.2a), what replaces a pull request: the wire between HQ, zcp and
 * the client. A change is HQ's record of a Mate's work toward `main` in one repository of its
 * application, on a branch: the one it was opened on, `mate/<Mate's project id>/<number>` where it
 * named none. A branch is one open change's in the whole application. Its number grows from 1 per
 * application, across its repositories, and alone names it. Off any task, a Mate holds an open
 * change per branch it named plus its one default change per repository (named no branch), at most
 * {@link MATE_OPEN_CHANGES_MAX} in its application; on a task, the task's one change. HQ checks every body it reads with these schemas;
 * zcp reads this file as the spec.
 *
 * **The Mate's side**, `Authorization: Project <ZCP_API_KEY>` (`mate-hq spec/protocol.md` § Credentials),
 * always within the application HQ holds the Mate in (`mate` or `devstage`):
 *
 * - `POST /api/mate/repos` {@link EnsureRepoRequest} → {@link HqRepo};
 * - `POST /api/mate/changes` → `{change, created}`: the change a delivery goes to (`mate-hq
 *   spec/protocol.md`, Opening);
 * - `PATCH /api/mate/changes/:n` {@link EditChangeRequest} → {@link HqChange};
 * - `POST /api/mate/changes/:n/close`, no body → {@link HqChange}: its own open change closed
 *   without merging, its branch kept, said in the change's conversation in the Mate's name; another
 *   Mate's is `403 forbidden` `not_your_change`, none of that number `404 change_not_found`
 *   `unknown_change`, one no longer open `409 conflict` `change_not_open`, a task's `409 conflict`
 *   `change_on_task` (decided with its task, closed by a person);
 * - `POST /api/mate/changes/:n/attachments`, a raster picture → {@link AttachmentResponse};
 * - the link's `state` → its state (`mateLink.ts` `LinkedMate`), {@link MateChanges} included;
 * - git over HTTPS at `/git/<orgId>/<appId>/<repo>.git` (HQ does not serve the path without the
 *   organisation), Basic auth with the user `mate` and the credential as the password.
 *   A Mate fetches its application's repositories and pushes any branch but
 *   `main`, only forward: never a branch another Mate's open change is on (`not_your_ref`), nor one
 *   whose change was merged or closed until a change is opened on it again (`change_closed`), nor
 *   under `mate/` but its own change's (`unknown_change`), nor a tag. Nobody deletes a branch and `main` moves only by HQ's merge. A push refused is refused per
 *   ref in git's own report.
 *
 * **A person's side**, `Authorization: Bearer <session>`, wherever they may read the application:
 *
 * - `GET /api/apps/:appId/repos` → `{repos, next?}`, each a {@link RepoListEntry} with the app remote’s optional `remote.governance`;
 * - `PUT /api/apps/:appId/repos/:repo/upstream` {@link FollowRepoUpstreamRequest} → `204`, by a
 *   structure writer: HQ keeps the repository's code, made if new, and follows the GitHub
 *   repository at `url` — fetched by the application's Mates (the link state's `repos`, `follow`), never
 *   pushed to, no token kept; `DELETE` there, by a structure writer → `204`: no longer followed;
 * - HQ socket `compare` (`appId`, `repo`, {@link CompareQuery}) → {@link CompareResponse}: the
 *   commits between two of a repository's commits, each with the change that landed it;
 * - `GET /api/apps/:appId/changes/:n/metadata` → {@link ChangeMetadataResponse}; `GET …/commits`
 *   {@link ChangeDetailQuery} → {@link ChangeCommitsResponse};
 * - `GET`, `POST /api/apps/:appId/changes/:n/comments` → {@link CommentListResponse},
 *   {@link HqChangeComment};
 * - `GET` {@link attachmentPath} → the picture with its detected raster Content-Type;
 * - the structure socket carries changes too: {@link ChangesSnapshot}, {@link ChangesMessage};
 *   and its load data (`hqAppReads.ts`);
 * - a change's address, {@link changeUrl}, is HQ's: `GET /changes/<appId>/<n>` redirects
 *   (`302`) to the first client origin HQ answers, at {@link changeRoutePath}.
 *
 * **Answers.** A refusal is `{ code, reason }`: `403 forbidden` with a permission's reason
 * (`zeropsPermissions.ts`), `404` `repo_not_found` / `change_not_found` / `attachment_not_found` /
 * `commit_not_found` / `path_not_found`,
 * `409 conflict` `change_not_open` for a change merged or closed, `branch_taken` /
 * `branch_in_other_repo` / `protected_ref` for a change opened on another open change's branch / on
 * a branch the application has an open change on in another repository / on `main`, `mate/…` or a
 * full ref, `too_many_open` for a new change of a Mate already holding
 * {@link MATE_OPEN_CHANGES_MAX} open ones in the application, `400 invalid` for a body these
 * schemas refuse, `413 too_large`. A `503 zerops_unavailable` is "try again", never a refusal.
 *
 * @module hqChanges
 */
import { HqProblem, HqRecipeValidation } from "./hqProblems.ts";
import * as Schema from "effect/Schema";
import { HqWorkVerdict } from "./hqWorkVerdict.ts";
import * as SchemaTransformation from "effect/SchemaTransformation";
import { ItemTaskSource } from "@t3tools/contracts";
import { HqPullRequest } from "./hqGithub.ts";
import { HqDirectGitTarget, HqGitBranch, HqTargetTimestamp } from "./hqEnvironment.ts";

/** An id the git layer takes for an application or a repository (mate-hq `hq-git`, mirrored). */
const ID = "[A-Za-z0-9][A-Za-z0-9_-]{0,127}";

/** A change's title, at most this many characters (code points: zcp counts runes). */
const CHANGE_TITLE_MAX = 120;
/** A change's description, at most this many characters. */
const CHANGE_BODY_MAX = 20_000;
/** A comment on a change, at most this many characters. */
const COMMENT_BODY_MAX = 20_000;

/** Text of at most `max` characters, counted as code points, and no NUL, which no text in HQ keeps. */
const upTo = (max: number) =>
  Schema.String.check(
    Schema.makeFilter((text: string) =>
      text.includes("\u0000")
        ? "Expected no NUL"
        : [...text].length <= max
          ? undefined
          : `Expected at most ${String(max)} characters`,
    ),
  );

/** A repository's name in its application: its dev service's hostname. */
export const RepoName = Schema.String.check(Schema.isPattern(new RegExp(`^${ID}$`, "u")));

export const ChangeNumber = Schema.Number.check(
  Schema.isInt(),
  Schema.isGreaterThan(0),
  Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER),
);

/** A commit as git names it in full: SHA-1 or SHA-256. */
export const Sha = Schema.String.check(Schema.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u));

export const ChangeTitle = upTo(CHANGE_TITLE_MAX).check(
  Schema.makeFilter((title: string) => (title.trim() === "" ? "Expected a title" : undefined)),
);
export const ChangeBody = upTo(CHANGE_BODY_MAX);

export const ChangeState = Schema.Literals(["open", "merged", "closed"]);
export type ChangeState = typeof ChangeState.Type;

/** The change has not merged or closed. */
export function isActiveChange(state: string | undefined): boolean {
  return state === "open";
}

/** An instant, ISO 8601. */
const Instant = Schema.String;

/**
 * Whether a change merges into `main`, as its record keeps it: `unknown` until HQ has judged it;
 * a conflict's files are in its recorded review.
 */
export const MergeabilityKind = Schema.Literals([
  "clean",
  "conflict",
  "empty",
  "already_merged",
  "unrelated",
  "unknown",
]);
export type MergeabilityKind = typeof MergeabilityKind.Type;

/**
 * How many open changes of a repository HQ judges again when its `main` moves, newest first; the
 * rest read `unknown` until their detail is read. A task's change is judged beside them, every time:
 * its Mate is told when it stops merging. A push judges its own change.
 */
export const JUDGED_PER_MAIN_MOVE = 20;

/**
 * A branch a change is on: its name under `refs/heads/`, as git takes it (`fix-login`, never
 * `refs/heads/fix-login`); HQ refuses what git would not take.
 */
export const ChangeBranchName = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255));

/**
 * HQ's latest own push on a change's branch: right after change `landed` was squashed onto `main`
 * as `squash`, HQ brought `main` into this change stacked on it, moving its branch from `from` to
 * its merge commit `head` (authored `Core <core@hq.invalid>`) at `at`.
 */
export const HqCorePush = Schema.Struct({
  at: Instant,
  from: Sha,
  head: Sha,
  landed: ChangeNumber,
  squash: Sha,
});
export type HqCorePush = typeof HqCorePush.Type;

/**
 * Why an open change described before a push is a draft though HQ never compared its own diff:
 * `notes_timed_out` (its check of the push ran out of time) or `notes_unread` (it could not read
 * it). Open, so a reason a later HQ adds still decodes.
 */
export const HqDraftReason = Schema.String;
export type HqDraftReason = typeof HqDraftReason.Type;

/**
 * The newest comment on an open change that its own Mate did not write: when, and the Zerops user
 * who wrote it in Mate — `by` absent for one that came from GitHub.
 */
export const HqLastComment = Schema.Struct({
  at: Instant,
  by: Schema.optionalKey(Schema.String),
});
export type HqLastComment = typeof HqLastComment.Type;

/**
 * A part's result in the Preview build (HQ's protocol, Preview builds: Finish): `part` the hostname
 * of the part's main's preview, `role` why the build took it (`changed` for a part the change
 * touches, `caller` for one that calls it), `service` its preview's hostname once the Mate made it,
 * `commit` and `main` what the preview was built from and against, and `address` its public HTTPS
 * address once it serves one.
 */
const PreviewBuildPart = Schema.Struct({
  repo: RepoName,
  part: Schema.String,
  setup: Schema.String,
  role: Schema.Literals(["changed", "caller"]),
  service: Schema.optionalKey(Schema.String),
  commit: Schema.optionalKey(Sha),
  main: Schema.optionalKey(Sha),
  address: Schema.optionalKey(Schema.String),
  outcome: Schema.Literals(["ok", "failed", "unavailable", "not_run"]),
  phase: Schema.optionalKey(Schema.Literals(["build", "deploy", "health"])),
  appVersionId: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
  probe: Schema.optionalKey(
    Schema.Struct({
      url: Schema.String,
      status: Schema.optionalKey(Schema.Int),
      at: Instant,
    }),
  ),
});
export const HqAcceptedVersionNumber = Schema.Int.check(Schema.isGreaterThan(0));

const HqRevision = Schema.Struct({
  head: Schema.NullOr(Sha),
  text: Schema.String,
  state: Schema.Literals(["working", "ready"]),
});

export const HqVersionSummary = Schema.Struct({
  number: HqAcceptedVersionNumber,
  head: Sha,
  title: ChangeTitle,
  acceptedAt: Instant,
  /** True when the rule accepted this version. HQ omits it for a person's Accept. */
  byRule: Schema.optionalKey(Schema.Boolean),
  /** The Zerops user who accepted this version, when HQ recorded a person's Accept. */
  acceptedBy: Schema.optionalKey(Schema.String),
});

const HqAcceptedVersion = Schema.Struct({
  ...HqVersionSummary.fields,
  text: Schema.String,
  main: Schema.NullOr(Sha),
  builtTree: Schema.NullOr(Sha),
  body: ChangeBody,
  buildId: Schema.String,
  latestBuildId: Schema.String,
  snapshot: Schema.NullOr(
    Schema.Struct({
      services: Schema.Array(
        Schema.Struct({
          name: Schema.String,
          type: Schema.String,
          version: Schema.optionalKey(Schema.String),
        }),
      ),
      vaultDigest: Schema.String,
      lockfileDigest: Schema.optionalKey(Schema.String),
    }),
  ),
  headRef: Schema.String,
  builtRef: Schema.String,
});

const HqPreviewBuildState = Schema.Literals([
  "queued",
  "building",
  "passed",
  "failed",
  "stopped",
  "unavailable",
  "void",
]);
const BuildPhase = Schema.Literals(["build", "deploy", "health"]);
/** A build queued while its Mate is offline, or a taken one waiting for its next bounded attempt. */
const BuildWait = Schema.Literals(["offline", "unavailable"]);
const HqPreviewBuild = Schema.Struct({
  id: Schema.String,
  repo: RepoName,
  number: ChangeNumber,
  head: Sha,
  main: Schema.optionalKey(Sha),
  origin: Schema.Literals(["accept", "rebuild"]),
  version: Schema.optionalKey(HqAcceptedVersionNumber),
  state: HqPreviewBuildState,
  /** The Zerops user who stopped this build, when recorded. */
  stoppedBy: Schema.optionalKey(Schema.String),
  wait: Schema.optionalKey(BuildWait),
  reason: Schema.optionalKey(Schema.String),
  retryAt: Schema.optionalKey(Instant),
  steps: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        part: Schema.String,
        phase: BuildPhase,
        state: Schema.Literals(["started", "passed", "failed"]),
      }),
    ),
  ),
  parts: Schema.optionalKey(Schema.Array(PreviewBuildPart)),
  at: Instant,
});

const HqMergeAttempt = Schema.Struct({
  id: Schema.String,
  version: HqAcceptedVersionNumber,
  by: Schema.String,
  via: Schema.Literals(["hq", "github"]),
  state: Schema.Literals(["claimed", "unknown", "merged", "refused"]),
  reason: Schema.optionalKey(Schema.String),
  mergedSha: Schema.optionalKey(Sha),
});

const HqAsked = Schema.Struct({ userId: Schema.String, at: Instant });

/**
 * Why HQ did not merge the current Accepted version (HQ's protocol, Merge: `mergeRefusal`):
 * HQ's specific merge reason, the changes a dropped base or dropped held work names, the
 * recoveries HQ offers this reader, and the outside step that refused a GitHub merge. Steps,
 * reasons and offers stay open strings, so a word this client does not know keeps the change.
 */
export const HqMergeRefusal = Schema.Struct({
  reason: Schema.String,
  changes: Schema.optionalKey(Schema.Array(ChangeNumber)),
  offers: Schema.optionalKey(Schema.Array(Schema.String)),
  cause: Schema.optionalKey(
    Schema.Struct({
      step: Schema.String,
      status: Schema.optionalKey(Schema.Int),
      message: Schema.optionalKey(Schema.String),
      access: Schema.optionalKey(Schema.String),
    }),
  ),
});
export type HqMergeRefusal = typeof HqMergeRefusal.Type;

const UnknownStanding = Schema.Struct({ kind: Schema.Literal("unknown") });
// Keep the change readable when HQ introduces a standing this client cannot act on.
const UnrecognizedStanding = Schema.Struct({ kind: Schema.String }).pipe(
  Schema.decodeTo(
    UnknownStanding,
    SchemaTransformation.transform<typeof UnknownStanding.Type, { readonly kind: string }>({
      decode: () => ({ kind: "unknown" }),
      encode: (standing) => standing,
    }),
  ),
);

const AcceptanceNote = Schema.optionalKey(Schema.Literal("then merges"));
const HqChangeNotice = Schema.Literals(["waiting", "taken"]);
export type HqChangeNotice = typeof HqChangeNotice.Type;
const Notice = Schema.optionalKey(HqChangeNotice);

export const HqDraftStanding = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["working", "rule-stopped"]) }),
  Schema.Struct({ kind: Schema.Literal("failed"), notice: Notice }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("building"),
    note: AcceptanceNote,
  }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("waiting"),
    wait: Schema.Literal("offline"),
    note: AcceptanceNote,
  }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("unavailable"),
    retryAt: Instant,
    note: AcceptanceNote,
  }),
  // HQ transfers open code changes with a personal Mate. Blocked describes included work.
  Schema.Struct({
    kind: Schema.Literal("blocked"),
    reason: Schema.Literals(["base not accepted", "base dropped", "holds other work"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("ready"),
    /** One of {@link HqReadyNote} today; a note HQ adds later decodes and reads as a plain ready. */
    note: Schema.optionalKey(Schema.String),
  }),
  UnrecognizedStanding,
]);
export type HqDraftStanding = typeof HqDraftStanding.Type;

/** The notes HQ defines for a `ready` Draft, at most one, in HQ's order of precedence. */
export type HqReadyNote =
  | "needs a Mate update"
  | "after failure"
  | "stopped"
  | "could not build"
  | "first version";

export const HqNotMergedReason = Schema.Literals([
  "conflict",
  "refused",
  "check failed",
  "no right",
  "turned off",
  "not now",
]);
export type HqNotMergedReason = typeof HqNotMergedReason.Type;

export const HqAcceptedChangeStanding = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("merged"),
    reason: Schema.Literals(["in Mate", "on GitHub", "as part of"]),
    note: Schema.optionalKey(Schema.Literal("by rule")),
  }),
  Schema.Struct({
    kind: Schema.Literal("dropped"),
    reason: Schema.Literals(["in Mate", "on GitHub"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("merging"),
    reason: Schema.Literals(["claimed", "unknown"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("blocked"),
    reason: Schema.Literal("GitHub disconnected"),
  }),
  Schema.Struct({
    kind: Schema.Literal("sending"),
    reason: Schema.Literals(["pending", "behind", "diverged"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("conflict"),
    notice: Notice,
    /**
     * The merged change whose landing commit on `main` first changed a conflicting path; `null`
     * when that commit landed no change. Absent from an answer recorded before HQ said it.
     */
    with: Schema.optionalKey(
      Schema.NullOr(Schema.Struct({ repo: RepoName, number: ChangeNumber })),
    ),
  }),
  // `repo` names the repository whose `main` moved when HQ queued the recheck; a person's
  // Rebuild carries none.
  Schema.Struct({ kind: Schema.Literal("rebuilding"), repo: Schema.optionalKey(RepoName) }),
  Schema.Struct({ kind: Schema.Literal("rebuild-failed"), notice: Notice }),
  // The latest build passed against an older `main` of `repo` (the change's own or a caller's)
  // and no Rebuild is open: Merge refuses it until a Rebuild passes.
  Schema.Struct({ kind: Schema.Literal("main-moved"), repo: RepoName }),
  Schema.Struct({ kind: Schema.Literals(["base-dropped", "base-first", "newer-work"]) }),
  Schema.Struct({
    kind: Schema.Literal("github-wait"),
    reason: Schema.Literals(["checks", "review"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("merge-waits"),
    reason: Schema.Literals(["checks", "review", "base"]),
  }),
  Schema.Struct({ kind: Schema.Literal("not-merged"), reason: Schema.String, notice: Notice }),
  Schema.Struct({
    kind: Schema.Literal("mergeable"),
    notes: Schema.optionalKey(Schema.Array(Schema.Literal("checks state"))),
  }),
  UnrecognizedStanding,
]);
export type HqAcceptedChangeStanding = typeof HqAcceptedChangeStanding.Type;

export const HqChangeStanding = Schema.Struct({
  draft: Schema.NullOr(HqDraftStanding),
  change: Schema.NullOr(HqAcceptedChangeStanding),
});
export type HqChangeStanding = typeof HqChangeStanding.Type;

const HqChangePress = Schema.Literals([
  "review",
  "accept",
  "accept-merge",
  "send-back",
  "not-now",
  "try-again",
  "stop",
  "rebuild",
  "merge",
  "ask",
  "take-back",
  "ask-mate",
  "drop",
]);
export type HqChangePress = typeof HqChangePress.Type;
// End-task modifies a Drop. It has no press or next move of its own.
const HqChangeOffer = Schema.Union([HqChangePress, Schema.Literal("end-task")]);
export type HqChangeOffer = typeof HqChangeOffer.Type;
const isChangeOffer = Schema.is(HqChangeOffer);
const HqChangeOffers = Schema.Array(Schema.String).pipe(
  Schema.decodeTo(
    Schema.Array(HqChangeOffer),
    SchemaTransformation.transform<ReadonlyArray<HqChangeOffer>, ReadonlyArray<string>>({
      decode: (offers) => offers.filter(isChangeOffer),
      encode: (offers) => offers,
    }),
  ),
);

const HqChangeNext = Schema.Struct({
  who: Schema.NullOr(
    Schema.Union([
      Schema.Array(Schema.String),
      Schema.Literals(["mate", "mergers", "structure-writers"]),
    ]),
  ),
  move: Schema.Union([
    HqChangePress,
    Schema.Literals([
      "reconnect",
      "describe",
      "merge-main",
      "build-preview",
      "wait-mate",
      "wait-build",
      "wait-base",
      "wait-checks",
      "wait-review",
      "wait-github",
      "wait-merge",
    ]),
  ]),
});
export type HqChangeNext = typeof HqChangeNext.Type;

/**
 * One thing that runs for a Mate's application in its project, as zcp composes it (HQ's protocol,
 * Runs; zcp `docs/spec-mate.md` §2.8e): a `dev` copy holding a branch other than `main`, a change's
 * `preview`, or a part's `main` preview. `part` is the hostname of the part's main's preview,
 * `host` the copy's alias or dev service or the service it runs in. `branch` is a dev copy's;
 * `role` a preview's; `change` a preview's own, and in a person's Mate value also a dev copy's
 * open change. `commit` is `null` where zcp cannot tell; `address` is present while it serves one.
 * `state` is `asleep` while it is stopped and `waking` while a start of it runs.
 */
export const HqRun = Schema.Struct({
  slot: Schema.Literals(["dev", "preview", "main"]),
  repo: RepoName,
  part: Schema.String.check(Schema.isMinLength(1)),
  host: Schema.String.check(Schema.isMinLength(1)),
  branch: Schema.optionalKey(ChangeBranchName),
  change: Schema.optionalKey(ChangeNumber),
  role: Schema.optionalKey(Schema.Literals(["changed", "caller"])),
  commit: Schema.NullOr(Sha),
  address: Schema.optionalKey(Schema.String),
  state: Schema.Literals(["building", "waking", "running", "asleep", "failed", "unknown"]),
});
export type HqRun = typeof HqRun.Type;

/**
 * The one address a change offers a person to open (HQ's protocol, Change standing: `open`): the
 * Draft's dev copy before Accept and after newer work, its preview after a passing Accept, never
 * both; `slot`, `address` and `state` are that run's. Every reader of the change reads the same.
 */
export const HqOpen = Schema.Struct({
  slot: HqRun.fields.slot,
  address: Schema.String,
  state: HqRun.fields.state,
});
export type HqOpen = typeof HqOpen.Type;

// Shared with the compact navigation view, which carries no Work verdict.
export const HqChangeLifecycleFields = {
  base: Schema.optionalKey(
    Schema.Struct({
      number: ChangeNumber,
      version: HqAcceptedVersionNumber,
      behind: Schema.optionalKey(Schema.Boolean),
    }),
  ),
  holds: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        number: ChangeNumber,
        admitted: Schema.Literals(["base", "combined", "none"]),
      }),
    ),
  ),
  heldBy: Schema.optionalKey(ChangeNumber),
  without: Schema.optionalKey(Schema.Array(ChangeNumber)),
  revision: Schema.optionalKey(HqRevision),
  ready: Schema.optionalKey(Schema.Boolean),
  previewBuild: Schema.optionalKey(HqPreviewBuild),
  merge: Schema.optionalKey(HqMergeAttempt),
  mergeRefusal: Schema.optionalKey(HqMergeRefusal),
  asked: Schema.optionalKey(HqAsked),
  mergeCandidates: Schema.optionalKey(Schema.Array(Schema.String)),
  standing: HqChangeStanding,
  may: HqChangeOffers,
  asks: Schema.Boolean,
  next: Schema.optionalKey(Schema.NullOr(HqChangeNext)),
  /** The address the change offers to open, `null` for none; absent from an HQ that names none. */
  open: Schema.optionalKey(Schema.NullOr(HqOpen)),
};

export function withoutUnknownStandingOffers<
  T extends {
    readonly standing?: HqChangeStanding;
    readonly may?: ReadonlyArray<HqChangeOffer>;
    readonly asks?: boolean;
    readonly next?: HqChangeNext | null;
  },
>(change: T): T {
  return change.standing?.draft?.kind === "unknown" || change.standing?.change?.kind === "unknown"
    ? { ...change, may: [], asks: false, ...("next" in change ? { next: null } : {}) }
    : change;
}

/**
 * HQ's view of a change for this reader. The working branch and revision are present only
 * when HQ admits the reader to the Draft.
 */
const HqChangeRecord = Schema.Struct({
  ...HqChangeLifecycleFields,
  /** HQ's Work verdict on this change: only the application's detail record carries it. */
  work: Schema.optionalKey(HqWorkVerdict),
  authorUserId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  /** The task this change is for: its brief is the task's words as they stand at HQ's read. */
  task: Schema.optionalKey(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      source: ItemTaskSource,
      brief: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
  acceptedVersion: Schema.optionalKey(HqAcceptedVersion),
  versions: Schema.optionalKey(Schema.Array(HqVersionSummary)),
  versionsNext: Schema.optionalKey(Schema.String),
  recipeValidation: Schema.optionalKey(HqRecipeValidation),
  problems: Schema.optionalKey(Schema.Array(HqProblem)),
  appId: Schema.String,
  /** The one repository the change touches. */
  repo: RepoName,
  /** Grows within the application, across its repositories, from 1: alone it names the change. */
  number: ChangeNumber,
  /** The Mate's Zerops project. */
  mateProjectId: Schema.String,
  /**
   * On an open change: its Mate is no longer one of the application's — its project deleted, or
   * taken out of it. A person may close it or hand it to another of the application's Mates
   * (`POST …/hand`). Absent otherwise.
   */
  mateGone: Schema.optionalKey(Schema.Literal(true)),
  /** The branch it is on. */
  branch: Schema.optionalKey(ChangeBranchName),
  title: ChangeTitle,
  /** Markdown; empty until the Mate describes the change. */
  body: ChangeBody,
  state: ChangeState,
  head: Schema.NullOr(Sha),
  mergedSha: Schema.NullOr(Sha),
  landedHead: Schema.NullOr(Sha),
  openedAt: Instant,
  mergedAt: Schema.NullOr(Instant),
  closedAt: Schema.NullOr(Instant),
  /**
   * On a change closed without merging: its own Mate closed it, work it gave up — a Mate closes no
   * other's. Absent where a person or HQ closed it.
   */
  closedByMate: Schema.optionalKey(Schema.Literal(true)),
  /** The Zerops user who dropped this change in Mate, when HQ recorded a person. */
  closedBy: Schema.optionalKey(Schema.String),
  /**
   * On a closed change: another change of its repository was built on it and landed first, so
   * that landing's squash carried every commit of this one onto `main`, and HQ closed it by
   * itself. The number of that change. Nothing of it was given up: it has no squash of its own
   * (`mergedSha` stays `null`) and its work is on `main`. Absent on every other change.
   */
  landedWith: Schema.optionalKey(ChangeNumber),
  /** Its last push, edit of its words, or comment. */
  updatedAt: Instant,
  /**
   * As HQ judged it on the last push to it or move of `main`
   * ({@link JUDGED_PER_MAIN_MOVE}), or the last read of its detail.
   */
  mergeability: MergeabilityKind,
  /** Whether `main` has moved past the change's merge base, judged with `mergeability`. */
  behind: Schema.Boolean,
  /**
   * On a merged code change: whether it was the first of its application's to merge, no other code
   * change merged before it. Recorded by HQ as it merges. Absent for a change not merged, a recipe
   * repository's, and one merged before HQ recorded it.
   */
  firstCodeMerge: Schema.optionalKey(Schema.Boolean),
  /**
   * On a merged change: whether GitHub merged a head no person merged in Mate — merged outside
   * Mate. Absent for a change not merged.
   */
  landedOutside: Schema.optionalKey(Schema.Boolean),
  /** HQ's latest own push on its branch ({@link HqCorePush}); absent where HQ never moved it. */
  corePush: Schema.optionalKey(HqCorePush),
  /**
   * On an open change: the newest comment a person left on it ({@link HqLastComment}). Absent
   * while it has none, and on a merged or closed change.
   */
  lastComment: Schema.optionalKey(HqLastComment),
  /**
   * On an open change described before a push: why it is a draft again ({@link HqDraftReason}).
   * Absent otherwise, and gone once it is described again.
   */
  draftReason: Schema.optionalKey(HqDraftReason),
  /**
   * How many comments were said on it: the room its review's conversation holds while it reads
   * them.
   */
  comments: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  /**
   * The pull request it is mirrored to on GitHub, through the organization's GitHub app; absent
   * where its repository mirrors through no app.
   */
  pullRequest: Schema.optionalKey(HqPullRequest),
  /** Where an open change merges. It awaits a pull request while HQ has recorded none on its GitHub route. */
  mergeRoute: Schema.optionalKey(
    Schema.Struct({
      via: Schema.Literals(["hq", "github"]),
      awaits: Schema.optionalKey(Schema.Literal("pull_request")),
    }),
  ),
  /**
   * Since when its branch on GitHub holds commits its head here does not, and its head commits
   * GitHub's does not: nothing is pushed there until either side moves. Absent while they follow.
   */
  mirrorDivergedSince: Schema.optionalKey(HqTargetTimestamp),
  /** The Mate has given up repairing checks; a person is needed. */
  checksGivenUp: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ reason: Schema.Literals(["tries", "no-agent", "usage-limit"]) })),
  ),
});
export const HqChange = HqChangeRecord.pipe(
  Schema.decodeTo(
    Schema.toType(HqChangeRecord),
    SchemaTransformation.transform({
      decode: withoutUnknownStandingOffers,
      encode: (change) => change,
    }),
  ),
);
export type HqChange = typeof HqChange.Type;

/** `GET /api/mate/changes?repo=&branch=` reads the Mate's own open change on that branch. */
export const MateBranchChange = Schema.Struct({ change: Schema.NullOr(HqChange) });

/** A repository HQ keeps for an application, served at `/git/<orgId>/<appId>/<name>.git`. */
export const HqRepo = Schema.Struct({ appId: Schema.String, name: RepoName });
export type HqRepo = typeof HqRepo.Type;

/** Credential-free repository address; userinfo, query and fragment are never public metadata. */
export const HqRemoteUrl = Schema.String.check(
  Schema.makeFilter((value: string) => {
    try {
      const url = new URL(value);
      return value.trim() === value &&
        url.protocol === "https:" &&
        url.username === "" &&
        url.password === "" &&
        url.search === "" &&
        url.hash === "" &&
        url.hostname !== "" &&
        url.pathname !== "/" &&
        !/[\s\\]/u.test(value) &&
        !/%(?![0-9a-f]{2})/iu.test(value) &&
        !/(?:^|\/)(?:\.|\.\.)(?:\/|$)/u.test(value) &&
        !Array.from(decodeURIComponent(url.pathname)).some(
          (character) => character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127,
        )
        ? undefined
        : "Expected a credential-free HTTPS repository URL";
    } catch {
      return "Expected a credential-free HTTPS repository URL";
    }
  }),
);

/** GitHub supplies a stable repository id; other hosts may prove only the URL. */
export const HqRemoteIdentity = Schema.Struct({
  url: HqRemoteUrl,
  repositoryId: Schema.NullOr(Schema.String.check(Schema.isMinLength(1))),
});
export type HqRemoteIdentity = typeof HqRemoteIdentity.Type;

/**
 * Whether GitHub lets only what Mate approved reach a repository's default branch: `governed` — an
 * active ruleset there requires a pull request and the status `mate/gate` from this HQ's GitHub app,
 * which HQ writes only on a head a person merged in Mate — else advisory, by its first missing
 * step: the app's installation has not approved writing statuses, no ruleset requires a pull
 * request, `mate/gate` is not required, or it is required from any source. Who may bypass the
 * ruleset is GitHub's and unread.
 */
export const HqRepoGovernance = Schema.Literals([
  "governed",
  "permission_not_approved",
  "no_ruleset",
  "gate_not_required",
  "gate_not_pinned",
]);
export type HqRepoGovernance = typeof HqRepoGovernance.Type;

/** Safe custody evidence, never the sealed or plaintext credential. */
export const HqRepoRemote = Schema.Struct({
  ...HqRemoteIdentity.fields,
  keptAt: HqTargetTimestamp,
  keptBy: Schema.String,
  expiresAt: Schema.NullOr(HqTargetTimestamp),
  invalidSince: Schema.NullOr(HqTargetTimestamp),
  /** How HQ reaches it: one of the organization's GitHub apps (no token kept) or a person's token. */
  via: Schema.Literals(["app", "token"]),
  /**
   * The organization's GitHub app it goes through (`HqGithubApp.appId`); `null` through a token or
   * an app HQ no longer holds.
   */
  githubAppId: Schema.NullOr(Schema.Number),
  /**
   * Since when HQ's `main` and the default branch there hold histories neither contains, so the
   * mirror moves neither (`githubMirror.ts`); absent while they follow each other.
   */
  divergedSince: Schema.optionalKey(HqTargetTimestamp),
});
export type HqRepoRemote = typeof HqRepoRemote.Type;

/** A token's expiry reads as its day on every Git surface; an absent expiry header leaves it unknown. */
export const tokenExpiryLabel = (expiresAt: string | null, now?: number) =>
  expiresAt === null
    ? "Expiry not reported"
    : `Token ${now !== undefined && Date.parse(expiresAt) <= now ? "expired" : "expires"} ${expiresAt.slice(0, 10)}`;

/** Candidate token input is confined to the person-facing mutating remote verbs. */
const RemoteToken = Schema.String.check(Schema.isMinLength(1));
export const KeepRepoRemoteRequest = Schema.Struct({ url: HqRemoteUrl, token: RemoteToken });
export type KeepRepoRemoteRequest = typeof KeepRepoRemoteRequest.Type;
export const ReplaceRepoRemoteTokenRequest = Schema.Struct({ token: RemoteToken });
export type ReplaceRepoRemoteTokenRequest = typeof ReplaceRepoRemoteTokenRequest.Type;
export const UpdateRepoRemoteAddressRequest = Schema.Struct({ url: HqRemoteUrl });
export type UpdateRepoRemoteAddressRequest = typeof UpdateRepoRemoteAddressRequest.Type;
export const FollowRepoUpstreamRequest = Schema.Struct({ url: HqRemoteUrl });
export type FollowRepoUpstreamRequest = typeof FollowRepoUpstreamRequest.Type;

/**
 * What a GitHub token may read of the repository's CI, as one read each proved: `granted` (GitHub
 * answered), `missing` (GitHub refused it this permission) or `unknown`. Needed only to show CI;
 * a missing one never refuses the token.
 */
const HqTokenReadAccess = Schema.Literals(["granted", "missing", "unknown"]);
export const HqTokenCiAccess = Schema.Struct({
  checks: HqTokenReadAccess,
  statuses: HqTokenReadAccess,
  actions: HqTokenReadAccess,
});
export type HqTokenCiAccess = typeof HqTokenCiAccess.Type;

/** Host probes return proven facts or a named refusal, never host bodies or credential values. */
export const HqRemoteProbe = Schema.Union([
  Schema.Struct({
    ok: Schema.Literal(true),
    remote: Schema.Struct({
      ...HqRemoteIdentity.fields,
      expiresAt: Schema.NullOr(HqTargetTimestamp),
      invalidSince: Schema.NullOr(HqTargetTimestamp),
      keptAt: Schema.optionalKey(HqTargetTimestamp),
      keptBy: Schema.optionalKey(Schema.String),
    }),
    /** GitHub tokens only. */
    ci: Schema.optionalKey(HqTokenCiAccess),
  }),
  Schema.Struct({
    ok: Schema.Literal(false),
    reason: Schema.String,
    status: Schema.optionalKey(Schema.Int),
    retryAt: Schema.optionalKey(Schema.NullOr(HqTargetTimestamp)),
  }),
]);
export type HqRemoteProbe = typeof HqRemoteProbe.Type;

/**
 * Both displayed tips fence adoption; the server re-reads them under its repository lock.
 * A null mainHead means there is no main yet. A null remoteHead means the remote has no such branch.
 */
export const HqGitAdoption = Schema.Struct({
  repo: RepoName,
  remote: HqRemoteIdentity,
  branch: HqGitBranch,
  mainHead: Schema.NullOr(Sha),
  remoteHead: Schema.NullOr(Sha),
  branchRules: Schema.optionalKey(Schema.Literal("none_on_plan")),
  /** GitHub only: what the kept token may read of this branch's CI. */
  ci: Schema.optionalKey(HqTokenCiAccess),
  changedFiles: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  seed: Schema.Boolean,
});
export type HqGitAdoption = typeof HqGitAdoption.Type;
export const PreviewGitEnvironmentRequest = Schema.Struct({
  target: HqDirectGitTarget,
});
export type PreviewGitEnvironmentRequest = typeof PreviewGitEnvironmentRequest.Type;
export const AddGitEnvironmentRequest = Schema.Struct({
  tier: Schema.Literals(["stage", "production"]),
  name: Schema.String.check(Schema.isMinLength(1)),
  target: HqDirectGitTarget,
  adoption: Schema.Array(HqGitAdoption).check(Schema.isMinLength(1)),
}).check(
  Schema.makeFilter((value) =>
    value.adoption.every((review) => review.branch === value.target.branch) &&
    new Set(value.adoption.map((review) => review.repo)).size === value.adoption.length
      ? undefined
      : "Expected each repository once at the reviewed branch",
  ),
);
export type AddGitEnvironmentRequest = typeof AddGitEnvironmentRequest.Type;

const RepoChangeRef = Schema.Struct({ mateId: Schema.String, number: ChangeNumber });

/**
 * What a repository is to its application, as HQ decides it: the recipe's own setup files
 * (`setup`), HQ's untouched copy of a utility a tier runs that no dev or stage runtime builds from
 * and nobody connected (`utility`), or the application's code (`project`).
 */
export const RepoRole = Schema.Literals(["setup", "utility", "project"]);
export type RepoRole = typeof RepoRole.Type;

/**
 * One of an application's repositories as a person reads it: `main`'s head as HQ last recorded it
 * (none before HQ has), and when `main` last moved — the repository's making, before it ever has.
 */
export const RepoListEntry = Schema.Struct({
  name: RepoName,
  role: RepoRole,
  remote: Schema.optionalKey(Schema.NullOr(HqRepoRemote)),
  /** The GitHub repository whose code its Mates fetch while HQ keeps it (`follow`); a remote outranks it. */
  follows: Schema.optionalKey(HqRemoteUrl),
  /**
   * How HQ's mirror last followed its remote: when it last pushed or fetched (`syncedAt`, `null`
   * before it has) and since when the histories split. Absent or `null` with no mirrored remote.
   */
  mirror: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        syncedAt: Schema.NullOr(Schema.String),
        divergedSince: Schema.NullOr(Schema.String),
      }),
    ),
  ),
  mainHead: Schema.NullOr(Sha),
  updatedAt: Instant,
  branchChanges: Schema.optionalKey(Schema.Record(Schema.String, RepoChangeRef)),
  commitChanges: Schema.optionalKey(Schema.Record(Sha, RepoChangeRef)),
  /** Storage usage in bytes, absent while HQ has no figure for this repository. */
  usedBytes: Schema.optionalKey(Schema.Number),
  /**
   * Its cap in whole GiB, the quota Zerops bills and that quota's price per 30 days in dollars:
   * HQ sends them with `usedBytes`, from the same read as its storage answer (`HqRepoStorage`).
   */
  capGiB: Schema.optionalKey(Schema.Number),
  billedGiB: Schema.optionalKey(Schema.Number),
  priceUsdPer30Days: Schema.optionalKey(Schema.Number),
  /** Where Git clones it, as HQ gives it; used as given (protocol §repos). */
  url: Schema.optionalKey(Schema.String),
  /**
   * HQ's offer to this person to delete it, with the reason it does not (`group_repository`,
   * `in_use:<holder>`, a permission's). Absent from an HQ that does not offer deletion.
   */
  canDelete: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({ allow: Schema.Literal(true) }),
      Schema.Struct({ allow: Schema.Literal(false), reason: Schema.String }),
    ]),
  ),
  /** HQ's offer to keep it when deleting the application; absent from a Mate's listing. */
  canKeep: Schema.optionalKey(
    Schema.Union([
      Schema.Struct({ allow: Schema.Literal(true) }),
      Schema.Struct({ allow: Schema.Literal(false), reason: Schema.String }),
    ]),
  ),
  /** An optional suggestion, read from bounded root metadata at this exact main head. */
  releaseVersion: Schema.optionalKey(
    Schema.Struct({
      tag: Schema.String,
      path: Schema.Literals(["VERSION", "package.json"]),
    }),
  ),
});
export type RepoListEntry = typeof RepoListEntry.Type;

/** The GitHub rules and the remote they describe, from one page of the repository list. */
export const AppReposGovernance = Schema.Struct({
  repos: Schema.Array(
    Schema.Struct({
      name: RepoName,
      remote: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            url: HqRemoteUrl,
            via: HqRepoRemote.fields.via,
            governance: Schema.optionalKey(HqRepoGovernance),
          }),
        ),
      ),
      mirror: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            syncedAt: Schema.NullOr(Schema.String),
          }),
        ),
      ),
    }),
  ),
  next: Schema.optionalKey(Schema.String),
});

/** `POST /api/mate/repos`: the repository of this name in the Mate's application, made if new. */
export const EnsureRepoRequest = Schema.Struct({ name: RepoName });

/**
 * `PATCH /api/mate/changes/:n`: the Mate's open change's title or description.
 */
const EditChangeRequest = Schema.Struct({
  title: Schema.optionalKey(ChangeTitle),
  body: Schema.optionalKey(ChangeBody),
}).check(
  Schema.makeFilter((edit: { readonly title?: string; readonly body?: string }) =>
    edit.title === undefined && edit.body === undefined ? "Expected a title or a body" : undefined,
  ),
);
type EditChangeRequest = typeof EditChangeRequest.Type;

/**
 * `POST /api/mate/changes/:n/attachments`: a picture for the open change's description, sent
 * as the body itself with its raster Content-Type (PNG, JPEG, GIF, WebP or AVIF), at most {@link ATTACHMENT_MAX_BYTES}.
 */
export const ATTACHMENT_MAX_BYTES = 20 * 1024 * 1024;

/**
 * The picture kept: its id, and its path at HQ ({@link attachmentPath}). A description shows it at
 * the official address followed by that path, the address zcp already speaks to.
 */
const AttachmentResponse = Schema.Struct({ id: Schema.String, path: Schema.String });
type AttachmentResponse = typeof AttachmentResponse.Type;

/**
 * How many of a Mate's merged or closed changes in a repository its own state carries beside every
 * open one, newest first.
 */
export const MATE_CHANGES_PER_REPO = 10;

/**
 * How many open changes a Mate off any task may hold in its application, in all its repositories:
 * its default changes, those on branches it named and those handed to it. A person's hand-over is never refused for it.
 */
export const MATE_OPEN_CHANGES_MAX = 5;

/**
 * One of a Mate's own changes, as the Mate reads its outcome: open, merged, or closed — and its
 * title, so a Mate tells its changes in one repository apart without opening one.
 */
export const MateChange = Schema.Struct({
  repo: RepoName,
  number: ChangeNumber,
  title: Schema.String,
  state: ChangeState,
  head: Schema.NullOr(Sha),
  mergedSha: Schema.NullOr(Sha),
  landedHead: Schema.NullOr(Sha),
  /** The working branch, when HQ admits the reader to it. */
  branch: Schema.optionalKey(ChangeBranchName),
  /**
   * A change a person handed to this Mate after its own Mate was gone: its work is on `branch`,
   * which this Mate pushes from then on. Absent otherwise.
   */
  handed: Schema.optionalKey(Schema.Literal(true)),
  /** On a closed change: the landing that carried it whole, as {@link HqChange} `landedWith`. */
  landedWith: Schema.optionalKey(ChangeNumber),
  /** HQ's latest own push on its branch, as {@link HqChange} `corePush`. */
  corePush: Schema.optionalKey(HqCorePush),
  /** Why a described change is a draft again, as {@link HqChange} `draftReason`. */
  draftReason: Schema.optionalKey(HqDraftReason),
  /**
   * On an open change: how it merges into `main` and whether `main` moved past its merge base, as
   * HQ last judged it ({@link HqChange} `mergeability`, `behind`). Absent on a merged or closed one.
   */
  mergeability: Schema.optionalKey(MergeabilityKind),
  behind: Schema.optionalKey(Schema.Boolean),
  /** The last update on an open change, or when a change settled. */
  updatedAt: Schema.optionalKey(Instant),
  previewBuild: HqChangeRecord.fields.previewBuild,
  checksGivenUp: HqChangeRecord.fields.checksGivenUp,
  /**
   * On an open change: whether its previews run (`run`: its current revision is its latest
   * Accepted version's) or stop; absent on a merged or closed one, whose previews do not exist.
   */
  previews: Schema.optionalKey(Schema.Literals(["run", "stop"])),
});
export type MateChange = typeof MateChange.Type;

/**
 * What a Mate's own state carries of its changes, beside its record (`@t3tools/shared/mateLink`
 * `LinkedMate`, which the link's `state` brings down). The application HQ holds the Mate
 * in, by id and by its name now, none for a Mate in no application; and in each of that application's repositories, every
 * open change of the Mate's and its latest {@link MATE_CHANGES_PER_REPO} merged or closed ones,
 * newest first. A change missing from it is merged or closed. An automated Mate holds one open per
 * task; a Mate on no task one per branch it named plus its default change (`openPerBranch`).
 */
export const MateChanges = Schema.Struct({
  appId: Schema.NullOr(Schema.String),
  appName: Schema.NullOr(Schema.String),
  changes: Schema.Array(MateChange),
  /**
   * For a Mate in an application: this HQ keeps a Mate's open change per branch it names beside its
   * default change (`POST /api/mate/changes`). Absent for a Mate in no application.
   */
  openPerBranch: Schema.optionalKey(Schema.Literal(true)),
  /**
   * For a Mate in an application that limits who merges and releases: the person it works for may
   * be unable to merge. Absent where nothing is limited or it is in no application.
   */
  mergeLimited: Schema.optionalKey(Schema.Literal(true)),
});
export type MateChanges = typeof MateChanges.Type;

/** A commit on the change and not on `main`. */
export const ChangeCommit = Schema.Struct({
  sha: Sha,
  /** Its message's first line. */
  subject: Schema.String,
  authorName: Schema.String,
  /** When it was committed. */
  at: Instant,
});
export type ChangeCommit = typeof ChangeCommit.Type;

/** How many commits a comparison names at most: the git layer's bound on a log (mate-hq `hq-git`). */
export const COMPARE_COMMITS_MAX = 100;

/**
 * The empty first commit HQ starts every repository it makes on (`madeRepo`), as a comparison names
 * it: by HQ, landed by no change. It carries no code, so it is nobody's change to release.
 */
export const HQ_FIRST_COMMIT = { authorName: "HQ", subject: "Initial commit" } as const;

/** How far a comparison counts: the git layer's bound on a walk of history. */
export const COMPARE_COUNT_MAX = 10000;

/**
 * HQ socket `compare` with `base?` and `head`, by the repository's name: the
 * commits git's `base..head` names — reachable from `head`, not from `base` — and with no
 * `base`, every commit up to `head`. Both are commits anywhere in the repository's history, and
 * `base` need not come before `head`: a rollback asks both ways, what leaves (`target..running`)
 * and what comes back (`running..target`). Either one not a commit of the repository is `compare-error` with `commit_not_found`.
 */
export const CompareQuery = Schema.Struct({ base: Schema.optionalKey(Sha), head: Sha });
export type CompareQuery = typeof CompareQuery.Type;

/** A commit a comparison names, and the change whose merge it is, where one of this application's is. */
export const CompareCommit = Schema.Struct({
  sha: Sha,
  /** Its message's first line. */
  subject: Schema.String,
  authorName: Schema.String,
  /** When it was committed. */
  at: Instant,
  /** None for a commit no change of HQ's landed: a recipe's, a person's, one from before HQ. */
  change: Schema.NullOr(
    Schema.Struct({ number: ChangeNumber, title: ChangeTitle, mateProjectId: Schema.String }),
  ),
});
export type CompareCommit = typeof CompareCommit.Type;

/**
 * The comparison: its commits newest first, at most {@link COMPARE_COMMITS_MAX} (`truncated` when
 * more lie between), and how many lie between, counted up to {@link COMPARE_COUNT_MAX} — that many
 * means at least as many. None between is an answer too.
 */
export const CompareResponse = Schema.Struct({
  base: Schema.NullOr(Sha),
  head: Sha,
  commits: Schema.Array(CompareCommit),
  truncated: Schema.Boolean,
  total: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type CompareResponse = typeof CompareResponse.Type;

/** The change's head and `main` as the person was shown them: what a read of its commits asks at. */
export const ChangeDetailQuery = Schema.Struct({
  version: Schema.optionalKey(HqAcceptedVersionNumber),
  expectedHead: Schema.optionalKey(Sha),
  expectedMain: Schema.optionalKey(Sha),
});
export type ChangeDetailQuery = typeof ChangeDetailQuery.Type;

export interface ChangeMetadataQuery {
  readonly version?: number;
  readonly versionsAfter?: string;
}

export const changeQuerySuffix = (query: ChangeDetailQuery | ChangeMetadataQuery): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const encoded = search.toString();
  return encoded === "" ? "" : `?${encoded}`;
};

/** A file a change delivers as HQ recorded it, with its line counts and no patch. */
export const RecordedChangeFile = Schema.Struct({
  path: Schema.String,
  added: Schema.NullOr(Schema.Number),
  deleted: Schema.NullOr(Schema.Number),
  binary: Schema.Boolean,
  /** Added, modified, deleted or type-changed; absent from an HQ that does not record it. */
  status: Schema.optionalKey(Schema.Literals(["A", "M", "D", "T"])),
});
export type RecordedChangeFile = typeof RecordedChangeFile.Type;

/**
 * What HQ recorded of a change when its head or `main` last moved: the merge base its files were
 * measured from, the files (`null` while not recorded), and the files that conflict with `main`.
 */
export const ChangeReview = Schema.Struct({
  mergeBase: Schema.NullOr(Sha),
  files: Schema.NullOr(Schema.Array(RecordedChangeFile)),
  filesTruncated: Schema.Boolean,
  conflictPaths: Schema.Array(Schema.String),
  /** The newest commits, `null` while not recorded for the change's current head. */
  commits: Schema.NullOr(Schema.Array(ChangeCommit)),
  commitsTruncated: Schema.Boolean,
});
export type ChangeReview = typeof ChangeReview.Type;

/** Database metadata for a linked change; never requests repository contents. */
export const ChangeMetadataResponse = Schema.Struct({
  change: HqChange,
  review: ChangeReview,
});
export type ChangeMetadataResponse = typeof ChangeMetadataResponse.Type;

/** Commit history requested explicitly, without file statistics or patches. */
export const ChangeCommitsResponse = Schema.Struct({
  change: HqChange,
  mainHead: Schema.NullOr(Sha),
  commits: Schema.Array(ChangeCommit),
  commitsTruncated: Schema.Boolean,
});
export type ChangeCommitsResponse = typeof ChangeCommitsResponse.Type;

export const CommentBody = upTo(COMMENT_BODY_MAX).check(
  Schema.makeFilter((body: string) => (body.trim() === "" ? "Expected words" : undefined)),
);

/** A comment on a change, from a person, a Mate or GitHub. */
export const HqChangeComment = Schema.Struct({
  id: Schema.String,
  /** The Zerops user who wrote it, when HQ names one. */
  authorUserId: Schema.NullOr(Schema.String),
  /** The Mate's project, for a Mate's. */
  authorMateProjectId: Schema.NullOr(Schema.String),
  body: CommentBody,
  createdAt: Instant,
  /** HQ handed this comment to the named Mate at this time. */
  told: Schema.optionalKey(Schema.Struct({ mateProjectId: Schema.String, at: Instant })),
});
export type HqChangeComment = typeof HqChangeComment.Type;

/** `GET /api/apps/:appId/changes/:n/comments`: oldest first. */
export const CommentListResponse = Schema.Struct({ comments: Schema.Array(HqChangeComment) });
export type CommentListResponse = typeof CommentListResponse.Type;

export interface ChangeRevisionPin {
  readonly expectedHead: string;
  readonly expectedText: string;
}

export interface ChangeVersionPin {
  readonly expectedVersion: number;
}

export type AcceptChangeWish = "change" | "merge";
export type AcceptChangePin = ChangeRevisionPin & { readonly wish?: AcceptChangeWish };
export type StopBuildPin = { readonly buildId: string } & (ChangeRevisionPin | ChangeVersionPin);
export type MergeChangePin = ChangeVersionPin | { readonly expectedHead: string };
export type MergeRecipientPin = ChangeVersionPin & { readonly userId: string };
/** Send back's note: the presser's comment HQ hands the Draft's Mate. */
export type SendBackNote = { readonly note: string };
export type CloseChangePin = (
  | ChangeVersionPin
  | { readonly expectedHead: string | null; readonly expectedText?: string }
) & { readonly endTask?: boolean };
export type ChangePressRequest<Pin = unknown> = Pin & { readonly requestId: string };

export const AcceptChangeReceipt = Schema.Struct({
  acceptanceId: Schema.String,
  buildId: Schema.String,
});
export type AcceptChangeReceipt = typeof AcceptChangeReceipt.Type;

export const StopBuildReceipt = Schema.Struct({
  buildId: Schema.String,
  state: HqPreviewBuildState,
});
export type StopBuildReceipt = typeof StopBuildReceipt.Type;

export const RebuildChangeReceipt = Schema.Struct({ buildId: Schema.String });
export type RebuildChangeReceipt = typeof RebuildChangeReceipt.Type;

export const MergeVersionReceipt = Schema.Struct({ merge: HqMergeAttempt });
export type MergeVersionReceipt = typeof MergeVersionReceipt.Type;

export const AskMergeReceipt = Schema.Struct({ asked: HqAsked });
export type AskMergeReceipt = typeof AskMergeReceipt.Type;

export const TakeBackMergeReceipt = Schema.Struct({ asked: Schema.Null });
export type TakeBackMergeReceipt = typeof TakeBackMergeReceipt.Type;

export const AskMateReceipt = Schema.Struct({});
export type AskMateReceipt = typeof AskMateReceipt.Type;

export const SendBackReceipt = Schema.Struct({});
export type SendBackReceipt = typeof SendBackReceipt.Type;

export const CloseChangeReceipt = Schema.Struct({ state: Schema.Literal("closed") });
export type CloseChangeReceipt = typeof CloseChangeReceipt.Type;

/**
 * Why HQ does not merge: the head moved since it was shown; the change conflicts with `main`, would
 * change nothing, is on `main` already, shares no history with it, has nothing pushed; `main` moved
 * past its latest check, or kept moving while it landed; or the change is merged or closed. A change
 * mirrored to a pull request merges on GitHub:
 * GitHub's rules (branch protection, required checks) held it back, GitHub refused it otherwise, or
 * did not answer; its pull request was moved to merge into another branch, is not open yet, or was
 * closed there; or GitHub merged it and HQ has not followed yet.
 */
export const MERGE_REFUSALS = [
  "head_moved",
  "conflict",
  "empty",
  "already_merged",
  "unrelated",
  "no_change",
  "main_moved",
  "change_not_open",
  "github_blocked",
  "github_refused",
  "github_unreachable",
  "github_wrong_base",
  "github_no_pull",
  "github_closed",
  "github_landing",
] as const;

/**
 * The structure socket's snapshot (`/api/structure/ws`) carries this beside its applications, under
 * `changes`: by application id, each application's changes the reader may read (`read_change`): its
 * open ones and its latest 20 merged or closed ones, newest first.
 */
const ChangesSnapshot = Schema.Record(Schema.String, Schema.Array(HqChange));
type ChangesSnapshot = typeof ChangesSnapshot.Type;

/**
 * After the snapshot, the socket sends an application's changes whole, whenever they differ from
 * the last sent: `changes: null` once the reader may no longer read them. A type of its own, so a
 * client that knows only the structure's `change` messages passes it by.
 */
const ChangesMessage = Schema.Struct({
  type: Schema.Literal("changes"),
  appId: Schema.String,
  changes: Schema.NullOr(Schema.Array(HqChange)),
});
type ChangesMessage = typeof ChangesMessage.Type;

/** The official address as the anchor names it, without a trailing slash (`hq/anchor.ts`). */
const addressOf = (address: string) => address.replace(/\/+$/u, "");

/** A change's own address at HQ, which HQ redirects into the client: what zcp hands a person. */
export function changeUrl(hqAddress: string, appId: string, number: number): string {
  return `${addressOf(hqAddress)}/changes/${appId}/${String(number)}`;
}

/**
 * A repository HQ keeps, canonical (no `.git`): `<HQ>/git/<appId>/<repo>`. It names the repository
 * the way a lease's address does as `repoOfUrl` reads them — the shared HQ's git address also names
 * the organization, which the client does not know — and is no address to clone from.
 */
export function repoUrl(hqAddress: string, appId: string, repo: string): string {
  return `${addressOf(hqAddress)}/git/${appId}/${repo}`;
}

/** A repository HQ keeps, as a git address of it names it (`repoOfUrl`). */
export interface HqRepoAddress {
  /** The HQ's own address: scheme, host, port, and the path HQ is served under, if any. */
  readonly hq: string;
  readonly appId: string;
  readonly repo: string;
}

/**
 * The repository a git address of an HQ names: `<HQ>/git/<orgId>/<appId>/<repo>` as the shared HQ
 * serves it — the address it lists (`RepoListEntry.url`) and zcp names a lease's repository by — or
 * `<HQ>/git/<appId>/<repo>` as `repoUrl` builds it, `.git` or not; `null` for any other address.
 * The organization is no part of it: the application names the repository's place in HQ, as zcp
 * reads the same address (`hq.RepoOfURL`).
 */
export function repoOfUrl(address: string): HqRepoAddress | null {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const parts = url.pathname
    .replace(/\/+$/u, "")
    .replace(/\.git$/u, "")
    .split("/");
  // `git`, then the organization or not, then the application and the repository.
  const git = [parts.length - 4, parts.length - 3].find(
    (at) => at >= 1 && parts[at]?.toLowerCase() === "git",
  );
  if (git === undefined) return null;
  const named = parts.slice(git + 1);
  if (named.some((part) => part === "")) return null;
  try {
    return {
      hq: `${url.origin}${parts.slice(0, git).join("/")}`,
      appId: decodeURIComponent(named.at(-2)!),
      repo: decodeURIComponent(named.at(-1)!),
    };
  } catch {
    return null;
  }
}

/** Whether a lease may name this repository, excluding a different repository at the same HQ. */
export function leaseMayBeOf(
  repo: string | undefined,
  own:
    | (Pick<HqRepoAddress, "appId" | "repo"> & Partial<Pick<HqRepoAddress, "hq">>)
    | null
    | undefined,
): boolean {
  if (repo === undefined || own == null) return true;
  const leased = repoOfUrl(repo);
  const sameText = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
  if (leased === null || (own.hq !== undefined && !sameText(leased.hq, own.hq))) return true;
  return sameText(leased.appId, own.appId) && sameText(leased.repo, own.repo);
}

/** The client's route of a change, where HQ's change address leads. */
export function changeRoutePath(appId: string, number: number): string {
  return `/change/${appId}/${String(number)}`;
}

/** A change as HQ names it: its application and its number there. */
export interface ChangeLink {
  readonly appId: string;
  readonly number: number;
}

export type ChangeDiscussionLink = ChangeLink & { readonly version?: number };

/** A picture of a change, as HQ keeps it (`POST /api/mate/changes/:n/attachments`). */
export interface AttachmentLink extends ChangeLink {
  readonly id: string;
}

/** Where HQ serves a picture of a change, to whoever may read the change. */
export function attachmentPath(appId: string, number: number, id: string): string {
  return `/api/apps/${appId}/changes/${String(number)}/attachments/${id}`;
}

const CHANGE_PATH = new RegExp(`^/changes/(${ID})/([0-9]+)/?$`, "u");
const ATTACHMENT_PATH = new RegExp(`^/api/apps/(${ID})/changes/([0-9]+)/attachments/(${ID})$`, "u");

/**
 * The path of a link to the official HQ's own origin — scheme, host and port, never a hostname's
 * shape — matched by `path`; `null` for any other link. A query or a fragment is no part of it.
 */
function officialPath(href: string, officialHqAddress: string, path: RegExp) {
  let url: URL;
  let official: URL;
  try {
    url = new URL(href);
    official = new URL(addressOf(officialHqAddress));
  } catch {
    return null;
  }
  return url.origin === official.origin ? path.exec(url.pathname) : null;
}

/** A change's number as a path spells it: a safe positive integer, else nothing. */
const numberOf = (digits: string | undefined) => {
  const number = Number(digits);
  return Number.isSafeInteger(number) && number >= 1 ? number : undefined;
};

/** The change a link to the official HQ names, or `null`. */
export function parseChangeUrl(href: string, officialHqAddress: string): ChangeLink | null {
  const match = officialPath(href, officialHqAddress, CHANGE_PATH);
  const number = numberOf(match?.[2]);
  const appId = match?.[1];
  return appId === undefined || number === undefined ? null : { appId, number };
}

/** The picture a link to the official HQ names, or `null`: what the client fetches as the person. */
export function parseAttachmentUrl(href: string, officialHqAddress: string): AttachmentLink | null {
  const match = officialPath(href, officialHqAddress, ATTACHMENT_PATH);
  const number = numberOf(match?.[2]);
  const [, appId, , id] = match ?? [];
  return appId === undefined || id === undefined || number === undefined
    ? null
    : { appId, number, id };
}

/**
 * A change's address as zcp words it at HQ's origin: `/changes/<appId>/<repo>/<n>` as released zcp
 * still spells it (`zeropsio/zcp:docs/spec-mate.md`, open-change), its repository read past — the
 * number alone names the change in its application — or `/changes/<appId>/<n>` as HQ routes it.
 */
const ZCP_CHANGE_PATH = /^\/changes\/([^/]+)\/(?:[^/]+\/)?([1-9]\d{0,8})$/u;

/**
 * The change a zcp answer about one change names (`zerops_workflow` open-change, describe-change,
 * close-change): the application in `pullRequestUrl` and the number in `pullRequest` when they
 * agree.
 */
export function changeOfZcpAnswer(answer: Readonly<Record<string, unknown>>): ChangeLink | null {
  const number = answer.pullRequest;
  const url = answer.pullRequestUrl;
  if (typeof number !== "number" || typeof url !== "string") return null;
  let address: URL;
  try {
    address = new URL(url);
  } catch {
    return null;
  }
  const matched = ZCP_CHANGE_PATH.exec(address.pathname);
  if (matched === null || Number(matched[2]) !== number) return null;
  let appId: string;
  try {
    appId = decodeURIComponent(matched[1]!);
  } catch {
    return null;
  }
  return appId.trim() === "" ? null : { appId, number };
}
