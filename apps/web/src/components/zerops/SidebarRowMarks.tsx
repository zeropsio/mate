import { useAtomValue } from "@effect/atom-react";
import { RocketIcon } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { appTasksWaitingAtom } from "~/state/zerops";
import { useOpenNextRelease } from "~/zerops/putLive";
import { Badge } from "../ui/badge";
import { releaseTagTip, type ReleaseWaiting } from "./SidebarProjectReview.logic";
import { tasksWaitingWords } from "./SidebarMateRow.logic";
import { Text } from "~/components/ui/text";

/** A project's row marks: what waits for production in it. */
export interface ProjectReviewData {
  readonly groupId: string;
  readonly projectName: string;
  /** The release that waits in it (`releaseWaits`): for production, or for its first. */
  readonly release: ReleaseWaiting | undefined;
}

const RowMarks = createContext<ProjectReviewData | undefined>(undefined);

/**
 * A project's marks for the rows under it: one value while its release stands, so the marks after
 * its name are drawn again for their own news and not with every draw of the menu.
 */
export function RowMarksScope({
  review,
  children,
}: {
  readonly review: ProjectReviewData | undefined;
  readonly children: ReactNode;
}) {
  return <RowMarks.Provider value={review}>{children}</RowMarks.Provider>;
}

/**
 * What a project's name carries: the tasks waiting for its automated Mates, and the release mark
 * while merged changes wait for production, its first production included.
 */
export function ProjectNameMarks() {
  const review = useContext(RowMarks);
  if (review === undefined) return null;
  return (
    <>
      <ProjectTasksWaiting appId={review.groupId} />
      {review.release === undefined ? null : (
        <ProjectReleaseMark groupId={review.groupId} release={review.release} />
      )}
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

/**
 * Between a project's name and its Mate's (in the row's title), room on both sides; there it gives
 * way before either name does — a mark that no longer fits wraps under the line, out of sight,
 * never cut, and the empty first item keeps it from holding the line alone. Its shrink dwarfs the
 * names' so it gives all its room before the Mate's name loses a letter.
 */
const MARKS =
  "inline-flex flex-none items-center gap-1.5 in-data-[slot=row-title]:ms-1.75 in-data-[slot=row-title]:me-px in-data-[slot=row-title]:h-5 in-data-[slot=row-title]:min-w-0 in-data-[slot=row-title]:flex-[0_1000000000_auto] in-data-[slot=row-title]:flex-wrap in-data-[slot=row-title]:overflow-hidden in-data-[slot=row-title]:before:-me-1.5 in-data-[slot=row-title]:before:h-full in-data-[slot=row-title]:before:w-0";

/**
 * The release mark: a rocket and how many merged changes wait for production, in the Needs-you tone
 * since it stands only where the reader may release (`releaseWaits`): it waits for them. It opens
 * the release review; the press goes no further than the mark (the owner, 2026-10-18: "it
 * should be accessible from the left menu").
 */
function ProjectReleaseMark({
  groupId,
  release,
}: {
  readonly groupId: string;
  readonly release: ReleaseWaiting;
}) {
  const openNextRelease = useOpenNextRelease(groupId);
  const { count } = release;
  return (
    <span className={MARKS} data-zerops-surface="sidebar-project-marks">
      <Badge
        aria-label={`Release: ${releaseTagTip(release)}`}
        data-zerops-surface="sidebar-project-release-mark"
        door
        tone="warning"
        onClick={(event) => {
          event.stopPropagation();
          openNextRelease(event.currentTarget);
        }}
        role="img"
      >
        <RocketIcon aria-hidden="true" />
        {/* The number as the Release button counts it: any it knows, none where none was counted. */}
        {count > 0 ? <span className="tabular-nums">{String(count)}</span> : null}
      </Badge>
    </span>
  );
}
