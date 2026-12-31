import { useAtomValue } from "@effect/atom-react";
import { RocketIcon } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { appTasksWaitingAtom } from "~/state/zerops";
import { useOpenNextRelease } from "~/zerops/putLive";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { releaseTagTip, type ReleaseWaiting } from "./SidebarProjectReview.logic";
import { tasksWaitingWords } from "./SidebarMateRow.logic";
import { Text } from "~/components/ui/text";

/** A project's row marks: what waits for production in it. */
export interface ProjectReviewData {
  readonly groupId: string;
  readonly projectName: string;
  /** The release that waits in it (`releaseWaits`): for production, or for its first. */
  readonly release: ReleaseWaiting | undefined;
  /** Needs you counts the release: somebody asked the reader for it, or it failed. */
  readonly releaseNeedsYou: boolean;
}

/** A ready release is the reader's to time (`info`), until it waits for them (`warning`). */
const releaseTone = (needsYou: boolean) => (needsYou ? "warning" : "info");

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
        <span className="flex flex-none pointer-coarse:hidden group-has-[[data-zerops-surface=sidebar-project-release-press]:focus-visible]/sidebar-row:invisible">
          <ProjectReleaseMark
            groupId={review.groupId}
            release={review.release}
            needsYou={review.releaseNeedsYou}
          />
        </span>
      )}
    </>
  );
}

/**
 * The release mark's press, a sibling of the row's own button, since no press may stand in another:
 * one Tab stop, drawn while it has the focus. On touch it is the mark itself, at the second line's
 * end (`ROW_BOX` keeps its room), where the row's controls never stand on the name.
 */
export function ProjectReleasePress() {
  const review = useContext(RowMarks);
  return review?.release === undefined ? null : (
    <ReleasePress
      groupId={review.groupId}
      release={review.release}
      needsYou={review.releaseNeedsYou}
    />
  );
}

function ReleasePress({
  groupId,
  release,
  needsYou,
}: {
  readonly groupId: string;
  readonly release: ReleaseWaiting;
  readonly needsYou: boolean;
}) {
  const openNextRelease = useOpenNextRelease(groupId);
  return (
    <span className="pointer-events-none absolute end-2.5 bottom-1.5 z-2 flex rounded-full bg-(--menu-ground,var(--color-sidebar)) opacity-0 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:bg-transparent pointer-coarse:opacity-100 pointer-coarse:@max-[15rem]/menu:top-8 pointer-coarse:@max-[15rem]/menu:bottom-auto pointer-coarse:@max-[15rem]/menu:end-[calc(10px+var(--menu-verbs-n,0)*2.25rem)]">
      <Button
        aria-label={`Release: ${releaseTagTip(release)}`}
        className="relative flex h-6 items-center pointer-coarse:h-7 pointer-coarse:min-w-11 pointer-coarse:justify-end pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2.5 pointer-coarse:after:top-0 pointer-coarse:after:-bottom-2"
        data-row-control=""
        data-zerops-surface="sidebar-project-release-press"
        onClick={(event) => openNextRelease(event.currentTarget)}
        variant="bare"
      >
        <Badge tone={releaseTone(needsYou)}>
          <ReleaseCount count={release.count} />
        </Badge>
      </Button>
    </span>
  );
}

/** The number as the Release button counts it: any it knows, none where none was counted. */
function ReleaseCount({ count }: { readonly count: number }) {
  return (
    <>
      <RocketIcon aria-hidden="true" />
      {count > 0 ? <span className="tabular-nums">{String(count)}</span> : null}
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
 * Between a project's name and its Mate's (in the row's title), room on both sides. Where it does
 * not fit beside the Mate's name it goes out of sight whole (`MARKS_THEN_MATE`), never cut.
 */
const MARKS =
  "inline-flex flex-none items-center gap-1.5 in-data-[slot=row-title]:ms-1.75 in-data-[slot=row-title]:me-px in-data-[slot=row-title]:h-5";

/**
 * The release mark: a rocket and how many merged changes wait for production. It is drawn only
 * where the reader may release (`releaseWaits`), in the tone of `releaseTone`. It opens the
 * release review; the press goes no further than the mark (the owner, 2026-10-18: "it
 * should be accessible from the left menu").
 */
function ProjectReleaseMark({
  groupId,
  release,
  needsYou,
}: {
  readonly groupId: string;
  readonly release: ReleaseWaiting;
  readonly needsYou: boolean;
}) {
  const openNextRelease = useOpenNextRelease(groupId);
  return (
    <span className={MARKS} data-zerops-surface="sidebar-project-marks">
      <Badge
        // Named by its press beside the row's button (`ProjectReleasePress`).
        aria-hidden="true"
        data-zerops-surface="sidebar-project-release-mark"
        door
        tone={releaseTone(needsYou)}
        onClick={(event) => {
          event.stopPropagation();
          openNextRelease(event.currentTarget);
        }}
      >
        <ReleaseCount count={release.count} />
      </Badge>
    </span>
  );
}
