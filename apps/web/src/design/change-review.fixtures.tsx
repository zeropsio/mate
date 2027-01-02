/**
 * A change's review for `change-review.flow.tsx`: the views the app runs, over what HQ recorded of a
 * made-up change (`@t3tools/client-runtime/zerops/__fixtures__/changeReview`). Its description's
 * pictures are the account's rows, read as the app reads them.
 */
import type { ReactElement } from "react";
import { ZeropsUserId } from "@t3tools/contracts";
import type { CrewTask } from "@t3tools/contracts";
import type { HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import type { FlowPullRequest, LandedRelease } from "@t3tools/client-runtime/zerops";
import type { WorkNextRelease } from "@t3tools/client-runtime/zerops/work/workCard";
import {
  kitComment,
  kitDrop,
  KIT_CHANGE,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import {
  REVIEW_LONG,
  REVIEW_NOT_RECORDED,
  REVIEW_READ_19,
  REVIEW_READ_3,
  REVIEW_RECIPE,
  REVIEW_WIDE,
  reviewChange,
  reviewCrewTask,
  kitDescription,
  reviewPictures,
  reviewRecipeRead,
  type ReviewReadout,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";

import {
  ChangeReviewView,
  type ChangeReviewViewProps,
} from "~/components/zerops/review/ZeropsChangeReview";
import { CrewTryPress } from "~/components/zerops/crew/CrewTryIt";
import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "~/components/WorkspaceBreadcrumb";
import type { ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import type states from "./change-review.states";
import { minutesAgo, NOW } from "./time.fixtures";

const noop = () => {};

const TALK: ReadonlyArray<HqChangeComment> = [
  kitComment(
    1,
    "u-ada",
    "Does the page still load when the database is down? That is when I'd open it.",
    95,
  ),
  kitComment(
    2,
    "u-wren",
    "It does: the uptime and the version come from the process, and the requests card says it could not read them.",
    41,
  ),
];

const comments = (state: ChangeDiscussion["state"]): ChangeDiscussion => ({ state, retry: noop });

/** The organization's members by their Zerops user id. */
const MEMBERS = { "u-ada": "Ada", "u-wren": "Wren" };
const TALKING = comments({ kind: "read", comments: TALK });
const READING = { kind: "reading" } as const;
const UNREAD = { kind: "failed", reason: "No answer right now." } as const;

/** The page's trail, as the app draws it over a change's title. */
const TRAIL = (
  <WorkspaceBreadcrumb ariaLabel="Zerops breadcrumb" className="min-w-0">
    <WorkspaceBreadcrumbItem>Overview</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>Fernwood</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>#2</WorkspaceBreadcrumbItem>
  </WorkspaceBreadcrumb>
);

const NONE_LANDED: ReadonlyArray<LandedRelease> = [];

function Change({
  over,
  described,
  readout,
  open,
  conversation = TALKING,
  frame,
  by,
  standing,
  back,
  titleId,
  onClose = noop,
  landed = NONE_LANDED,
  next,
  delivery,
  confirmsDrop,
}: {
  /** The Stages a merge feeds. */
  readonly delivery?: NonNullable<ChangeReviewViewProps["sources"]>["delivery"];
  /** Opened on Drop's question. */
  readonly confirmsDrop?: true;
  readonly over?: Partial<FlowPullRequest>;
  /** The releases that landed in Production, with what each took live and took out. */
  readonly landed?: ReadonlyArray<LandedRelease>;
  /** The application's next release. */
  readonly next?: WorkNextRelease;
  /** Who HQ recorded it is by and where each repository landed, over the reader's own change. */
  readonly by?: Partial<Pick<HqChange, "authorUserId" | "merge" | "work" | "repos">>;
  readonly described?: boolean;
  readonly readout?: ReviewReadout;
  readonly open?: ReadonlyArray<string>;
  readonly conversation?: ChangeDiscussion;
  readonly frame?: ChangeReviewViewProps["frame"];
  readonly standing?: Parameters<typeof reviewChange>[0]["standing"];
} & Partial<Pick<ChangeReviewViewProps, "back" | "titleId" | "onClose">>) {
  const change = reviewChange({ over, described, readout, standing });
  const detail =
    by === undefined || change.record === undefined
      ? change.record
      : { ...change.record, change: { ...change.record.change, ...by } };
  return (
    <ChangeReviewView
      back={back}
      comments={conversation}
      confirmsDrop={confirmsDrop && detail ? kitDrop(detail.change) : undefined}
      commits={change.commits}
      detail={detail}
      diffs={{ diffOf: change.diffOf }}
      frame={frame}
      sources={{
        mate: { id: KIT_CHANGE.mateProjectId, name: "Nova", tint: "slate" },
        people: MEMBERS,
        pictures: {},
        delivery,
        nextRelease: next,
        releasesLanded: landed,
        atWork: null,
        links: undefined,
        copyAt: undefined,
        pausedRepos: [],
        related: [],
      }}
      now={NOW}
      onClose={onClose}
      titleId={titleId}
      onReadAgain={change.readout.kind === "failed" ? noop : undefined}
      onOpenRun={change.item.description === undefined ? undefined : noop}
      openFiles={open}
      openFold="conversation"
      reading={change.readout.kind === "reading"}
      trail={frame === "page" ? TRAIL : undefined}
      viewerId="u-ada"
    />
  );
}

/** A Draft's review as the conversation's tasks panel shows it, with the way back to its list. */
export function TaskReviewFixture({
  number,
  title,
  draft,
  titleId,
  onBack,
  onClose,
}: {
  readonly number: number;
  readonly title: string;
  /** It waits for Accept, else for Merge. */
  readonly draft: boolean;
  readonly titleId: string | undefined;
  readonly onBack: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Change
      back={{ label: "Tasks", onPress: onBack }}
      by={{
        work: {
          key: `c:${String(number)}`,
          title,
          state: draft ? "making" : "checked",
          stands: null,
        },
      }}
      onClose={onClose}
      over={{ number, title }}
      standing={draft ? "readyMergeFirst" : undefined}
      titleId={titleId}
    />
  );
}

const NO_CONFLICTS: ReadonlyArray<string> = [];

/** A reviewer's verdict on Juno's piece, as the sheet heads it, and Wren's notes folded under it. */
const reviewed = (sentBack: boolean) => ({
  head: sentBack ? "Wren sent it back." : "Wren checked it.",
  note: sentBack
    ? "The camera still jumps when the sky changes."
    : "The camera eases between seasons, and the sky follows.",
  sentBack,
  notes: {
    title: "Wren's notes",
    report: sentBack
      ? "Switched seasons ten times at 60 fps: the camera jumps on every sky change."
      : "Switched seasons ten times at 60 fps: no jump, and the sky blends in 400 ms.",
  },
});

/** Juno's piece built again after Wren sent it back: the send-back is its history's now. */
const REBUILT_HISTORY = [
  { words: "Planned by Nell", at: "2026-11-06T13:40:00.000Z" },
  { words: "Accepted into the plan", at: "2026-11-06T13:41:00.000Z" },
  { words: "Sent back by Wren", at: "2026-11-06T13:52:00.000Z" },
  { words: "Built by Juno", at: "2026-11-06T14:01:00.000Z" },
];

function Crew({
  over,
  conflicts = NO_CONFLICTS,
  review,
  history = [],
  untried,
  works,
  refused,
  crew,
}: {
  /** Its crew judges it and adds it by itself. */
  readonly crew?: Pick<
    Parameters<typeof CrewTaskReviewView>[0],
    "judges" | "addsItself" | "builtMs" | "lead"
  >;
  /** Why its last Accept was refused. */
  readonly refused?: string;
  /** Its work cannot be tried now: *Try it* beside Accept stands off. */
  readonly untried?: true;
  /** Its builder's turn runs, so its work cannot go in yet. */
  readonly works?: true;
  readonly over?: Partial<CrewTask>;
  readonly conflicts?: ReadonlyArray<string>;
  readonly review?: ReturnType<typeof reviewed>;
  readonly history?: ReadonlyArray<{ readonly words: string; readonly at: string }>;
}) {
  return (
    <CrewTaskReviewView
      {...crew}
      acceptWaits={works ? { disabled: true, line: "Juno is working on it" } : null}
      conflicts={conflicts}
      review={review}
      tryIt={
        untried ? (
          <CrewTryPress
            enabled={false}
            handle="juno"
            off="Theo's work can't be opened now"
            onPress={noop}
            title="Ease the camera"
          />
        ) : undefined
      }
      face={{ name: "Juno", tint: "sky", face: "idle" }}
      history={history}
      mateName="Fen"
      onAsk={noop}
      onClose={noop}
      onLand={noop}
      piece={{ at: 2, of: 4 }}
      press={refused === undefined ? { kind: "idle" } : { kind: "refused", reason: refused }}
      reader={{ person: { id: "u-dana", name: "Dana" }, now: NOW, clock: () => "14:04" }}
      task={reviewCrewTask(over)}
    />
  );
}

/** A piece's brief as a lead writes one: what to build, its parts as a list, and its limits. */
const LONG_BRIEF = `The list of teas gets its filters, so a reader finds one without scrolling through all of them.

- **Taste and price** (\`TeaFilters\` in \`src/teas/filters.tsx\`): a reader picks as many tastes as they like and one price range. Beside each choice stands how many teas it leaves.
- **The address holds them.** A filter written to the address bar opens again from a shared link, and Back takes the last one off.
- **Nothing found** says which filter to take off first, with a press that does it.
- The sort by price stays as it is.

Same limits as piece 1: the list's own folder only, no change to how a tea is stored. Run the tests of what you changed. Report in five lines, with one picture of the filters on a phone.`;

/** Two readers judge the piece, `now` or once it is checked, and its crew adds it by itself. */
const CREW_JUDGES = (now: boolean) =>
  ({
    addsItself: true,
    judges: { id: "dora", name: "Dora and Filip", tint: "olive", now, words: "" },
  }) as const;

export interface ChangeReviewStageProps {
  /** Drawn as the change's own page, a window's height, rather than as the work's sheet. */
  readonly page?: true;
  readonly sheet: ReactElement;
}

const orgId = "change-review-fixture";

/**
 * The change's description, its pictures in the person's account as HQ hands them over, `after`
 * ms from the first frame.
 */
function described(
  sheet: (description: string) => ReactElement,
  options: Parameters<typeof kitDescription>[0] & { readonly after?: number } = {},
  page?: true,
): EvidenceFixture<ChangeReviewStageProps> {
  const description = kitDescription(options);
  const pictures = reviewPictures(orgId, description, options.after);
  const evidence: FlowEvidence = {
    viewer: {
      user: { id: ZeropsUserId.make("u-ada"), email: "ada@example.test" },
      activeOrganization: {
        id: orgId,
        name: "Acme",
        membershipId: "change-review-member",
        roleCode: "OWNER",
        canCreateProjects: true,
      },
    },
    account: { orgId, commits: pictures.commits },
    arrivals: pictures.arrivals,
  };
  return {
    kind: "evidence",
    props: { ...(page === undefined ? {} : { page }), sheet: sheet(description) },
    evidence,
  };
}

const PR_14 = {
  number: 14,
  url: "https://github.com/acme/tea-shop/pull/14",
  checks: "passing",
} as const;

/** One of a change's two repositories merged, on GitHub outside Mate or by Mate's Merge. */
const landed = (repo: string, outside: boolean) =>
  ({
    repo,
    head: (outside ? "a" : "b").repeat(40),
    mergedSha: (outside ? "c" : "d").repeat(40),
    landedHead: (outside ? "a" : "b").repeat(40),
    mergeability: "already_merged",
    behind: false,
    landedOutside: outside,
  }) as const;

/** Merged two hours ago, as a merged change's page reads it. */
const MERGED = {
  merged: true,
  mergedAt: minutesAgo(120),
  state: "closed",
  repos: [{ repo: "appdev", pullRequest: { ...PR_14, state: "merged" } }],
} as const satisfies Partial<FlowPullRequest>;
/** #2's Work as HQ says it: merged and carried by the next release, or live since `since`. */
const workOf = (state: "merged" | "live", liveIn: string | null, since: string | null) => ({
  key: "c:2",
  title: KIT_CHANGE.title,
  state,
  stands: {
    stage: true,
    release: state === "merged" ? ("carried" as const) : null,
    reason: null,
    liveIn,
    since,
  },
});
/** Production's releases: v0.1.27 took #2 live, then v0.1.28 took #3 while #2 stays. */
const LANDED: ReadonlyArray<LandedRelease> = [
  { tag: "v0.1.27", at: minutesAgo(95), took: [1, 2], removed: [] },
  { tag: "v0.1.28", at: minutesAgo(80), took: [3], removed: [] },
];
/**
 * Production's releases: v0.1.28 took #2 and #3 live, and a roll back to v0.1.27 that HQ saved as
 * v0.1.29 took them out again.
 */
const ROLLED_BACK: ReadonlyArray<LandedRelease> = [
  { tag: "v0.1.27", at: minutesAgo(95), took: [1], removed: [] },
  { tag: "v0.1.28", at: minutesAgo(80), took: [2, 3], removed: [] },
  { tag: "v0.1.29", at: minutesAgo(76), took: [], removed: [2, 3] },
];
/** The next release, v0.1.30, carries #2 and #3. */
const NEXT_RELEASE: WorkNextRelease = {
  release: { tag: "v0.1.30", inFlight: null, reason: null, carries: ["c:2", "c:3"] },
};

export const changeReviewFixtures = {
  page: described(
    (description) => <Change frame="page" over={{ description }} readout={REVIEW_READ_19} />,
    {},
    true,
  ),
  "page-pr": described(
    (description) => (
      <Change
        frame="page"
        over={{
          description,
          repos: [{ repo: "appdev", pullRequest: { ...PR_14, state: "open" } }],
        }}
        readout={REVIEW_READ_3}
      />
    ),
    {},
    true,
  ),
  "page-pr-merged": {
    page: true,
    sheet: (
      <Change
        frame="page"
        over={{
          merged: true,
          mergedAt: minutesAgo(2),
          state: "closed",
          repos: [{ repo: "appdev", pullRequest: { ...PR_14, state: "merged" } }],
        }}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-forced-merged": {
    page: true,
    sheet: (
      <Change
        frame="page"
        over={{
          merged: true,
          mergedAt: minutesAgo(2),
          state: "closed",
          repos: [
            { repo: "appdev", pullRequest: { ...PR_14, state: "merged", checks: "pending" } },
          ],
        }}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-by": {
    page: true,
    sheet: (
      <Change
        by={{
          authorUserId: "u-wren",
          merge: {
            id: "merge-14",
            version: 1,
            by: "u-ada",
            state: "merged",
            repos: [],
          },
        }}
        frame="page"
        over={{
          merged: true,
          mergedAt: minutesAgo(2),
          state: "closed",
          repos: [{ repo: "appdev", pullRequest: { ...PR_14, state: "merged" } }],
        }}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-landed-outside": {
    page: true,
    sheet: (
      <Change
        by={{
          work: { key: "c:2", title: "Change #2", state: "checked", stands: null },
          repos: [landed("api", true), { ...landed("web", false), mergedSha: null }],
        }}
        frame="page"
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-drop-half": {
    page: true,
    sheet: (
      <Change
        by={{
          work: { key: "c:2", title: KIT_CHANGE.title, state: "checked", stands: null },
          repos: [landed("api", false), { ...landed("web", false), mergedSha: null }],
        }}
        confirmsDrop
        delivery={{ ladder: { mainStages: [{ id: "stage" }] } }}
        frame="page"
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-merged-landed-outside": {
    page: true,
    sheet: (
      <Change
        by={{
          repos: [landed("api", true), landed("web", false)],
          merge: {
            id: "merge-15",
            version: 1,
            by: "u-ada",
            state: "merged",
            repos: [{ repo: "web", via: "github", state: "merged" }],
          },
        }}
        frame="page"
        over={{ merged: true, mergedAt: minutesAgo(2), state: "closed" }}
        readout={REVIEW_READ_3}
        standing="mergedOnGitHub"
      />
    ),
  },
  "page-reading": {
    page: true,
    sheet: (
      <Change
        conversation={comments({ kind: "reading" })}
        described={false}
        frame="page"
        readout={READING}
      />
    ),
  },
  "live-earlier": {
    page: true,
    sheet: (
      <Change
        by={{ work: workOf("live", "v0.1.28", "v0.1.27") }}
        frame="page"
        landed={LANDED}
        over={MERGED}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "rolled-back": {
    page: true,
    sheet: (
      <Change
        by={{ work: workOf("merged", null, null) }}
        frame="page"
        landed={ROLLED_BACK}
        next={NEXT_RELEASE}
        over={MERGED}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "live-again": {
    page: true,
    sheet: (
      <Change
        by={{ work: workOf("live", "v0.1.30", "v0.1.30") }}
        frame="page"
        landed={[...ROLLED_BACK, { tag: "v0.1.30", at: minutesAgo(72), took: [2, 3], removed: [] }]}
        over={MERGED}
        readout={REVIEW_READ_3}
      />
    ),
  },
  "page-wide": {
    page: true,
    sheet: <Change frame="page" open={["server/index.ts"]} readout={REVIEW_WIDE} />,
  },
  ready: { sheet: <Change open={["src/server/index.ts"]} /> },
  description: described((description) => <Change over={{ description }} />),
  "description-slow": described((description) => <Change over={{ description }} />, {
    after: 2_500,
  }),
  "description-missing": described((description) => <Change over={{ description }} />, {
    missing: true,
  }),
  "description-unread": described((description) => <Change over={{ description }} />, {
    unreadable: true,
  }),
  "no-words": { sheet: <Change described={false} /> },
  opening: {
    sheet: (
      <ChangeReviewView
        known={{
          appId: KIT_CHANGE.appId,
          face: {
            state: "phase",
            stop: 1,
            number: 24,
            title: "Add a status page admins open to see whether the app is healthy",
            said: "In progress",
          },
        }}
        now={NOW}
        onClose={noop}
        reading
      />
    ),
  },
  reading: {
    sheet: (
      <Change conversation={comments({ kind: "reading" })} described={false} readout={READING} />
    ),
  },
  unread: {
    sheet: (
      <Change
        conversation={comments({ kind: "failed", reason: "No answer right now." })}
        readout={UNREAD}
      />
    ),
  },
  "not-recorded": { sheet: <Change readout={REVIEW_NOT_RECORDED} /> },
  "many-commits": { sheet: <Change frame="page" readout={REVIEW_READ_19} /> },
  long: {
    sheet: (
      <Change
        open={["pnpm-lock.yaml", "src/server/index.ts", "src/web/app.tsx"]}
        readout={REVIEW_LONG}
      />
    ),
  },
  wide: { sheet: <Change open={["server/index.ts"]} readout={REVIEW_WIDE} /> },
  recipe: {
    sheet: (
      <Change over={REVIEW_RECIPE} readout={reviewRecipeRead(["1 — Remote (CDE)", "2 — Local"])} />
    ),
  },
  "comment-read-only": { sheet: <Change /> },
  "crew-ready": { sheet: <Crew /> },
  "crew-conflict": { sheet: <Crew conflicts={["src/components/CameraRig.tsx"]} /> },
  "crew-passed": { sheet: <Crew over={{ state: "review" }} review={reviewed(false)} /> },
  "crew-passed-changed": {
    sheet: (
      <Crew
        over={{ state: "review" }}
        refused="Piece 2 changed since you looked at it: it is at version 2 now, not 1."
        review={reviewed(false)}
      />
    ),
  },
  "crew-sent-back": {
    sheet: <Crew over={{ state: "rework", reason: "Sent back" }} review={reviewed(true)} />,
  },
  "crew-passed-untried": {
    sheet: <Crew over={{ state: "review" }} review={reviewed(false)} untried />,
  },
  "crew-sent-back-works": {
    sheet: <Crew over={{ state: "rework", reason: "Sent back" }} review={reviewed(true)} works />,
  },
  "crew-rebuilt": { sheet: <Crew history={REBUILT_HISTORY} /> },
  "crew-next": {
    sheet: (
      <Crew
        crew={{
          ...CREW_JUDGES(false),
          lead: { name: "Otto", tint: "violet", face: "idle" },
        }}
        over={{
          title: "The tea list's filters",
          state: "queued",
          check: null,
          accept: null,
          report: null,
          diffStat: null,
          brief: LONG_BRIEF,
          doneWhen:
            "A reader filters the teas by taste and by price together, the count beside each filter is right, and a shared link opens the same list.",
        }}
        history={[{ words: "Handed to Juno", at: "2026-09-27T14:04:00.000Z" }]}
      />
    ),
  },
  "crew-checks": {
    sheet: (
      <Crew
        crew={{ ...CREW_JUDGES(false), builtMs: 71 * 60_000 }}
        over={{
          state: "checking",
          check: {
            state: "running",
            output: "",
            startedAt: new Date(NOW - 130_000).toISOString(),
          },
        }}
      />
    ),
  },
  "crew-judges": {
    sheet: (
      <Crew
        crew={{ ...CREW_JUDGES(true), builtMs: 71 * 60_000 }}
        over={{ state: "review", check: { state: "passed", output: "" }, accept: null }}
      />
    ),
  },
  "crew-goes-in": {
    sheet: (
      <Crew
        crew={{ ...CREW_JUDGES(false), builtMs: 71 * 60_000 }}
        over={{ state: "landing", check: { state: "passed", output: "" }, accept: null }}
      />
    ),
  },
} satisfies Record<
  (typeof states.states)[number]["id"],
  ChangeReviewStageProps | EvidenceFixture<ChangeReviewStageProps>
>;
