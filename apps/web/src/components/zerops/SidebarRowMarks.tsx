import { useAtomValue } from "@effect/atom-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { appTasksWaitingAtom } from "~/state/zerops";
import { useAppWork } from "~/zerops/useAppWork";
import { ProjectReviewMarks, type ProjectReviewTags } from "./SidebarProjectReview";
import {
  reviewItemsByRow,
  workWaitsByMate,
  type ProjectReviewItem,
} from "./SidebarProjectReview.logic";
import { tasksWaitingWords } from "./SidebarMateRow.logic";
import { Text } from "~/components/ui/text";

/** Its project's changes and release, as the row's tags draw them (`ProjectReviewTags`). */
export type ProjectReviewData = Parameters<typeof ProjectReviewTags>[0];

/**
 * What waits in a project, for its rows' marks: the release and the reviews seated by each name.
 */
interface RowMarksValue {
  readonly review: ProjectReviewData | undefined;
  readonly reviews: ReadonlyMap<string | undefined, ReadonlyArray<ProjectReviewItem>>;
  readonly waits: ReturnType<typeof workWaitsByMate>;
}

const NO_MATE_ROWS: ReadonlySet<string> = new Set();
const NO_REVIEWS: ReadonlyArray<ProjectReviewItem> = [];

const RowMarks = createContext<RowMarksValue>({
  review: undefined,
  reviews: new Map(),
  waits: new Map(),
});

/**
 * A project's marks for the rows under it: one value while its review and its Mates stand, so the
 * marks after each name are drawn again for their own news and not with every draw of the menu.
 */
export function RowMarksScope({
  review,
  mateRows,
  soloMateProjectId,
  hasWorkAsks,
  children,
}: {
  readonly review: ProjectReviewData | undefined;
  /** The Mates with separate rows under the application, by project id. */
  readonly mateRows?: ReadonlyArray<string> | undefined;
  /** The Mate whose row is also the application's. */
  readonly soloMateProjectId?: string | undefined;
  readonly hasWorkAsks: boolean;
  readonly children: ReactNode;
}) {
  const ids = mateRows?.join(" ") ?? "";
  const work = useAppWork(hasWorkAsks ? (review?.groupId ?? null) : null);
  const waits = useMemo(() => workWaitsByMate(work), [work]);
  const value = useMemo(
    () => ({
      review,
      waits,
      reviews: reviewItemsByRow(
        review?.items ?? NO_REVIEWS,
        ids === "" ? NO_MATE_ROWS : new Set(ids.split(" ")),
        soloMateProjectId,
      ),
    }),
    [review, waits, ids, soloMateProjectId],
  );
  return <RowMarks.Provider value={value}>{children}</RowMarks.Provider>;
}

/**
 * After a project's name: the tasks waiting for its automated Mates, what waits for production,
 * and changes no Mate's row here marks.
 */
export function ProjectNameMarks() {
  const { review, reviews, waits } = useContext(RowMarks);
  if (review === undefined) return null;
  return (
    <>
      <ProjectTasksWaiting appId={review.groupId} />
      <ProjectReviewMarks
        {...review}
        items={reviews.get(undefined) ?? NO_REVIEWS}
        waits={waits.get(null)}
        withRun
      />
    </>
  );
}

/** "3 tasks waiting" for the application's automated Mates, only while any wait. */
function ProjectTasksWaiting({ appId }: { readonly appId: string }) {
  const words = tasksWaitingWords(useAtomValue(appTasksWaitingAtom(appId)));
  return words === undefined ? null : (
    <Text
      className="shrink-0"
      truncate
      variant="note"
      data-zerops-surface="sidebar-project-tasks-waiting"
    >
      {words}
    </Text>
  );
}

/** After a Mate's name: its own changes waiting on a review. */
export function MateNameMarks({ mateProjectId }: { readonly mateProjectId: string }) {
  const { review, reviews, waits } = useContext(RowMarks);
  const items = reviews.get(mateProjectId);
  const waiting = waits.get(mateProjectId);
  if (review === undefined || (items === undefined && waiting === undefined)) return null;
  return (
    <ProjectReviewMarks
      {...review}
      items={items ?? NO_REVIEWS}
      release={undefined}
      waits={waiting}
    />
  );
}
