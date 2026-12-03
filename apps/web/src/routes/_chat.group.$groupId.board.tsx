import { createFileRoute } from "@tanstack/react-router";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";

/** `?task=<id>`: the task whose panel stands open; anything else, none. */
function boardSearch(raw: Record<string, unknown>): { readonly task?: string } {
  return typeof raw.task === "string" && raw.task !== "" ? { task: raw.task } : {};
}

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { task } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BoardPage
      groupId={groupId}
      onTask={(next) => {
        // Moving from task to task replaces the address: Back leaves the Board, not each task.
        void navigate({ search: next === null ? {} : { task: next }, replace: true });
      }}
      task={task ?? null}
    />
  );
}

/**
 * An application's home opens its Board. A task link carries `?task=` so a reload, Back or
 * Forward restores the selected task.
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
