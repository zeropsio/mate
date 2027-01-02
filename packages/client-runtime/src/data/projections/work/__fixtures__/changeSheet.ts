/**
 * A change's sheet in every state it reaches, as HQ would answer it and the work door would join
 * it (`ChangeSheetSources`): the design flow `review` and the sheet's cases draw these.
 *
 * @module data/projections/work/__fixtures__/changeSheet
 */
import { now, withHandOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeReviewActions } from "../../../../zerops/changeAct.ts";
import { changeReviewLook } from "../../../../zerops/draftLook.ts";
import { HqEnvironmentId } from "@t3tools/contracts";
import type {
  ChangeCommit,
  ChangeMetadataResponse,
  HqChange,
  HqChangeComment,
  RecordedChangeFile,
} from "@t3tools/shared/hqChanges";
import type { HqWorkState } from "@t3tools/shared/hqWork";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

import { acceptingPreviewBuild } from "../../../../zerops/__fixtures__/acceptingPreviewBuild.ts";
import { minutesAgo } from "../../../../zerops/__fixtures__/kitClock.ts";
import type { HqJob } from "../../../../zerops/hq/index.ts";
import type { ChangeCardLinks, ChangePart } from "../../../../zerops/changeSites.ts";
import { reviewPreviewOf } from "../../../../zerops/partLook.ts";
import {
  baseStandingLiterals,
  cutoverPreviewBuild,
  failedDraftTold,
  failedDraftWaiting,
  newerDraftReader,
  readyDraftReader,
  standingLiterals,
} from "../../../../zerops/standingLiterals.ts";
import type { ProcessCrew, ProcessMate } from "../../../../zerops/work/processSteps.ts";
import { changeSheetOf, type ChangeSheetSources } from "../changeSheet.ts";

export { HQ_SAYS } from "../../../../zerops/standingLiterals.ts";

/** Parts in a copy, as a card reads them: those it changed, then those it brings along. */
const linksAt = (
  place: "draft" | "preview",
  changed: ReadonlyArray<ChangePart>,
  unchanged: ReadonlyArray<ChangePart>,
  version?: number,
): ChangeCardLinks => ({
  kind: "copy",
  place,
  parts: [
    ...changed.map((part) => ({ ...part, changed: true })),
    ...unchanged.map((part) => ({ ...part, changed: false })),
  ],
  ...(version === undefined ? {} : { version }),
});

export const KIT_HEAD = "b21d904cb21d904cb21d904cb21d904cb21d904c";
export const KIT_MERGED_SHA = "d".repeat(40);
/** `main` as the change was cut from it. */
export const KIT_BASE = "ba5e000ba5e000ba5e000ba5e000ba5e000ba5e";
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

export function kitCommits(count: number): ReadonlyArray<ChangeCommit> {
  return COMMIT_SUBJECTS.slice(0, count).map((subject, index) => ({
    sha: `${(0xb21d904 + index * 7919).toString(16)}${"c".repeat(33)}`,
    subject,
    authorName: "Nova",
    at: minutesAgo(4 + index * 95),
  }));
}
export function kitDrop(change: HqChange) {
  const drop = changeReviewActions(change, changeReviewLook(change, undefined)).find(
    (item) => item.press === "drop",
  );
  return drop && "write" in drop ? drop : undefined;
}

export const KIT_CHANGE: HqChange = {
  appId: "g-snap",
  repos: [
    {
      repo: "appdev",
      head: KIT_HEAD,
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
  open: null,
};

/** The files HQ recorded of the kit's change. */
const KIT_FILES: ReadonlyArray<RecordedChangeFile> = [
  { path: "src/server/routes/status.ts", added: 38, deleted: 0, binary: false, status: "M" },
  { path: "src/server/index.ts", added: 3, deleted: 2, binary: false, status: "M" },
  { path: ".nvmrc", added: 1, deleted: 1, binary: false, status: "M" },
];

/** The open Drafts a change brought over before the Preview holds, by number, as their Work names them. */
const HELD_TITLES = new Map([
  [10, "Each plant shows its own watering note"],
  [9, "Orders keep their gift message"],
  [12, "The checkout test survives a slow network"],
  [13, "The stock test holds on a busy build"],
]);

export type ChangeSheetKitState = {
  readonly id: `B-${string}`;
  readonly answer: Required<Pick<HqChange, "standing" | "may" | "asks">> &
    Pick<HqChange, "base" | "holds" | "mergeCandidates" | "mergeRefusal" | "next" | "said"> &
    Partial<Pick<HqChange, "title">>;
  readonly cutover?: true;
  /** Its Mate is at work on it (`draftAtWork`). */
  readonly atWork?: true;
  readonly stage?: Extract<HqJob["state"], "queued" | "building" | "live" | "failed">;
  /** Its Stage's result is not read yet. */
  readonly stageUnread?: true;
  /** Where its card says it runs, as its sources hand it in. */
  readonly links?: ChangeCardLinks;
  /** Its title, where the state is of a long one. */
  readonly title?: string;
  /**
   * A setup change: its recipe repository's, with no Draft side and so no version, which its Mate
   * merged without a description (HQ's empty body).
   */
  readonly setup?: true;
  /** Checked, and main already holds all of it: HQ offers nobody its Merge. */
  readonly nothingLeft?: true;
};

/** Where a kit change's open copy runs: the kit's runs stand where its open's slot says. */
const copyAtOf = (open: HqChange["open"]): "draft" | "preview" | undefined =>
  open?.slot === "dev" ? "draft" : open?.slot === "preview" ? "preview" : undefined;

const B = standingLiterals;

/** A part a kit change runs on: serving, asleep, or building with nothing to open yet. */
const kitSite = (name: string, mark: "running" | "asleep" | "busy"): ChangePart => ({
  key: `${name}c7`,
  name,
  mark,
  words: { running: "Running", asleep: "Asleep", busy: "Building" }[mark],
  ...(mark === "busy"
    ? {}
    : {
        address: {
          url: `https://${name}c7-a001.prg1.zerops.app`,
          host: `${name}c7-a001.prg1.zerops.app`,
          groupId: "kit-app",
          mateProjectId: "kit-mate",
        },
      }),
});
/**
 * A Draft across twelve parts: three it changed, five it runs beside with an address, four with
 * none (a worker, a cron, a database, a cache), which draw no tile.
 */
const TWELVE_PARTS_DRAFT = {
  id: "B-try-draft-twelve",
  answer: B.ready,
  links: linksAt(
    "draft",
    ["app", "api", "billing"].map((name) => kitSite(name, "running")),
    ["admin", "docs", "auth", "search", "mail"].map((name) => kitSite(name, "running")),
  ),
} satisfies ChangeSheetKitState;
const DRAFT_WITH_PREVIEW = {
  id: "B-first",
  answer: { ...B.readyFirstVersion, may: B.readyAcceptFirst.may },
} satisfies ChangeSheetKitState;
const REVIEW_STAGE_ID = HqEnvironmentId.make("stage");
const MERGEABLE_LADDER = { mainStages: [{ id: REVIEW_STAGE_ID }] };

/** What HQ says of a change whose work the merged code already holds. */
const NOTHING_LEFT = {
  now: {
    ...now,
    word: "nothing-left",
    label: "Nothing to merge",
    line: "The merged code already contains this work.",
    tone: "neutral",
  },
  facts: { side: "change" },
} as const;

export const CHANGE_SHEET_KIT: ReadonlyArray<ChangeSheetKitState> = [
  { id: "B-ready", answer: B.ready },
  { id: "B-ready-github", answer: B.readyAcceptFirst },
  {
    id: "B-ready-send-back",
    answer: { ...B.readyAcceptFirst, may: ["accept", "accept-merge", "send-back", "drop"] },
  },
  {
    id: "B-ready-merge-first",
    answer: B.readyMergeFirst,
  },
  {
    id: "B-ready-working",
    answer: B.ready,
    atWork: true,
  },
  DRAFT_WITH_PREVIEW,
  {
    id: "B-ready-limited",
    answer: { ...B.ready, mergeCandidates: ["u-ada", "u-sam"] },
  },
  { id: "B-ready-nothing", answer: B.ready },
  {
    id: "B-draft-other",
    answer: { ...readyDraftReader, next: { who: ["u-dana"], move: "accept" } },
  },
  { id: "B-accepting", answer: B.acceptingBuilding },
  { id: "B-accepting-merges", answer: B.acceptingThenMerges },
  {
    id: "B-accepting-other",
    answer: B.acceptingBuildingReader,
  },
  {
    id: "B-accepting-unavailable",
    answer: B.acceptingUnavailable,
  },
  { id: "B-rebuilding", answer: B.rebuilding },
  { id: "B-rechecking", answer: B.rechecking },
  { id: "B-failed", answer: failedDraftTold },
  { id: "B-failed-waiting", answer: failedDraftWaiting },
  // HQ keeps the Accept for its fix and gives the repair to the Mate it told.
  { id: "B-failed-kept", answer: { ...failedDraftTold, next: { who: "mate", move: "describe" } } },
  { id: "B-rule-stopped", answer: B.ruleStopped },
  { id: "B-stopped", answer: B.readyStopped },
  { id: "B-not-checked", answer: B.readyCouldNotBuild },
  { id: "B-accepting-offline", answer: B.acceptingOffline },
  { id: "B-accepting-mate-stopped", answer: B.acceptingOffline },
  {
    id: "B-stopped-other",
    answer: { ...readyDraftReader, standing: B.readyStopped.standing },
  },
  { id: "B-sending", answer: B.sendingPending },
  { id: "B-mergeable", answer: B.mergeableOtherMerger },
  {
    id: "B-rule-preview-replaced",
    answer: B.mergeableOtherMerger,
  },
  {
    id: "B-main-moved",
    answer: B.mainMoved,
  },
  {
    id: "B-nothing-left",
    answer: {
      standing: { draft: null, change: null },
      may: ["review", "rebuild", "drop"],
      asks: false,
    },
    nothingLeft: true,
  },
  {
    id: "B-try-preview",
    answer: B.mergeableAuthor,
    links: linksAt(
      "preview",
      [
        {
          key: "webc7",
          name: "web",
          mark: "running",
          words: "Running",
          address: {
            url: "https://webc7-a001-3000.prg1.zerops.app",
            host: "webc7-a001-3000.prg1.zerops.app",
            groupId: "kit-app",
            mateProjectId: "kit-mate",
          },
        },
      ],
      [
        {
          key: "apic7",
          name: "api",
          mark: "asleep",
          words: "Asleep",
          address: {
            url: "https://apic7-a001-8080.prg1.zerops.app",
            host: "apic7-a001-8080.prg1.zerops.app",
            groupId: "kit-app",
            mateProjectId: "kit-mate",
          },
        },
      ],
    ),
  },
  {
    id: "B-try-ten",
    answer: B.mergeableAuthor,
    links: linksAt(
      "preview",
      [
        "web",
        "admin",
        "api",
        "auth",
        "billing",
        "search",
        "notify",
        "docs",
        "status",
        "gateway",
      ].map((name) =>
        kitSite(name, name === "search" ? "busy" : name === "notify" ? "asleep" : "running"),
      ),
      [],
    ),
  },
  {
    id: "B-try-draft",
    answer: B.ready,
    links: linksAt("draft", [kitSite("app", "running"), kitSite("api", "running")], []),
  },
  TWELVE_PARTS_DRAFT,
  {
    ...TWELVE_PARTS_DRAFT,
    id: "B-try-draft-long",
    title:
      "Star Wars theme for the landing page: yellow and lightsaber blue on a starfield, condensed headings, squarer cards",
  },
  {
    id: "B-mergeable-other",
    answer: B.mergeableAuthorMayAsk,
  },
  {
    id: "B-asked-merger",
    answer: { ...B.mergeableAuthorHasAsked, next: { who: ["u-ada"], move: "merge" } },
  },
  { id: "B-github-wait", answer: B.githubWaitChecks },
  { id: "B-merge-waits", answer: B.mergeWaitsChecks },
  {
    id: "B-merge-waits-unread",
    answer: B.mergeWaitsChecks,
  },
  { id: "B-merge-waits-review", answer: B.mergeWaitsReview },
  { id: "B-merge-waits-setup", answer: B.mergeWaitsSetup },
  { id: "B-merge-waits-setup-with", answer: B.mergeWaitsSetupWith },
  { id: "B-conflict", answer: B.conflictAuthor },
  { id: "B-conflict-waiting", answer: B.conflictWaiting },
  { id: "B-conflict-told", answer: B.conflictTold },
  {
    id: "B-not-merged-notice",
    answer: {
      ...B.notMergedConflict,
      standing: {
        draft: null,
        change: { kind: "not-merged", reason: "conflict", notice: "waiting" },
      },
    },
  },
  {
    id: "B-not-merged-github",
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
    answer: {
      ...B.notMergedAuthor,
      mergeRefusal: { reason: "github_refused", cause: { step: "token", access: "suspended" } },
    },
  },
  {
    id: "B-not-merged-dropped",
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
  { id: "B-conflict-other", answer: B.conflictReader },
  {
    id: "B-rebuild-failed",
    answer: {
      ...B.rebuildFailedAuthor,
      standing: { draft: null, change: { kind: "rebuild-failed", notice: "taken" } },
    },
  },
  { id: "B-base-first", answer: baseStandingLiterals.baseFirst },
  {
    id: "B-blocked-base",
    answer: {
      ...baseStandingLiterals.baseNotAccepted,
      said: {
        ...B.blockedBaseNotAccepted.said,
        facts: { side: "draft", related: baseStandingLiterals.layout.number },
      },
    },
  },
  { id: "B-base-dropped", answer: baseStandingLiterals.draftBaseDropped },
  { id: "B-blocked-holds", answer: baseStandingLiterals.holdsOtherWork },
  { id: "B-blocked-holds-own", answer: baseStandingLiterals.holdsOtherWork },
  {
    id: "B-preview-not-yet",
    answer: B.rebuildFailedAcceptAgain,
    cutover: true,
  },
  {
    id: "B-preview-not-yet-colleague",
    answer: B.rebuildFailedReader,
    cutover: true,
  },
  {
    id: "B-preview-not-yet-holds",
    answer: {
      ...B.rebuildFailedReader,
      next: { who: ["u-dana"], move: "accept" },
      holds: [10, 9, 12, 13].map((number) => ({ number, admitted: "combined" as const })),
    },
    cutover: true,
  },
  {
    id: "B-newer-work",
    answer: { ...B.newerWorkAuthor, next: { who: ["u-dana"], move: "accept" } },
  },
  {
    id: "B-newer-work-preview",
    answer: { ...B.newerWorkAuthor, next: { who: ["u-dana"], move: "accept" } },
    links: linksAt(
      "preview",
      [
        {
          key: "webc7",
          name: "web",
          mark: "running",
          words: "Running",
          address: {
            url: "https://webc7-a001-3000.prg1.zerops.app",
            host: "webc7-a001-3000.prg1.zerops.app",
            groupId: "kit-app",
            mateProjectId: "kit-mate",
          },
        },
      ],
      [],
      3,
    ),
  },
  {
    id: "B-newer-work-other",
    answer: { ...newerDraftReader, next: { who: ["u-dana"], move: "accept" } },
  },
  {
    id: "B-newer-work-version",
    answer: { ...B.newerWorkMerger, next: { who: ["u-dana"], move: "review" } },
  },
  // Its Mate merged main in to repair a clash and pushed, but never handed the repair over.
  { id: "B-newer-work-unhanded", answer: B.newerWorkAuthorWorking },
  { id: "B-working", answer: B.working },
  { id: "B-merging", answer: B.mergingClaimed },
  { id: "B-merged", answer: B.mergedInMate, stage: "building" },
  {
    id: "B-stage-queued",
    answer: B.mergedInMate,
    stage: "queued",
  },
  { id: "B-merged-on-stage", answer: B.mergedInMate, stage: "live" },
  { id: "B-stage-failed", answer: B.mergedInMate, stage: "failed" },
  {
    id: "B-stage-failed-late",
    answer: B.mergedInMate,
    stage: "failed",
    stageUnread: true,
  },
  { id: "B-merged-live", answer: B.mergedByRule },
  { id: "B-setup-merged", answer: B.mergedInMate, setup: true },
  { id: "B-dropped", answer: B.droppedInMate },
  {
    id: "B-dropped-draft",
    answer: { standing: { draft: null, change: null }, may: [], asks: false },
  },
  { id: "B-moved", answer: B.ready },
  { id: "B-drop-draft", answer: B.ready },
  { id: "B-drop-change", answer: B.mergeableAuthor },
  { id: "B-versions", answer: B.mergeableReader },
  { id: "B-versions-owner", answer: B.mergeableAuthor },
];
const KIT_TIMES = [
  "2026-11-29T08:15:00+01:00",
  "2026-11-28T17:40:00+01:00",
  "2026-11-21T08:15:00+01:00",
] as const;
export const KIT_VERSIONS = KIT_TIMES.map((acceptedAt, index) => ({
  number: 3 - index,
  title: "Colours",
  heads: { web: KIT_HEAD },
  acceptedAt,
}));
export const kitAccepted = (
  { heads, ...version }: (typeof KIT_VERSIONS)[number],
  body: string,
) => ({
  ...version,
  repos: Object.entries(heads).map(([repo, head]) => ({
    repo,
    head,
    main: KIT_BASE,
    builtTree: KIT_HEAD,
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

export const KIT_LINK = { appId: "g-wren", repo: "web", number: 7 } as const;
const WEB_PREVIEW_BUILD = {
  id: acceptingPreviewBuild.id,
  number: KIT_LINK.number,
  repos: [{ repo: KIT_LINK.repo, head: KIT_HEAD }],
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

/** What HQ says of a check that ended: every part passed, or the one part did not build. */
const ENDED_CHECKS: Partial<
  Record<
    NonNullable<HqChange["previewBuild"]>["state"],
    NonNullable<NonNullable<HqChange["previewBuild"]>["check"]>
  >
> = {
  passed: {
    says: { ...now, word: "passed", label: "Checked", line: "The check passed.", tone: "success" },
    reason: "passed",
    total: null,
    done: null,
  },
  failed: {
    says: {
      ...now,
      word: "failed",
      label: "Check failed",
      line: "A part did not build.",
      tone: "danger",
    },
    reason: "build",
    total: null,
    done: null,
  },
};

/** HQ says the check of every build it shows. */
function withCheck(
  build: NonNullable<HqChange["previewBuild"]>,
): NonNullable<HqChange["previewBuild"]> {
  if (build.check !== undefined) return build;
  const ended = ENDED_CHECKS[build.state];
  if (ended !== undefined) return { ...build, check: ended };
  if (build.state !== "queued" && build.state !== "building") return build;
  const queued = build.state === "queued";
  const retrying = build.wait === "unavailable";
  const again = build.origin === "rebuild";
  return {
    ...build,
    check: {
      says: {
        word: queued ? "queued" : retrying ? "retrying" : again ? "checking_again" : "checking",
        label: queued
          ? "Queued"
          : retrying
            ? "Trying again"
            : again
              ? "Checking again"
              : "Checking",
        line: queued
          ? "The check waits for its Mate to take it."
          : retrying
            ? "A service did not answer. The Mate said it would try again."
            : "The Mate reported progress. The check is still open.",
        tone: "info",
        moving: true,
        since: null,
        seen: null,
      },
      reason: queued ? "waiting" : retrying ? "unavailable" : "checking",
      total: null,
      done: null,
    },
  };
}

function kitPreviewBuild(id: string): HqChange["previewBuild"] {
  switch (id) {
    case "B-accepting":
    case "B-accepting-merges":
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
    case "B-accepting-offline":
    case "B-accepting-mate-stopped":
      return { ...WEB_PREVIEW_BUILD, state: "queued", steps: [], at: minutesAgo(1) };
    case "B-not-checked":
      return {
        ...WEB_PREVIEW_BUILD,
        state: "unavailable",
        steps: [],
        reason: "a Preview stage did not answer",
      };
    case "B-failed-kept":
      return {
        ...WEB_PREVIEW_BUILD,
        state: "failed",
        steps: [{ part: "web", phase: "build", state: "failed" }],
        parts: [
          {
            ...WEB_PART,
            outcome: "failed",
            phase: "build",
            reason: "merge conflict: src/server.js",
          },
        ],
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
    case "B-try-preview":
    case "B-try-ten":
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

export function kitComment(
  id: number,
  author: string,
  body: string,
  minutes: number,
): HqChangeComment {
  return {
    id: `c${String(id)}`,
    authorUserId: author,
    authorMateProjectId: null,
    body,
    createdAt: minutesAgo(minutes),
  };
}

/** Where the sheet stands: at a work sheet's own place, drawing its own work (P4). */
export interface ChangeSheetKitWork {
  readonly title: string;
  readonly body: string;
  readonly number: number;
  readonly mateName: string;
  readonly files: ReadonlyArray<RecordedChangeFile>;
  readonly build: HqChange["previewBuild"];
  /** How many versions it has had accepted; none, no Versions fold. */
  readonly versions?: number | undefined;
  /** Opened from its card's Description press (P4). */
  readonly openFold?: "what-changed" | undefined;
  /** The task it is for, as HQ names it on the change. */
  readonly task?: HqChange["task"];
}

/** What a sheet's host hands it beside its change: its Mate's face, its crew, its work. */
export interface ChangeSheetKitHost {
  readonly face?: Pick<ProcessMate, "tint" | "shape"> | undefined;
  readonly crew?: ProcessCrew | undefined;
  readonly work?: ChangeSheetKitWork | undefined;
  /** Its pull request on GitHub, where GitHub mirrors it. */
  readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
}

/**
 * One kit state as the sheet reads it: HQ's change and review, what the work door joins beside
 * it (`ChangeSheetSources`), and the tab's reader.
 */
export function changeSheetKit(state: ChangeSheetKitState, host: ChangeSheetKitHost = {}) {
  const { id, cutover, answer } = state;
  const work = host.work;
  const previewReplaced = id === "B-rule-preview-replaced";
  const layout = baseStandingLiterals.layout;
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
  const merged = answer.standing.change?.kind === "merged";
  const hasDraft = answer.standing.draft != null;
  const nothingLeft = state.nothingLeft === true;
  const hasVersion = answer.standing.change != null || nothingLeft;
  const title = work?.title ?? state.title ?? answer.title ?? "Colours";
  const setup = state.setup === true;
  const body =
    work !== undefined
      ? work.body
      : setup
        ? ""
        : answer.title === undefined
          ? "Use the same colours in the web app and in email."
          : "Add contact details to the footer.";
  const pullRequest =
    host.pullRequest !== undefined
      ? { ...host.pullRequest, state: "merged" as const }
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
        repos: [{ repo: KIT_LINK.repo, head: KIT_HEAD }],
      }
    : (work?.build ?? kitPreviewBuild(id));
  const versions = cutover
    ? [{ ...KIT_VERSIONS[0]!, number: 1, title }]
    : KIT_VERSIONS.slice(0, work?.versions).map((version) => ({ ...version, title }));
  const version = {
    ...kitAccepted(versions[0]!, body),
    ...(previewReplaced ? { byRule: true } : {}),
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
    !hasVersion || cutover || hasDraft || previewReplaced
      ? null
      : ({
          slot: "preview",
          address: "https://preview.sprig.example",
          state: "running",
        } as const);
  const { branch, ...record } = KIT_CHANGE;
  const hand = withHandOffers(answer);
  // The state's own words, with the presses of its own may.
  const offered = {
    ...hand,
    said: { ...hand.said, ...(answer.said && { now: answer.said.now, facts: answer.said.facts }) },
  };
  const detail: ChangeMetadataResponse = {
    change: {
      ...record,
      appId: KIT_LINK.appId,
      number: KIT_LINK.number,
      ...offered,
      ...(build?.origin === "rebuild" && offered.said
        ? { said: { ...offered.said, facts: { side: "change" as const } } }
        : {}),
      ...(nothingLeft ? { said: { ...offered.said, ...NOTHING_LEFT } } : {}),
      work: {
        key: `c:${String(KIT_LINK.number)}`,
        title: "Work title",
        state:
          id === "B-merged-live"
            ? "live"
            : id === "B-failed-kept" || nothingLeft
              ? "checked"
              : kitWorkState(answer.standing),
        stands: null,
      },
      ...(work === undefined ? {} : { number: work.number }),
      ...(work?.task === undefined ? {} : { task: work.task }),
      title,
      body,
      authorUserId: previewReplaced ? null : "u-dana",
      ...(hasDraft
        ? {
            branch: branch ?? "colours",
            revision: {
              heads: { [KIT_LINK.repo]: KIT_HEAD },
              text: "draft-text",
              state: "ready",
            } as const,
          }
        : {}),
      ...(hasVersion && !setup ? { acceptedVersion } : {}),
      open,
      ...(previewReplaced ? { without: [KIT_LINK.number + 1] } : {}),
      ...(build === undefined ? {} : { previewBuild: withCheck(build) }),
      versions: (hasVersion && !setup) || work?.versions !== undefined ? versions : [],
      repos: [
        {
          ...record.repos[0]!,
          repo: setup ? RECIPE_REPO : KIT_LINK.repo,
          ...(merged ? { mergedSha: KIT_MERGED_SHA } : {}),
          ...(nothingLeft ? { mergeability: "empty" as const } : {}),
          ...(pullRequest === undefined ? {} : { pullRequest }),
          // The kit's pull requests merge on GitHub; a sheet's mirrors a change merged in Mate.
          ...((pullRequest !== undefined && host.pullRequest === undefined) ||
          id === "B-ready-github"
            ? { mergeRoute: { via: "github" } as const }
            : {}),
        },
      ],
      ...(id === "B-mergeable-other" ? { mergeCandidates: ["u-ada", "u-sam"] } : {}),
      ...(id === "B-asked-merger"
        ? {
            mergeCandidates: ["u-ada", "u-unread-merger"],
            mergeAsks: [{ userId: "u-ada", by: "u-dana", at: minutesAgo(5) }],
          }
        : {}),
      ...(merged ? { state: "merged" as const, mergedAt: minutesAgo(2) } : {}),
      ...(id === "B-dropped" || id === "B-dropped-draft"
        ? { state: "closed" as const, closedByMate: true as const, closedAt: minutesAgo(2) }
        : {}),
    },
    review: {
      mergeBase: KIT_BASE,
      files: work?.files ?? KIT_FILES,
      filesTruncated: false,
      commits: kitCommits(3),
      commitsTruncated: false,
      conflictPaths:
        answer.standing.change?.kind === "conflict" ? ["web/index.ts", "web/theme.ts"] : [],
    },
  };
  const stageJob: HqJob | undefined =
    state.stageUnread === true || state.stage === undefined
      ? undefined
      : {
          id: "stage-deploy",
          kind: "deploy",
          service: "web",
          state: state.stage,
          sha: KIT_MERGED_SHA,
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
  const sources: ChangeSheetSources = {
    mate: {
      id: detail.change.mateProjectId,
      name: work?.mateName ?? "Wren",
      tint: host.face?.tint ?? "violet",
      shape: host.face?.shape,
      ...(id === "B-accepting-mate-stopped" ? { stopped: true as const } : {}),
    },
    people: Object.fromEntries(KIT_NAMES),
    pictures: {},
    delivery:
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
            : undefined,
    nextRelease: undefined,
    releasesLanded: [],
    atWork: state.atWork === true ? "changing" : null,
    links: state.links,
    // The kit's runs report stands where its open says.
    copyAt: copyAtOf(detail.change.open),
    pausedRepos: [],
    // B-blocked-holds holds a teammate's Layout from another Mate; B-blocked-holds-own this Mate's.
    related: [
      id === "B-blocked-holds" ? { ...layout, mateProjectId: "sprig-sam" } : layout,
      ...[...HELD_TITLES].map(([number, title]) => ({ number, title })),
    ],
    crew: host.crew,
  };
  return {
    detail,
    sources,
    viewerId,
    previewVersions: reviewPreviewOf({ ...detail.change, copyAt: copyAtOf(detail.change.open) }),
    comments: [
      kitComment(1, "u-dana", "These colours should match the welcome email.", 8),
      {
        ...kitComment(2, "u-ada", "The text is easier to read on a small screen.", 3),
        authorUserId: null,
      },
    ],
    commits: kitCommits(3),
    confirmsDrop:
      id === "B-drop-draft" || id === "B-drop-change" ? kitDrop(detail.change) : undefined,
    moved: id === "B-moved",
    watching: id === "B-mergeable",
    openFold:
      id === "B-versions" || id === "B-versions-owner" ? ("versions" as const) : work?.openFold,
    /** A change named in a note: the reader may ask its Mate to repair it. */
    asksMate: answer.title !== undefined,
  };
}

/** What the sheet makes of a kit state's record, for a design page that draws its card beside it. */
export const changeSheetKitRead = (
  { detail, sources, viewerId }: Pick<ChangeSheetKit, "detail" | "sources" | "viewerId">,
  clock: Pick<Parameters<typeof changeSheetOf>[2], "clock" | "now">,
) =>
  changeSheetOf(detail, sources, {
    ...clock,
    selectedVersion: undefined,
    viewerId,
    watching: false,
    asksMate: true,
    asksChange: true,
    canViewBase: true,
    moved: false,
    merging: false,
    builtMs: undefined,
  });

/** One kit state as `changeSheetKit` reads it. */
export type ChangeSheetKit = ReturnType<typeof changeSheetKit>;
