/**
 * The pill over a project's page off the chat (a place's, a change's): `projectPagePill`'s answer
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
}: {
  readonly groupId: string;
  /** The project's name for its part without a Mate; `undefined` while unread. */
  readonly projectName: string | undefined;
  readonly page: ProjectPage;
}) {
  const pill = projectPagePill(page, useCurrentMate(groupId, undefined));
  return (
    <AppBarSeat>
      {pill.bar === "mate" ? (
        <MateAppBarOffChat
          environmentId={pill.current.environmentId}
          here={pill.here}
          key={pill.current.environmentId}
          mate={pill.current.mate}
        />
      ) : (
        <ProjectAppBar groupId={groupId} here={pill.here} projectName={projectName ?? null} />
      )}
    </AppBarSeat>
  );
}
