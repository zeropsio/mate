import { createFileRoute } from "@tanstack/react-router";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";
import type { BoardShown } from "../components/zerops/projectAutomation/BoardFlow";

interface BoardSearch {
  readonly task?: string;
  readonly view?: BoardShown;
}

/** `?task=<id>`: the task whose panel stands open; `?view=list|flow`: the view; anything else, none. */
function boardSearch(raw: Record<string, unknown>): BoardSearch {
  return {
    ...(typeof raw.task === "string" && raw.task !== "" ? { task: raw.task } : {}),
    ...(raw.view === "list" || raw.view === "flow" ? { view: raw.view } : {}),
  };
}

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { task, view } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BoardPage
      groupId={groupId}
      onTask={(next) => {
        // Moving from task to task replaces the address: Back leaves the Board, not each task.
        void navigate({
          search: ({ view: shown }) => ({
            ...(shown === undefined ? {} : { view: shown }),
            ...(next === null ? {} : { task: next }),
          }),
          replace: true,
        });
      }}
      onView={(next) => {
        void navigate({
          search: ({ task: picked }) => ({
            ...(picked === undefined ? {} : { task: picked }),
            view: next,
          }),
          replace: true,
        });
      }}
      task={task ?? null}
      view={view}
    />
  );
}

/**
 * An application's Board on its own page: the address a link to its tasks opens (the project
 * page's Board and its rows, the menu's, a task waiting for its putter's answer), with the task
 * picked in `?task=` and the view in `?view=`, so a reload, Back or Forward lands on them again.
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
