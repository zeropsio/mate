/**
 * A Mate's changes in HQ (SPEC §3.2a), what replaces a pull request: the wire between HQ, zcp and
 * the client. A change is HQ's record of a Mate's work toward `main` in one repository of its
 * application, on a branch: the one it was opened on, `mate/<Mate's project id>/<number>` where it
 * named none. A branch is one open change's. Off any task, a Mate holds an open change per branch it
 * named plus its one default change (named no branch), at most {@link MATE_OPEN_CHANGES_MAX} in a
 * repository; on a task, the task's one change. HQ checks every body it reads with these schemas;
 * zcp reads this file as the spec.
 *
 * **The Mate's side**, `Authorization: Project <ZCP_API_KEY>` (`mate-hq spec/protocol.md` § Credentials),
 * always within the application HQ holds the Mate in (`mate` or `devstage`):
 *
 * - `POST /api/mate/repos` {@link EnsureRepoRequest} → {@link HqRepo};
 * - `POST /api/mate/changes` {@link OpenChangeRequest} → {@link OpenChangeResponse};
 * - `PATCH /api/mate/changes/:repo/:n` {@link EditChangeRequest} → {@link HqChange};
 * - `POST /api/mate/changes/:repo/:n/close`, no body → {@link HqChange}: its own open change closed
 *   without merging, its branch kept, said in the change's conversation in the Mate's name; another
 *   Mate's is `403 forbidden` `not_your_change`, none of that number `404 change_not_found`
 *   `unknown_change`, one no longer open `409 conflict` `change_not_open`, a task's `409 conflict`
 *   `change_on_task` (decided with its task, closed by a person);
 * - `POST /api/mate/changes/:repo/:n/attachments`, a raster picture → {@link AttachmentResponse};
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
 * - `GET /api/apps/:appId/changes/:repo/:n/metadata` → {@link ChangeMetadataResponse}; `GET …/commits`
 *   {@link ChangeDetailQuery} → {@link ChangeCommitsResponse}; `GET …/:n` {@link ChangeDetailQuery}
 *   → {@link ChangeDetailResponse};
 * - `GET`, `POST /api/apps/:appId/changes/:repo/:n/comments` → {@link CommentListResponse},
 *   {@link HqChangeComment};
 * - `POST /api/apps/:appId/changes/:repo/:n/merge` {@link MergeChangeRequest} and `POST …/close`,
 *   by whoever develops the application → the change, merged or closed; `POST …/hand`
 *   {@link HandChangeRequest}, by whoever may close it → the change, its gone Mate's no longer;
 * - `GET` {@link attachmentPath} → the picture with its detected raster Content-Type;
 * - the structure socket carries changes too: {@link ChangesSnapshot}, {@link ChangesMessage};
 *   and its load data (`hqAppReads.ts`);
 * - a change's address, {@link changeUrl}, is HQ's: `GET /changes/<appId>/<repo>/<n>` redirects
 *   (`302`) to the first client origin HQ answers, at {@link changeRoutePath}.
 *
 * **Answers.** A refusal is `{ code, reason }`: `403 forbidden` with a permission's reason
 * (`zeropsPermissions.ts`), `404` `repo_not_found` / `change_not_found` / `attachment_not_found` /
 * `commit_not_found` / `path_not_found`,
 * `409 conflict` `change_not_open` for a change merged or closed, `branch_taken` / `protected_ref`
 * for a change opened on another open change's branch / on `main`, `mate/…` or a full ref,
 * `too_many_open` for a new change of a Mate already holding {@link MATE_OPEN_CHANGES_MAX} open ones
 * in the repository, `400 invalid` for a body these
 * schemas refuse, `413 too_large`. A `503 zerops_unavailable` is "try again", never a refusal.
 *
 * @module hqChanges
 */
import { HqProblem, HqRecipeValidation } from "./hqProblems.ts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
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

/** A change remains open to its Mate while adding; merging is HQ's claimed merge. */
export const ChangeState = Schema.Literals(["open", "adding", "merging", "merged", "closed"]);
export type ChangeState = typeof ChangeState.Type;

/** Whether a change still exists as a draft, including while its addition is underway. */
export function isActiveChange(state: string | undefined): boolean {
  return state === "open" || state === "adding" || state === "merging";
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
 * A person's ask to have an open change merged, where they may not merge it themselves: who asked
 * and when. It stays through later pushes and ends with the change, or when it is taken back.
 */
export const HqMergeAsk = Schema.Struct({
  /** The Zerops user id of the person who asked. */
  by: Schema.String,
  at: Instant,
});
export type HqMergeAsk = typeof HqMergeAsk.Type;

/**
 * The newest comment on an open change that its own Mate did not write: when, and the Zerops user
 * who wrote it in Mate — `by` absent for one that came from GitHub.
 */
export const HqLastComment = Schema.Struct({
  at: Instant,
  by: Schema.optionalKey(Schema.String),
});
export type HqLastComment = typeof HqLastComment.Type;

/** One stage-backed setup's result in the Review build. */
export const HqReviewBuildPart = Schema.Struct({
  part: Schema.optionalKey(Schema.String),
  setup: Schema.String,
  stage: Schema.String,
  outcome: Schema.Literals(["ok", "failed", "unavailable"]),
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
export type HqReviewBuildPart = typeof HqReviewBuildPart.Type;

/** HQ's current-head reading of the Review build reported by the Mate. */
export const HqReviewBuild = Schema.Struct({
  state: Schema.Literals(["awaiting", "passing", "failing", "unavailable"]),
  head: Sha,
  main: Schema.optionalKey(Sha),
  take: Schema.optionalKey(Schema.String),
  try: Schema.optionalKey(Schema.Int),
  at: Instant,
  until: Schema.optionalKey(Instant),
  reason: Schema.optionalKey(Schema.String),
  parts: Schema.optionalKey(Schema.Array(HqReviewBuildPart)),
});
export type HqReviewBuild = typeof HqReviewBuild.Type;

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
});

const HqAcceptedVersion = Schema.Struct({
  ...HqVersionSummary.fields,
  text: Schema.String,
  main: Sha,
  builtTree: Sha,
  body: ChangeBody,
  buildId: Schema.String,
  latestBuildId: Schema.String,
  snapshot: Schema.Struct({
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
const BuildWait = Schema.Literals(["offline", "stage"]);
const HqPreviewBuild = Schema.Struct({
  id: Schema.String,
  repo: RepoName,
  number: ChangeNumber,
  head: Sha,
  main: Schema.optionalKey(Sha),
  origin: Schema.Literals(["accept", "rebuild"]),
  version: Schema.optionalKey(HqAcceptedVersionNumber),
  state: HqPreviewBuildState,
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
  parts: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        ...HqReviewBuildPart.fields,
        part: Schema.String,
        outcome: Schema.Literals(["ok", "failed", "unavailable", "not_run"]),
        phase: Schema.optionalKey(BuildPhase),
      }),
    ),
  ),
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

export const HqDraftStanding = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["working", "failed", "rule-stopped"]) }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("building"),
  }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("waiting"),
    wait: BuildWait,
  }),
  Schema.Struct({
    kind: Schema.Literal("accepting"),
    reason: Schema.Literal("unavailable"),
    retryAt: Instant,
  }),
  Schema.Struct({
    kind: Schema.Literal("blocked"),
    reason: Schema.Literals([
      "not your Mate",
      "base not accepted",
      "base dropped",
      "holds other work",
    ]),
  }),
  Schema.Struct({
    kind: Schema.Literal("ready"),
    note: Schema.optionalKey(
      Schema.Literals([
        "first version",
        "built while working",
        "after failure",
        "stopped",
        "could not build",
      ]),
    ),
  }),
  UnrecognizedStanding,
]);
export type HqDraftStanding = typeof HqDraftStanding.Type;

export const HqAcceptedChangeStanding = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("merged"),
    reason: Schema.Literals(["in Mate", "on GitHub", "as part of"]),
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
    kind: Schema.Literal("sending"),
    reason: Schema.Literals(["pending", "behind", "diverged"]),
  }),
  Schema.Struct({
    kind: Schema.Literals([
      "conflict",
      "rebuild-failed",
      "base-dropped",
      "base-first",
      "newer-work",
    ]),
  }),
  Schema.Struct({
    kind: Schema.Literal("github-wait"),
    reason: Schema.Literals(["checks", "review"]),
  }),
  Schema.Struct({
    kind: Schema.Literal("merge-waits"),
    reason: Schema.Literals(["checks", "review", "base"]),
  }),
  Schema.Struct({ kind: Schema.Literal("not-merged"), reason: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("mergeable"),
    notes: Schema.optionalKey(
      Schema.Array(Schema.Literals(["main moved", "checks state", "accepted by rule"])),
    ),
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
  "stop",
  "rebuild",
  "merge",
  "ask",
  "take-back",
  "drop",
  "hand-author",
]);
export type HqChangePress = typeof HqChangePress.Type;
const isChangePress = Schema.is(HqChangePress);
const HqChangePresses = Schema.Array(Schema.String).pipe(
  Schema.decodeTo(
    Schema.Array(HqChangePress),
    SchemaTransformation.transform<ReadonlyArray<HqChangePress>, ReadonlyArray<string>>({
      decode: (presses) => presses.filter(isChangePress),
      encode: (presses) => presses,
    }),
  ),
);

// Shared with the compact navigation view. The legacy readers still construct records without
// these fields until the coordinated protocol 2 cutover.
export const HqChangeLifecycleFields = {
  revision: Schema.optionalKey(HqRevision),
  previewBuild: Schema.optionalKey(HqPreviewBuild),
  merge: Schema.optionalKey(HqMergeAttempt),
  asked: Schema.optionalKey(HqAsked),
  mergeCandidates: Schema.optionalKey(Schema.Array(Schema.String)),
  standing: Schema.optionalKey(HqChangeStanding),
  may: Schema.optionalKey(HqChangePresses),
  asks: Schema.optionalKey(Schema.Boolean),
};

export function withoutUnknownStandingOffers<
  T extends {
    readonly standing?: HqChangeStanding;
    readonly may?: ReadonlyArray<HqChangePress>;
    readonly asks?: boolean;
  },
>(change: T): T {
  return change.standing?.draft?.kind === "unknown" || change.standing?.change?.kind === "unknown"
    ? { ...change, may: [], asks: false }
    : change;
}

export const HqPreview = Schema.Struct({
  repo: RepoName,
  part: Schema.String,
  kind: Schema.Literals(["birth", "version", "work", "unpassed", "unknown"]),
  number: Schema.optionalKey(ChangeNumber),
  version: Schema.optionalKey(HqAcceptedVersionNumber),
});
export type HqPreview = typeof HqPreview.Type;

/**
 * HQ's view of a change for this reader. The working branch and revision are present only
 * when HQ admits the reader to the Draft.
 */
const HqChangeRecord = Schema.Struct({
  ...HqChangeLifecycleFields,
  authorUserId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  acceptedVersion: Schema.optionalKey(HqAcceptedVersion),
  versions: Schema.optionalKey(Schema.Array(HqVersionSummary)),
  versionsNext: Schema.optionalKey(Schema.String),
  recipeValidation: Schema.optionalKey(HqRecipeValidation),
  problems: Schema.optionalKey(Schema.Array(HqProblem)),
  appId: Schema.String,
  repo: RepoName,
  /** Grows within the repository, from 1. */
  number: ChangeNumber,
  /** The Mate's Zerops project. */
  mateProjectId: Schema.String,
  /**
   * On an open change: its Mate is no longer one of the application's — its project deleted, or
   * taken out of it. A person may close it or hand it to another of the application's Mates
   * ({@link HandChangeRequest}). Absent otherwise.
   */
  mateGone: Schema.optionalKey(Schema.Literal(true)),
  /** The branch it is on. */
  branch: Schema.optionalKey(ChangeBranchName),
  title: ChangeTitle,
  /** Markdown; empty until the Mate describes the change. */
  body: ChangeBody,
  state: ChangeState,
  addingError: Schema.optionalKey(Schema.String),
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
  /**
   * Whether it asks for review: the Mate described it at its head. A draft — before its first
   * description, and again after a push the description has not caught up with — stays readable
   * and never asks.
   */
  ready: Schema.optionalKey(Schema.Boolean),
  /** HQ's latest own push on its branch ({@link HqCorePush}); absent where HQ never moved it. */
  corePush: Schema.optionalKey(HqCorePush),
  /**
   * On an open change: the newest comment a person left on it ({@link HqLastComment}). Absent
   * while it has none, and on a merged or closed change.
   */
  lastComment: Schema.optionalKey(HqLastComment),
  /**
   * On an open change: somebody asked for it to be merged ({@link HqMergeAsk}). Absent where
   * nobody asked, and on a merged or closed change.
   */
  mergeAsk: Schema.optionalKey(HqMergeAsk),
  /**
   * On an open change: the other open changes of its repository its head holds, nearest first, so
   * it merges after them. Absent where it builds on none.
   */
  buildsOn: Schema.optionalKey(Schema.Array(ChangeNumber)),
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
  /** Present while HQ holds a Review build for this open code change's current head. */
  reviewBuild: Schema.optionalKey(HqReviewBuild),
  /** The Mate has given up repairing checks; a person is needed. */
  checksGivenUp: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ reason: Schema.Literals(["tries", "no-agent", "usage-limit"]) })),
  ),
  /** HQ still sends null until the retired receipt key is removed from the wire. */
  receipt: Schema.optionalKey(Schema.Null),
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

/**
 * One of an application's repositories as a person reads it: `main`'s head as HQ last recorded it
 * (none before HQ has), and when `main` last moved — the repository's making, before it ever has.
 */
export const RepoListEntry = Schema.Struct({
  name: RepoName,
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
  /** Storage usage in bytes, absent while HQ has no figure for this repository. */
  usedBytes: Schema.optionalKey(Schema.Number),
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
 * `POST /api/mate/changes`: the change a delivery goes to, or the next number opened with `title`.
 * On a task, the task's own open change (an automated Mate holds one per task it delivered, several
 * waiting for review at once). On none, the open change on the `branch` named — this Mate's, or one
 * handed to it — else a new change on it; naming no branch, the Mate's one default change in the
 * repository (released zcp names none), else a new default one. A new change of a Mate already
 * holding {@link MATE_OPEN_CHANGES_MAX} open ones in the repository off any task is refused
 * `too_many_open`; one answered as it is never is. An open change keeps its title: retitling it is
 * zcp's call, by `PATCH`.
 */
export const OpenChangeRequest = Schema.Struct({
  repo: RepoName,
  title: ChangeTitle,
  /**
   * The branch the change is on, pushed already or not yet; `mate/<Mate's project id>/<number>`
   * where none is named. Refused `branch_taken` while another Mate's open change is on it, and
   * `protected_ref` for `main`, a name under `mate/` (those are HQ's) or under `refs/`. An open
   * change answered as it is keeps its own.
   */
  branch: Schema.optionalKey(ChangeBranchName),
  /** Git's content hash of the candidate tree, before a change branch exists. */
  tree: Schema.optionalKey(Sha),
});
const OpenChangeResponse = Schema.Union([
  Schema.Struct({ change: HqChange, created: Schema.Boolean }),
  Schema.Struct({
    change: Schema.Null,
    created: Schema.Literal(false),
    reason: Schema.Literal("nothing_to_deliver"),
  }),
]);
type OpenChangeResponse = typeof OpenChangeResponse.Type;

/**
 * `PATCH /api/mate/changes/:repo/:n`: the Mate's open change's title or description.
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
 * `POST /api/mate/changes/:repo/:n/attachments`: a picture for the open change's description, sent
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
 * How many open changes a Mate off any task may hold in a repository: its default change, those on
 * branches it named and those handed to it. A person's hand-over is never refused for it.
 */
export const MATE_OPEN_CHANGES_MAX = 5;

/**
 * One of a Mate's own changes, as the Mate reads its outcome: open, merged, or closed — and its
 * title, so a Mate tells its changes in one repository apart without opening one.
 */
export const MateChange = Schema.Struct({
  repo: RepoName,
  number: ChangeNumber,
  /** Added after the rest: an older HQ's change names none. */
  title: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  state: ChangeState,
  head: Schema.NullOr(Sha),
  mergedSha: Schema.NullOr(Sha),
  landedHead: Schema.NullOr(Sha),
  /** The branch its work is on. Added after the rest: an older HQ's change names none. */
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
   * On an open change: whether it asks for review, described at its head ({@link HqChange}
   * `ready`); a draft otherwise. Absent on a merged or closed one.
   */
  ready: Schema.optionalKey(Schema.Boolean),
  /**
   * On an open change: how it merges into `main` and whether `main` moved past its merge base, as
   * HQ last judged it ({@link HqChange} `mergeability`, `behind`). Absent on a merged or closed one.
   */
  mergeability: Schema.optionalKey(MergeabilityKind),
  behind: Schema.optionalKey(Schema.Boolean),
  /** On an open change: its last push, edit of its words, or comment. Absent as `ready` is. */
  updatedAt: Schema.optionalKey(Instant),
  reviewBuild: HqChangeRecord.fields.reviewBuild,
  checksGivenUp: HqChangeRecord.fields.checksGivenUp,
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
  /** Added after `appId`: an older HQ's state, without it, names none. */
  appName: Schema.NullOr(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
  changes: Schema.Array(MateChange),
  /**
   * For a Mate in an application: this HQ keeps a Mate's open change per branch it names beside its
   * default change ({@link OpenChangeRequest}). Absent for a Mate in no application.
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

/**
 * Whether a change merges into `main` now, as Git judges it on the box: never `unknown`. `no_change`:
 * nothing was pushed to it; a conflict names its files.
 */
export const Mergeability = Schema.Union([
  Schema.Struct({
    kind: Schema.Literals(["clean", "empty", "already_merged", "no_change", "unrelated"]),
  }),
  Schema.Struct({ kind: Schema.Literal("conflict"), paths: Schema.Array(Schema.String) }),
]);
export type Mergeability = typeof Mergeability.Type;

/**
 * What Git judges of a change now, at the head and `main` asked ({@link ChangeDetailQuery}; `409
 * conflict` `head_moved` / `main_moved` where either moved): no file or commit is read.
 */
export const ChangeDetailResponse = Schema.Struct({
  change: HqChange,
  mainHead: Schema.NullOr(Sha),
  mergeBase: Schema.NullOr(Sha),
  mergeability: Mergeability,
});
export type ChangeDetailResponse = typeof ChangeDetailResponse.Type;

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

/**
 * A comment on a change, by exactly one author: a person, or a Mate whose words on main's Gitea were
 * brought over by the one-time import (T13). Nothing writes a Mate's any more; a person comments
 * through HQ's API.
 */
export const HqChangeComment = Schema.Struct({
  id: Schema.String,
  /** The Zerops user who wrote it; none for a Mate's. */
  authorUserId: Schema.NullOr(Schema.String),
  /** The Mate's project, for a Mate's. */
  authorMateProjectId: Schema.NullOr(Schema.String),
  body: CommentBody,
  createdAt: Instant,
});
export type HqChangeComment = typeof HqChangeComment.Type;

/** `GET /api/apps/:appId/changes/:repo/:n/comments`: oldest first. */
export const CommentListResponse = Schema.Struct({ comments: Schema.Array(HqChangeComment) });
export type CommentListResponse = typeof CommentListResponse.Type;

/**
 * `POST /api/apps/:appId/changes/:repo/:n/merge`, by whoever develops the application: the change
 * squashed into `main` as one commit, if its head is still `expectedHead` — the head the person was
 * shown. HQ moves `main` from where it is then; the client never names it. The commit's subject is
 * {@link mergeSubject}, its body the change's description, its trailers the `Crew-Lane` and
 * `Crew-Assignment` of the change's own commits and `Mate-Change`. → the merged change
 * ({@link HqChange}: `mergedSha` the squash, `landedHead` the head it squashed), or `409 conflict`
 * with one of {@link MERGE_REFUSALS}. Its branch stays.
 */
export const MergeChangeRequest = Schema.Struct({ expectedHead: Sha });

export interface ChangeRevisionPin {
  readonly expectedHead: string;
  readonly expectedText: string;
}

export interface ChangeVersionPin {
  readonly expectedVersion: number;
}

export type StopBuildPin = { readonly buildId: string } & (ChangeRevisionPin | ChangeVersionPin);
export type MergeChangePin = ChangeVersionPin | { readonly expectedHead: string };
export type MergeRecipientPin = ChangeVersionPin & { readonly userId: string };
export type CloseChangePin =
  | ChangeVersionPin
  | { readonly expectedHead: string | null; readonly expectedText?: string };
export type HandDraftAuthorPin = ChangeRevisionPin & { readonly userId: string };
export type ChangePressRequest<Pin> = Pin & { readonly requestId: string };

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

export const CloseChangeReceipt = Schema.Struct({ state: Schema.Literal("closed") });
export type CloseChangeReceipt = typeof CloseChangeReceipt.Type;

export const HandDraftAuthorReceipt = Schema.Struct({ authorUserId: Schema.String });
export type HandDraftAuthorReceipt = typeof HandDraftAuthorReceipt.Type;

/**
 * `POST /api/apps/:appId/changes/:repo/:n/hand`, by whoever may close the application's changes: an
 * open change whose Mate is gone ({@link HqChange} `mateGone`) becomes the Mate `mateProjectId`'s,
 * on the same branch — from then on that Mate's pushes to the branch are taken and nobody else's
 * Mate's. → the change, or `409 conflict` with one of {@link HAND_REFUSALS}.
 */
export const HandChangeRequest = Schema.Struct({ mateProjectId: Schema.String });

/**
 * Why HQ does not hand a change over: it is merged or closed; its Mate is still the application's;
 * the Mate named is not one of the application's; or the change is on that Mate's own default
 * branch (handed away from it once) while it holds its default change again. How many open changes
 * the Mate holds never refuses it.
 */
export const HAND_REFUSALS = [
  "change_not_open",
  "change_has_mate",
  "not_app_mate",
  "mate_has_change",
] as const;

/**
 * Why HQ does not merge: the head moved since it was shown; the change conflicts with `main`, would
 * change nothing, is on `main` already, shares no history with it, has nothing pushed; `main` kept
 * moving; or the change is merged or closed. A change mirrored to a pull request merges on GitHub:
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
 * Why an Add came back unadded (`HqChange` `addingError` on an open change): any of
 * {@link MERGE_REFUSALS}; GitHub's default branch and the project's main still differ after HQ
 * followed GitHub; or the project's repository did not answer before the merge ran out of tries.
 */
export const ADDING_ERRORS = [
  ...MERGE_REFUSALS,
  "github_main_diverged",
  "repo_unavailable",
] as const;

/** A merge's subject on `main`, as Gitea's squash wrote it: what a release reads as the task. */
export function mergeSubject(title: string, number: number): string {
  return `${title} (#${String(number)})`;
}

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
export function changeUrl(hqAddress: string, appId: string, repo: string, number: number): string {
  return `${addressOf(hqAddress)}/changes/${appId}/${repo}/${String(number)}`;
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
export function changeRoutePath(appId: string, repo: string, number: number): string {
  return `/change/${appId}/${repo}/${String(number)}`;
}

export interface ChangeLink {
  readonly appId: string;
  readonly repo: string;
  readonly number: number;
}

export type ChangeDiscussionLink = ChangeLink & { readonly version?: number };

/** A picture of a change, as HQ keeps it (`POST /api/mate/changes/:repo/:n/attachments`). */
export interface AttachmentLink extends ChangeLink {
  readonly id: string;
}

/** Where HQ serves a picture of a change, to whoever may read the change. */
export function attachmentPath(appId: string, repo: string, number: number, id: string): string {
  return `/api/apps/${appId}/changes/${repo}/${String(number)}/attachments/${id}`;
}

const CHANGE_PATH = new RegExp(`^/changes/(${ID})/(${ID})/([0-9]+)/?$`, "u");
const ATTACHMENT_PATH = new RegExp(
  `^/api/apps/(${ID})/changes/(${ID})/([0-9]+)/attachments/(${ID})$`,
  "u",
);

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
  const number = numberOf(match?.[3]);
  const [, appId, repo] = match ?? [];
  return appId === undefined || repo === undefined || number === undefined
    ? null
    : { appId, repo, number };
}

/** The picture a link to the official HQ names, or `null`: what the client fetches as the person. */
export function parseAttachmentUrl(href: string, officialHqAddress: string): AttachmentLink | null {
  const match = officialPath(href, officialHqAddress, ATTACHMENT_PATH);
  const number = numberOf(match?.[3]);
  const [, appId, repo, , id] = match ?? [];
  return appId === undefined || repo === undefined || id === undefined || number === undefined
    ? null
    : { appId, repo, number, id };
}

/** A change's address as zcp words it: `/changes/<appId>/<repo>/<n>` at HQ's origin. */
const ZCP_CHANGE_PATH = /^\/changes\/([^/]+)\/([^/]+)\/([1-9]\d{0,8})$/u;

/**
 * The change a zcp answer about one change names (`zerops_workflow` open-change, describe-change,
 * close-change): the HQ, application and repository its address (`pullRequestUrl`) names and the
 * number it answers (`pullRequest`), only where both agree; null for any other answer.
 */
export function changeOfZcpAnswer(answer: Readonly<Record<string, unknown>>): {
  readonly hq: string;
  readonly appId: string;
  readonly repo: string;
  readonly number: number;
} | null {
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
  if (matched === null || Number(matched[3]) !== number) return null;
  let appId: string;
  let repo: string;
  try {
    appId = decodeURIComponent(matched[1]!);
    repo = decodeURIComponent(matched[2]!);
  } catch {
    return null;
  }
  return appId.trim() === "" || repo.trim() === ""
    ? null
    : { hq: address.origin, appId, repo, number };
}
