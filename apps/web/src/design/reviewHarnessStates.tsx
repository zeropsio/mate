/**
 * The review in every state it reaches (pass 16, R1–R8), for `design-change.html`: the views
 * the app runs, with made-up reads. Fixtures only — no route imports this module.
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import type { ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { MainPreviewFailure } from "@t3tools/client-runtime/zerops/mainPreview";
import { HqEnvironmentId } from "@t3tools/contracts";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import {
  baseStandingLiterals,
  cutoverPreviewBuild,
  failedDraftTold,
  failedDraftWaiting,
  newerDraftReader,
  readyDraftReader,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { reviewPreviewOf } from "@t3tools/client-runtime/zerops/partLook";
import {
  changeReadoutOfRecord,
  parseChangeDiff,
  releaseOutcomeOf,
  releaseVersionField,
  RELEASE_NOTHING_MERGED,
  type AppAddress,
  type ChangeReadout,
  type FlowPullRequest,
  type FlowReleaseRow,
  type ReleaseFailureReads,
  type ReviewPress,
} from "@t3tools/client-runtime/zerops";
import { NO_ANSWER_IN_TIME, type ReleaseStanding } from "@t3tools/client-runtime/data";
import { changeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { type HqJob, mergeLimitWords, NOBODY_RELEASES } from "@t3tools/client-runtime/zerops/hq";
import type { CrewTask } from "@t3tools/contracts";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ReleaseStep } from "@t3tools/shared/hqRelease";
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import type {
  ChangeCommit,
  ChangeLink,
  ChangeMetadataResponse,
  HqChange,
  HqChangeComment,
  RecordedChangeFile,
} from "@t3tools/shared/hqChanges";
import type { HqWorkState } from "@t3tools/shared/hqWork";
import { useEffect, useState, type ReactNode } from "react";

import {
  ChangeReviewView as ProjectedChangeReviewView,
  type ChangeReviewViewProps,
} from "~/components/zerops/review/ZeropsChangeReview";
import { Button, InlineButton } from "~/components/ui/button";
import { DraftPaneView } from "~/components/zerops/DraftPanel";
import { PreviewWake } from "~/components/zerops/mateBrowser/PreviewWake";
import type { BoardView } from "~/components/zerops/projectAutomation/boardView";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { boardOf } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { takeMenu } from "~/components/zerops/projectAutomation/takeMenu.logic";
import {
  boardRows,
  LiveTaskSheet,
  TaskSheetBesideView,
} from "~/components/zerops/projectAutomation/TaskSheet";
import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { ProjectAutomationView } from "~/components/zerops/projectAutomation/ProjectAutomation";
import {
  useWorkSheetWide,
  WORK_SHEET_CARD,
  WorkSheetCard,
} from "~/components/zerops/review/WorkSheet";
import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";
import {
  ReleaseReadingView,
  ReleaseReviewView,
  RollbackReviewView,
  type ReleaseAskView,
  type RollbackList,
} from "~/components/zerops/review/ZeropsReleaseReview";
import type {
  ReleaseProgress,
  ReleaseValueWrite,
} from "~/components/zerops/review/releaseSheet.logic";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "~/components/WorkspaceBreadcrumb";
import type { ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useReleasePlanWait } from "~/zerops/useReleaseServicePlan";
import type { ReadoutPart } from "~/zerops/useZeropsChangeDetail";
import type { ReviewDiffState } from "~/components/zerops/review/ZeropsReviewSurface";

import { RegistryContext } from "@effect/atom-react";
import {
  HARNESS_HQ,
  HARNESS_PICTURES,
  HARNESS_PICTURE_REGISTRY,
  harnessDescription,
} from "./reviewHarnessPictures";
import { minutesAgo, NOW } from "./time.fixtures";
import { rollbackCommitFacts } from "./rollback.fixtures";

/** Each made-up readout's diffs, by path: what unfolding a file reads from its repository. */
const DIFFS = new WeakMap<ChangeReadout, ReadonlyMap<string, ReviewDiffState>>();
const NO_DIFF: ReviewDiffState = { kind: "read", file: undefined, cut: false };

function ChangeReviewView(props: ChangeReviewViewProps) {
  return (
    <RegistryContext value={HARNESS_PICTURE_REGISTRY}>
      <ProjectedChangeReviewView {...props} />
    </RegistryContext>
  );
}

const noop = () => {};

/** A Draft whose dev copy's pool sleeps: its pane wakes it where its frame would load. */
const ASLEEP_DRAFT = {
  key: "webpool-7.wren.example",
  host: "webpool-7.wren.example",
  url: "https://webpool-7.wren.example",
  place: "draft",
  kind: "draft",
  state: "live",
  answers: "stopped",
  open: false,
  sleep: "asleep",
  mate: { projectId: "wren", name: "Wren" },
  part: "webpool-7",
  change: { number: 7 },
  tab: "In progress #7",
  line: ["In progress", "Colours", "#7", "temporary", "asleep"],
  versionKey: "web:7",
} as const satisfies AppAddress;

/** The review and the pane in every Draft state, together at the reference viewport. */
export function DraftLookStage() {
  const frame = new URL("/draft-frame-fixture.html", window.location.href).href;
  const panes: ReadonlyArray<{
    readonly line?: string;
    readonly frame?: string;
    readonly acceptedVersion?: number;
    readonly asleep?: boolean;
  }> = [
    { line: "Reading this draft…" },
    { line: "This draft has no reported site." },
    { frame },
    { line: "This draft has been accepted.", acceptedVersion: 1 },
    { line: "This draft has ended." },
    { asleep: true },
  ];
  return (
    <div className="grid min-h-dvh gap-3 bg-muted p-3 sm:grid-cols-2 lg:grid-cols-5 lg:grid-rows-3">
      <div className="min-w-0 sm:col-span-2 lg:row-span-3">
        <ChangeKitState state={DRAFT_WITH_PREVIEW} />
      </div>
      {panes.map((face) => (
        <div className="min-h-36 overflow-hidden border" key={face.line ?? face.frame ?? "asleep"}>
          <DraftPaneView
            change={changeTokenFace(
              KIT_LINK.number,
              { state: "making", title: "Colours" },
              undefined,
            )}
            face={{
              frame: face.frame,
              line: face.line,
              reload: face.frame !== undefined,
              ...(face.acceptedVersion === undefined
                ? {}
                : { acceptedVersion: face.acceptedVersion }),
            }}
            {...(face.asleep === true
              ? { wake: <PreviewWake address={ASLEEP_DRAFT} appId={KIT_LINK.appId} /> }
              : {})}
          />
        </div>
      ))}
    </div>
  );
}

const DIFF = [
  "diff --git a/src/server/routes/status.ts b/src/server/routes/status.ts",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/src/server/routes/status.ts",
  "@@ -0,0 +1,6 @@",
  '+import { Hono } from "hono";',
  '+import { hostname } from "node:os";',
  "+",
  '+export const status = new Hono().get("/", (c) =>',
  "+  c.json({ hostname: hostname(), node: process.version, time: new Date().toISOString() }),",
  "+);",
  "diff --git a/src/server/index.ts b/src/server/index.ts",
  "--- a/src/server/index.ts",
  "+++ b/src/server/index.ts",
  '@@ -10,7 +10,8 @@ import { web } from "./routes/web";',
  ' import { health } from "./routes/health";',
  '+import { status } from "./routes/status";',
  " ",
  " const app = new Hono();",
  ' app.route("/health", health);',
  '-app.route("/", web);',
  '+app.route("/status", status);',
  '+app.route("/", web);',
  "diff --git a/.nvmrc b/.nvmrc",
  "--- a/.nvmrc",
  "+++ b/.nvmrc",
  "@@ -1 +1 @@",
  "-20",
  "+22",
].join("\n");

/** The files HQ recorded of a change, and each one's diff as unfolding it reads it. */
interface HarnessFiles {
  readonly files: ReadonlyArray<RecordedChangeFile>;
  readonly diffs: ReadonlyMap<string, ReviewDiffState>;
}

/**
 * A `git diff` of several files, one patch per file, with the lines it adds and deletes. From
 * `cutAt` on, a file's diff is too long to read here.
 */
function hqFiles(
  diff: string,
  counts: ReadonlyArray<readonly [path: string, added: number, deleted: number]>,
  cutAt?: number,
): HarnessFiles {
  const patches = diff.split(/\n(?=diff --git )/u);
  return {
    files: counts.map(([path, added, deleted]) => ({ path, added, deleted, binary: false })),
    diffs: new Map(
      counts.map(([path], index) => [
        path,
        cutAt !== undefined && index >= cutAt
          ? { kind: "read", file: undefined, cut: true }
          : { kind: "read", file: parseChangeDiff(patches[index] ?? "").get(path), cut: false },
      ]),
    ),
  };
}

const FILES = hqFiles(DIFF, [
  ["src/server/routes/status.ts", 38, 0],
  ["src/server/index.ts", 3, 2],
  [".nvmrc", 1, 1],
]);

const WORDS =
  "Adds a /status route that lists the app's uptime and its last deploy, refreshed on each visit. It stays behind the sign-in, like the rest of the admin pages.";

const HEAD = "b21d904cb21d904cb21d904cb21d904cb21d904c";
const MERGED_SHA = "d".repeat(40);
/** `main` as the change was cut from it. */
const BASE = "ba5e000ba5e000ba5e000ba5e000ba5e000ba5e";

function pull(over: Partial<FlowPullRequest> = {}): FlowPullRequest {
  return {
    repos: [{ repo: "appdev", headSha: HEAD }],
    number: 2,
    title: "Add a /status page with the uptime and the last deploy",
    kind: "code",
    mateProjectId: "p-nova",
    url: `${HARNESS_HQ}/changes/g-snap/appdev/2`,
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: "appdev #2",
    updatedAt: minutesAgo(4),
    ...over,
  };
}

/** A change's commits, newest first, as a Mate's run leaves them. */
const COMMIT_SUBJECTS = [
  "Answer /status with the running version",
  "Refresh the status page every 30 seconds",
  "Keep /health for the load balancer",
  "Move .nvmrc to Node 22",
  "Read the uptime from performance.timeOrigin",
  "Draw the requests of the last hour",
  "Stack the status cards on a phone",
  "Say when the last deploy was",
  "Put the status page behind the sign-in",
  "Name the status route in the admin menu",
  "Cache the version for a minute",
  "Test /status answers without a session",
  "Test /status answers the version",
  "Tidy the status route's imports",
  "Add the status page's empty state",
  "Add the status page's error state",
  "Wire /status into the router",
  "Add a status route",
  "Start the status page",
];

function commits(count: number): ReadonlyArray<ChangeCommit> {
  return COMMIT_SUBJECTS.slice(0, count).map((subject, index) => ({
    sha: `${(0xb21d904 + index * 7919).toString(16)}${"c".repeat(33)}`,
    subject,
    authorName: "Nova",
    at: minutesAgo(4 + index * 95),
  }));
}

const CHANGE: HqChange = {
  appId: "g-snap",
  repos: [
    {
      repo: "appdev",
      head: HEAD,
      mergedSha: null,
      landedHead: null,
      mergeability: "clean",
      behind: false,
    },
  ],
  number: 2,
  mateProjectId: "p-nova",
  title: "Add a /status page with the uptime and the last deploy",
  body: "",
  state: "open",
  openedAt: minutesAgo(400),
  mergedAt: null,
  closedAt: null,
  updatedAt: minutesAgo(400),
  comments: 0,
  branch: "status-page",
  standing: { draft: null, change: null },
  may: [],
  asks: false,
};

/** What HQ recorded of the change, `over` it, as its review reads it (`changeReadoutOfRecord`). */
function detail(
  over: {
    readonly files?: HarnessFiles;
    readonly filesTruncated?: boolean;
    readonly commits?: ReadonlyArray<ChangeCommit>;
  } = {},
): ReadoutPart<ChangeReadout> {
  const files = over.files ?? FILES;
  const value = changeReadoutOfRecord(CHANGE, {
    mergeBase: BASE,
    files: files.files,
    filesTruncated: over.filesTruncated ?? false,
    conflictPaths: [],
    commits: over.commits ?? commits(3),
    commitsTruncated: false,
  });
  DIFFS.set(value, files.diffs);
  return { kind: "read", value };
}

const READ = detail();

/** The open Drafts a change brought over before the Preview holds, by number, as their Work names them. */
const HELD_TITLES = new Map([
  [10, "Each plant shows its own watering note"],
  [9, "Orders keep their gift message"],
  [12, "The checkout test survives a slow network"],
  [13, "The stock test holds on a busy build"],
]);

type ChangeKitStateEntry = {
  readonly id: `B-${string}` | "G-hint";
  readonly label: string;
  readonly answer: Required<Pick<HqChange, "standing" | "may" | "asks">> &
    Pick<HqChange, "base" | "holds" | "mergeCandidates" | "mergeRefusal" | "next"> &
    Partial<Pick<HqChange, "title">>;
  readonly cutover?: true;
  /** Its Mate is at work on it (`changeAtWork`). */
  readonly atWork?: true;
  readonly stage?: Extract<HqJob["state"], "queued" | "building" | "live" | "failed">;
  readonly stageArrivesOnPress?: true;
  /** Its Mate's main's previews that did not build (`mainPreviewFailed`). */
  readonly mainFailed?: MainPreviewFailure;
};

const B = standingLiterals;
const DRAFT_WITH_PREVIEW = {
  id: "B-first",
  label: "First version ready",
  answer: { ...B.readyFirstVersion, may: B.readyAcceptFirst.may },
} satisfies ChangeKitStateEntry;
const REVIEW_STAGE_ID = HqEnvironmentId.make("stage");
const MERGEABLE_LADDER = { mainStages: [{ id: REVIEW_STAGE_ID }] };

export const CHANGE_KIT_STATES: ReadonlyArray<ChangeKitStateEntry> = [
  { id: "B-ready", label: "Ready to accept", answer: B.ready },
  { id: "B-ready-github", label: "Ready to accept for GitHub", answer: B.readyAcceptFirst },
  {
    id: "B-ready-send-back",
    label: "Ready to accept or send back",
    answer: { ...B.readyAcceptFirst, may: ["accept", "accept-merge", "send-back", "drop"] },
  },
  {
    id: "B-ready-merge-first",
    label: "Ready to accept and merge",
    answer: B.readyMergeFirst,
  },
  {
    id: "B-ready-working",
    label: "Ready, its Mate at work on it",
    answer: B.ready,
    atWork: true,
  },
  DRAFT_WITH_PREVIEW,
  { id: "G-hint", label: "Draft modes hint", answer: B.readyAcceptFirst },
  {
    id: "B-ready-limited",
    label: "Ready to accept, limited merge",
    answer: { ...B.ready, mergeCandidates: ["u-ada", "u-sam"] },
  },
  { id: "B-ready-nothing", label: "Ready to accept, no recorded parts", answer: B.ready },
  {
    id: "B-draft-other",
    label: "Colleague's draft",
    answer: { ...readyDraftReader, next: { who: ["u-dana"], move: "accept" } },
  },
  { id: "B-accepting", label: "On its way to the Preview", answer: B.acceptingBuilding },
  {
    id: "B-accepting-other",
    label: "Colleague reads a running Preview build",
    answer: B.acceptingBuildingReader,
  },
  {
    id: "B-accepting-unavailable",
    label: "A preview did not answer",
    answer: B.acceptingUnavailable,
  },
  { id: "B-rebuilding", label: "Checking again", answer: B.rebuilding },
  { id: "B-rechecking", label: "Checking again after main moved", answer: B.rechecking },
  { id: "B-failed", label: "Preview failed", answer: failedDraftTold },
  { id: "B-failed-waiting", label: "Preview failure notice waiting", answer: failedDraftWaiting },
  { id: "B-rule-stopped", label: "Automatic accept stopped", answer: B.ruleStopped },
  { id: "B-stopped", label: "Stopped", answer: B.readyStopped },
  {
    id: "B-stopped-other",
    label: "Colleague reads a stopped Draft",
    answer: { ...readyDraftReader, standing: B.readyStopped.standing },
  },
  { id: "B-sending", label: "Sending to GitHub", answer: B.sendingPending },
  { id: "B-mergeable", label: "Ready to merge", answer: B.mergeableOtherMerger },
  { id: "B-rule-author", label: "Accepted by your setting", answer: B.mergeableAuthor },
  {
    id: "B-rule-preview-replaced",
    label: "A rule accepted this change and its preview is not running",
    answer: B.mergeableOtherMerger,
  },
  {
    id: "B-main-moved",
    label: "Main moved since the check",
    answer: B.mainMoved,
  },
  {
    id: "B-main-failed",
    label: "Checked, main's preview of a part did not build",
    answer: B.mergeableAuthor,
    mainFailed: { parts: ["api"] },
  },
  {
    id: "B-mergeable-other",
    label: "Checked, a merger merges it",
    answer: B.mergeableAuthorMayAsk,
  },
  {
    id: "B-asked-merger",
    label: "Already asked a merger",
    answer: { ...B.mergeableAuthorHasAsked, next: { who: ["u-ada"], move: "merge" } },
  },
  { id: "B-github-wait", label: "Waiting for GitHub", answer: B.githubWaitChecks },
  { id: "B-merge-waits", label: "Merges when ready", answer: B.mergeWaitsChecks },
  {
    id: "B-merge-waits-unread",
    label: "Merges when ready, checks unread",
    answer: B.mergeWaitsChecks,
  },
  { id: "B-merge-waits-review", label: "Waiting for a GitHub review", answer: B.mergeWaitsReview },
  { id: "B-conflict", label: "Clashes with main", answer: B.conflictAuthor },
  { id: "B-conflict-waiting", label: "Conflict notice waiting", answer: B.conflictWaiting },
  { id: "B-conflict-told", label: "Mate was told about the conflict", answer: B.conflictTold },
  {
    id: "B-not-merged-notice",
    label: "Automatic merge ended with a conflict notice waiting",
    answer: {
      ...B.conflictWaiting,
      standing: {
        draft: null,
        change: { kind: "not-merged", reason: "conflict", notice: "waiting" },
      },
    },
  },
  {
    id: "B-not-merged-github",
    label: "GitHub refused the merge, in GitHub's words",
    answer: {
      ...B.notMergedAuthor,
      mergeRefusal: {
        reason: "github_refused",
        cause: { step: "github", status: 403, message: "Resource not accessible by integration" },
      },
    },
  },
  {
    id: "B-not-merged-token",
    label: "GitHub gave no token for the merge",
    answer: {
      ...B.notMergedAuthor,
      mergeRefusal: { reason: "github_refused", cause: { step: "token", access: "suspended" } },
    },
  },
  {
    id: "B-not-merged-dropped",
    label: "Held work was dropped: keep it or take it out",
    answer: {
      ...B.notMergedAuthor,
      title: "Footer contacts",
      mergeRefusal: {
        reason: "held_work_dropped",
        changes: [baseStandingLiterals.layout.number, 9],
        offers: ["keep_work", "remove_work"],
      },
    },
  },
  { id: "B-conflict-other", label: "Colleague sees a conflict", answer: B.conflictReader },
  {
    id: "B-rebuild-failed",
    label: "Rebuild failed",
    answer: {
      ...B.rebuildFailedAuthor,
      standing: { draft: null, change: { kind: "rebuild-failed", notice: "taken" } },
    },
  },
  { id: "B-base-first", label: "Merge the base first", answer: baseStandingLiterals.baseFirst },
  {
    id: "B-blocked-base",
    label: "Base draft awaits acceptance",
    answer: baseStandingLiterals.baseNotAccepted,
  },
  { id: "B-base-dropped", label: "Base dropped", answer: baseStandingLiterals.draftBaseDropped },
  { id: "B-blocked-holds", label: "Holds other work", answer: baseStandingLiterals.holdsOtherWork },
  {
    id: "B-preview-not-yet",
    label: "Not on the Preview yet",
    answer: B.rebuildFailedAcceptAgain,
    cutover: true,
  },
  {
    id: "B-preview-not-yet-colleague",
    label: "Not on the Preview yet, colleague",
    answer: B.rebuildFailedReader,
    cutover: true,
  },
  {
    id: "B-preview-not-yet-holds",
    label: "Brought over before the Preview, holding four Drafts, colleague",
    answer: {
      ...B.rebuildFailedReader,
      next: { who: ["u-dana"], move: "accept" },
      holds: [10, 9, 12, 13].map((number) => ({ number, admitted: "combined" as const })),
    },
    cutover: true,
  },
  {
    id: "B-newer-work",
    label: "New work since Accept",
    answer: { ...B.newerWorkAuthor, next: { who: ["u-dana"], move: "accept" } },
  },
  {
    id: "B-newer-work-other",
    label: "The author has newer work",
    answer: { ...newerDraftReader, next: { who: ["u-dana"], move: "accept" } },
  },
  {
    id: "B-newer-work-version",
    label: "Accepted version with newer work",
    answer: { ...B.newerWorkMerger, next: { who: ["u-dana"], move: "review" } },
  },
  { id: "B-working", label: "Undescribed Draft", answer: B.working },
  { id: "B-merging", label: "Merging", answer: B.mergingClaimed },
  { id: "B-merged", label: "Merged, building on Stage", answer: B.mergedInMate, stage: "building" },
  {
    id: "B-stage-queued",
    label: "Merged, waiting for Stage",
    answer: B.mergedInMate,
    stage: "queued",
  },
  { id: "B-merged-on-stage", label: "Merged and on Stage", answer: B.mergedInMate, stage: "live" },
  { id: "B-stage-failed", label: "Stage did not take it", answer: B.mergedInMate, stage: "failed" },
  {
    id: "B-stage-failed-late",
    label: "Stage result arrives after opening",
    answer: B.mergedInMate,
    stage: "failed",
    stageArrivesOnPress: true,
  },
  { id: "B-merged-live", label: "Merged automatically and live", answer: B.mergedByRule },
  { id: "B-dropped", label: "Dropped", answer: B.droppedInMate },
  {
    id: "B-dropped-draft",
    label: "Dropped before acceptance",
    answer: { standing: { draft: null, change: null }, may: [], asks: false },
  },
  { id: "B-moved", label: "The draft moved", answer: B.ready },
  { id: "B-drop-draft", label: "Drop a draft", answer: B.ready },
  { id: "B-drop-change", label: "Drop a change", answer: B.mergeableAuthor },
  { id: "B-versions", label: "Versions", answer: B.mergeableReader },
  { id: "B-versions-owner", label: "Versions, Mate's owner", answer: B.mergeableAuthor },
];

const KIT_TIMES = [
  "2026-11-29T08:15:00+01:00",
  "2026-11-28T17:40:00+01:00",
  "2026-11-21T08:15:00+01:00",
] as const;
const KIT_VERSIONS = KIT_TIMES.map((acceptedAt, index) => ({
  number: 3 - index,
  title: "Colours",
  heads: { web: HEAD },
  acceptedAt,
}));
const accepted = ({ heads, ...version }: (typeof KIT_VERSIONS)[number], body: string) => ({
  ...version,
  repos: Object.entries(heads).map(([repo, head]) => ({
    repo,
    head,
    main: BASE,
    builtTree: HEAD,
    headRef: "refs/mate/versions/3/head",
    builtRef: "refs/mate/versions/3/built",
  })),
  text: "description-with-colours",
  body,
  buildId: "preview-3",
  latestBuildId: "preview-3",
  snapshot: { services: [], vaultDigest: "colour-settings" },
});
const KIT_PR = {
  number: 358,
  url: "https://github.com/acme/tea-shop/pull/358",
  state: "open",
  checks: "pending",
} as const;
const KIT_PR_UNREAD = {
  number: KIT_PR.number,
  url: KIT_PR.url,
  state: KIT_PR.state,
} as const;
const KIT_NAMES = new Map([
  ["dana", "Dana"],
  ["sam", "Sam R."],
  ["u-dana", "Dana"],
  ["u-ada", "Ada K."],
  ["u-sam", "Sam R."],
]);

const KIT_LINK = { appId: "g-wren", repo: "web", number: 7 } as const;
const WEB_PREVIEW_BUILD = {
  id: "preview-3",
  number: KIT_LINK.number,
  repos: [{ repo: KIT_LINK.repo, head: HEAD }],
  origin: "accept",
  state: "building",
  at: KIT_TIMES[0],
  steps: [
    { part: "web", phase: "build", state: "passed" },
    { part: "web", phase: "deploy", state: "passed" },
    { part: "web", phase: "health", state: "started" },
  ],
} as const satisfies HqChange["previewBuild"];
const WEB_PART = {
  repo: "web",
  part: "web",
  setup: "web",
  role: "changed",
  service: "webc7",
  address: "https://webc7-wren.example.com",
} as const;

function kitPreviewBuild(id: string): HqChange["previewBuild"] {
  switch (id) {
    case "B-accepting":
    case "B-accepting-other":
      return { ...WEB_PREVIEW_BUILD, steps: acceptingPreviewBuild.steps, at: minutesAgo(1) };
    case "B-rebuilding":
      return {
        ...WEB_PREVIEW_BUILD,
        origin: "rebuild",
        version: 3,
        at: minutesAgo(1),
        steps: acceptingPreviewBuild.steps,
      };
    case "B-accepting-unavailable":
      return {
        ...WEB_PREVIEW_BUILD,
        wait: "unavailable",
        retryAt: "2026-11-29T08:21:00+01:00",
        steps: [],
      };
    case "B-failed":
    case "B-failed-waiting":
    case "B-rule-stopped":
    case "B-rebuild-failed":
      return {
        ...WEB_PREVIEW_BUILD,
        origin: id === "B-rebuild-failed" ? "rebuild" : "accept",
        ...(id === "B-rebuild-failed" ? { version: 3 } : {}),
        state: "failed",
        steps: [{ part: "web", phase: "build", state: "failed" }],
        parts: [
          { ...WEB_PART, outcome: "failed", phase: "build", reason: "The colour check failed" },
        ],
      };
    case "B-mergeable":
    case "B-main-moved":
    case "B-main-failed":
      return {
        ...WEB_PREVIEW_BUILD,
        state: "passed",
        steps: WEB_PREVIEW_BUILD.steps.map((step) => ({ ...step, state: "passed" })),
        parts: [{ ...WEB_PART, outcome: "ok" }],
      };
    default:
      return undefined;
  }
}

/**
 * Where HQ's Work stands a kit change, from its standing: making until its check passes (or while
 * it is checked again), checked from then until it merges, merged, or ended once dropped.
 */
function kitWorkState(standing: HqChange["standing"]): HqWorkState {
  const kind = standing.change?.kind;
  if (kind === undefined) return standing.draft === null ? "ended" : "making";
  if (kind === "merged") return "merged";
  if (kind === "dropped") return "ended";
  return "checked";
}

/**
 * One change state; `sheet`: standing at the work sheet's own place over the page (beside, or
 * opened wide), with what its host hands the sheet (its Mate's face, its crew, the walk, its task).
 */
export function ChangeKitState({
  state,
  sheet,
}: {
  readonly state: ChangeKitStateEntry;
  readonly sheet?:
    | (Pick<ChangeReviewViewProps, "face" | "crew" | "queue" | "builtMs"> & {
        readonly wide?: boolean;
        /** The work the sheet's step draws, in place of the kit's colours change. */
        readonly work?: SheetWork | undefined;
        /** Its pull request on GitHub, where GitHub mirrors it. */
        readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
        /**
         * Drawn inside what holds it (a conversation's side panel, the Board's page), which frames
         * it: no card of its own, and the holder's Close, where it has one.
         */
        readonly held?: { readonly onClose?: (() => void) | undefined } | undefined;
      })
    | undefined;
}) {
  const { id, cutover } = state;
  const work = sheet?.work;
  const previewReplaced = id === "B-rule-preview-replaced";
  const [openedBase, setOpenedBase] = useState<ChangeLink>();
  // A write pressed here stands on its way, as a real press does until HQ answers; the presses
  // it took are counted on the state's frame.
  const [pressed, setPressed] = useState<
    ReadonlyArray<Parameters<NonNullable<ChangeReviewViewProps["onPress"]>>[0]["press"]>
  >([]);
  const layout = baseStandingLiterals.layout;
  const showingBase = openedBase?.appId === KIT_LINK.appId && openedBase.number === layout.number;
  const answer = showingBase ? { ...B.ready, title: layout.title } : state.answer;
  const versionsOpen = id === "B-versions" || id === "B-versions-owner";
  const viewerId =
    id === "B-versions" ||
    id === "B-draft-other" ||
    id === "B-accepting-other" ||
    id === "B-stopped-other" ||
    id === "B-conflict-other" ||
    id === "B-newer-work-other" ||
    id === "B-preview-not-yet-colleague" ||
    id === "B-preview-not-yet-holds" ||
    id === "B-mergeable" ||
    previewReplaced
      ? "u-ada"
      : "u-dana";
  const [stageRead, setStageRead] = useState(!state.stageArrivesOnPress);
  const merged = answer.standing.change?.kind === "merged";
  const hasDraft = answer.standing.draft != null;
  const hasVersion = answer.standing.change != null;
  const title = work?.title ?? answer.title ?? "Colours";
  const body = showingBase
    ? "Set the layout shared by the page and its footer."
    : work !== undefined
      ? work.body
      : answer.title === undefined
        ? "Use the same colours in the web app and in email."
        : "Add contact details to the footer.";
  const pullRequest =
    sheet?.pullRequest !== undefined
      ? { ...sheet.pullRequest, state: "merged" as const }
      : id === "B-merge-waits-review"
        ? { ...KIT_PR, checks: "passing" as const }
        : id === "B-merge-waits-unread"
          ? KIT_PR_UNREAD
          : id === "B-sending" ||
              id === "B-github-wait" ||
              id === "B-merge-waits" ||
              id === "B-drop-change" ||
              previewReplaced
            ? KIT_PR
            : undefined;
  const build = cutover
    ? {
        ...cutoverPreviewBuild,
        number: KIT_LINK.number,
        repos: [{ repo: KIT_LINK.repo, head: HEAD }],
      }
    : (work?.build ?? kitPreviewBuild(id));
  const versions = cutover
    ? [{ ...KIT_VERSIONS[0]!, number: 1, title }]
    : KIT_VERSIONS.slice(0, work?.versions).map((version) => ({ ...version, title }));
  const version = {
    ...accepted(versions[0]!, body),
    ...(previewReplaced || id === "B-rule-author" ? { byRule: true } : {}),
  };
  const acceptedVersion = cutover
    ? {
        ...version,
        repos: version.repos.map((entry) => ({
          ...entry,
          main: null,
          builtTree: null,
          headRef: `refs/changes/${KIT_LINK.number}/versions/1/head`,
          builtRef: `refs/changes/${KIT_LINK.number}/versions/1/built`,
        })),
        snapshot: null,
        buildId: cutoverPreviewBuild.id,
        latestBuildId: cutoverPreviewBuild.id,
      }
    : version;
  // HQ's Open: the change's preview while its latest Accepted version runs there.
  const open =
    !hasVersion || cutover || showingBase || hasDraft
      ? null
      : previewReplaced
        ? null
        : ({
            slot: "preview",
            address: "https://preview.sprig.example",
            state: "running",
          } as const);
  const { branch, ...record } = CHANGE;
  const value: ChangeMetadataResponse = {
    change: {
      ...record,
      appId: KIT_LINK.appId,
      number: KIT_LINK.number,
      ...answer,
      work: {
        key: `c:${String(KIT_LINK.number)}`,
        title: "Work title",
        state: id === "B-merged-live" ? "live" : kitWorkState(answer.standing),
        stands: null,
      },
      ...(showingBase ? { number: layout.number } : {}),
      ...(work === undefined ? {} : { number: work.number }),
      ...(work?.task === undefined ? {} : { task: work.task }),
      title,
      body,
      authorUserId: previewReplaced ? null : "u-dana",
      ...(hasDraft
        ? {
            branch: branch ?? "colours",
            revision: {
              heads: { [KIT_LINK.repo]: HEAD },
              text: "draft-text",
              state: "ready",
            } as const,
          }
        : {}),
      ...(hasVersion ? { acceptedVersion } : {}),
      open,
      ...(previewReplaced ? { without: [KIT_LINK.number + 1] } : {}),
      ...(build === undefined ? {} : { previewBuild: build }),
      versions: hasVersion || work?.versions !== undefined ? versions : [],
      repos: [
        {
          ...record.repos[0]!,
          repo: KIT_LINK.repo,
          ...(merged ? { mergedSha: MERGED_SHA } : {}),
          ...(pullRequest === undefined ? {} : { pullRequest }),
          // The kit's pull requests merge on GitHub; a sheet's mirrors a change merged in Mate.
          ...((pullRequest !== undefined && sheet?.pullRequest === undefined) ||
          id === "B-ready-github"
            ? { mergeRoute: { via: "github" } as const }
            : {}),
        },
      ],
      ...(id === "B-mergeable-other" ? { mergeCandidates: ["u-ada", "u-sam"] } : {}),
      ...(id === "B-asked-merger"
        ? {
            mergeCandidates: ["u-ada", "u-unread-merger"],
            asked: { userId: "u-ada", at: minutesAgo(5) },
          }
        : {}),
      ...(merged ? { state: "merged" as const, mergedAt: minutesAgo(2) } : {}),
      ...(id === "B-dropped" || id === "B-dropped-draft"
        ? { state: "closed" as const, closedByMate: true as const, closedAt: minutesAgo(2) }
        : {}),
    },
    review: {
      mergeBase: BASE,
      files: work?.files.files ?? FILES.files.slice(0, 3),
      filesTruncated: false,
      commits: commits(3),
      commitsTruncated: false,
      conflictPaths:
        answer.standing.change?.kind === "conflict" ? ["web/index.ts", "web/theme.ts"] : [],
    },
  };
  const mate = { projectId: value.change.mateProjectId, name: "Wren" };
  const addresses: AppAddress[] =
    open === null
      ? []
      : [
          {
            key: "preview.sprig.example",
            host: "preview.sprig.example",
            url: open.address,
            place: "preview",
            kind: "preview",
            mate,
            part: "webc7",
            change: {
              number: value.change.number,
              preview: { kind: "version", number: acceptedVersion.number },
            },
            state: "live",
            answers: "serves",
            open: true,
            tab: "Preview · Wren",
            line: ["Preview", title],
            versionKey: undefined,
          },
        ];
  if (hasDraft && id !== "B-dropped-draft") {
    addresses.push({
      key: "draft.sprig.example",
      host: "draft.sprig.example",
      url: "https://draft.sprig.example",
      place: "draft",
      kind: "draft",
      mate,
      change: { number: value.change.number },
      state: "live",
      answers: "serves",
      open: true,
      tab: `Draft #${value.change.number}`,
      line: ["Draft", title, `#${value.change.number}`, "temporary"],
      versionKey: undefined,
    });
  }
  const kitComments = [
    said(1, "u-dana", "These colours should match the welcome email.", 8),
    {
      ...said(2, "u-ada", "The text is easier to read on a small screen.", 3),
      authorUserId: null,
    },
  ];
  const stageJob: HqJob | undefined =
    !stageRead || state.stage === undefined
      ? undefined
      : {
          id: "stage-deploy",
          kind: "deploy",
          service: "web",
          state: state.stage,
          sha: MERGED_SHA,
          ref: null,
          cause: "merge",
          reason: state.stage === "failed" ? "The health check returned 503." : null,
          appVersionId: null,
          processId: null,
          requestedBy: null,
          at: minutesAgo(2),
          endedAt: null,
          supersededBy: null,
        };
  const label = `${id} · ${state.label}`;
  const review = (
    <ChangeReviewView
      builtMs={sheet?.builtMs}
      crew={sheet?.crew}
      face={sheet?.face}
      queue={sheet?.queue}
      key={value.change.number}
      comments={comments({ kind: "read", comments: kitComments })}
      commits={{ kind: "read", value: commits(3) }}
      confirmsDrop={id === "B-drop-draft" || id === "B-drop-change"}
      detail={value}
      delivery={
        id === "B-merged-live"
          ? undefined
          : merged
            ? {
                environments:
                  stageJob === undefined
                    ? undefined
                    : [{ id: REVIEW_STAGE_ID, tier: "stage", jobs: [stageJob] }],
                ladder: MERGEABLE_LADDER,
              }
            : id === "B-mergeable"
              ? { ladder: MERGEABLE_LADDER }
              : undefined
      }
      mateName={work?.mateName ?? "Wren"}
      diffs={
        work === undefined ? undefined : { diffOf: (path) => work.files.diffs.get(path) ?? NO_DIFF }
      }
      modeHintLink={
        id === "G-hint" && draftModeLiterals.all.draftMode.hint ? (
          <InlineButton onClick={noop}>Choose how</InlineButton>
        ) : undefined
      }
      atWork={state.atWork}
      mainFailed={state.mainFailed}
      onFixMain={state.mainFailed === undefined ? undefined : noop}
      nameOf={(userId) => KIT_NAMES.get(userId)}
      relatedChange={(number) => {
        if (layout.number === number) return layout;
        const held = HELD_TITLES.get(number);
        return held === undefined ? undefined : { title: held };
      }}
      onAskMate={answer?.title === undefined ? undefined : () => undefined}
      onViewBase={id === "B-blocked-base" ? setOpenedBase : noop}
      now={NOW}
      onClose={
        showingBase
          ? () => setOpenedBase(undefined)
          : sheet?.held === undefined
            ? noop
            : sheet.held.onClose
      }
      onReadAgain={noop}
      onSelect={noop}
      openFold={versionsOpen ? "versions" : work?.openFold}
      onPress={(action) => setPressed((presses) => [...presses, action.press])}
      operation={{
        blocked: pressed.length > 0,
        moved: id === "B-moved",
        reason: undefined,
        ...(pressed[0] === undefined ? {} : { request: { action: { press: pressed[0] } } }),
      }}
      previewVersions={reviewPreviewOf(value.change)}
      addresses={addresses}
      viewerId={viewerId}
      watching={id === "B-mergeable"}
    />
  );
  return (
    <div data-kit-state={`change/${id}`}>
      {sheet === undefined ? (
        <ReviewStage label={label}>{review}</ReviewStage>
      ) : sheet.held !== undefined ? (
        review
      ) : (
        <HarnessSheetCard label={label} opensWide={sheet.wide}>
          {review}
        </HarnessSheetCard>
      )}
      {stageRead ? null : (
        <Button onClick={() => setStageRead(true)} variant="secondary">
          Receive Stage result
        </Button>
      )}
    </div>
  );
}

function said(id: number, author: string, body: string, minutes: number): HqChangeComment {
  return {
    id: `c${String(id)}`,
    authorUserId: author,
    authorMateProjectId: null,
    body,
    createdAt: minutesAgo(minutes),
  };
}

const TALK: ReadonlyArray<HqChangeComment> = [
  said(
    1,
    "u-ada",
    "Does the page still load when the database is down? That is when I'd open it.",
    95,
  ),
  said(
    2,
    "u-wren",
    "It does: the uptime and the version come from the process, and the requests card says it could not read them.",
    41,
  ),
];

function comments(state: ChangeDiscussion["state"]): ChangeDiscussion {
  return {
    state,
    retry: noop,
  };
}

/** The organization's members by their Zerops user id. */
const MEMBERS = new Map([
  ["u-ada", "Ada"],
  ["u-wren", "Wren"],
]);

const TALKING = comments({ kind: "read", comments: TALK });
const NOVA = { name: "Nova", tint: "slate" } as const;
const IDLE: ReviewPress = { kind: "idle" };
const OFFERED = { kind: "offered" } as const;
const NONE_OPEN: ReadonlyArray<string> = [];
const releasersOnly = (named: number) =>
  mergeLimitWords(["Ada K.", "Sam R.", "Lee P."].slice(0, named), (name) => name, "release");
/** The ask to release where HQ does not let the reader release (`releaseAskOf`). */
const releaseAsk = (
  ask: ReleaseAskView["ask"],
  over: Partial<ReleaseAskView> = {},
): ReleaseAskView => ({
  ask,
  askedBy: null,
  asking: false,
  refused: undefined,
  onAsk: () => {},
  ...over,
});
const NOT_RELEASER = {
  gate: { allowed: false, reason: "You need more than Read access to production to release." },
  permission: {
    allowed: false,
    reason: "You need more than Read access to production to release.",
  },
} as const;
const LIMITED = {
  gate: { allowed: false, reason: releasersOnly(2), refusedBy: "hq" },
  permission: { allowed: false, reason: releasersOnly(2), refusedBy: "hq" },
} as const;

const LONG_DIFF = [
  "diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml",
  "--- a/pnpm-lock.yaml",
  "+++ b/pnpm-lock.yaml",
  "@@ -1,0 +1,2600 @@",
  ...Array.from({ length: 2_600 }, (_, index) => `+  /pkg-${String(index)}@1.0.0: {}`),
].join("\n");
const LONG = detail({
  files: hqFiles(
    LONG_DIFF,
    [
      ["pnpm-lock.yaml", 2_600, 0],
      ["src/server/index.ts", 3, 2],
      ["src/web/app.tsx", 12, 4],
    ],
    1,
  ),
  filesTruncated: true,
});

/** A change whose diff holds lines far wider than the review: an import list and an inlined SVG. */
const WIDE_IMPORT = `import { pool, migrate, ensureInbox, boardCols, itemCols, bus, changed, listenForChanges, ${Array.from(
  { length: 24 },
  (_, index) => `columnReader${String(index)}`,
).join(", ")} } from "./db";`;
const WIDE_SVG = `const logo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${Array.from(
  { length: 40 },
  (_, index) => `M${String(index)} ${String(index * 2)}L${String(index + 3)} ${String(index)}`,
).join(" ")}"/></svg>';`;
const WIDE = detail({
  files: hqFiles(
    [
      "diff --git a/server/index.ts b/server/index.ts",
      "--- a/server/index.ts",
      "+++ b/server/index.ts",
      `@@ -1,3 +1,4 @@ ${WIDE_IMPORT.slice(0, 60)}`,
      '-import { pool } from "./db";',
      `+${WIDE_IMPORT}`,
      `+${WIDE_SVG}`,
      " ",
      " const app = new Hono();",
    ].join("\n"),
    [["server/index.ts", 2, 1]],
  ),
});

/** A change to the group repo's recipe, from a Mate's bot. */
const RECIPE: Partial<FlowPullRequest> = {
  repos: [{ repo: "group" }],
  kind: "recipe",
  number: 7,
  title: "Add a mail service to the Remote (CDE) and Local setups",
  line: "#7",
  url: `${HARNESS_HQ}/changes/g-snap/group/7`,
};

/** The same service added to two tiers, as git names a path with an em dash in it. */
function recipeDiff(tiers: ReadonlyArray<string>): string {
  return tiers
    .flatMap((tier) => {
      const path = `${tier.replace("—", "\\342\\200\\224")}/import.yaml`;
      return [
        `diff --git "a/${path}" "b/${path}"`,
        `--- "a/${path}"`,
        `+++ "b/${path}"`,
        "@@ -18,3 +18,9 @@ services:",
        "   - hostname: db",
        "     type: postgresql@17",
        "     mode: NON_HA",
        "+",
        "+  - hostname: mail",
        "+    type: nodejs@22",
        `+    buildFromGit: ${HARNESS_HQ}/git/g-snap/mail.git`,
        "+    zeropsSetup: mail",
        "+    enableSubdomainAccess: true",
      ];
    })
    .join("\n");
}

/** What a recipe change touching `tiers` reads as: each tier's recipe, and its diff. */
function recipeRead(tiers: ReadonlyArray<string>): ReadoutPart<ChangeReadout> {
  return detail({
    files: hqFiles(
      recipeDiff(tiers),
      tiers.map((tier) => [`${tier}/import.yaml`, 6, 0] as const),
    ),
    commits: [
      {
        sha: `7d1e0a4${"d".repeat(33)}`,
        subject: "Add a mail service",
        authorName: "Nova",
        at: minutesAgo(6),
      },
    ],
  });
}

const READING = { kind: "reading" } as const;
const UNREAD = { kind: "failed", reason: "HQ is not answering right now." } as const;

function Change({
  over,
  described = true,
  readout = READ,
  open,
  conversation = TALKING,
  commentCount = CHANGE.comments,
  frame,
  onClose = noop,
  back,
  titleId,
}: {
  readonly over?: Partial<FlowPullRequest>;
  readonly described?: boolean;
  readonly readout?: ReadoutPart<ChangeReadout>;
  readonly open?: ReadonlyArray<string>;
  readonly conversation?: ChangeDiscussion;
  readonly commentCount?: number;
  readonly frame?: ChangeReviewViewProps["frame"];
  readonly onClose?: () => void;
  readonly back?: ChangeReviewViewProps["back"];
  readonly titleId?: string | undefined;
}) {
  const item = pull(described ? { description: WORDS, ...over } : over);
  const current = readout.kind === "read" ? readout.value : undefined;
  const diff = current === undefined ? undefined : DIFFS.get(current);
  const body = item.description ?? "";
  const record: ChangeMetadataResponse | undefined =
    current === undefined
      ? undefined
      : {
          change: {
            ...CHANGE,
            ...(item.merged ? B.mergedInMate : B.mergeableAuthor),
            repos: item.repos.map(({ repo, pullRequest }) => ({
              ...CHANGE.repos[0]!,
              repo,
              ...(pullRequest === undefined ? {} : { pullRequest }),
            })),
            number: item.number,
            title: item.title,
            body,
            comments: commentCount,
            authorUserId: "u-ada",
            ...(item.kind === "recipe"
              ? {}
              : { acceptedVersion: accepted({ ...KIT_VERSIONS[0]!, title: item.title }, body) }),
            ...(item.mergedAt === undefined ? {} : { mergedAt: item.mergedAt }),
          },
          review: {
            mergeBase: current.diffBase,
            conflictPaths: [],
            commits: null,
            commitsTruncated: current.commitsCut,
            filesTruncated: current.filesCut,
            files: current.filesKnown
              ? current.files.map((file) => ({
                  path: file.path,
                  binary: false,
                  added: file.additions,
                  deleted: file.deletions,
                }))
              : null,
          },
        };
  return (
    <ChangeReviewView
      back={back}
      comments={conversation}
      commits={current === undefined ? READING : { kind: "read", value: current.commits }}
      detail={record}
      diffs={{ diffOf: (path) => diff?.get(path) ?? NO_DIFF }}
      face={NOVA}
      frame={frame}
      hqAddress={HARNESS_HQ}
      mateName={NOVA.name}
      nameOf={(id) => MEMBERS.get(id)}
      now={NOW}
      onClose={onClose}
      onReadAgain={readout.kind === "failed" ? noop : undefined}
      onOpenRun={item.description === undefined ? undefined : noop}
      openFiles={open}
      openFold="conversation"
      pictures={HARNESS_PICTURES}
      reading={readout.kind === "reading"}
      titleId={titleId}
      trail={frame === "page" ? HARNESS_TRAIL : undefined}
      viewerId="u-ada"
    />
  );
}

/** The page's trail, as the app draws it over a change's title. */
const HARNESS_TRAIL = (
  <WorkspaceBreadcrumb ariaLabel="Zerops breadcrumb" className="min-w-0">
    <WorkspaceBreadcrumbItem>Overview</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>Beviro</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>#2</WorkspaceBreadcrumbItem>
  </WorkspaceBreadcrumb>
);

const RELEASE_ROWS = [
  {
    key: "a1",
    title: "Performance tuning across the storefront and backend",
    change: { repository: "appdev", number: 54 },
    mateProjectId: "p-juno",
    mergedAt: minutesAgo(60 * 26),
    stage: "on-stage" as const,
    face: { tint: "sky" as const },
    mate: "Juno",
    sub: "Juno · merged 1 day ago",
  },
  {
    key: "b2",
    title: "Clearer copy on the admin sign-in",
    change: { repository: "appdev", number: 55 },
    mateProjectId: "p-cleo",
    mergedAt: minutesAgo(90),
    stage: "on-stage" as const,
    face: { tint: "sand" as const },
    mate: "Cleo",
    sub: "Cleo · merged 1 hour ago",
  },
];

/** What a roll back to v0.1.55 takes off production: the two changes v0.1.57 put live. */
const LEAVING: RollbackList = { state: "known", rows: RELEASE_ROWS, count: 2, atLeast: false };
const NOTHING_BACK: RollbackList = { state: "known", rows: [], count: 0, atLeast: false };

function Rollback({
  leaving = LEAVING,
  comingBack = NOTHING_BACK,
  untold = NONE_OPEN,
  press = IDLE,
  outcome = OFFERED,
}: {
  readonly press?: ReviewPress;
  readonly outcome?: Parameters<typeof RollbackReviewView>[0]["outcome"];
  readonly leaving?: RollbackList;
  readonly comingBack?: RollbackList;
  readonly untold?: ReadonlyArray<string>;
}) {
  return (
    <RollbackReviewView
      {...rollbackCommitFacts}
      comingBack={comingBack}
      leaving={leaving}
      permission={{ allowed: true }}
      nextTag="v0.1.58"
      reader={RELEASE_READER}
      now={NOW}
      onClose={noop}
      onOpenChange={noop}
      onRollBack={noop}
      outcome={outcome}
      press={press}
      untold={untold}
      appId="beviro"
    />
  );
}

const SEVEN_E = "7e1c0d2".padEnd(40, "0");

/** A commit someone pushed to `main` themselves: no change, no review; it opens in the Git browser. */
const UNREVIEWED_ROW = {
  key: "c3",
  title: "Bump the VAT table",
  change: undefined,
  commit: { repository: "appdev", sha: "c3".padEnd(40, "0") },
  mateProjectId: undefined,
  mergedAt: undefined,
  stage: "on-stage" as const,
  sub: "",
};

type ReleaseProps = Parameters<typeof ReleaseReviewView>[0];
type ReleasePlan = NonNullable<ReleaseProps["servicePlan"]>;

/** HQ's plan of a release that needs a database production lacks before it deploys the app. */
const CREATE_DB: Extract<ReleasePlan["operations"][number], { kind: "create" }> = {
  kind: "create",
  service: "db",
  settings: {
    hostname: "db",
    type: "postgresql@18",
    mode: "HA",
    verticalAutoscaling: { minRam: 1, maxRam: 4 },
  },
  cost: "Adds one billed service; resource usage is charged by Zerops according to the reviewed settings.",
};
const CREATION_PLAN: ReleasePlan = {
  hash: "a".repeat(64),
  vault: { state: "known", gaps: [] },
  operations: [CREATE_DB, { kind: "deploy", service: "app", sha: SEVEN_E }],
};
/** The same plan read again once the database stands: it only deploys. */
const DEPLOY_PLAN: ReleasePlan = {
  hash: "b".repeat(64),
  vault: { state: "known", gaps: [] },
  operations: [{ kind: "deploy", service: "app", sha: SEVEN_E }],
};
/** A release that moves the app alone: the api stays as it is. */
const APP_ALONE = {
  services: ["app"],
} satisfies Partial<ReleaseProps>;
/** A value the release's code reads that production's vault lacks, as its step stands. */
const lackingValue = (write: ReleaseValueWrite) =>
  ({
    state: "known",
    steps: [
      { id: "shared\u0000AUTH_SECRET", key: "AUTH_SECRET", holder: null, readers: ["app"], write },
    ],
    onSave: noop,
  }) as const;
/** A release of three services, and HQ's plan of it: one deploy each. */
const THREE = {
  services: ["app", "api", "worker"],
  listed: ["app", "api", "worker"],
  production: {
    at: undefined,
    addresses: [{ service: "app", url: "https://beviro.app", host: "beviro.app" }],
    parts: [
      { hostname: "app", version: "v0.1.56" },
      { hostname: "api", version: "v0.1.56" },
      { hostname: "worker", version: "v0.1.56" },
    ],
  },
} satisfies Partial<ReleaseProps>;
const THREE_PLAN: ReleasePlan = {
  hash: "d".repeat(64),
  vault: { state: "known", gaps: [] },
  operations: THREE.services.map((service) => ({ kind: "deploy", service, sha: SEVEN_E })),
};

/**
 * A release whose production's setup gained a cache: HQ creates it, then deploys both parts. HQ
 * names the production "acme-production", and stops the release at the creation because the
 * deploy key it keeps for it reaches more than its project.
 */
const KEY_ENVIRONMENT = "acme-production";
const KEY_WIDENED = `${KEY_ENVIRONMENT}'s deploy token reaches more than its project; renew it in Zerops Mate`;
const KEY_PLAN: ReleasePlan = {
  hash: "c".repeat(64),
  vault: { state: "known", gaps: [] },
  operations: [
    {
      kind: "create",
      service: "cache",
      settings: { hostname: "cache", type: "valkey@7.2", mode: "NON_HA" },
      cost: "Adds one billed service; resource usage is charged by Zerops according to the reviewed settings.",
    },
    { kind: "deploy", service: "api", sha: SEVEN_E },
    { kind: "deploy", service: "shop", sha: SEVEN_E },
  ],
};
/** What stands the same in every state of that release. */
const KEY_RELEASE = {
  servicePlan: KEY_PLAN,
  services: ["api", "shop"],
  production: {
    at: undefined,
    addresses: [{ service: "shop", url: "https://shop.acme.example", host: "shop.acme.example" }],
    parts: [
      { hostname: "api", version: "v0.1.56" },
      { hostname: "shop", version: "v0.1.56" },
    ],
  },
  environmentName: KEY_ENVIRONMENT,
  listed: ["api", "shop"],
  onReviewNew: noop,
} satisfies Partial<ReleaseProps>;
const secondsAgo = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const STARTED = { at: secondsAgo(178), by: "you" } as const;

/** The person reading the release's sheet: the one who pressed it. */
const RELEASE_READER: ProcessReader = {
  person: { id: "you", name: "Ana" },
  now: NOW,
  clock: (iso) => iso.slice(11, 16),
};

/**
 * Plant shop's v0.4.2, the design's release: three changes (Lark's, Moss's, one merged on GitHub)
 * on web and api, production at plantshop.example, Dana reading it.
 */
const PLANT_READER: ProcessReader = { ...RELEASE_READER, person: { id: "you", name: "Dana" } };
const PLANT_ROWS = [
  {
    key: "w1",
    title: "Offer gift wrapping at checkout",
    change: { repository: "web", number: 12 },
    mateProjectId: "p-lark",
    mergedAt: minutesAgo(40),
    stage: "on-stage" as const,
    face: { tint: "violet" as const, shape: "squircle" as const },
    mate: "Lark",
    sub: "Lark · merged 40 minutes ago",
  },
  {
    key: "n2",
    title: "Move the newsletter sign-up to the footer",
    change: { repository: "web", number: 13 },
    mateProjectId: "p-moss",
    mergedAt: minutesAgo(90),
    stage: "on-stage" as const,
    face: { tint: "rose" as const, shape: "flower" as const },
    mate: "Moss",
    sub: "Moss · merged 1 hour ago",
  },
  {
    key: "g3",
    title: "Serve plant photos in smaller sizes",
    change: { repository: "web", number: 14 },
    mateProjectId: undefined,
    mergedAt: minutesAgo(120),
    stage: "on-stage" as const,
    sub: "Merged on GitHub by Rhea",
  },
];
const PLANT = {
  tag: "v0.4.2",
  fixer: "Lark",
  reader: PLANT_READER,
  stageSite: { url: "https://stage.plantshop.example" },
  rows: PLANT_ROWS,
  services: ["web", "api"],
  replaces: { kind: "release", tag: "v0.4.1" },
  production: {
    at: minutesAgo(60 * 24 * 3),
    addresses: [{ service: "web", url: "https://plantshop.example", host: "plantshop.example" }],
    parts: [
      { hostname: "web", version: "v0.4.1" },
      { hostname: "api", version: "v0.4.1" },
    ],
  },
  appId: "plant-shop",
} satisfies Partial<ReleaseProps>;

/** One production deploy of v0.1.57, as the sheet's steps read HQ's job of it. */
const deployOf = (
  service: string,
  state: ReleaseProgress["deploys"][number]["state"],
  over: Partial<ReleaseProgress["deploys"][number]> = {},
): ReleaseProgress["deploys"][number] => ({
  service,
  state,
  reason: undefined,
  at: secondsAgo(48),
  endedAt: null,
  ...over,
});
const creationOf = (
  state: NonNullable<ReleaseProgress["creation"]>["state"],
  over: Partial<NonNullable<ReleaseProgress["creation"]>> = {},
): NonNullable<ReleaseProgress["creation"]> => ({
  tag: "v0.1.57",
  state,
  reason: undefined,
  services: ["db"],
  at: secondsAgo(178),
  endedAt: null,
  ...over,
});
/** The steps' reads from the jobs the outcome is derived from. */
const progressOfJobs = (jobs: ReadonlyArray<HqJob>): ReleaseProgress => ({
  creation: undefined,
  deploys: jobs.map((job) => ({
    service: job.service ?? "",
    state: job.state,
    reason: job.reason ?? undefined,
    at: job.at,
    endedAt: job.endedAt,
  })),
});

/** v0.1.57 as HQ lists it, deploying app and api from one commit. */
const tagged57 = (over: Partial<FlowReleaseRow> = {}): FlowReleaseRow => ({
  tag: "v0.1.57",
  verdict: "approved",
  detail: undefined,
  line: "app 7e1c0d2 · api 7e1c0d2",
  entries: [
    { service: "app", commit: SEVEN_E },
    { service: "api", commit: SEVEN_E },
  ],
  taggedAt: minutesAgo(1.2),
  standing: undefined,
  word: "Approved",
  rollBack: false,
  failedEntries: [],
  ...over,
});

/** A production service's newest job of v0.1.57, as HQ's navigation streams it. */
const job57 = (service: string, state: HqJob["state"], over: Partial<HqJob> = {}): HqJob => ({
  id: `job-${service}`,
  kind: "deploy",
  service,
  sha: SEVEN_E,
  state,
  cause: "release",
  ref: "v0.1.57",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: minutesAgo(1.2),
  endedAt: null,
  supersededBy: null,
  ...over,
});

const productionReads = (
  jobs: ReadonlyArray<HqJob>,
  stalled: ReleaseFailureReads["stalled"] = undefined,
) => ({
  environmentInputs: [
    {
      tier: "production" as const,
      services: jobs.map((job) => ({
        hostname: job.service ?? "",
        deploy: { latest: job, live: null },
      })),
    },
  ],
  stalled,
});

/** The sheet's outcome as the app derives it (`releaseOutcomeOf`), from HQ's rows and jobs. */
const derived57 = (input: {
  readonly tagged: FlowReleaseRow;
  readonly jobs: ReadonlyArray<HqJob>;
  readonly stalled?: ReleaseFailureReads["stalled"];
}) => {
  const reads = productionReads(input.jobs, input.stalled);
  return releaseOutcomeOf({
    tagged: input.tagged,
    releasing: true,
    stalled: input.stalled !== undefined,
    reads,
    pressing: false,
    tag: "v0.1.57",
    clockMs: NOW,
  });
};

function Release({
  outcome = OFFERED,
  press = IDLE,
  titleId,
  onOpenChange,
  onClose = noop,
  over,
  initialVersion,
}: {
  readonly initialVersion?: string;
  readonly over?: Partial<ReleaseProps> | undefined;
  readonly outcome?: Parameters<typeof ReleaseReviewView>[0]["outcome"];
  readonly press?: ReviewPress;
  readonly titleId?: string | undefined;
  readonly onOpenChange?: Parameters<typeof ReleaseReviewView>[0]["onOpenChange"];
  readonly onClose?: () => void;
}) {
  const [version, setVersion] = useState(initialVersion ?? "0.1.57");
  const tag = releaseVersionField(version, ["v0.1.56"]).tag ?? "v0.1.57";
  return (
    <ReleaseReviewView
      onOpenChange={onOpenChange}
      titleId={titleId}
      fixer="Juno"
      reader={RELEASE_READER}
      gate={{ allowed: true }}
      permission={{ allowed: true }}
      hasStage
      production={{
        at: minutesAgo(60 * 24 * 4),
        addresses: [{ service: "app", url: "https://beviro.app", host: "beviro.app" }],
        parts: [
          { hostname: "app", version: "v0.1.56" },
          { hostname: "api", version: "v0.1.56" },
        ],
      }}
      replaces={{ kind: "release", tag: "v0.1.56" }}
      started={outcome.kind === "offered" ? undefined : STARTED}
      now={NOW}
      onClose={onClose}
      onFix={noop}
      onRelease={noop}
      outcome={outcome}
      press={press}
      rows={RELEASE_ROWS}
      services={["app", "api"]}
      tag={tag}
      version={{
        value: version,
        onChange: setVersion,
        nextPatch: "v0.1.57",
        tags: ["v0.1.56"],
        suggestions: [{ tag: "v1.0.0", source: "appdev/package.json" }],
      }}
      untold={[]}
      appId="beviro"
      {...over}
    />
  );
}

function task(over: Partial<CrewTask> = {}): CrewTask {
  return {
    id: "task-12" as CrewTask["id"],
    number: 12,
    title: "Camera rig for the product shots",
    owner: "juno" as CrewTask["owner"],
    state: "ready",
    source: "lead",
    createdBy: null,
    createdAt: minutesAgo(80),
    dependsOn: [],
    fresh: false,
    brief: "Set up a camera rig component the product page can reuse for its three shots.",
    doneWhen: "The product page renders all three shots from the rig.",
    note: null,
    attempts: 1,
    reason: null,
    question: null,
    waitingOn: [],
    diffStat: { insertions: 45, deletions: 3 },
    report: "Added CameraRig with three presets and moved the product page onto it.",
    check: { state: "passed", output: "" },
    review: null,
    landedCommit: null,
    landedAt: null,
    delivered: false,
    ...over,
  } as CrewTask;
}

const NO_MOMENTS: ReadonlyArray<{ readonly words: string; readonly at: string }> = [];

function Crew({
  over,
  conflicts = NONE_OPEN,
}: {
  readonly over?: Partial<CrewTask>;
  readonly conflicts?: ReadonlyArray<string>;
}) {
  return (
    <CrewTaskReviewView
      conflicts={conflicts}
      face={{ name: "Juno", tint: "sky", face: "idle" }}
      history={NO_MOMENTS}
      mateName="Fen"
      onAsk={noop}
      onClose={noop}
      onLand={noop}
      piece={{ at: 2, of: 4 }}
      press={{ kind: "idle" }}
      reader={{ person: { id: "u-dana", name: "Dana" }, now: NOW, clock: () => "14:04" }}
      task={task(over)}
    />
  );
}

/**
 * A change whose reads land `after` ms after it opens — its files, commits and comments; its
 * description's pictures never readable — so the first frame can be set against the settled one.
 */
function Settling({
  frame,
  after,
}: {
  readonly frame: ChangeReviewViewProps["frame"];
  readonly after: number;
}) {
  const [read, setRead] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setRead(true);
    }, after);
    return () => {
      clearTimeout(timer);
    };
  }, [after]);
  return (
    <Change
      conversation={read ? TALKING : comments({ kind: "reading" })}
      frame={frame}
      over={{
        description: harnessDescription({ after, unreadable: true }),
      }}
      readout={read ? detail({ commits: commits(19) }) : READING}
    />
  );
}

/** How long a settling review's reads take, as a slow HQ answers. */
const SETTLE_MS = 1_500;

/** Immediate deploy answers, before the same jobs arrive in HQ's stream. */
const DEPLOY_ANSWER: HqDeployAnswer = {
  jobs: [
    {
      environment: "xyz-production",
      kind: "deploy",
      service: "app",
      sha: "96e2309".padEnd(40, "0"),
      job: "1",
      state: "building",
      processId: "process-1",
      behind: null,
      reason: null,
    },
  ],
  note: null,
};
const QUEUED_ANSWER: HqDeployAnswer = {
  jobs: [
    ...DEPLOY_ANSWER.jobs,
    {
      ...DEPLOY_ANSWER.jobs[0]!,
      service: "api",
      job: "2",
      state: "queued",
      processId: null,
      behind: "1",
    },
    {
      ...DEPLOY_ANSWER.jobs[0]!,
      environment: "xyz-stage",
      job: "3",
      state: "skipped",
      processId: null,
      reason: "This tier has no deploy key.",
    },
  ],
  note: "The preview tier could not be read.",
};

/** A release's sheet in one of its states: what `Release` is handed. */
interface ReleaseSheet {
  readonly id: string;
  readonly label: string;
  readonly props: {
    readonly outcome?: ReleaseProps["outcome"];
    readonly press?: ReviewPress;
    readonly over?: Partial<ReleaseProps>;
    readonly initialVersion?: string;
    readonly onOpenChange?: ReleaseProps["onOpenChange"];
  };
}

/** HQ's steps of the release in production (`ReleaseRollout.steps`): build, deploy, check, live. */
const hqSteps = (
  states: readonly [
    ReleaseStep["state"],
    ReleaseStep["state"],
    ReleaseStep["state"],
    ReleaseStep["state"],
  ],
  at: string | null = null,
): ReadonlyArray<ReleaseStep> =>
  (["build", "deploy", "check", "live"] as const).map((name, index) => {
    const state = states[index] ?? "next";
    const dated = state === "failed" || (states[3] === "done" && index >= 2);
    return { name, state, at: dated ? at : null };
  });

const RUNNING_JOBS = [job57("app", "building"), job57("api", "queued")];
const FAILED_JOBS = [
  job57("app", "failed", {
    at: minutesAgo(3.4),
    endedAt: minutesAgo(2),
    reason: "Build failed: npm ERR! missing script: build",
  }),
];

/** HQ's deploy jobs of that release: one it left because the part already runs the commit, one it ended for the creation. */
const KEY_DEPLOYS = [
  deployOf("api", "live", { reason: "api already runs it", endedAt: secondsAgo(25) }),
  deployOf("shop", "refused", {
    reason: "The release creation prerequisite did not resolve successfully; review a new release.",
    endedAt: secondsAgo(25),
  }),
];

/**
 * The release's sheet in every state it reaches, reading to done: each is also the dialog's
 * (`?release=<id>`), in its real frame.
 */
export const RELEASE_SHEETS: ReadonlyArray<ReleaseSheet> = [
  { id: "release-reading-project", label: "Release · the project is not read yet", props: {} },
  { id: "p65-ready", label: "P65 · Plant shop's v0.4.2, ready: the offer", props: { over: PLANT } },
  {
    id: "p66-releasing",
    label: "P66 · Releasing v0.4.2: web deployed, api deploying",
    props: {
      outcome: { kind: "releasing" },
      press: { kind: "done" },
      over: {
        ...PLANT,
        started: { at: secondsAgo(152), by: "you" },
        progress: {
          creation: undefined,
          deploys: [
            deployOf("web", "live", { at: secondsAgo(152), endedAt: secondsAgo(48) }),
            deployOf("api", "building", { at: secondsAgo(48) }),
          ],
        },
      },
    },
  },
  {
    id: "p98-failed",
    label: "P98 · v0.4.2 failed at api: Release again, or ask Lark",
    props: {
      outcome: { kind: "failed", error: "Health check: no answer after 60 s" },
      press: { kind: "done" },
      over: {
        ...PLANT,
        started: { at: secondsAgo(240), by: "you" },
        progress: {
          creation: undefined,
          deploys: [
            deployOf("web", "live", { at: secondsAgo(240), endedAt: secondsAgo(136) }),
            deployOf("api", "failed", {
              at: secondsAgo(136),
              endedAt: secondsAgo(60),
              reason: "Health check: no answer after 60 s",
            }),
          ],
        },
        onReviewNew: noop,
      },
    },
  },
  {
    id: "release-reading",
    label: "Release · reading what goes out and what production needs",
    props: { over: { changesPending: true, expected: 2, servicePlanPending: true } },
  },
  { id: "release", label: "A release", props: {} },
  {
    id: "release-one",
    label: "Release · one change, one service",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, rows: [RELEASE_ROWS[1]!] },
    },
  },
  {
    id: "release-create",
    label: "Release · ready, with a service to create first",
    props: { over: { ...APP_ALONE, servicePlan: CREATION_PLAN } },
  },
  {
    id: "release-create-reading",
    label: "Release · the plan is still read, the changes are listed",
    props: { over: { servicePlanPending: true } },
  },
  {
    id: "release-reading-working",
    label: "Release · the plan read for 4 s: what HQ's review reads",
    props: { over: { servicePlanPending: true, servicePlanWait: "working" } },
  },
  {
    id: "release-reading-late",
    label: "Release · the plan read for 20 s: later than usual, with Try again",
    props: {
      over: { servicePlanPending: true, servicePlanWait: "late", onRetryServicePlan: noop },
    },
  },
  {
    id: "release-reading-unanswered",
    label: "Release · no plan after 45 s: the wait is over, with Try again",
    props: {
      over: {
        gate: { allowed: false, reason: NO_ANSWER_IN_TIME },
        servicePlanFailure: NO_ANSWER_IN_TIME,
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-plan-unreadable",
    label: "Release · the plan could not be read, with Review again",
    props: {
      over: {
        gate: { allowed: false, reason: "The production plan changed. Review it again." },
        servicePlanFailure: "The production plan changed. Review it again.",
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-blocked-gate",
    label: "Release · HQ holds it, in HQ's words, its name for production said as Production",
    props: {
      over: {
        environmentName: KEY_ENVIRONMENT,
        gate: {
          allowed: false,
          reason: `${KEY_ENVIRONMENT} is still taking its last release. Release once it is live.`,
        },
      },
    },
  },
  {
    id: "release-findings",
    label:
      "Release · HQ found what stops it: each finding a tinted callout, its identifiers folded",
    props: {
      over: {
        gate: { allowed: false, reason: "HQ found two things to fix before this release." },
        problems: [
          {
            code: "zerops-yaml-invalid",
            what: "zerops.yaml names a build base that does not exist: nodejs@19.",
            where: { appId: "app-tea", service: "api", file: "zerops.yaml" },
            rule: { source: "zerops-schema", instancePath: "/zerops/0/build/base" },
            next: { actor: "mate", action: "Ask Nova to pick nodejs@22 and push again." },
          },
          {
            code: "env-missing",
            what: "STRIPE_KEY is read by the api but production has no value for it.",
            where: { appId: "app-tea", environment: "production", service: "api" },
            rule: { source: "hq", code: "env-missing" },
            next: { actor: "person", action: "Add the value in production's vault." },
            evidence: { processId: "proc-8f2a" },
          },
        ],
      },
    },
  },
  {
    id: "release-blocked-permission",
    label: "Release · not this person's to press: they may ask those who may",
    props: { over: { ...NOT_RELEASER, ask: releaseAsk({ kind: "ask" }) } },
  },
  {
    id: "release-limited-zerops",
    label: "Release · held where the project limits who merges and releases: who releases, by name",
    props: { over: { ...LIMITED, ask: releaseAsk({ kind: "ask" }) } },
  },
  {
    id: "release-ask-asked",
    label: "Release · not this person's to press, and a colleague asked to release it",
    props: {
      over: {
        ...LIMITED,
        ask: releaseAsk(
          { kind: "asked", by: "u-sam", at: "2026-12-09T18:00:00.000Z" },
          { askedBy: "Sam R." },
        ),
      },
    },
  },
  {
    id: "release-ask-nobody",
    label: "Release · the project's limit names nobody who may release now: nobody to ask",
    props: { over: { ...LIMITED, ask: releaseAsk({ kind: "nobody" }) } },
  },
  {
    id: "release-ask-refused",
    label: "Release · HQ refused the ask: nobody can release this now",
    props: {
      over: {
        ...LIMITED,
        ask: releaseAsk({ kind: "ask" }, { refused: NOBODY_RELEASES }),
      },
    },
  },
  {
    id: "release-nothing",
    label: "Release · nothing merged to release",
    props: { over: { gate: { allowed: false, reason: RELEASE_NOTHING_MERGED }, rows: [] } },
  },
  {
    id: "release-value-lacking",
    label: "Release · the code reads a value production's vault lacks: added first",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "none" }) },
    },
  },
  {
    id: "release-value-saving",
    label: "Release · the lacking value being saved",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "saving" }) },
    },
  },
  {
    id: "release-value-failed",
    label: "Release · Zerops did not take the value, with Try again",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: DEPLOY_PLAN,
        values: lackingValue({
          kind: "failed",
          words: "You have no access to change this project's variables.",
        }),
      },
    },
  },
  {
    id: "release-value-saved",
    label: "Release · the value added: the release goes on as before",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "saved" }) },
    },
  },
  {
    id: "release-value-reading",
    label: "Release · what production's vault lacks is still read",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: { state: "reading", room: true } },
    },
  },
  {
    id: "release-unreviewed",
    label: "A release carrying a commit nobody reviewed, opening in the Git browser",
    props: { onOpenChange: noop, over: { rows: [...RELEASE_ROWS, UNREVIEWED_ROW] } },
  },
  {
    id: "release-many",
    label: "Release · more than six changes",
    props: {
      onOpenChange: noop,
      over: {
        rows: Array.from({ length: 9 }, (_, index) => ({
          ...RELEASE_ROWS[index % 2]!,
          key: `m${String(index)}`,
          change: { repository: "appdev", number: 60 + index },
        })),
      },
    },
  },
  {
    id: "release-first",
    label: "The first release",
    props: { over: { replaces: { kind: "first" } } },
  },
  {
    id: "release-version",
    label: "The person's version, with the code's declaration",
    props: { initialVersion: "1.0.0" },
  },
  {
    id: "release-version-invalid",
    label: "A version that already exists",
    props: { initialVersion: "0.1.56" },
  },
  {
    id: "release-pressed",
    label: "Release · pressed, HQ has not answered",
    props: {
      outcome: { kind: "releasing", progress: "Preparing v0.1.57" },
      press: { kind: "running" },
      over: { started: { at: secondsAgo(1), by: "you" } },
    },
  },
  {
    id: "release-create-running",
    label: "Release · HQ creating the service",
    props: {
      outcome: { kind: "releasing" },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        started: { at: secondsAgo(100), by: "you" },
        progress: { creation: creationOf("creating", { at: secondsAgo(100) }), deploys: [] },
      },
    },
  },
  {
    id: "release-running-steps",
    label: "Release · created, the app building",
    props: {
      outcome: { kind: "releasing" },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        progress: {
          creation: creationOf("created", { endedAt: secondsAgo(48) }),
          deploys: [deployOf("app", "building")],
        },
        logOf: () => ({
          projectId: "p-production",
          target: { jobId: "job-app", processId: "process-app", appVersionId: null },
        }),
      },
    },
  },
  {
    id: "release-create-failed",
    label: "Release · stopped, Zerops could not create the service",
    props: {
      outcome: { kind: "failed", detail: "Its production deploy failed", services: [] },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(65)),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        progress: {
          creation: creationOf("failed", {
            reason: "Internal Server Error",
            at: secondsAgo(250),
            endedAt: secondsAgo(65),
          }),
          deploys: [],
        },
      },
    },
  },
  {
    id: "release-create-refused",
    label: "Release · stopped, HQ refused the creation",
    props: {
      outcome: { kind: "failed", detail: "Its production deploy failed", services: [] },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(65)),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        progress: {
          creation: creationOf("failed", {
            refused: true,
            reason: "web's zerops.yaml at 914369c has no setup app-preview",
            at: secondsAgo(250),
            endedAt: secondsAgo(65),
          }),
          deploys: [],
        },
      },
    },
  },
  {
    id: "release-key-reading",
    label: "Release · reading, a step per service the release lists",
    props: {
      over: {
        ...KEY_RELEASE,
        servicePlan: undefined,
        changesPending: true,
        expected: 2,
        servicePlanPending: true,
      },
    },
  },
  {
    id: "release-key-early-jobs",
    label: "Release · the deploys' rows came before the creation's: it is still creating",
    props: {
      outcome: { kind: "releasing" },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        ...KEY_RELEASE,
        started: { at: secondsAgo(15), by: "you" },
        progress: { creation: undefined, deploys: KEY_DEPLOYS },
      },
    },
  },
  {
    id: "release-reopened-key",
    label: "See why · opened on the release that stopped on production's key, nothing pressed here",
    props: {
      outcome: { kind: "failed", detail: "Its production deploy failed", services: ["shop"] },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(41.7)),
        ...KEY_RELEASE,
        started: { at: minutesAgo(42), by: "Dana" },
        progress: {
          creation: creationOf("failed", {
            reason: KEY_WIDENED,
            services: ["cache"],
            at: minutesAgo(42),
            endedAt: minutesAgo(41.7),
          }),
          deploys: KEY_DEPLOYS,
        },
        keyRenewal: { run: { kind: "none" }, onRenew: noop },
      },
    },
  },
  {
    id: "release-reopened",
    label: "See why · opened on a release whose deploy failed, the next one a press away",
    props: {
      outcome: derived57({
        tagged: tagged57({
          standing: "deploy-failed",
          failedEntries: [{ service: "app", commit: SEVEN_E }],
        }),
        jobs: FAILED_JOBS,
      }),
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(2)),
        progress: progressOfJobs(FAILED_JOBS),
        onReviewNew: noop,
      },
    },
  },
  {
    id: "release-key-deploy",
    label: "Release · stopped at a deploy, the key HQ keeps no longer answers",
    props: {
      outcome: { kind: "failed", detail: "The deploy of app failed", services: ["app"] },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(40)),
        environmentName: KEY_ENVIRONMENT,
        keyRenewal: { run: { kind: "none" }, onRenew: noop },
        progress: {
          creation: undefined,
          deploys: [
            deployOf("app", "refused", {
              reason: `${KEY_ENVIRONMENT}'s deploy token no longer answers; renew it in Zerops Mate`,
              endedAt: secondsAgo(40),
            }),
            deployOf("api", "failed", {
              reason: "Build failed: the lockfile is out of date",
              at: secondsAgo(120),
              endedAt: secondsAgo(40),
            }),
          ],
        },
      },
    },
  },
  {
    id: "releasing",
    label: "Releasing · two services",
    props: {
      outcome: derived57({ tagged: tagged57(), jobs: RUNNING_JOBS }),
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        progress: progressOfJobs(RUNNING_JOBS),
        started: { at: minutesAgo(1.2), by: "Dana" },
      },
    },
  },
  {
    id: "release-late",
    label: "Releasing · taking longer than usual",
    props: {
      outcome: {
        kind: "releasing",
        progress: "Putting v0.1.57 live · 4m 10s · taking longer than usual",
        clock: "4m 10s · taking longer than usual",
      },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        started: { at: secondsAgo(250), by: "you" },
        progress: {
          creation: undefined,
          deploys: [
            deployOf("app", "live", { at: secondsAgo(250), endedAt: secondsAgo(140) }),
            deployOf("api", "building", { at: secondsAgo(250) }),
          ],
        },
      },
    },
  },
  {
    id: "released",
    label: "Released",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["done", "done", "done", "done"], secondsAgo(188)),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        started: { at: secondsAgo(422), by: "you" },
        progress: {
          creation: creationOf("created", { at: secondsAgo(422), endedAt: secondsAgo(292) }),
          deploys: [deployOf("app", "live", { at: secondsAgo(292), endedAt: secondsAgo(188) })],
        },
      },
    },
  },
  {
    id: "release-failed",
    label: "Release failed · no job says why",
    props: {
      outcome: {
        kind: "failed",
        detail: "The deploy of app failed",
        services: ["app"],
        at: minutesAgo(2),
      },
      press: { kind: "done" },
      over: { steps: hqSteps(["done", "failed", "next", "next"], minutesAgo(2)) },
    },
  },
  {
    id: "release-failed-words",
    label: "Release failed · the platform's words",
    props: {
      outcome: derived57({
        tagged: tagged57({
          standing: "deploy-failed",
          failedEntries: [{ service: "app", commit: SEVEN_E }],
        }),
        jobs: FAILED_JOBS,
      }),
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(2)),
        progress: progressOfJobs(FAILED_JOBS),
        onReviewNew: noop,
      },
    },
  },
  {
    id: "release-deploy-refused",
    label: "Release · HQ's deploy refused at its one try",
    props: {
      outcome: {
        kind: "failed",
        detail: "The deploy of app failed",
        services: ["app"],
        at: minutesAgo(1),
      },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(40)),
        fixer: undefined,
        onReviewNew: noop,
        progress: {
          creation: undefined,
          deploys: [
            deployOf("app", "refused", {
              reason: "Zerops did not answer: timeout.",
              endedAt: secondsAgo(40),
            }),
          ],
        },
      },
    },
  },
  {
    id: "release-stalled-reason",
    label: "Release stalled · HQ's reason",
    props: {
      outcome: derived57({
        tagged: tagged57(),
        jobs: [],
        stalled: {
          tag: "v0.1.57",
          at: minutesAgo(3),
          reasons: ["api: Zerops refused the deploy token"],
        },
      }),
      press: { kind: "done" },
      over: { steps: hqSteps(["done", "done", "done", "failed"], minutesAgo(3)) },
    },
  },
  {
    id: "release-stalled-unknown",
    label: "Release stalled · HQ couldn't tell",
    props: {
      outcome: derived57({
        tagged: tagged57(),
        jobs: [],
        stalled: { tag: "v0.1.57", at: minutesAgo(3), reasons: [] },
      }),
      press: { kind: "done" },
      over: { steps: hqSteps(["done", "done", "done", "failed"], minutesAgo(3)) },
    },
  },
  {
    id: "release-superseded",
    label: "Release · a newer one was tagged after it",
    props: {
      outcome: { kind: "superseded", by: "v0.1.58", live: "v0.1.58" },
      press: { kind: "done" },
    },
  },
];

export const REVIEW_STATES: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly node: ReactNode;
  /** Drawn as the change's page rather than on the dialog's stage. */
  readonly page?: true;
}> = [
  {
    id: "page",
    label: "The change's page",
    page: true,
    node: (
      <Change
        frame="page"
        over={{ description: harnessDescription({ after: 0 }) }}
        readout={detail({ commits: commits(19) })}
      />
    ),
  },
  {
    id: "page-pr",
    label: "The change's page, mirrored to GitHub",
    page: true,
    node: (
      <Change
        frame="page"
        over={{
          description: harnessDescription({ after: 0 }),
          repos: [
            {
              repo: "appdev",
              pullRequest: {
                number: 14,
                url: "https://github.com/acme/tea-shop/pull/14",
                state: "open",
                checks: "passing",
              },
            },
          ],
        }}
        readout={detail({ commits: commits(3) })}
      />
    ),
  },
  {
    id: "page-pr-merged",
    label: "The change's page, merged on GitHub",
    page: true,
    node: (
      <Change
        frame="page"
        over={{
          merged: true,
          mergedAt: minutesAgo(2),
          state: "closed",
          repos: [
            {
              repo: "appdev",
              pullRequest: {
                number: 14,
                url: "https://github.com/acme/tea-shop/pull/14",
                state: "merged",
                checks: "passing",
              },
            },
          ],
        }}
        readout={detail({ commits: commits(3) })}
      />
    ),
  },
  {
    id: "page-settle",
    label: "The change's page, its reads landing after 1.5 s",
    page: true,
    node: <Settling after={SETTLE_MS} frame="page" />,
  },
  {
    id: "page-reading",
    label: "The change's page, everything HQ answers still being read",
    page: true,
    node: (
      <Change
        conversation={comments({ kind: "reading" })}
        frame="page"
        readout={READING}
        described={false}
      />
    ),
  },
  {
    id: "page-wide",
    label: "The change's page, a diff with lines wider than its column open",
    page: true,
    node: <Change frame="page" open={["server/index.ts"]} readout={WIDE} />,
  },
  {
    id: "settle",
    label: "Its reads landing after 1.5 s",
    node: <Settling after={SETTLE_MS} frame="dialog" />,
  },
  { id: "ready", label: "A change, ready", node: <Change open={["src/server/index.ts"]} /> },
  {
    id: "description",
    label: "Its description, two pictures in it",
    node: <Change over={{ description: harnessDescription({ after: 0 }) }} />,
  },
  {
    id: "description-slow",
    label: "Its description, its pictures arriving slowly",
    node: <Change over={{ description: harnessDescription({ after: 2_500 }) }} />,
  },
  {
    id: "description-missing",
    label: "Its description, a picture that cannot be read",
    node: <Change over={{ description: harnessDescription({ after: 0, missing: true }) }} />,
  },
  {
    id: "description-unread",
    label: "Its description, none of its pictures readable",
    node: <Change over={{ description: harnessDescription({ after: 120, unreadable: true }) }} />,
  },
  {
    id: "no-words",
    label: "No description",
    node: <Change described={false} />,
  },
  {
    id: "reading",
    label: "Everything HQ answers, still being read",
    node: (
      <Change conversation={comments({ kind: "reading" })} readout={READING} described={false} />
    ),
  },
  {
    id: "unread",
    label: "Nothing HQ answers could be read",
    node: (
      <Change
        conversation={comments({ kind: "failed", reason: "HQ is not answering right now." })}
        readout={UNREAD}
      />
    ),
  },
  {
    // Kara's #2: HQ held no record of its files or commits at its head.
    id: "not-recorded",
    label: "Files and commits HQ has not recorded",
    node: (
      <Change
        readout={{
          kind: "read",
          value: changeReadoutOfRecord(CHANGE, {
            mergeBase: BASE,
            files: null,
            filesTruncated: false,
            conflictPaths: [],
            commits: null,
            commitsTruncated: false,
          }),
        }}
      />
    ),
  },
  {
    id: "many-commits",
    label: "Nineteen commits, the newest five shown",
    node: <Change frame="page" readout={detail({ commits: commits(19) })} />,
  },
  {
    id: "long",
    label: "A diff too long for here",
    node: (
      <Change open={["pnpm-lock.yaml", "src/server/index.ts", "src/web/app.tsx"]} readout={LONG} />
    ),
  },
  {
    id: "wide",
    label: "A diff with lines wider than the review",
    node: <Change open={["server/index.ts"]} readout={WIDE} />,
  },
  {
    id: "rollback-deploy-answer",
    label: "Roll back · queued deploy",
    node: (
      <Rollback
        press={{ kind: "done", deploys: QUEUED_ANSWER }}
        outcome={{ kind: "releasing" }}
        untold={["app"]}
      />
    ),
  },
  {
    id: "recipe",
    label: "Setup change",
    node: <Change over={RECIPE} readout={recipeRead(["1 — Remote (CDE)", "2 — Local"])} />,
  },
  {
    id: "comment-read-only",
    label: "Conversation, read only",
    node: <Change />,
  },
  ...RELEASE_SHEETS.map((sheet) => ({
    id: sheet.id,
    label: sheet.label,
    node:
      sheet.id === "release-reading-project" ? (
        <ReleaseReadingView kind="release" onClose={noop} titleId="release-reading-project" />
      ) : (
        <Release {...sheet.props} />
      ),
  })),
  { id: "rollback", label: "Roll back", node: <Rollback /> },
  {
    id: "rollback-comparing",
    label: "Roll back, HQ comparing",
    node: <Rollback comingBack={{ state: "reading" }} leaving={{ state: "reading" }} />,
  },
  {
    id: "rollback-uncompared",
    label: "Roll back, HQ could not compare",
    node: (
      <Rollback
        comingBack={{ state: "failed", reason: "HQ has no such commit." }}
        leaving={{ state: "failed", reason: "HQ has no such commit." }}
        untold={["web"]}
      />
    ),
  },
  { id: "crew-ready", label: "Crew task, ready to land", node: <Crew /> },
  {
    id: "crew-conflict",
    label: "Crew task, conflicts",
    node: <Crew conflicts={["src/components/CameraRig.tsx"]} />,
  },
];

/** One state as the change's own page: its bar and its column, a window's height. */
export function ReviewPageStage({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-review-harness-state={label}>
      <span className="px-2 text-caption font-medium text-muted-foreground">{label}</span>
      <div className="h-dvh overflow-hidden rounded-card border border-border">{children}</div>
    </section>
  );
}

/**
 * One state as the work's sheet stands: 640 wide over the page (a change's card sheet 472),
 * nothing behind it dimmed.
 */
export function ReviewStage({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-review-harness-state={label}>
      <span className="px-2 text-caption font-medium text-muted-foreground">{label}</span>
      <div className="flex justify-end rounded-card bg-background p-3">
        <div className={`w-160 ${WORK_SHEET_CARD}`}>{children}</div>
      </div>
    </section>
  );
}

/** How long the dialog's change takes to read its files, as a quick HQ answers. */
const TRY_READ_MS = 600;

/**
 * The real dialog, opened from a button, to try its motion, its focus and its keys — its files
 * arriving a moment after it opens, as they do from HQ.
 */
export function ReviewDialogTry({
  openAtStart = false,
  state,
}: {
  readonly openAtStart?: boolean;
  /** One of `REVIEW_STATES` to stand in the dialog's frame in place of the change read late. */
  readonly state?: string | undefined;
}) {
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(openAtStart);
  const sheet = useReviewSheet(open);
  const stood = REVIEW_STATES.find((entry) => entry.id === state)?.node;
  const [read, setRead] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setRead(true);
    }, TRY_READ_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [open]);
  return (
    <div className="flex gap-3 px-2">
      <Button
        data-review-harness-open="ready"
        onClick={(event) => {
          setFrom(event.currentTarget);
          setRead(false);
          setOpen(true);
        }}
        variant="secondary"
      >
        Open the review as a dialog
      </Button>
      <ZeropsReviewDialog
        from={from}
        labelledBy="review-try-title"
        onClosed={noop}
        onOpenChange={setOpen}
        open={open}
        sheet={sheet}
      >
        {stood !== undefined ? (
          stood
        ) : (
          <Change
            commentCount={TALK.length}
            conversation={comments(read ? { kind: "read", comments: TALK } : { kind: "reading" })}
            onClose={() => setOpen(false)}
            over={{
              description: harnessDescription({ after: TRY_READ_MS }),
            }}
            readout={read ? READ : READING}
            titleId="review-try-title"
          />
        )}
      </ZeropsReviewDialog>
    </div>
  );
}

/** The changes the harness's release carries, as each one's review reads it. */
const RELEASED: Readonly<Record<number, Partial<FlowPullRequest>>> = {
  54: {
    number: 54,
    title: "Performance tuning across the storefront and backend",
    merged: true,
    mergedAt: minutesAgo(60 * 26),
    updatedAt: minutesAgo(60 * 26),
  },
  55: {
    number: 55,
    title: "Clearer copy on the admin sign-in",
    merged: true,
    mergedAt: minutesAgo(90),
    updatedAt: minutesAgo(90),
  },
};

/**
 * One release from reading to its end, as a person lives it: the reads land, the press, HQ creating
 * what production lacks, the deploy, and live — or stopped at the creation (`fails`), or with
 * nothing to create (`plain`). Where the sheet ends and where its buttons stand across all of it
 * is measured here.
 */
function useReleaseJourney(kind: "creates" | "fails" | "plain"): ReleaseSheet["props"] & {
  readonly onRelease: () => void;
} {
  const [stage, setStage] = useState<"reading" | "ready" | "creating" | "deploying" | "ended">(
    "reading",
  );
  useEffect(() => {
    const next =
      stage === "reading"
        ? (["ready", 750] as const)
        : stage === "creating"
          ? ([kind === "fails" ? "ended" : "deploying", 2_000] as const)
          : stage === "deploying"
            ? (["ended", 2_000] as const)
            : undefined;
    if (next === undefined) return;
    const timer = setTimeout(() => setStage(next[0]), next[1]);
    return () => clearTimeout(timer);
  }, [kind, stage]);
  const sheet = (id: string) => RELEASE_SHEETS.find((entry) => entry.id === id)!.props;
  // With nothing to create the same sheets stand without their creation: its plan only deploys.
  const plain = (props: ReleaseSheet["props"]): ReleaseSheet["props"] =>
    kind !== "plain"
      ? props
      : {
          ...props,
          over: {
            ...props.over,
            servicePlan: DEPLOY_PLAN,
            ...(props.over?.progress === undefined
              ? {}
              : { progress: { ...props.over.progress, creation: undefined } }),
          },
        };
  const props =
    stage === "reading"
      ? { over: { ...APP_ALONE, ...sheet("release-reading").over } }
      : stage === "ready"
        ? plain(sheet("release-create"))
        : stage === "creating"
          ? plain(sheet("release-create-running"))
          : stage === "deploying"
            ? plain(sheet("release-running-steps"))
            : plain(sheet(kind === "fails" ? "release-create-failed" : "released"));
  return {
    ...props,
    onRelease: () => setStage(kind === "plain" ? "deploying" : "creating"),
  };
}

/** `&at=<seconds>`: the wait held at that moment, for a still look. */
const PLAY_AT = { "0": "started", "4": "working", "20": "late", "45": "expired" } as const;

/**
 * The wait for HQ's plan, lived through time (`?release=reading-play`): its words at once, after
 * 4 s and after 20 s, and the wait over at 45 s, on the review's own clock. `&services=1` is a
 * release of one service (three otherwise); `&lands=<seconds>` has the plan answer then,
 * `&creates` with a service to create first; `&fails=<seconds>` has HQ answer that it could not.
 * Try again starts the wait, and the answer's time, anew. `&at=0|4|20|45|landed` holds one moment.
 */
function useReadingPlay(on: boolean, search: URLSearchParams): ReleaseSheet["props"] {
  const one = search.get("services") === "1";
  const lands = search.get("lands");
  const fails = search.get("fails");
  const at = search.get("at");
  const [round, setRound] = useState(0);
  const [answer, setAnswer] = useState<{
    readonly of: number;
    readonly kind: "plan" | "failure";
  }>();
  const answered = answer?.of === round ? answer.kind : undefined;
  useEffect(() => {
    if (!on || at !== null) return;
    const timers = [
      ...(lands === null
        ? []
        : [setTimeout(() => setAnswer({ of: round, kind: "plan" }), Number(lands) * 1000)]),
      ...(fails === null
        ? []
        : [setTimeout(() => setAnswer({ of: round, kind: "failure" }), Number(fails) * 1000)]),
    ];
    return () => timers.forEach(clearTimeout);
  }, [at, fails, lands, on, round]);
  const wait = useReleasePlanWait(on && at === null && answered === undefined);
  const again = () => {
    setRound((before) => before + 1);
    wait.restart();
  };
  const stage =
    at === "landed" || answered === "plan"
      ? "landed"
      : at !== null && at in PLAY_AT
        ? PLAY_AT[at as keyof typeof PLAY_AT]
        : wait.stage;
  const base = one ? { ...APP_ALONE, listed: ["app"] } : THREE;
  if (stage === "landed") {
    const plan = one ? DEPLOY_PLAN : THREE_PLAN;
    return {
      over: {
        ...base,
        servicePlan: search.has("creates")
          ? { ...plan, operations: [CREATE_DB, ...plan.operations] }
          : plan,
      },
    };
  }
  const failure =
    answered === "failure" ? UNREAD.reason : stage === "expired" ? NO_ANSWER_IN_TIME : undefined;
  return failure === undefined && stage !== "expired"
    ? {
        over: {
          ...base,
          servicePlanPending: true,
          servicePlanWait: stage,
          onRetryServicePlan: again,
        },
      }
    : {
        over: {
          ...base,
          gate: { allowed: false, reason: failure ?? NO_ANSWER_IN_TIME },
          servicePlanFailure: failure ?? NO_ANSWER_IN_TIME,
          onRetryServicePlan: again,
        },
      };
}

/** The harness's release and the change a row steps into. */
function ReleaseTrySteps({
  onClose,
  search,
  state,
}: {
  readonly onClose: () => void;
  readonly search: URLSearchParams;
  /** A sheet's id (`RELEASE_SHEETS`), or a journey (`useReleaseJourney`): reading to its end. */
  readonly state: string;
}) {
  const steps = useReleaseSteps();
  const onChange = steps.step.view === "change";
  const shown = steps.shown;
  const journey = useReleaseJourney(
    state === "journey-fails" ? "fails" : state === "journey-plain" ? "plain" : "creates",
  );
  const onJourney = state.startsWith("journey");
  const play = useReadingPlay(state === "reading-play", search);
  const found = RELEASE_SHEETS.find((entry) => entry.id === state);
  const { onRelease, ...lived } = journey;
  const sheet: ReleaseSheet["props"] = onJourney
    ? lived
    : state === "reading-play"
      ? play
      : found === undefined
        ? {}
        : found.props;
  const titleId = onChange ? undefined : "release-try-title";
  return (
    <ZeropsReleaseSteps
      change={
        shown === undefined ? null : (
          <Change
            back={{ label: "Release", onPress: steps.back }}
            onClose={onClose}
            over={{ ...RELEASED[shown.number], description: harnessDescription({ after: 0 }) }}
            titleId={onChange ? "release-try-title" : undefined}
          />
        )
      }
      release={
        state === "release-reading-project" ? (
          <ReleaseReadingView kind="release" onClose={onClose} titleId="release-try-title" />
        ) : (
          <Release
            onClose={onClose}
            onOpenChange={steps.open}
            titleId={titleId}
            {...sheet}
            over={onJourney ? { ...sheet.over, onRelease } : sheet.over}
          />
        )
      }
      steps={steps}
    />
  );
}

/**
 * The release's dialog, opened from a button, in its real frame: to step into a change it carries
 * and back — the slide, the focus and Esc twice — and to stand in any state of it.
 * `?release=<id>` opens it in that state as the page loads (`RELEASE_SHEETS`; `open` is the plain
 * one), `?release=journey` runs one from reading to live, `journey-fails` to a failed creation,
 * `journey-plain` one that creates nothing, `reading-play` the wait for HQ's plan through time
 * (`useReadingPlay`).
 */
export function ReleaseDialogTry({
  openAtStart,
  search,
  state = "release",
}: {
  readonly openAtStart: boolean;
  readonly search: URLSearchParams;
  readonly state?: string | undefined;
}) {
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(openAtStart);
  const sheet = useReviewSheet(open);
  const close = () => {
    setOpen(false);
  };
  return (
    <div className="flex gap-3 px-2">
      <Button
        data-review-harness-open="release"
        onClick={(event) => {
          setFrom(event.currentTarget);
          setOpen(true);
        }}
        variant="secondary"
      >
        Open the release as a dialog
      </Button>
      <ZeropsReviewDialog
        from={from}
        labelledBy="release-try-title"
        onClosed={noop}
        onOpenChange={setOpen}
        open={open}
        sheet={sheet}
      >
        <ReleaseTrySteps onClose={close} search={search} state={state} />
      </ZeropsReviewDialog>
    </div>
  );
}

/** The steps of the guide the work sheet answers, each one sheet as it stands over the page. */
export type WorkSheetStep =
  | "p4-draft-ready"
  | "p4-draft-ready-no-drop"
  | "p4-draft-at-work"
  | "task-change-with-brief"
  | "p6-backlog-task"
  | "p9-backlog-task-sketch"
  | "p36-taken-on-the-board"
  | "p37-taken-with-crew"
  | "taken-with-draft"
  | "merged-with-pull-request"
  | "live-with-pull-request"
  | "ended-without-change"
  | "p41-piece-review"
  | "p56-crew-draft-ready"
  | "p57-crew-draft-wide"
  | "p77-two-drafts-ready"
  | "change-with-pull-request"
  | "merged-on-the-board"
  | "board-lanes"
  | "board-ready-picked"
  | "board-draftless-picked"
  | "taken-replied"
  | "board-replied-picked";

const SHEET_LARK = { tint: "violet", shape: "gem", state: "idle" } as const;
const SHEET_PEOPLE: Readonly<Record<string, string>> = { "u-dana": "Dana", "u-rhea": "Rhea" };
const SHEET_FACES: Readonly<Record<string, BoardFace>> = {
  "p-lark": { name: "Lark", tint: "violet", shape: "gem" },
  "p-sol": { name: "Sol", tint: "sky", shape: "squircle" },
};
/** Sol's merged change #20, which GitHub mirrors as PR #386, put on the Board by Rhea. */
const SHEET_MERGED = {
  title: "Show the newest reviews first",
  brief: "List a plant's reviews newest first, so a shopper sees what people say about it now.",
  mate: { projectId: "p-sol", name: "Sol" },
  createdAt: minutesAgo(3 * 24 * 60),
  startedAt: minutesAgo(2 * 24 * 60),
  endedAt: minutesAgo(26 * 60),
  link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
  change: { repo: "shop", number: 20 },
  pullRequest: { number: 386, url: "https://github.com/example-shop/shop/pull/386" },
  result:
    "Reviews are listed newest first on every plant's page, and the order holds as more load.",
} satisfies Partial<HqAppTask>;
const SHEET_BRIEF =
  "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4.\n\nDone when the cart offers it, the total shows the fee, and the packing slip marks wrapped plants.";

function sheetTask(
  patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "title" | "state">,
): HqAppTask {
  return {
    label: "the Board",
    url: null,
    mate: null,
    requestedBy: null,
    createdAt: minutesAgo(2 * 24 * 60),
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    source: { kind: "board", putBy: "u-rhea", title: patch.title },
    taker: null,
    ...hqFiled(patch.id, patch.title, patch.state, patch.change ?? null, patch.work),
    ...patch,
  };
}

/**
 * A Board of one task, as Dana reads it, with what the rules offer her on it; a merged one where
 * its release stands, where that is said (`released`).
 */
function sheetBoard(
  tasks: HqAppTask | ReadonlyArray<HqAppTask>,
  released?: ReleaseStanding,
): BoardView {
  const listed: ReadonlyArray<HqAppTask> = "id" in tasks ? [tasks] : tasks;
  const [task] = listed;
  const queued = (id: string) => listed.find((each) => each.id === id)?.state === "queued";
  // Mark done is its taker's while it is taken: Dana's.
  const done = (id: string) => {
    const each = listed.find((one) => one.id === id);
    return (
      each?.state === "taken" && each.taker?.kind === "person" && each.taker.userId === "u-dana"
    );
  };
  return {
    read: {
      state: "known",
      board: boardOf(listed, NOW, {
        appId: "plant-shop",
        ...(released === undefined ? {} : { released: () => released }),
        viewerId: "u-dana",
        // Lark rests: no task of Dana's is at work.
        working: () => false,
        mayMarkDone: done,
        personName: (userId) => SHEET_PEOPLE[userId],
        mateName: (projectId) => SHEET_FACES[projectId]?.name,
        mateOpens: () => true,
      }),
    },
    spend: null,
    onReadAgain: noop,
    onOpen: noop,
    faceOf: (projectId) => SHEET_FACES[projectId],
    selected: task?.id,
    verbs: {
      // Take and Edit while it waits for someone; Stop until it ends.
      offerOf: (id) => ({
        takeInto: queued(id) ? ["p-lark"] : [],
        release: false,
        done: done(id),
        stop: listed.find((each) => each.id === id)?.endedAt === null,
        dropNeed: false,
        words: queued(id) ? "edit" : "none",
      }),
      takeMenuOf: (id) =>
        takeMenu({
          takeInto: queued(id) ? ["p-lark"] : [],
          mateName: () => "Lark",
          crewsOf: () => undefined,
        }),
      pressOf: () => ({ kind: "idle" }),
      onAsk: noop,
      onKeep: noop,
      onStop: noop,
      onTake: noop,
      onGive: noop,
      onRelease: noop,
      onDone: noop,
      onApprove: noop,
      onDismiss: noop,
      onRetry: noop,
      onDropNeed: noop,
      wordsOf: () => ({ kind: "reading" }),
      onWords: noop,
      onWordsClose: noop,
      onSaveWords: noop,
    },
  };
}

function SheetTask({
  task,
  released,
}: {
  readonly task: HqAppTask;
  readonly released?: ReleaseStanding | undefined;
}) {
  const board = sheetBoard(task, released);
  const rows = boardRows(board);
  const row = rows.get(task.id);
  return row === undefined ? null : (
    <HarnessSheetCard label={row.title}>
      <LiveTaskSheet board={board} onClose={noop} row={row} rows={rows} />
    </HarnessSheetCard>
  );
}

const SHEET_CREW: ProcessCrew = {
  name: "Feature crew",
  lead: { id: "nell", name: "Nell", tint: "olive" },
  builders: [
    { id: "theo", name: "Theo", tint: "sky" },
    { id: "pax", name: "Pax", tint: "coral" },
    { id: "edda", name: "Edda", tint: "amber" },
  ],
};

/** A sheet step's own work: its title, words, number, Mate, files with their diffs and check. */
interface SheetWork {
  readonly title: string;
  readonly body: string;
  readonly number: number;
  readonly mateName: string;
  readonly files: HarnessFiles;
  readonly build: HqChange["previewBuild"];
  /** How many versions it has had accepted; none, no Versions fold. */
  readonly versions?: number | undefined;
  /** Opened from its card's Description press (P4). */
  readonly openFold?: "what-changed" | undefined;
  /** The task it is for, as HQ names it on the change. */
  readonly task?: HqChange["task"];
}

/** A change's Accept build of its previews, passed: built, then deployed (P4). */
function sheetBuild(number: number, parts: ReadonlyArray<string>): HqChange["previewBuild"] {
  return {
    id: `accept-${String(number)}`,
    number,
    repos: [{ repo: KIT_LINK.repo, head: HEAD }],
    origin: "accept",
    state: "passed",
    steps: parts.flatMap((part) => [
      { part, phase: "build" as const, state: "passed" as const },
      { part, phase: "deploy" as const, state: "passed" as const },
    ]),
    at: minutesAgo(3),
  };
}

const FOOTER_DIFF = [
  "diff --git a/web/src/layout/Footer.tsx b/web/src/layout/Footer.tsx",
  "--- a/web/src/layout/Footer.tsx",
  "+++ b/web/src/layout/Footer.tsx",
  "@@ -8,14 +8,22 @@ export function Footer() {",
  "   return (",
  '     <footer className="site-footer">',
  '-      <a href="/press">Press</a>',
  '-      <a href="/careers">Careers</a>',
  '+      <FooterGroup title="Shop" links={SHOP_LINKS} />',
  '+      <FooterGroup title="Help" links={HELP_LINKS} />',
  '+      <FooterGroup title="About" links={ABOUT_LINKS} />',
  "     </footer>",
  "diff --git a/web/src/layout/footer.css b/web/src/layout/footer.css",
  "--- a/web/src/layout/footer.css",
  "+++ b/web/src/layout/footer.css",
  "@@ -1,4 +1,4 @@",
  "-.site-footer a { margin: 0 8px; }",
  "+.site-footer { display: grid; grid-template-columns: repeat(3, 1fr); }",
].join("\n");

/** Lark's Draft #11 for a chat request: the footer tidied (P4). */
const FOOTER_WORK: SheetWork = {
  title: "Tidy the footer links",
  body: "The footer has three groups now; four dead links are gone. Dead links: Press, Careers, the old blog and the 2023 sale.",
  number: 11,
  mateName: "Lark",
  files: hqFiles(FOOTER_DIFF, [
    ["web/src/layout/Footer.tsx", 38, 52],
    ["web/src/layout/footer.css", 12, 9],
  ]),
  build: sheetBuild(11, ["web"]),
  openFold: "what-changed",
};

/** The same Draft, done for a task Dana put on the Board: the change names it and its brief. */
const FOOTER_TASK_WORK: SheetWork = {
  ...FOOTER_WORK,
  openFold: undefined,
  task: {
    id: "task-footer",
    title: FOOTER_WORK.title,
    source: { kind: "board", putBy: "u-dana", title: FOOTER_WORK.title },
    brief:
      "Group the footer's links under **Shop**, **Help** and **About**, and drop the ones that lead nowhere.\n\nKeep the newsletter sign-up where it is.",
  },
};

const WRAP_DIFF = [
  "diff --git a/web/src/cart/GiftWrap.tsx b/web/src/cart/GiftWrap.tsx",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/web/src/cart/GiftWrap.tsx",
  "@@ -0,0 +1,2 @@",
  "+export function GiftWrap({ checked, onChange }: Props) {",
  "+}",
  "diff --git a/web/src/cart/Cart.tsx b/web/src/cart/Cart.tsx",
  "--- a/web/src/cart/Cart.tsx",
  "+++ b/web/src/cart/Cart.tsx",
  "@@ -52,6 +52,10 @@ export function CartTotals({ order }: Props) {",
  '     <Row label="Items" amount={itemsTotal(order)} />',
  '     <Row label="Delivery" amount={order.delivery} />',
  "+    {order.lines.some((line) => line.giftWrap) ? (",
  '+      <Row label="Gift wrapping" amount={GIFT_WRAP_FEE} />',
  "+    ) : null}",
  '-    <Row label="Total" amount={add(itemsTotal(order), order.delivery)} strong />',
  '+    <Row label="Total" amount={orderTotal(order)} strong />',
  "diff --git a/api/src/orders/total.ts b/api/src/orders/total.ts",
  "--- a/api/src/orders/total.ts",
  "+++ b/api/src/orders/total.ts",
  "@@ -18,7 +18,17 @@ export function orderTotal(order: Order): Money {",
  "   const items = sum(order.lines.map(lineTotal));",
  "-  return add(items, order.delivery);",
  "+  const wrap = giftWrapFee(order);",
  "+  return add(items, order.delivery, wrap);",
  " }",
  " ",
  "+/** Gift wrapping is one flat fee per order, however many plants are wrapped. */",
  '+export const GIFT_WRAP_FEE = money(4, "USD");',
  "+",
  "+function giftWrapFee(order: Order): Money {",
  "+  const wrapped = order.lines.some((line) => line.giftWrap);",
  "+  return wrapped ? GIFT_WRAP_FEE : ZERO;",
  "+}",
  " ",
  " export function lineTotal(line: OrderLine): Money {",
].join("\n");

/** Feature crew's Draft #12, its six files (P56, P57). */
const WRAP_WORK: SheetWork = {
  title: "Offer gift wrapping at checkout",
  body: "Checkout offers gift wrapping for $4 an order.",
  number: 12,
  mateName: "Lark",
  files: hqFiles(WRAP_DIFF, [
    ["web/src/cart/GiftWrap.tsx", 42, 0],
    ["web/src/cart/Cart.tsx", 4, 1],
    ["api/src/orders/total.ts", 11, 1],
    ["api/src/orders/packingSlip.ts", 6, 0],
    ["api/test/checkout.wrap.test.ts", 58, 0],
    ["web/src/cart/cart.css", 14, 0],
  ]),
  build: sheetBuild(12, ["web", "api"]),
  versions: 1,
};

/**
 * A task opened beside a conversation, in the side panel's width: the sheet it opens as, its
 * change's (`ChangeKitState` at `state`, drawing `work`), the same as the chat opens it.
 */
function BesideTask({
  task,
  state,
  sheet,
  released,
}: {
  readonly task: HqAppTask;
  readonly state: ChangeKitStateEntry;
  readonly sheet: Pick<ChangeReviewViewProps, "face" | "builtMs"> & {
    readonly work: SheetWork;
    readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
  };
  readonly released?: ReleaseStanding | undefined;
}) {
  return (
    <div className="ms-auto flex h-dvh w-110 min-w-0 flex-col overflow-hidden border-s border-rule bg-background">
      <TaskSheetBesideView
        board={sheetBoard(task, released)}
        changeSheet={() => <ChangeKitState sheet={{ ...sheet, held: {} }} state={state} />}
        taskId={task.id}
      />
    </div>
  );
}

/** Dana's Board of the plant shop: a task in every lane the Board draws, each lane's rows. */
/** Dana took it into her Lark, which answered it without a change: her Mark done waits. */
const REPLIED_TASK = sheetTask({
  id: "83",
  title: "Which plants are safe for cats?",
  state: "taken",
  brief: "List the plants in the shop that are safe for cats, so we can tag them.",
  mate: { projectId: "p-lark", name: "Lark" },
  startedAt: minutesAgo(40),
  takenAt: minutesAgo(41),
  taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
  link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
  source: { kind: "board", putBy: "u-dana", title: "Which plants are safe for cats?" },
});

const LANES_TASKS: ReadonlyArray<HqAppTask> = [
  sheetTask({ id: "70", title: "Show opening hours", state: "queued", position: 1 }),
  sheetTask({
    id: "77",
    title: "Add a gift message field to the cart",
    state: "queued",
    position: 2,
  }),
  sheetTask({
    id: "78",
    title: "Translate the checkout, its emails and the packing slip into German and Czech",
    state: "queued",
    position: 3,
  }),
  sheetTask({
    id: "73",
    title: FOOTER_WORK.title,
    state: "review",
    brief: "Tidy the footer: group its links and drop the ones that lead nowhere.",
    mate: { projectId: "p-lark", name: "Lark" },
    startedAt: minutesAgo(26),
    takenAt: minutesAgo(26),
    workedMs: 14 * 60_000,
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
    change: { repo: "shop", number: FOOTER_WORK.number },
  }),
  sheetTask({
    id: "72",
    title: "Print the order number on the receipt",
    state: "working",
    brief: "Print the order number under the shop's name on every receipt.",
    mate: { projectId: "p-lark", name: "Lark" },
    startedAt: minutesAgo(3),
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
  }),
  sheetTask({ id: "74", state: "merged", ...SHEET_MERGED }),
  sheetTask({
    id: "79",
    state: "merged",
    ...SHEET_MERGED,
    title: "Group plants by the light they need",
    endedAt: minutesAgo(30 * 60),
    change: { repo: "shop", number: 18 },
    pullRequest: null,
  }),
  sheetTask({
    id: "80",
    state: "merged",
    ...SHEET_MERGED,
    title: "Keep the cart when a shopper signs in",
    endedAt: minutesAgo(50 * 60),
    change: { repo: "shop", number: 17 },
    pullRequest: null,
  }),
  sheetTask({
    id: "81",
    title: "Show the delivery date before checkout",
    state: "stopped",
    endedAt: minutesAgo(5 * 60),
    detail: "Dropped: the carrier gives no dates yet.",
  }),
  sheetTask({
    id: "82",
    title: "Offer a plant care newsletter",
    state: "closed",
    endedAt: minutesAgo(8 * 60),
  }),
];

/**
 * The Board's page with a task in each lane: each row the pill's list's row, a press across it
 * opening its sheet over the page; the sheet a task with a Draft opens as is its change's, the
 * same as the chat opens it (`picked`: the task picked as the page opens).
 */
function BoardLanesState({
  picked = null,
  tasks = LANES_TASKS,
}: {
  readonly picked?: string | null;
  readonly tasks?: ReadonlyArray<HqAppTask>;
}) {
  const [selected, setSelected] = useState<string | null>(picked);
  const board: BoardView = { ...sheetBoard(tasks), selected, onPick: setSelected };
  const wide = useWorkSheetWide(selected);
  return (
    <BoardPageView
      board={board}
      changeSheet={(change, close) => (
        <ChangeKitState
          sheet={{
            face: change.number === FOOTER_WORK.number ? SHEET_LARK : SHEET_SOL,
            builtMs: change.builtMs,
            work: change.number === FOOTER_WORK.number ? FOOTER_WORK : REVIEWS_WORK,
            held: { onClose: close },
          }}
          state={change.number === FOOTER_WORK.number ? SHEET_READY : SHEET_ON_STAGE}
        />
      )}
      list={<ProjectAutomationView board={board} />}
      newTask={null}
      onClose={() => setSelected(null)}
      wide={wide}
    />
  );
}

/**
 * The Board's page with a merged task picked from its Merged lane: the sheet it opens as, its
 * change's (`TaskWorkSheet`), the same as beside a conversation.
 */
function BoardMergedTask() {
  // Dana put it on the Board and took it into her Lark, whose change #20 merged.
  const task = sheetTask({
    id: "76",
    state: "merged",
    ...SHEET_MERGED,
    mate: null,
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    takenAt: SHEET_MERGED.startedAt,
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
    source: { kind: "board", putBy: "u-dana", title: SHEET_MERGED.title },
  });
  const [selected, setSelected] = useState<string | null>(task.id);
  const board: BoardView = { ...sheetBoard(task), selected, onPick: setSelected };
  const wide = useWorkSheetWide(selected);
  return (
    <BoardPageView
      board={board}
      changeSheet={(_change, close) => (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            builtMs: SHEET_BUILT_MS,
            work: { ...REVIEWS_WORK, mateName: "Lark" },
            pullRequest: SHEET_MERGED.pullRequest,
            held: { onClose: close },
          }}
          state={SHEET_ON_STAGE}
        />
      )}
      list={<ProjectAutomationView board={board} />}
      newTask={null}
      onClose={() => setSelected(null)}
      wide={wide}
    />
  );
}

/** How long the Draft's run worked, as the conversation that opens its sheet counts it. */
const SHEET_BUILT_MS = (6 * 60 + 20) * 1000;
/** How long the crew took over the Draft, from its plan to its last piece (P56, P57). */
const SHEET_CREW_BUILT_MS = 38 * 60 * 1000;
const SHEET_READY = CHANGE_KIT_STATES.find((entry) => entry.id === "B-ready")!;
/** The same Draft where HQ offers the reader no Drop. */
const SHEET_READY_NO_DROP = {
  ...SHEET_READY,
  answer: { ...SHEET_READY.answer, may: SHEET_READY.answer.may.filter((may) => may !== "drop") },
};
const SHEET_ON_STAGE = CHANGE_KIT_STATES.find((entry) => entry.id === "B-merged-on-stage")!;
const SHEET_LIVE = CHANGE_KIT_STATES.find((entry) => entry.id === "B-merged-live")!;
const SHEET_SOL = { tint: "sky", shape: "squircle", state: "idle" } as const;

const REVIEWS_DIFF = [
  "diff --git a/web/src/plant/Reviews.tsx b/web/src/plant/Reviews.tsx",
  "--- a/web/src/plant/Reviews.tsx",
  "+++ b/web/src/plant/Reviews.tsx",
  "@@ -12,7 +12,7 @@ export function Reviews({ plant }: Props) {",
  "-  const reviews = plant.reviews;",
  "+  const reviews = plant.reviews.toSorted(newestFirst);",
  "   return <ReviewList reviews={reviews} />;",
].join("\n");

/** Sol's change #20: a plant's reviews, newest first. */
const REVIEWS_WORK: SheetWork = {
  title: SHEET_MERGED.title,
  body: SHEET_MERGED.result,
  number: 20,
  mateName: "Sol",
  files: hqFiles(REVIEWS_DIFF, [["web/src/plant/Reviews.tsx", 1, 1]]),
  build: sheetBuild(20, ["web"]),
  versions: 1,
};

/**
 * One step's sheet at its own place over the page: a change's Draft (beside, wide, walked with
 * another), a Backlog task with its Take, a task a crew builds, a piece waiting on the reader.
 */
export function WorkSheetState({ step }: { readonly step: WorkSheetStep }) {
  switch (step) {
    case "p4-draft-ready":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY}
        />
      );
    case "task-change-with-brief":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_TASK_WORK }}
          state={SHEET_READY}
        />
      );
    case "p4-draft-ready-no-drop":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY_NO_DROP}
        />
      );
    case "p4-draft-at-work":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={{ ...SHEET_READY, atWork: true }}
        />
      );
    case "p56-crew-draft-ready":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            crew: SHEET_CREW,
            builtMs: SHEET_CREW_BUILT_MS,
            work: WRAP_WORK,
          }}
          state={SHEET_READY}
        />
      );
    case "p57-crew-draft-wide":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            crew: SHEET_CREW,
            builtMs: SHEET_CREW_BUILT_MS,
            wide: true,
            work: WRAP_WORK,
          }}
          state={SHEET_READY}
        />
      );
    case "merged-on-the-board":
      return <BoardMergedTask />;
    case "board-lanes":
      return <BoardLanesState />;
    case "board-ready-picked":
      return <BoardLanesState picked="73" />;
    case "board-draftless-picked":
      return <BoardLanesState picked="72" />;
    case "board-replied-picked":
      return <BoardLanesState picked={REPLIED_TASK.id} tasks={[...LANES_TASKS, REPLIED_TASK]} />;
    case "taken-replied":
      return <SheetTask task={REPLIED_TASK} />;
    case "change-with-pull-request":
      // Sol's change #20, merged in Mate and on Stage, which GitHub mirrors as PR #386.
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_ON_STAGE}
        />
      );
    case "p77-two-drafts-ready":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            builtMs: SHEET_BUILT_MS,
            queue: { words: "1/2", onNext: noop },
          }}
          state={SHEET_READY}
        />
      );
    case "p6-backlog-task":
      return (
        <SheetTask
          task={sheetTask({
            id: "70",
            title: "Show opening hours",
            state: "queued",
            brief:
              "Show the shop's opening hours on the home page and in the footer.\n\nDone when both show today's hours and the whole week's.",
          })}
        />
      );
    case "p9-backlog-task-sketch":
      return (
        <SheetTask
          task={sheetTask({
            id: "71",
            title: "Offer gift wrapping at checkout",
            state: "queued",
            // Its sketch is an HQ picture (`TaskBrief`'s), which this page has no HQ to read.
            brief: SHEET_BRIEF,
          })}
        />
      );
    case "p36-taken-on-the-board":
      // The Board's own sheet knows no steps of the work: Now leads to where its Mate works.
      return (
        <SheetTask
          task={sheetTask({
            id: "72",
            title: "Print the order number on the receipt",
            state: "working",
            brief: "Print the order number under the shop's name on every receipt.",
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(3),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
          })}
        />
      );
    case "p37-taken-with-crew":
      return (
        <SheetTask
          task={sheetTask({
            id: "71",
            title: "Offer gift wrapping at checkout",
            state: "working",
            brief: SHEET_BRIEF,
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(40),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            // Its crew waits on Dana's answer, as its Mate told HQ.
            progress: { state: "waiting", done: 0, total: 4, at: minutesAgo(9) },
          })}
        />
      );
    case "taken-with-draft":
      // Dana took the task into her Lark, whose Draft #11 waits for her Accept.
      return (
        <BesideTask
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY}
          task={sheetTask({
            id: "73",
            title: FOOTER_WORK.title,
            state: "review",
            brief: "Tidy the footer: group its links and drop the ones that lead nowhere.",
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(12),
            takenAt: minutesAgo(12),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
            change: { repo: "shop", number: FOOTER_WORK.number },
          })}
        />
      );
    case "merged-with-pull-request":
      return (
        <BesideTask
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_ON_STAGE}
          task={sheetTask({ id: "74", state: "merged", ...SHEET_MERGED })}
        />
      );
    case "live-with-pull-request":
      return (
        <BesideTask
          released="live"
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_LIVE}
          task={sheetTask({ id: "74", state: "merged", ...SHEET_MERGED })}
        />
      );
    case "ended-without-change":
      // Sol found nothing to change: its answer is what it did.
      return (
        <SheetTask
          task={sheetTask({
            id: "75",
            title: "Check that the sitemap lists every plant",
            state: "done",
            brief: "Make sure the sitemap lists every plant page, the new ones included.",
            mate: { projectId: "p-sol", name: "Sol" },
            startedAt: minutesAgo(5 * 60),
            endedAt: minutesAgo(4 * 60),
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
            result:
              "The sitemap already lists all 214 plant pages; it is rebuilt on every deploy, so new plants appear without a change.",
          })}
        />
      );
    case "p41-piece-review":
      return (
        <HarnessSheetCard label="Wrapped mark on the packing slip">
          <CrewTaskReviewView
            conflicts={NONE_OPEN}
            face={{ name: "Edda", tint: "amber", face: "idle" }}
            lead={{ name: "Nell", tint: "olive", face: "idle" }}
            mateName="Lark"
            onAsk={noop}
            onClose={noop}
            onLand={noop}
            piece={{ at: 2, of: 4 }}
            press={{ kind: "idle" }}
            builtMs={11 * 60_000}
            history={[
              { words: "Planned by Nell", at: "2026-12-06T14:03:00" },
              { words: "Accepted into the plan", at: "2026-12-06T14:04:00" },
              { words: "Built by Edda", at: "2026-12-06T14:16:00" },
            ]}
            reader={{
              person: { id: "u-dana", name: "Dana" },
              now: NOW,
              // The clock time each moment of the piece's history reads at.
              clock: (iso) => iso.slice(11, 16),
            }}
            task={task({
              title: "Wrapped mark on the packing slip",
              owner: "edda" as CrewTask["owner"],
              state: "review",
              brief:
                "Mark each wrapped plant on the packing slip, so the packer wraps the right ones.",
              doneWhen: "The packing slip prints “Gift wrap” beside every wrapped plant.",
              report: "The packing slip marks wrapped plants now.",
              diffStat: { insertions: 27, deletions: 0 },
            })}
          />
        </HarnessSheetCard>
      );
  }
}

/** A sheet on its own over the stage, beside or wide as its reader asks. */
function HarnessSheetCard({
  label,
  opensWide = false,
  children,
}: {
  readonly label: string;
  readonly opensWide?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const wide = useWorkSheetWide(label, opensWide);
  return (
    <WorkSheetCard label={label} wide={wide}>
      {children}
    </WorkSheetCard>
  );
}
