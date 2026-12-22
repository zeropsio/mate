/**
 * A change's review and release sheets as the design flows draw them (`change-review`,
 * `release-review`): what HQ recorded of a made-up change, read the way the app reads it, and the
 * pictures its description shows, as account rows. Fixtures only.
 */
import type { CrewTask } from "@t3tools/contracts";
import type {
  ChangeCommit,
  ChangeMetadataResponse,
  RecordedChangeFile,
} from "@t3tools/shared/hqChanges";
import { DateTime } from "effect";

import { NO_ANSWER_IN_TIME } from "../../data/streamMachine.ts";
import { pictureId, pictureScope } from "../../data/index.ts";
import {
  KIT_BASE,
  KIT_CHANGE,
  KIT_HEAD,
  KIT_VERSIONS,
  kitAccepted,
  kitCommits,
} from "../../data/projections/work/__fixtures__/changeSheet.ts";
import { changeReadoutOfRecord, type ChangeReadout } from "../changeReadout.ts";
import { parseChangeDiff, type ChangeDiffFile } from "../changeDiff.ts";
import type { HqJob } from "../hq/index.ts";
import { mergeLimitWords, NOBODY_RELEASES } from "../hq/refusals.ts";
import type { FlowPullRequest } from "../projectFlow.ts";
import { RELEASE_NOTHING_MERGED, type FlowReleaseRow } from "../release.ts";
import { releaseOutcomeOf, type ReleaseFailureReads } from "../releaseFacts.ts";
import { releaseVersionField } from "../releaseVersion.ts";
import { standingLiterals } from "../standingLiterals.ts";
import { minutesAgo, NOW } from "./kitClock.ts";

/** The flows' HQ: an address no browser resolves. */
export const REVIEW_HQ = "https://hq.example.test";

/** A file's diff as unfolding it reads it. */
export type ReviewKitDiff = {
  readonly kind: "read";
  readonly file: ChangeDiffFile | undefined;
  readonly cut: boolean;
};

/** A part of the change HQ answers: still read, read, or not answered. */
export type ReviewReadout =
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly value: ChangeReadout }
  | { readonly kind: "failed"; readonly reason: string };

const DIFFS = new WeakMap<ChangeReadout, ReadonlyMap<string, ReviewKitDiff>>();
const NO_DIFF: ReviewKitDiff = { kind: "read", file: undefined, cut: false };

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
export interface KitReviewFiles {
  readonly files: ReadonlyArray<RecordedChangeFile>;
  readonly diffs: ReadonlyMap<string, ReviewKitDiff>;
}

/**
 * A `git diff` of several files, one patch per file, with the lines it adds and deletes. From
 * `cutAt` on, a file's diff is too long to read here.
 */
export function reviewFiles(
  diff: string,
  counts: ReadonlyArray<readonly [path: string, added: number, deleted: number]>,
  cutAt?: number,
): KitReviewFiles {
  const patches = diff.split(/\n(?=diff --git )/u);
  return {
    files: counts.map(([path, added, deleted]) => ({
      path,
      added,
      deleted,
      binary: false,
      status: "M",
    })),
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

const FILES = reviewFiles(DIFF, [
  ["src/server/routes/status.ts", 38, 0],
  ["src/server/index.ts", 3, 2],
  [".nvmrc", 1, 1],
]);

const WORDS =
  "Adds a /status route that lists the app's uptime and its last deploy, refreshed on each visit. It stays behind the sign-in, like the rest of the admin pages.";

/** The change as HQ lists it, `over` it. */
export function reviewPull(over: Partial<FlowPullRequest> = {}): FlowPullRequest {
  return {
    repos: [{ repo: "appdev", headSha: KIT_HEAD }],
    number: 2,
    title: "Add a /status page with the uptime and the last deploy",
    kind: "code",
    mateProjectId: "p-nova",
    url: `${REVIEW_HQ}/changes/g-snap/appdev/2`,
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: "appdev #2",
    updatedAt: minutesAgo(4),
    ...over,
  };
}

/** What HQ recorded of the change, `over` it, as its review reads it (`changeReadoutOfRecord`). */
export function reviewRead(
  over: {
    readonly files?: KitReviewFiles;
    readonly filesTruncated?: boolean;
    readonly commits?: ReadonlyArray<ChangeCommit>;
  } = {},
): ReviewReadout {
  const files = over.files ?? FILES;
  const value = changeReadoutOfRecord(KIT_CHANGE, {
    mergeBase: KIT_BASE,
    files: files.files,
    filesTruncated: over.filesTruncated ?? false,
    conflictPaths: [],
    commits: over.commits ?? kitCommits(3),
    commitsTruncated: false,
  });
  DIFFS.set(value, files.diffs);
  return { kind: "read", value };
}

export const REVIEW_READ = reviewRead();
export const REVIEW_READ_19 = reviewRead({ commits: kitCommits(19) });
export const REVIEW_READ_3 = reviewRead({ commits: kitCommits(3) });

/** Kara's #2: HQ held no record of its files or commits at its head. */
export const REVIEW_NOT_RECORDED: ReviewReadout = {
  kind: "read",
  value: changeReadoutOfRecord(KIT_CHANGE, {
    mergeBase: KIT_BASE,
    files: null,
    filesTruncated: false,
    conflictPaths: [],
    commits: null,
    commitsTruncated: false,
  }),
};

const LONG_DIFF = [
  "diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml",
  "--- a/pnpm-lock.yaml",
  "+++ b/pnpm-lock.yaml",
  "@@ -1,0 +1,2600 @@",
  ...Array.from({ length: 2_600 }, (_, index) => `+  /pkg-${String(index)}@1.0.0: {}`),
].join("\n");
export const REVIEW_LONG = reviewRead({
  files: reviewFiles(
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
export const REVIEW_WIDE = reviewRead({
  files: reviewFiles(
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
export const REVIEW_RECIPE: Partial<FlowPullRequest> = {
  repos: [{ repo: "group" }],
  kind: "recipe",
  number: 7,
  title: "Add a mail service to the Remote (CDE) and Local setups",
  line: "#7",
  url: `${REVIEW_HQ}/changes/g-snap/group/7`,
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
        `+    buildFromGit: ${REVIEW_HQ}/git/g-snap/mail.git`,
        "+    zeropsSetup: mail",
        "+    enableSubdomainAccess: true",
      ];
    })
    .join("\n");
}

/** What a recipe change touching `tiers` reads as: each tier's recipe, and its diff. */
export function reviewRecipeRead(tiers: ReadonlyArray<string>): ReviewReadout {
  return reviewRead({
    files: reviewFiles(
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

/**
 * The change as its sheet draws it: its listing `over` the one HQ recorded, the record its
 * readout is of, and each file's diff.
 */
export function reviewChange({
  over,
  described = true,
  readout = REVIEW_READ,
  commentCount = KIT_CHANGE.comments,
  standing,
}: {
  readonly over?: Partial<FlowPullRequest> | undefined;
  readonly described?: boolean | undefined;
  readonly readout?: ReviewReadout | undefined;
  readonly commentCount?: number | undefined;
  /** Where it stands, over the one its merge says (`standingLiterals`). */
  readonly standing?: keyof typeof standingLiterals | undefined;
}) {
  const item = reviewPull(described ? { description: WORDS, ...over } : over);
  const current = readout.kind === "read" ? readout.value : undefined;
  const diffs = current === undefined ? undefined : DIFFS.get(current);
  const body = item.description ?? "";
  const record: ChangeMetadataResponse | undefined =
    current === undefined
      ? undefined
      : {
          change: {
            ...KIT_CHANGE,
            ...standingLiterals[standing ?? (item.merged ? "mergedInMate" : "mergeableAuthor")],
            repos: item.repos.map(({ repo, pullRequest }) => ({
              ...KIT_CHANGE.repos[0]!,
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
              : { acceptedVersion: kitAccepted({ ...KIT_VERSIONS[0]!, title: item.title }, body) }),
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
                  status: "M",
                }))
              : null,
          },
        };
  return {
    item,
    readout,
    record,
    commits:
      current === undefined
        ? ({ kind: "reading" } as const)
        : ({ kind: "read", value: current.commits } as const),
    diffOf: (path: string): ReviewKitDiff => diffs?.get(path) ?? NO_DIFF,
  };
}

/** A crew task, `over` the one ready to land. */
export function reviewCrewTask(over: Partial<CrewTask> = {}): CrewTask {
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

/** Release is limited to the first `named` of three people. */
export const releasersOnly = (named: number) =>
  mergeLimitWords(["Ada K.", "Sam R.", "Lee P."].slice(0, named), (name) => name, "release");

/** A roll back the application's merge limit keeps to the people it names, in a roll back's words. */
export const rollbackersOnly = (named: number) =>
  mergeLimitWords(["Ada K.", "Sam R.", "Lee P."].slice(0, named), (name) => name, "roll back");

/** The refusals a release sheet words as the app does. */
export const KIT_RELEASE_REFUSALS = {
  noAnswer: NO_ANSWER_IN_TIME,
  nobody: NOBODY_RELEASES,
  nothingMerged: RELEASE_NOTHING_MERGED,
} as const;

/** The tag a release's version field names, where it names one. */
export const releaseTagOf = (version: string) =>
  releaseVersionField(version, ["v0.1.56"]).tag ?? "v0.1.57";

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
export const releaseOutcome57 = (input: {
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

/** How long ago, as HQ dates it. */
export const secondsAgo = (seconds: number) =>
  DateTime.formatIso(DateTime.makeUnsafe(NOW - seconds * 1000));

/** A wide screenshot of the /status page, 1280 × 800. */
function wideScreenshot(): string {
  const card = (x: number, label: string, value: string, tone: string) =>
    `<g transform="translate(${String(x)} 170)"><rect width="352" height="180" rx="16" fill="#ffffff" stroke="#e4e4e7"/>` +
    `<text x="28" y="52" font-family="system-ui, sans-serif" font-size="22" fill="#71717a">${label}</text>` +
    `<text x="28" y="118" font-family="system-ui, sans-serif" font-size="48" font-weight="600" fill="${tone}">${value}</text></g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800">` +
    `<rect width="1280" height="800" fill="#f4f4f5"/>` +
    `<rect width="1280" height="72" fill="#18181b"/>` +
    `<text x="48" y="46" font-family="system-ui, sans-serif" font-size="24" font-weight="600" fill="#fafafa">Snap admin · Status</text>` +
    `<text x="48" y="134" font-family="system-ui, sans-serif" font-size="30" font-weight="600" fill="#18181b">Everything is running</text>` +
    card(48, "Uptime", "14 d 6 h", "#16a34a") +
    card(464, "Version", "v0.1.57", "#18181b") +
    card(880, "Last deploy", "4 min ago", "#18181b") +
    `<rect x="48" y="390" width="1184" height="360" rx="16" fill="#ffffff" stroke="#e4e4e7"/>` +
    `<polyline points="88,690 248,640 408,660 568,560 728,590 888,500 1048,520 1192,450" fill="none" stroke="#2563eb" stroke-width="6" stroke-linejoin="round"/>` +
    `<text x="88" y="440" font-family="system-ui, sans-serif" font-size="22" fill="#71717a">Requests, the last hour</text>` +
    `</svg>`
  );
}

/** The same page on a phone, 390 × 844: a picture much taller than the column's shape. */
function phoneScreenshot(): string {
  const card = (y: number, label: string, value: string) =>
    `<g transform="translate(20 ${String(y)})"><rect width="350" height="150" rx="18" fill="#ffffff" stroke="#e4e4e7"/>` +
    `<text x="24" y="48" font-family="system-ui, sans-serif" font-size="20" fill="#71717a">${label}</text>` +
    `<text x="24" y="108" font-family="system-ui, sans-serif" font-size="40" font-weight="600" fill="#18181b">${value}</text></g>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844" viewBox="0 0 390 844">` +
    `<rect width="390" height="844" fill="#f4f4f5"/>` +
    `<rect width="390" height="96" fill="#18181b"/>` +
    `<text x="20" y="66" font-family="system-ui, sans-serif" font-size="24" font-weight="600" fill="#fafafa">Status</text>` +
    card(126, "Uptime", "14 d 6 h") +
    card(296, "Version", "v0.1.57") +
    card(466, "Last deploy", "4 min ago") +
    `</svg>`
  );
}

/** The pictures drawn, by the id HQ keeps each under; any other id cannot be read. */
const DRAWN = new Map<string, string>([
  ["status-wide", wideScreenshot()],
  ["status-phone", phoneScreenshot()],
]);

/** Where the change keeps its pictures (`attachmentPath`), written hostless as zcp writes it. */
const PICTURES_AT = "/api/apps/g-snap/changes/2/attachments";

/**
 * A description in full with its two screenshots: `missing` names a second HQ does not keep,
 * `unreadable` makes both unreadable.
 */
export function kitDescription(
  options: {
    readonly missing?: boolean;
    readonly unreadable?: boolean;
  } = {},
): string {
  const at = (drawing: string) =>
    `${PICTURES_AT}/${options.unreadable === true ? `${drawing}-refused` : drawing}`;
  return [
    "Adds a **/status** page an admin opens to see whether the app is healthy without reading its logs.",
    "",
    "## What changed",
    "",
    "- `GET /status` answers the uptime, the running version and the last deploy.",
    "- The page refreshes every 30 seconds and stays behind the sign-in, like the other admin pages.",
    "- `.nvmrc` moves to Node 22, which the new `performance.timeOrigin` read needs.",
    "",
    "## How it was checked",
    "",
    "Opened on the dev service, signed in as an admin:",
    "",
    `![The status page on a wide screen](${at("status-wide")})`,
    "",
    "and on a phone, where the cards stack:",
    "",
    `![The status page on a phone](${at(options.missing === true ? "status-gone" : "status-phone")})`,
    "",
    "The build passes, and `/status` answers in 12 ms. The old `/health` route stays for the load balancer.",
  ].join("\n");
}

/**
 * The account rows that hold `description`'s pictures for `orgId`, as the person reads them: each
 * drawn one, landing `after` ms (at once without it); one HQ keeps no drawing for refused.
 */
export function reviewPictures(orgId: string, description: string, after = 0) {
  const ids = [...description.matchAll(/attachments\/([\w-]+)\)/gu)].map((match) => match[1]!);
  const commits = ids.map((id) => {
    const key = { orgId, link: { appId: "g-snap", number: 2, id } };
    const scope = pictureScope(key);
    const drawing = DRAWN.get(id);
    return drawing === undefined
      ? ({
          kind: "stream",
          key: scope,
          now: 0,
          event: {
            kind: "fault",
            jitter: 0,
            fault: { outcome: "definitive-refusal", message: "Failed to fetch" },
          },
        } as const)
      : ({
          kind: "baseline-commit",
          scope,
          generation: 0,
          via: "hq-stream",
          members: [pictureId(key)],
          rows: [
            {
              family: "hqPicture",
              id: pictureId(key),
              value: new Blob([drawing], { type: "image/svg+xml" }),
              revision: { kind: "hq", incarnation: id, revision: 0 },
            },
          ],
        } as const);
  });
  return after === 0
    ? { commits, arrivals: [] }
    : { commits: [], arrivals: [{ atMs: after, commits }] };
}
