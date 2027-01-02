/**
 * The release's and the roll back's sheets for `release-review.flow.tsx`: the views the app runs,
 * over HQ's rows and jobs of a made-up release, its outcome derived as the app derives it
 * (`@t3tools/client-runtime/zerops/__fixtures__/changeReview`).
 */
import type { ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { ReleaseCardLine } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { ReactElement } from "react";
import { HqEnvironmentId } from "@t3tools/contracts";
import type { FlowReleaseRow, ReviewPress } from "@t3tools/client-runtime/zerops";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import type { ReleaseStep } from "@t3tools/shared/hqRelease";
import {
  releaseOutcome57,
  releasersOnly,
  rollbackersOnly,
  KIT_RELEASE_REFUSALS,
  releaseTagOf,
  secondsAgo,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";

import {
  ReleaseReviewView,
  RollbackReviewView,
  type ReleaseSheetProject,
  type RollbackList,
} from "~/components/zerops/review/ZeropsReleaseReview";
import type {
  ReleasePressState,
  ReleaseProgress,
  ReleaseSeatView,
  ReleaseSheetTags,
  ReleaseValueWrite,
  rollbackEffectsSaid,
} from "~/zerops/releaseSheet.logic";
import { ReleaseLookContext, useReleaseLook } from "~/components/zerops/review/ReleaseCard";
import type { ReleaseWayOut } from "~/zerops/useReleaseWayOut";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { organizationEvidence, organizationWith } from "./add-mate.fixtures";
import type { ChangeReviewStageProps } from "./change-review.fixtures";
import type { EvidenceFixture } from "./mount";
import type states from "./release-review.states";
import { rollbackCommitFacts } from "./rollback.fixtures";
import { projectFixtureEnvironment } from "./project-page.fixtures";
import { minutesAgo, NOW } from "./time.fixtures";

type RollbackEffects = ReturnType<typeof rollbackEffectsSaid>;

const noop = () => {};
/** The project each sheet is of: its name over the title, its Board's count at the foot. */
const FERNWOOD: ReleaseSheetProject = {
  name: "Fernwood",
  board: 2,
  onProject: noop,
  onBoard: noop,
  onAccess: noop,
};
const PLANT_SHOP: ReleaseSheetProject = {
  name: "Plant shop",
  board: 3,
  onProject: noop,
  onBoard: noop,
  onAccess: noop,
};
const IDLE: ReviewPress = { kind: "idle" };
const OFFERED = { kind: "offered" } as const;
const NONE_OPEN: ReadonlyArray<string> = [];

/** A release HQ does not let the reader make: someone else's (`releaseOthersOf`). */
const THEIRS = { kind: "theirs" } as const;
const NOT_RELEASER = {
  gate: { allowed: false, reason: "You need more than Read access to production to release." },
  permission: {
    allowed: false,
    reason: "You need more than Read access to production to release.",
  },
} as const;
const NOT_ROLLBACKER = {
  allowed: false,
  reason: "You need more than Read access to production to roll back.",
} as const;

const LIMITED = {
  gate: { allowed: false, reason: releasersOnly(2) },
  permission: { allowed: false, reason: releasersOnly(2) },
} as const;

const RELEASE_ROWS = [
  {
    key: "a1",
    title: "Performance tuning across the storefront and backend",
    change: { repository: "appdev", number: 54 },
    mateProjectId: "p-juno",
    mergedAt: minutesAgo(60 * 26),
    stage: "on-stage" as const,
    mine: true,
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

/** The sheet's words where HQ said main moved again, and where what goes out could not be checked. */
const MOVED_AGAIN = "What goes out changed again while it was checked.";
const GROUP_UNREAD = "Mate couldn't check what goes out. Review again checks it again.";

/** The change a merge on main added while the sheet was open: what goes out is read again. */
const HEAD_MOVED_ROW = {
  key: "c3",
  title: "Pin the worker's code source for production",
  change: { repository: "appdev", number: 56 },
  mateProjectId: "p-juno",
  mergedAt: minutesAgo(1),
  stage: "on-stage" as const,
  face: { tint: "sky" as const },
  mate: "Juno",
  sub: "Juno · merged 1 minute ago",
};

/** Ten Mates and their faces, as the hardest project has them. */
const TEN_MATES = [
  ["Willa", "violet"],
  ["Axel", "slate"],
  ["Juno", "sky"],
  ["Odin", "olive"],
  ["Cleo", "sand"],
  ["Lark", "coral"],
  ["Moss", "rose"],
  ["Nova", "amber"],
  ["Wren", "sky"],
  ["Fen", "olive"],
] as const;
/** Fifteen changes from ten Mates, their titles as long as people write them. */
const MANY_TITLES = [
  "Invite a friend to move up the list, with a personal link, a counter and a reminder",
  "Pricing table with a yearly toggle that remembers the choice and shows the saving",
  "Show your place in the queue with an estimate that updates as the people ahead confirm",
  "Remember the email after a failed submit",
  "Search the waitlist in admin",
  "Weekly digest from the worker",
  "Cookie notice that stays out of the way on small screens and remembers the answer",
  "Faster api cold start",
  "Start a trial from the waitlist",
  "Status of each part, in the docs",
  "Cache the waitlist count",
  "Prune unconfirmed sign-ups after thirty days, with a last reminder a week before",
  "Sign in with a magic link",
  "Resend a bounced confirmation from the admin with the reason it bounced",
  "Index the docs for search",
];
export const MANY_ROWS = MANY_TITLES.map((title, index) => {
  const [mate, tint] = TEN_MATES[index % TEN_MATES.length]!;
  return {
    key: `many-${String(index)}`,
    title,
    change: { repository: "appdev", number: 31 - index },
    mateProjectId: `p-${mate.toLowerCase()}`,
    mergedAt: minutesAgo(30 + index * 50),
    stage: "on-stage" as const,
    // Every fourth is the reader's own: All mixes them with the team's, Yours keeps these.
    ...(index % 4 === 0 ? { mine: true } : {}),
    face: { tint },
    mate,
    sub: `${mate} · merged today`,
  };
});

/** What a roll back to v0.1.55 takes off production: the two changes v0.1.57 put live. */
const LEAVING: RollbackList = { state: "known", rows: RELEASE_ROWS, count: 2, atLeast: false };
const NOTHING_BACK: RollbackList = { state: "known", rows: [], count: 0, atLeast: false };
const ALLOWED = { allowed: true } as const;

function Rollback({
  leaving = LEAVING,
  comingBack = NOTHING_BACK,
  untold = NONE_OPEN,
  press = IDLE,
  outcome = OFFERED,
  permission = ALLOWED,
  others,
  steps,
  effects = NOTHING_BESIDES,
}: {
  readonly effects?: Parameters<typeof RollbackReviewView>[0]["effects"];
  readonly permission?: Parameters<typeof RollbackReviewView>[0]["permission"];
  readonly others?: Parameters<typeof RollbackReviewView>[0]["others"];
  readonly steps?: Parameters<typeof RollbackReviewView>[0]["steps"];
  readonly press?: ReviewPress;
  readonly outcome?: Parameters<typeof RollbackReviewView>[0]["outcome"];
  readonly leaving?: RollbackList;
  readonly comingBack?: RollbackList;
  readonly untold?: ReadonlyArray<string>;
}) {
  return (
    <RollbackReviewView
      {...rollbackCommitFacts}
      effects={effects}
      comingBack={comingBack}
      leaving={leaving}
      permission={permission}
      others={others}
      steps={steps}
      nextTag="v0.1.58"
      project={FERNWOOD}
      seat={FERNWOOD_LIVE}
      reader={RELEASE_READER}
      now={NOW}
      onClose={noop}
      onOpenChange={noop}
      onRollBack={noop}
      onRetryPlan={noop}
      outcome={outcome}
      press={press}
      started={
        press.kind === "running" || press.kind === "done"
          ? { at: new Date(NOW).toISOString(), by: "you" }
          : undefined
      }
      untold={untold}
      appId="fernwood"
    />
  );
}

const SEVEN_E = "7e1c0d2".padEnd(40, "0");

/** A commit that came into `main` without a change: no review; it opens in the Git browser. */
const UNREVIEWED_ROW = {
  key: "c3",
  title: "Bump the VAT table",
  change: undefined,
  commit: { repository: "appdev", sha: "c3".padEnd(40, "0"), author: "Dana" },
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
  tags: [],
};
/** The same plan read again once the database stands: it only deploys. */
const DEPLOY_PLAN: ReleasePlan = {
  hash: "b".repeat(64),
  vault: { state: "known", gaps: [] },
  operations: [{ kind: "deploy", service: "app", sha: SEVEN_E }],
  tags: [],
};
/** A roll back that does nothing besides its deploys. */
const NOTHING_BESIDES: RollbackEffects = {
  creates: [],
  lines: [],
  entries: undefined,
  plan: { basis: "rb1.x", operations: [], containers: [] },
  held: false,
  failure: undefined,
};
/** A roll back to a release whose app ran as one container. */
const TURNS_BACK: RollbackEffects = {
  ...NOTHING_BESIDES,
  lines: [
    {
      key: "containers:app",
      words: "app: 2 to 4 containers → 1, because it keeps uploads on its own disk.",
    },
  ],
};
const TURNS_BACK_UNREAD: RollbackEffects = {
  ...NOTHING_BESIDES,
  plan: undefined,
  held: true,
  failure: "Can't read what it would change.",
};
/** A roll back that leaves the app on the version somebody deployed by hand. */
const LEAVES_BY_HAND: RollbackEffects = {
  ...NOTHING_BESIDES,
  lines: [{ key: "kept-app", words: "Roll back leaves app on the version put there by hand." }],
};
/** A roll back to a version whose recipe had no worker yet. */
const STOPS_WORKER: RollbackEffects = {
  ...NOTHING_BESIDES,
  lines: [{ key: "stops-worker", words: "Roll back stops worker." }],
};
/** A release that turns how many containers two services run: one line each way, with another setting. */
const CONTAINERS_PLAN: ReleasePlan = {
  ...DEPLOY_PLAN,
  operations: [
    { kind: "deploy", service: "app", sha: SEVEN_E },
    {
      kind: "settings",
      service: "app",
      changes: [
        { field: "minContainers", from: 2, to: 1 },
        { field: "maxContainers", from: 4, to: 1 },
      ],
      line: "one",
    },
    {
      kind: "settings",
      service: "api",
      changes: [
        { field: "minContainers", from: 1, to: 2 },
        { field: "maxContainers", from: 1, to: 4 },
        { field: "verticalAutoscaling.maxRam", from: 2, to: 4 },
      ],
      line: "several",
    },
  ],
  containers: [
    { service: "app", containers: "one", because: "it keeps uploads on its own disk" },
    { service: "api", containers: "several" },
  ],
};
/** A release that replaces the version somebody deployed to the app by hand. */
const BY_HAND_PLAN: ReleasePlan = {
  ...DEPLOY_PLAN,
  byHand: [{ service: "app", serviceId: "app", activeVersionId: "hand" }],
};
/** A release whose recipe no longer runs the worker: Production's own stops. */
const STOPS_PLAN: ReleasePlan = { ...DEPLOY_PLAN, stops: ["worker"] };
/** A release that moves the app alone: the api stays as it is. */
const APP_ALONE = {
  services: ["app"],
} satisfies Partial<ReleaseProps>;
/** A Git production on fernwood-labs/shop's production branch, as its review reads it. */
const GIT_REMOTE = {
  url: "https://github.com/fernwood-labs/shop.git",
  repositoryId: "41",
  keptAt: "2026-12-21T10:00:00Z",
  keptBy: "Zerops custodian",
  expiresAt: null,
  invalidSince: null,
  via: "token",
  githubAppId: null,
} as const;
/** HQ's ready preflight of `app` at v0.1.57's commit, with what tagging v0.1.57 there may start. */
const gitProduction = (workflows: ReadonlyArray<string>) =>
  ({
    ...APP_ALONE,
    rows: [RELEASE_ROWS[1]!],
    servicePlan: {
      hash: "b".repeat(64),
      vault: { state: "unknown", why: "git_production", gaps: [] },
      operations: [],
      tags: [
        {
          repo: "app",
          repository: "fernwood-labs/shop",
          repositoryId: "41",
          workflows,
          known: true,
        },
      ],
    },
    git: {
      attachment: {
        environmentId: HqEnvironmentId.make("env-fernwood-production"),
        createdAt: "2026-12-17T09:00:00Z",
        target: { kind: "git", branch: "production", delivery: "direct" },
      },
      delivery: {
        kind: "git",
        standing: "not-released",
        line: "Not released yet",
        version: undefined,
        activeVersion: undefined,
        queuedVersion: undefined,
        previousVersion: undefined,
        repositories: [],
        remotes: [{ repo: "app", url: GIT_REMOTE.url }],
        pushed: 0,
        total: 1,
        lastPushed: new Map(),
        nextActor: "person",
        nextAction: "Release",
        blocked: false,
        release: { allowed: true, reason: undefined, actions: ["release"] },
      },
      replaceTokenPermission: undefined,
      repositories: [
        { repository: "app", sha: SEVEN_E, remote: GIT_REMOTE, included: true, reason: undefined },
      ],
      preflight: [
        {
          repo: "app",
          ref: "refs/heads/production",
          before: null,
          sha: SEVEN_E,
          verdict: "ready",
          reason: null,
          checkedAt: "2026-12-21T10:00:00Z",
        },
      ],
    },
  }) satisfies Partial<ReleaseProps>;
/** A value the release's code reads that production's vault lacks, as its step stands. */
const lackingValue = (write: ReleaseValueWrite) =>
  ({
    state: "known",
    steps: [
      { id: "shared\u0000AUTH_SECRET", key: "AUTH_SECRET", holder: null, readers: ["app"], write },
    ],
    onSave: noop,
  }) as const;
/** Two values production's vault lacks: one for every app, one for one app's own vault. */
const twoValues = (shared: ReleaseValueWrite, own: ReleaseValueWrite) =>
  ({
    state: "known",
    steps: [
      {
        id: "shared\u0000AUTH_SECRET",
        key: "AUTH_SECRET",
        holder: null,
        readers: ["app", "api"],
        write: shared,
      },
      {
        id: "api\u0000SMTP_PASSWORD",
        key: "SMTP_PASSWORD",
        holder: "api",
        readers: ["api"],
        write: own,
      },
    ],
    onSave: noop,
  }) as const;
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
  tags: [],
};

/** What stands the same in every state of that release. */
const KEY_RELEASE = {
  servicePlan: KEY_PLAN,
  services: ["api", "shop"],
  production: {
    at: undefined,
    frontDoor: {
      service: "shop",
      host: "shop.acme.example",
      ownDomain: true,
      open: true,
    },
    parts: [
      { hostname: "api", version: "v0.1.56" },
      { hostname: "shop", version: "v0.1.56" },
    ],
  },
  environmentName: KEY_ENVIRONMENT,
  listed: ["api", "shop"],
  onReviewNew: noop,
} satisfies Partial<ReleaseProps>;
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
export const PLANT_ROWS = [
  {
    key: "w1",
    title: "Offer gift wrapping at checkout",
    change: { repository: "web", number: 12 },
    mateProjectId: "p-lark",
    mergedAt: minutesAgo(40),
    stage: "on-stage" as const,
    mine: true,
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
/** HQ's open gate on a change of Plant shop's release merged on GitHub in web alone. */
const PLANT_HALVES = "#5 merged in web, not in api";

const PLANT = {
  project: PLANT_SHOP,
  tag: "v0.4.2",
  fixer: "Lark",
  reader: PLANT_READER,
  seat: releaseSeat("stage", [
    ["web", "stage.plantshop.example"],
    ["api", "api.stage.plantshop.example"],
  ]),
  rows: PLANT_ROWS,
  services: ["web", "api"],
  replaces: { kind: "release", tag: "v0.4.1" },
  // The version the field holds is the one the slide names, as the app derives both from one value.
  version: {
    value: "0.4.2",
    onChange: noop,
    nextPatch: "v0.4.2",
    tags: ["v0.4.1"],
    suggestions: [{ tag: "v1.0.0", source: "web/package.json" }],
  },
  production: {
    at: minutesAgo(60 * 24 * 3),
    frontDoor: {
      service: "web",
      host: "plantshop.example",
      ownDomain: true,
      open: true,
    },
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
  standing: "rolling",
  standingAt: minutesAgo(1.2),
  parts: [],
  word: "Releasing",
  rollBack: false,
  effects: [],
  tags: [],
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

/** A place's parts as tiles, each serving at its host. */
function sitesOf(
  place: "stage" | "production",
  parts: ReadonlyArray<readonly [name: string, host: string]>,
): ChangeSites {
  return {
    place,
    changed: parts.map(([name, host]) => ({
      key: name,
      name,
      mark: "running",
      words: "Running",
      address: { url: `https://${host}`, host, groupId: "fernwood" },
    })),
    unchanged: [],
  };
}
/** Where a release can be looked at, under its sheet's title (`ReleaseSeat`). */
function releaseSeat(
  place: "stage" | "production",
  parts: ReadonlyArray<readonly [name: string, host: string]>,
): ReleaseSeatView {
  return place === "stage"
    ? { kind: "stage", sites: sitesOf(place, parts) }
    : { kind: "production", sites: sitesOf(place, parts) };
}
/** Production's tiles: from the press on, the release's tiles are Production's alone. */
const PLANT_LIVE = releaseSeat("production", [
  ["web", "plantshop.example"],
  ["api", "api.plantshop.example"],
]);
const FERNWOOD_STAGE: ReadonlyArray<readonly [name: string, host: string]> = [
  ["app", "app-616b-3000.prg1.zerops.app"],
  ["api", "api-616b-8080.prg1.zerops.app"],
];
const FERNWOOD_NEXT = releaseSeat("stage", FERNWOOD_STAGE);
const FERNWOOD_LIVE = releaseSeat("production", [
  ["app", "fernwood.example.com"],
  ["api", "api.fernwood.example.com"],
]);
/** No Stage: the release can be looked at nowhere before it goes out, and says so. */
const NO_STAGE: ReleaseSeatView = {
  kind: "missing",
  onAdd: noop,
  adding: false,
  press: { kind: "offered" },
};
/** Stage didn't deploy what goes out: its row's words, and Juno asked to fix it. */
const FERNWOOD_STAGE_FAILED: ReleaseSeatView = {
  kind: "stage",
  sites: sitesOf("stage", FERNWOOD_STAGE),
  trouble: { words: "Deploy failed", fix: { name: "Juno", onAsk: noop } },
};
/** Twelve parts on Stage, as the hardest project runs them. */
const STAGE_TWELVE = releaseSeat(
  "stage",
  [
    "app",
    "admin",
    "docs",
    "api",
    "auth",
    "search",
    "mail",
    "billing",
    "worker",
    "cron",
    "cache",
    "status",
  ].map((part) => [part, `${part}-616b-3000.prg1.zerops.app`] as const),
);
function Release({
  outcome = OFFERED,
  press = IDLE,
  onOpenChange,
  over,
  initialVersion = "0.1.57",
}: ReleaseSheet["props"]) {
  // Its press as the sheet's hook answers it for these facts (`releasePressState`).
  const gate = over?.gate ?? { allowed: true };
  const lacks =
    over?.values?.state === "known" &&
    over.values.steps.some((step) => step.write.kind !== "saved");
  const releasePress: ReleasePressState =
    (over?.press ?? press).kind === "running"
      ? { kind: "on-its-way" }
      : !gate.allowed
        ? { kind: "held", why: gate.reason }
        : over?.servicePlanPending === true
          ? { kind: "held", why: "Checking what can be released…" }
          : lacks
            ? { kind: "held", why: "Add its values first" }
            : { kind: "ready" };
  const outer = useReleaseLook();
  // The card's line as every door's card says it from the gate (`ReleaseCardFor`): while offered,
  // whether the reader may release and what Production runs.
  const replaced = over?.replaces ?? FERNWOOD_RUNS;
  const runs = replaced.kind === "release" ? replaced : undefined;
  const allowed = gate.allowed && (over?.permission ?? { allowed: true }).allowed;
  const line: ReleaseCardLine | null =
    outcome.kind !== "offered"
      ? null
      : allowed
        ? {
            who: "You can release",
            then: runs === undefined ? null : `Production runs ${runs.tag}`,
          }
        : { who: "You can't release", then: gate.allowed ? null : gate.reason };
  return (
    <ReleaseLookContext
      value={
        outer.kind === "card" && outer.line !== undefined
          ? outer
          : { kind: "card", onAll: outer.kind === "card" ? outer.onAll : noop, line }
      }
    >
      <ReleaseReviewView
        releasePress={releasePress}
        seat={outcome.kind === "offered" ? FERNWOOD_NEXT : FERNWOOD_LIVE}
        onOpenChange={onOpenChange}
        fixer="Juno"
        project={FERNWOOD}
        reader={RELEASE_READER}
        gate={{ allowed: true }}
        permission={{ allowed: true }}
        hasStage
        production={{
          at: minutesAgo(60 * 24 * 4),
          // The front door answers once the release is live: before, its step says where it opens.
          frontDoor: {
            service: "app",
            host: "fernwood.example.com",
            ownDomain: true,
            open: outcome.kind === "released" || outcome.kind === "superseded",
          },
          parts: [
            { hostname: "app", version: "v0.1.56" },
            { hostname: "api", version: "v0.1.56" },
          ],
        }}
        replaces={{ kind: "release", tag: "v0.1.56" }}
        started={outcome.kind === "offered" ? undefined : STARTED}
        now={NOW}
        onClose={noop}
        onFix={noop}
        onRelease={noop}
        outcome={outcome}
        press={press}
        rows={RELEASE_ROWS}
        services={["app", "api"]}
        tag={releaseTagOf(initialVersion)}
        version={{
          value: initialVersion,
          onChange: noop,
          nextPatch: "v0.1.57",
          tags: ["v0.1.56"],
          suggestions: [{ tag: "v1.0.0", source: "appdev/package.json" }],
        }}
        untold={[]}
        appId="fernwood"
        {...over}
      />
    </ReleaseLookContext>
  );
}

const FERNWOOD_RUNS = { kind: "release", tag: "v0.1.56" } as const;

/** Plant shop's release as its card in the conversation's head shows it, by state. */
export type PlantRelease =
  | "offered"
  | "pressed"
  | "releasing"
  | "releasingByBo"
  | "failed"
  | "released"
  | "notYours"
  | "value"
  | "noStage"
  | "stageFailed"
  | "many"
  | "manyTeam"
  | "halves";

const PLANT_CARD: Readonly<Record<PlantRelease, () => ReleaseSheet["props"]>> = {
  offered: () => ({ over: PLANT }),
  pressed: () => ({ over: PLANT, press: { kind: "running" } }),
  releasing: () => PLANT_RELEASING,
  releasingByBo: () => ({
    ...PLANT_RELEASING,
    over: {
      ...PLANT_RELEASING.over,
      started: { at: secondsAgo(152), by: { id: "bo", name: "Bo" } },
    },
  }),
  failed: () => PLANT_FAILED,
  released: () => ({
    outcome: { kind: "released", at: secondsAgo(8) },
    press: { kind: "done" },
    over: {
      ...PLANT,
      seat: PLANT_LIVE,
      started: { at: secondsAgo(188), by: "you" },
      steps: hqSteps(["done", "done", "done", "done"], secondsAgo(8)),
    },
  }),
  notYours: () => ({ over: { ...PLANT, ...NOT_RELEASER, others: THEIRS } }),
  value: () => ({ over: { ...PLANT, values: lackingValue({ kind: "none" }) } }),
  noStage: () => ({ over: { ...PLANT, seat: NO_STAGE } }),
  stageFailed: () => ({ over: { ...PLANT, seat: FERNWOOD_STAGE_FAILED } }),
  many: () => ({ over: { ...PLANT, rows: MANY_ROWS, seat: STAGE_TWELVE } }),
  manyTeam: () => ({
    over: {
      ...PLANT,
      ...NOT_RELEASER,
      others: THEIRS,
      rows: MANY_ROWS,
      seat: STAGE_TWELVE,
    },
  }),
  halves: () => ({ over: { ...PLANT, halves: PLANT_HALVES } }),
};

/**
 * Plant shop's release in one state, drawn as the card it stands in (`ReleaseCardFor`, which gives
 * it the line from its gate); alone, as a card with no line.
 */
export function PlantReleaseCard({
  state,
  onClose,
  onRelease = noop,
  onOpenChange = noop,
}: {
  readonly state: PlantRelease;
  readonly onClose: () => void;
  /** Opens a change it lists, as the app does. */
  readonly onOpenChange?: ReleaseProps["onOpenChange"];
  readonly onRelease?: () => void;
}) {
  const { over, ...props } = PLANT_CARD[state]();
  const outer = useReleaseLook();
  return (
    <ReleaseLookContext value={outer.kind === "card" ? outer : CARD_LOOK}>
      <Release {...props} onOpenChange={onOpenChange} over={{ ...over, onClose, onRelease }} />
    </ReleaseLookContext>
  );
}
const CARD_LOOK = { kind: "card", onAll: noop } as const;

/** A roll back's deploys as HQ's navigation brings them: all of the one Production, none measured yet. */
const PRODUCTION_JOB = {
  environment: "xyz-production",
  kind: "deploy",
  service: "app",
  sha: "96e2309".padEnd(40, "0"),
  job: "2",
  state: "queued",
  processId: null,
  behind: null,
  reason: null,
  sourceArchiveBytes: null,
} as const;
const QUEUED_ANSWER: HqDeployAnswer = {
  jobs: [
    {
      ...PRODUCTION_JOB,
      kind: "delta",
      service: null,
      services: ["worker"],
      job: "1",
      state: "building",
      processId: "process-1",
    },
    PRODUCTION_JOB,
    {
      ...PRODUCTION_JOB,
      service: "api",
      job: "3",
      reason:
        "Zerops is still changing a service of the production; the release goes on once it settles.",
    },
  ],
  note: null,
};

/** A release's sheet in one of its states: what `Release` is handed. */
interface ReleaseSheet {
  readonly id: string;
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

/** A release stopped at api's build, as the failed-build states share it. */
const FAILED_API = {
  kind: "failed",
  detail: "The deploy of api failed",
  services: ["api"],
  at: minutesAgo(1),
} as const;
const FAILED_STEPS = {
  steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(1)),
  onReviewNew: noop,
  rollout: "157",
  zeropsProject: "project-production",
} satisfies Partial<ReleaseProps>;
/** What production's way out reads (`useReleaseWayOut`): HQ's `cause` of api's job, its key now. */
const wayOutOf = (
  cause: string | undefined,
  options: {
    readonly job?: string;
    readonly running?: boolean;
    readonly keyInvalid?: boolean;
  } = {},
): ReleaseWayOut => {
  const job = options.job ?? "1570";
  return {
    facts: {
      production: true,
      inFlight: undefined,
      releasing: false,
      deploying: false,
      notCreated: false,
      key: { keyHeld: true, keyInvalid: options.keyInvalid === true },
      problems:
        cause === undefined
          ? []
          : [
              {
                code: cause,
                what: "",
                where: { appId: "app-fernwood", operationId: `deploy:${job}` },
                rule: { source: "hq", code: cause },
                next: { actor: "person", action: "" },
              },
            ],
      job: { id: job },
      again: { label: "v0.1.57", redeploys: [{ after: job }] },
      tag: "v0.1.57",
      mayRunAgain: true,
      runAgainHeld: undefined,
    },
    finding: cause,
    runAgain: {
      services: ["api"],
      running: options.running === true,
      refused: null,
      onRunAgain: noop,
    },
  };
};
/** The log the sheet opens for api's job, at its Zerops process (`deployLogTarget`). */
const API_LOG = () => ({
  projectId: "project-production",
  target: { jobId: "1570", processId: "process-1570", appVersionId: null },
});

const RUNNING_JOBS = [job57("app", "building"), job57("api", "queued")];
const FAILED_JOBS = [
  job57("app", "failed", {
    at: minutesAgo(3.4),
    endedAt: minutesAgo(2),
    reason: "Build failed: npm ERR! missing script: build",
  }),
];
/** v0.1.57 as HQ says it ended there: app's build failed. */
const FAILED_57 = tagged57({
  standing: "failed",
  standingAt: minutesAgo(2),
  failure: {
    word: "failed",
    at: minutesAgo(2),
    why: null,
    parts: [{ service: "app", why: "Build failed: npm ERR! missing script: build" }],
    failed: ["app"],
    uncreated: null,
    last: true,
    over: false,
  },
  parts: [
    {
      service: "app",
      word: "failed",
      why: "Build failed: npm ERR! missing script: build",
      job: "job-app",
    },
  ],
  failedEntries: [{ service: "app", commit: SEVEN_E }],
});

/** HQ's deploy jobs of that release: one it left because the part already runs the commit, one it ended for the creation. */
const KEY_DEPLOYS = [
  deployOf("api", "live", { reason: "api already runs it", endedAt: secondsAgo(25) }),
  deployOf("shop", "refused", {
    reason: "The release creation prerequisite did not resolve successfully; review a new release.",
    endedAt: secondsAgo(25),
  }),
];

const PLANT_RELEASING: ReleaseSheet["props"] = {
  outcome: { kind: "releasing" },
  press: { kind: "done" },
  over: {
    ...PLANT,
    seat: PLANT_LIVE,
    started: { at: secondsAgo(152), by: "you" },
    steps: hqSteps(["done", "now", "next", "next"]),
    progress: {
      creation: undefined,
      deploys: [
        deployOf("web", "live", { at: secondsAgo(152), endedAt: secondsAgo(48) }),
        deployOf("api", "building", { at: secondsAgo(48) }),
      ],
    },
  },
};
const PLANT_FAILED: ReleaseSheet["props"] = {
  outcome: { kind: "failed", error: "Health check: no answer after 60 s" },
  press: { kind: "done" },
  over: {
    ...PLANT,
    seat: PLANT_LIVE,
    started: { at: secondsAgo(240), by: "you" },
    steps: hqSteps(["done", "failed", "next", "next"], secondsAgo(60)),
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
    // Its failed step's way out, as production's Work page reads it: never a dead end.
    wayOut: wayOutOf("deploy_failed"),
    onReviewNew: noop,
  },
};
/** A release that carries one commit no change landed, its author HQ's operator. */
const OPERATOR_COMMIT = {
  count: 1,
  atLeast: false,
  list: {
    state: "known",
    rows: [
      {
        key: "2e1a09e04c",
        title: "Write build addresses in the /git/<org>/<app>/<repo>.git form",
        change: undefined,
        commit: { repository: "group", sha: "2e1a09e04c7d3b9a1f6e", author: "HQ operator" },
        mateProjectId: undefined,
        mergedAt: undefined,
        stage: "none",
        sub: "",
      },
    ],
  },
} as const;
/** v0.1.57 gone live: production created its database and runs app's new commit. */
const RELEASED_OVER = {
  steps: hqSteps(["done", "done", "done", "done"], secondsAgo(188)),
  ...APP_ALONE,
  rollBackTo: "v0.1.56",
  onRollBack: noop,
  servicePlan: CREATION_PLAN,
  started: { at: secondsAgo(422), by: "you" },
  progress: {
    creation: creationOf("created", { at: secondsAgo(422), endedAt: secondsAgo(292) }),
    deploys: [deployOf("app", "live", { at: secondsAgo(292), endedAt: secondsAgo(188) })],
  },
} satisfies Partial<ReleaseProps>;
/** The release's tag push to GitHub, as its review names it (`ReleaseServicePlan.tags`). */
const TAG_PUSH = { repo: "app", repository: "fernwood-labs/shop", repositoryId: "41" } as const;
/** v0.1.57's tag in `app`, as HQ records its publication. */
const tagPublication = (
  state: "pending" | "pushed" | "refused" | "deleted" | "moved",
  reason: string | null = null,
) => ({
  repo: "app",
  sha: SEVEN_E,
  github: {
    repositoryId: "41",
    fullName: "fernwood-labs/shop",
    state,
    reason,
    at: secondsAgo(180),
    askedBy: null,
  },
});
const releasedTags = (
  recorded: ReadonlyArray<ReturnType<typeof tagPublication>>,
  refused?: { readonly repo: string; readonly reason: string },
): ReleaseSheetTags => ({
  recorded,
  pushing: new Set(),
  refused,
  mayPush: true,
  onPushAgain: noop,
});
const RELEASE_SHEETS = [
  { id: "p65-ready", props: { over: PLANT } },
  {
    id: "release-outside-commit",
    props: { over: { ...PLANT, rows: [], outside: OPERATOR_COMMIT, onOpenChange: noop } },
  },
  { id: "untold-part", props: { over: { ...PLANT, untold: ["api"] } } },
  { id: "release-halves", props: { over: { ...PLANT, halves: PLANT_HALVES } } },
  { id: "p66-releasing", props: PLANT_RELEASING },
  { id: "p98-failed", props: PLANT_FAILED },
  {
    id: "release-reading",
    props: { over: { changesPending: true, expected: 2, servicePlanPending: true } },
  },
  { id: "release", props: {} },
  {
    id: "release-one",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, rows: [RELEASE_ROWS[1]!] },
    },
  },
  {
    id: "release-create",
    props: { over: { ...APP_ALONE, servicePlan: CREATION_PLAN } },
  },
  {
    id: "release-creates-two",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: {
          ...CREATION_PLAN,
          operations: [
            CREATE_DB,
            {
              ...CREATE_DB,
              service: "saves",
              settings: { hostname: "saves", type: "nodejs@24", mode: "NON_HA" },
            },
            { kind: "deploy", service: "app", sha: SEVEN_E },
          ],
        },
      },
    },
  },
  { id: "release-containers", props: { over: { servicePlan: CONTAINERS_PLAN } } },
  { id: "release-by-hand", props: { over: { ...APP_ALONE, servicePlan: BY_HAND_PLAN } } },
  { id: "release-stops", props: { over: { servicePlan: STOPS_PLAN } } },
  {
    id: "release-tag-workflows",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: {
          ...DEPLOY_PLAN,
          tags: [{ ...TAG_PUSH, workflows: ["release.yml", "publish.yml"], known: true }],
        },
      },
    },
  },
  {
    id: "release-git-tag-workflows",
    props: { over: gitProduction(["release.yml", "publish.yml"]) },
  },
  { id: "release-git-tag-quiet", props: { over: gitProduction([]) } },
  {
    id: "release-tag-quiet",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: { ...DEPLOY_PLAN, tags: [{ ...TAG_PUSH, workflows: [], known: true }] },
      },
    },
  },
  {
    id: "release-create-reading",
    props: { over: { servicePlanPending: true } },
  },
  {
    id: "release-reading-working",
    props: { over: { servicePlanPending: true, servicePlanWait: "working" } },
  },
  {
    id: "release-reading-unanswered",
    props: {
      over: {
        gate: { allowed: false, reason: KIT_RELEASE_REFUSALS.noAnswer },
        servicePlanFailure: KIT_RELEASE_REFUSALS.noAnswer,
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-plan-unreadable",
    props: {
      over: {
        gate: { allowed: false, reason: "The production plan changed. Review it again." },
        servicePlanFailure: "The production plan changed. Review it again.",
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-head-moved",
    props: { over: { rows: [...RELEASE_ROWS, HEAD_MOVED_ROW], servicePlanPending: true } },
  },
  {
    id: "release-moved-again",
    props: {
      over: {
        rows: [...RELEASE_ROWS, HEAD_MOVED_ROW],
        gate: { allowed: false, reason: MOVED_AGAIN },
        servicePlanFailure: MOVED_AGAIN,
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-press-moved",
    props: {
      press: {
        kind: "refused",
        reason: "What goes out changed since it was reviewed. Review it again.",
        code: "candidate_moved",
      },
      over: { onReviewNew: noop, onRetryServicePlan: noop },
    },
  },
  {
    id: "release-group-unread",
    props: {
      over: {
        gate: { allowed: false, reason: GROUP_UNREAD },
        servicePlanFailure: GROUP_UNREAD,
        onRetryServicePlan: noop,
      },
    },
  },
  {
    id: "release-blocked-gate",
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
    id: "release-code-unpinned",
    props: {
      over: {
        gate: { allowed: false, reason: "the review of the release blocks it." },
        problems: [
          {
            code: "release_code_unpinned",
            what: "mailpit creation has an unsupported or unpinned code source; include this runtime's main commit, or correct its tier in 4 — Small Production/import.yaml.",
            where: {
              appId: "app-tea",
              repo: "recipe",
              head: "4f1c2a9e0b7d",
              tier: "production",
              file: "4 — Small Production/import.yaml",
              releaseTag: "v0.1.0",
              service: "mailpit",
            },
            rule: { source: "hq", code: "release_code_unpinned" },
            next: {
              actor: "author",
              action:
                "Include this runtime's main commit, or correct its production tier, then review the new head.",
            },
          },
        ],
      },
    },
  },
  {
    id: "release-blocked-permission",
    props: { over: { ...NOT_RELEASER, others: THEIRS } },
  },
  {
    id: "release-limited-zerops",
    props: { over: { ...LIMITED, others: THEIRS } },
  },
  {
    id: "release-nobody",
    props: { over: { ...LIMITED, others: { kind: "nobody" } } },
  },
  {
    id: "release-nothing",
    props: {
      over: { gate: { allowed: false, reason: KIT_RELEASE_REFUSALS.nothingMerged }, rows: [] },
    },
  },
  {
    id: "release-value-lacking",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "none" }) },
    },
  },
  {
    id: "release-value-saving",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "saving" }) },
    },
  },
  {
    id: "release-value-failed",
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
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: lackingValue({ kind: "saved" }) },
    },
  },
  {
    id: "release-value-left-empty",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: DEPLOY_PLAN,
        values: lackingValue({ kind: "saved", empty: true }),
      },
    },
  },
  {
    id: "release-values-two",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: DEPLOY_PLAN,
        values: twoValues({ kind: "saved" }, { kind: "none" }),
      },
    },
  },
  {
    id: "release-values-unread",
    props: {
      over: {
        ...APP_ALONE,
        servicePlan: DEPLOY_PLAN,
        values: {
          state: "unread",
          words: "Production's vault could not be read, so this release may miss a value",
        },
      },
    },
  },
  {
    id: "release-value-reading",
    props: {
      over: { ...APP_ALONE, servicePlan: DEPLOY_PLAN, values: { state: "reading" } },
    },
  },
  {
    id: "release-unreviewed",
    props: { onOpenChange: noop, over: { rows: [...RELEASE_ROWS, UNREVIEWED_ROW] } },
  },
  {
    id: "release-many",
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
    props: { over: { replaces: { kind: "first" } } },
  },
  { id: "release-no-stage", props: { over: { seat: NO_STAGE } } },
  { id: "release-stage-failed", props: { over: { seat: FERNWOOD_STAGE_FAILED } } },
  {
    id: "release-many-mates",
    props: { onOpenChange: noop, over: { rows: MANY_ROWS, seat: STAGE_TWELVE } },
  },
  {
    id: "release-zerops-address",
    props: {
      over: {
        production: {
          at: minutesAgo(60 * 24 * 4),
          frontDoor: {
            service: "app",
            host: "app-3dae-3000.prg1.zerops.app",
            ownDomain: false,
            open: false,
          },
          parts: [
            { hostname: "app", version: "v0.1.56" },
            { hostname: "api", version: "v0.1.56" },
          ],
        },
      },
    },
  },
  {
    id: "release-version",
    props: { initialVersion: "1.0.0" },
  },
  {
    id: "release-version-invalid",
    props: { initialVersion: "0.1.56" },
  },
  {
    id: "release-pressed",
    props: {
      outcome: { kind: "releasing", progress: "Preparing v0.1.57" },
      press: { kind: "running" },
      over: { started: { at: secondsAgo(1), by: "you" } },
    },
  },
  {
    id: "release-create-running",
    props: {
      outcome: { kind: "releasing" },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        effects: [{ kind: "create", service: "db", type: "postgresql@18", state: "pending" }],
        started: { at: secondsAgo(100), by: "you" },
        progress: { creation: creationOf("creating", { at: secondsAgo(100) }), deploys: [] },
      },
    },
  },
  {
    id: "release-running-steps",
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
    props: {
      outcome: { kind: "failed", detail: "Its production deploy failed", services: [] },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(65)),
        ...APP_ALONE,
        servicePlan: CREATION_PLAN,
        effects: [{ kind: "create", service: "db", type: "postgresql@18", state: "failed" }],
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
    props: {
      outcome: { kind: "failed", detail: "Its production deploy failed", services: ["shop"] },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(41.7)),
        ...KEY_RELEASE,
        started: { at: minutesAgo(42), by: { id: "dana", name: "Dana" } },
        progress: {
          creation: creationOf("failed", {
            reason: KEY_WIDENED,
            deployKey: "widened",
            services: ["cache"],
            at: minutesAgo(42),
            endedAt: minutesAgo(41.7),
          }),
          deploys: KEY_DEPLOYS,
        },
        keyRenewal: { run: { kind: "none" }, onRenew: noop },
        wayOut: wayOutOf(undefined, { keyInvalid: true }),
      },
    },
  },
  {
    id: "release-reopened",
    props: {
      outcome: releaseOutcome57(FAILED_57),
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(2)),
        progress: progressOfJobs(FAILED_JOBS),
        onReviewNew: noop,
      },
    },
  },
  {
    id: "release-key-deploy",
    props: {
      outcome: { kind: "failed", detail: "The deploy of app failed", services: ["app"] },
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], secondsAgo(40)),
        environmentName: KEY_ENVIRONMENT,
        keyRenewal: { run: { kind: "none" }, onRenew: noop },
        wayOut: wayOutOf(undefined, { keyInvalid: true }),
        progress: {
          creation: undefined,
          deploys: [
            deployOf("app", "refused", {
              reason: `${KEY_ENVIRONMENT}'s deploy token no longer answers; renew it in Zerops Mate`,
              deployKey: "dead",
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
    props: {
      outcome: releaseOutcome57(tagged57()),
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        progress: progressOfJobs(RUNNING_JOBS),
        started: { at: minutesAgo(1.2), by: { id: "dana", name: "Dana" } },
      },
    },
  },
  {
    id: "releasing-values-added",
    props: {
      outcome: releaseOutcome57(tagged57()),
      press: { kind: "done" },
      over: {
        steps: hqSteps(["now", "next", "next", "next"]),
        progress: progressOfJobs(RUNNING_JOBS),
        started: { at: minutesAgo(1.2), by: "you" },
        values: twoValues({ kind: "saved" }, { kind: "saved" }),
      },
    },
  },
  {
    id: "release-late",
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
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: RELEASED_OVER,
    },
  },
  {
    id: "released-tag-pushed",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: { ...RELEASED_OVER, tags: releasedTags([tagPublication("pushed")]) },
    },
  },
  {
    id: "released-tag-refused",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: {
        ...RELEASED_OVER,
        tags: releasedTags([tagPublication("refused", "GitHub already has v0.1.57 at 85a654c")]),
      },
    },
  },
  {
    id: "released-tag-push-refused",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: {
        ...RELEASED_OVER,
        tags: releasedTags([tagPublication("refused", "GitHub already has v0.1.57 at 85a654c")], {
          repo: "app",
          reason: "GitHub has this tag already, or Mate is pushing it now.",
        }),
      },
    },
  },
  {
    id: "released-tag-gone",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: {
        ...RELEASED_OVER,
        tags: releasedTags([
          tagPublication("deleted"),
          {
            ...tagPublication("moved", "85a654c0d1e2f3a4b5c6d7e8f90a1b2c3d4e5f60"),
            repo: "api",
          },
        ]),
      },
    },
  },
  {
    id: "released-tag-reader",
    props: {
      outcome: { kind: "released", at: minutesAgo(3) },
      press: { kind: "done" },
      over: {
        ...RELEASED_OVER,
        tags: {
          ...releasedTags([tagPublication("refused", "GitHub already has v0.1.57 at 85a654c")]),
          mayPush: false,
        },
      },
    },
  },
  {
    id: "release-failed",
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
    props: {
      outcome: releaseOutcome57(FAILED_57),
      press: { kind: "done" },
      over: {
        steps: hqSteps(["failed", "next", "next", "next"], minutesAgo(2)),
        progress: progressOfJobs(FAILED_JOBS),
        onReviewNew: noop,
      },
    },
  },
  {
    // Zerops paused new builds: the build never started, so Run again leads and no Mate is asked;
    // Copy details holds the record for support, Zerops' answer included.
    id: "release-build-paused",
    props: {
      outcome: FAILED_API,
      press: { kind: "done" },
      over: {
        ...FAILED_STEPS,
        wayOut: wayOutOf("deploy_not_built"),
        // Its job has a version and no process: `deployLogTarget` gives it no log to open.
        logOf: () => undefined,
        progress: {
          creation: undefined,
          deploys: [
            deployOf("api", "failed", {
              reason: "Zerops paused new builds, so this one didn't start; Run again builds it",
              job: "1570",
              serviceId: "service-api",
              appVersionId: "version-1570",
              zerops: {
                words: null,
                status: 503,
                error: { code: "createProcessPaused" },
                request: { method: "PUT", path: "/app-version/version-1570/build-and-deploy" },
              },
              at: minutesAgo(3),
              endedAt: minutesAgo(1),
            }),
          ],
        },
      },
    },
  },
  {
    // The build failed in the code: the reader's own Mate first, its log, Run again quiet.
    id: "release-build-failed-code",
    props: {
      outcome: FAILED_API,
      press: { kind: "done" },
      over: {
        ...FAILED_STEPS,
        wayOut: wayOutOf("deploy_failed"),
        logOf: API_LOG,
        progress: {
          creation: undefined,
          deploys: [
            deployOf("api", "failed", {
              reason: 'Command "npm run build" failed with exit code 1',
              job: "1570",
              serviceId: "service-api",
              appVersionId: "version-1570",
              processId: "process-1570",
              at: minutesAgo(3),
              endedAt: minutesAgo(1),
            }),
          ],
        },
      },
    },
  },
  {
    // A Run again of a paused build that then failed in the code: the release reads the Run
    // again's own job, its reason and its handles, never the first failure's.
    id: "release-run-again-failed",
    props: {
      outcome: FAILED_API,
      press: { kind: "done" },
      over: {
        ...FAILED_STEPS,
        rollout: "157",
        wayOut: wayOutOf("deploy_failed", { job: "1574" }),
        logOf: API_LOG,
        progress: {
          creation: undefined,
          deploys: [
            deployOf("api", "failed", {
              reason: 'Command "npm ci" failed with exit code 1',
              job: "1574",
              serviceId: "service-api",
              appVersionId: "version-1574",
              processId: "process-1574",
              at: minutesAgo(2),
              endedAt: secondsAgo(20),
            }),
          ],
        },
      },
    },
  },
  {
    id: "release-build-paused-running",
    props: {
      outcome: FAILED_API,
      press: { kind: "done" },
      over: {
        ...FAILED_STEPS,
        wayOut: wayOutOf("deploy_not_built", { running: true }),
        progress: {
          creation: undefined,
          deploys: [
            deployOf("api", "failed", {
              reason: "Zerops paused new builds, so this one didn't start; Run again builds it",
              endedAt: minutesAgo(1),
            }),
          ],
        },
      },
    },
  },
  {
    id: "release-deploy-refused",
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
    props: {
      outcome: releaseOutcome57(
        tagged57({
          standing: "refused",
          standingAt: minutesAgo(3),
          failure: {
            word: "not_sent",
            at: minutesAgo(3),
            why: "api: Zerops refused the deploy token",
            parts: [],
            failed: [],
            uncreated: null,
            last: true,
            over: false,
          },
        }),
      ),
      press: { kind: "done" },
      over: { steps: hqSteps(["done", "done", "done", "failed"], minutesAgo(3)) },
    },
  },
  {
    id: "release-stalled-unknown",
    props: {
      outcome: releaseOutcome57(
        tagged57({
          standing: "not_known",
          standingAt: minutesAgo(3),
          failure: {
            word: "not_known",
            at: minutesAgo(3),
            why: null,
            parts: [],
            failed: [],
            uncreated: null,
            last: true,
            over: false,
          },
        }),
      ),
      press: { kind: "done" },
      over: { steps: hqSteps(["done", "done", "done", "failed"], minutesAgo(3)) },
    },
  },
  {
    id: "release-superseded",
    props: {
      outcome: { kind: "superseded", by: "v0.1.58", live: "v0.1.58" },
      press: { kind: "done" },
    },
  },
] as const satisfies ReadonlyArray<ReleaseSheet>;

type ReleaseId = (typeof states.states)[number]["id"];

/** A sheet whose tiles open beside the conversation through the viewer's session. */
const withSession = (sheet: ReactElement): EvidenceFixture<ChangeReviewStageProps> => ({
  kind: "evidence",
  evidence: organizationEvidence,
  props: { sheet },
});

export const releaseReviewFixtures = {
  ...(Object.fromEntries(
    RELEASE_SHEETS.map((sheet) => [
      sheet.id,
      // Its service tiles open beside the conversation through the viewer's session.
      {
        kind: "evidence",
        evidence: organizationEvidence,
        props: {
          sheet: <Release {...sheet.props} />,
        },
      },
    ]),
  ) as Record<(typeof RELEASE_SHEETS)[number]["id"], EvidenceFixture<ChangeReviewStageProps>>),
  // Pressed here: HQ answered before it planned the release, then listed its jobs and its note.
  "releasing-left-out": {
    kind: "evidence",
    evidence: organizationWith({
      projectIds: ["shop-mate", "shop-production"],
      environments: [
        projectFixtureEnvironment("shop-production", "production", "Production", 1, RUNNING_JOBS),
      ],
      rollouts: [
        {
          id: "158",
          planned: true,
          note: "HQ could not stop worker: this service cannot be stopped",
        },
      ],
    }),
    props: {
      sheet: (
        <Release
          outcome={releaseOutcome57(tagged57())}
          over={{
            steps: hqSteps(["now", "next", "next", "next"]),
            progress: progressOfJobs(RUNNING_JOBS),
            started: { at: minutesAgo(1.2), by: "you" },
          }}
          press={{
            kind: "done",
            deploys: { jobs: [], note: null, planned: false, rollout: "158" },
            rollout: { appId: "shop", cause: "release", ref: "v0.1.57" },
          }}
        />
      ),
    },
  },
  rollback: withSession(<Rollback />),
  "rollback-containers": withSession(<Rollback effects={TURNS_BACK} />),
  "rollback-containers-unread": withSession(<Rollback effects={TURNS_BACK_UNREAD} />),
  "rollback-by-hand": withSession(<Rollback effects={LEAVES_BY_HAND} />),
  "rollback-stops": withSession(<Rollback effects={STOPS_WORKER} />),
  "rollback-comparing": withSession(
    <Rollback comingBack={{ state: "reading" }} leaving={{ state: "reading" }} />,
  ),
  "rollback-uncompared": withSession(
    <Rollback
      comingBack={{ state: "failed", reason: "There is no such commit." }}
      leaving={{ state: "failed", reason: "There is no such commit." }}
      untold={["web"]}
    />,
  ),
  "rollback-no-access": withSession(<Rollback others={THEIRS} permission={NOT_ROLLBACKER} />),
  "rollback-limited": withSession(
    <Rollback others={THEIRS} permission={{ allowed: false, reason: rollbackersOnly(2) }} />,
  ),
  "rollback-nobody": withSession(
    <Rollback
      others={{ kind: "nobody" }}
      permission={{ allowed: false, reason: rollbackersOnly(1) }}
    />,
  ),
  "rolled-back": withSession(
    <Rollback
      outcome={{ kind: "released", at: minutesAgo(2) }}
      press={{ kind: "done" }}
      steps={hqSteps(["done", "done", "done", "done"], secondsAgo(120))}
    />,
  ),
  "rollback-deploy-answer": withSession(
    <Rollback
      press={{ kind: "done", deploys: QUEUED_ANSWER }}
      outcome={{ kind: "releasing" }}
      untold={["app"]}
    />,
  ),
} satisfies Record<ReleaseId, ChangeReviewStageProps | EvidenceFixture<ChangeReviewStageProps>>;
