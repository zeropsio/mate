import { createFileRoute } from "@tanstack/react-router";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";

/** `?work=<Work key>`: the work whose sheet stands open (HQ's key: `t:<task>` or `c:<repo>:<n>`). */
function boardSearch(raw: Record<string, unknown>): { readonly work?: string } {
  return typeof raw.work === "string" && raw.work !== "" ? { work: raw.work } : {};
}

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { work } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BoardPage
      groupId={groupId}
      onWork={(next) => {
        // Moving from work to work replaces the address: Back leaves the Board, not each sheet.
        void navigate({ search: next === null ? {} : { work: next }, replace: true });
      }}
      work={work ?? null}
    />
  );
}

/**
 * An application's Board on its own page: the address a link to its tasks opens (the project
 * page's Board and its rows, the menu's, a task waiting for its putter's answer), with the work
 * picked in `?work=`, so a reload, Back or Forward lands on its sheet again.
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
