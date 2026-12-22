/**
 * The pill over a project's page off the chat (the project's own, a place's, a change's): `projectPagePill`'s answer
 * mounted, the current Mate's pill off its conversation (`MateAppBarOffChat`), or `ProjectAppBar` where the
 * project has no current Mate, in the seat a conversation's header gives its pill (`AppBarSeat`),
 * within the top line the page's frame draws for it (`ZeropsHostedFrame`'s `pill`).
 */
import { AppBarSeat, MateAppBarOffChat, ProjectAppBar } from "../chat/appBar/MateAppBar";

import { projectPagePill, type ProjectPage } from "./projectPagePill.logic";
import { useCurrentMate } from "./useCurrentMate";

export function ProjectPagePill({
  groupId,
  projectName,
  page,
  mateRoute,
  onClose,
}: {
  readonly groupId: string;
  /** The project's name for its part without a Mate; `undefined` while unread. */
  readonly projectName: string | undefined;
  readonly page: ProjectPage;
  /** The Mate the page names (Mate settings' `mate`), by its menu key: the pill names that Mate. */
  readonly mateRoute?: string | undefined;
  /** Leaves the project's own page (`useCloseProject`); no other page's bar has a close. */
  readonly onClose?: (() => void) | undefined;
}) {
  const pill = projectPagePill(page, useCurrentMate(groupId, mateRoute));
  // Before the project's name is read the pill would stand as Board alone and then grow; its seat
  // stays empty until the pill can stand whole.
  if (pill.bar === "project" && projectName === undefined) return <AppBarSeat>{null}</AppBarSeat>;
  return (
    <AppBarSeat>
      {pill.bar === "mate" ? (
        <MateAppBarOffChat
          environmentId={pill.current.environmentId}
          here={pill.here}
          key={pill.current.environmentId}
          mate={pill.current.mate}
          onClose={onClose}
        />
      ) : (
        <ProjectAppBar
          groupId={groupId}
          here={pill.here}
          onClose={onClose}
          projectName={projectName ?? null}
        />
      )}
    </AppBarSeat>
  );
}
