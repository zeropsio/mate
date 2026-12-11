/**
 * A change's review for `change-review.flow.tsx`: the views the app runs, over what HQ recorded of a
 * made-up change (`@t3tools/client-runtime/zerops/__fixtures__/changeReview`). Its description's
 * pictures are the account's rows, read as the app reads them.
 */
import type { ReactElement } from "react";
import { ZeropsUserId } from "@t3tools/contracts";
import type { CrewTask } from "@t3tools/contracts";
import type { HqChangeComment } from "@t3tools/shared/hqChanges";
import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";
import {
  kitComment,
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
  reviewDescription,
  reviewPictures,
  reviewRecipeRead,
  type ReviewReadout,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";

import {
  ChangeReviewView,
  type ChangeReviewViewProps,
} from "~/components/zerops/review/ZeropsChangeReview";
import { ChangePageFrame } from "~/components/zerops/ZeropsGroupDetail";
import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";
import { WORK_SHEET_CARD } from "~/components/zerops/review/WorkSheet";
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
const UNREAD = { kind: "failed", reason: "HQ is not answering right now." } as const;

/** The page's trail, as the app draws it over a change's title. */
const TRAIL = (
  <WorkspaceBreadcrumb ariaLabel="Zerops breadcrumb" className="min-w-0">
    <WorkspaceBreadcrumbItem>Overview</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>Beviro</WorkspaceBreadcrumbItem>
    <WorkspaceBreadcrumbSeparator />
    <WorkspaceBreadcrumbItem>#2</WorkspaceBreadcrumbItem>
  </WorkspaceBreadcrumb>
);

function Change({
  over,
  described,
  readout,
  open,
  conversation = TALKING,
  frame,
}: {
  readonly over?: Partial<FlowPullRequest>;
  readonly described?: boolean;
  readonly readout?: ReviewReadout;
  readonly open?: ReadonlyArray<string>;
  readonly conversation?: ChangeDiscussion;
  readonly frame?: ChangeReviewViewProps["frame"];
}) {
  const change = reviewChange({ over, described, readout });
  return (
    <ChangeReviewView
      comments={conversation}
      commits={change.commits}
      detail={change.record}
      diffs={{ diffOf: change.diffOf }}
      frame={frame}
      sources={{
        mate: { id: KIT_CHANGE.mateProjectId, name: "Nova", tint: "slate" },
        people: MEMBERS,
        pictures: {},
        delivery: undefined,
        nextRelease: undefined,
        releasesEnded: [],
        atWork: false,
        mainFailed: undefined,
        pausedRepos: [],
        related: [],
      }}
      now={NOW}
      onClose={noop}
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

const NO_CONFLICTS: ReadonlyArray<string> = [];

function Crew({
  over,
  conflicts = NO_CONFLICTS,
}: {
  readonly over?: Partial<CrewTask>;
  readonly conflicts?: ReadonlyArray<string>;
}) {
  return (
    <CrewTaskReviewView
      conflicts={conflicts}
      face={{ name: "Juno", tint: "sky", face: "idle" }}
      history={[]}
      mateName="Fen"
      onAsk={noop}
      onClose={noop}
      onLand={noop}
      piece={{ at: 2, of: 4 }}
      press={{ kind: "idle" }}
      reader={{ person: { id: "u-dana", name: "Dana" }, now: NOW, clock: () => "14:04" }}
      task={reviewCrewTask(over)}
    />
  );
}

export interface ChangeReviewStageProps {
  /** Drawn as the change's own page, a window's height, rather than as the work's sheet. */
  readonly page?: true;
  readonly sheet: ReactElement;
}

/** One state as the app stands it: the change's page, or its sheet 640 wide over the page. */
export function ChangeReviewStage({ page, sheet }: ChangeReviewStageProps) {
  return page ? (
    <div className="h-dvh overflow-hidden" data-review-page="">
      <ChangePageFrame>{sheet}</ChangePageFrame>
    </div>
  ) : (
    <div className="flex justify-end bg-background p-3">
      <div className={`w-160 ${WORK_SHEET_CARD}`}>{sheet}</div>
    </div>
  );
}

const orgId = "change-review-fixture";

/**
 * The change's description, its pictures in the person's account as HQ hands them over, `after`
 * ms from the first frame.
 */
function described(
  sheet: (description: string) => ReactElement,
  options: Parameters<typeof reviewDescription>[0] & { readonly after?: number } = {},
  page?: true,
): EvidenceFixture<ChangeReviewStageProps> {
  const description = reviewDescription(options);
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
  reading: {
    sheet: (
      <Change conversation={comments({ kind: "reading" })} described={false} readout={READING} />
    ),
  },
  unread: {
    sheet: (
      <Change
        conversation={comments({ kind: "failed", reason: "HQ is not answering right now." })}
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
} satisfies Record<
  (typeof states.states)[number]["id"],
  ChangeReviewStageProps | EvidenceFixture<ChangeReviewStageProps>
>;
