import { createFileRoute } from "@tanstack/react-router";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";
import { boardSearch } from "../components/zerops/projectAutomation/boardSearch";

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { work, sub, source, mate } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The Mate whose work alone it shows stays through every sheet and page.
  const shows = mate === undefined ? {} : { mate };
  return (
    <BoardPage
      groupId={groupId}
      mate={mate ?? null}
      onMate={(next) => {
        // Picking whose work it shows replaces the address, as moving from work to work does.
        void navigate({
          search: {
            ...(work === undefined ? {} : { work }),
            ...(sub === undefined ? {} : { sub }),
            ...(source === undefined ? {} : { source }),
            ...(next === null ? {} : { mate: next }),
          },
          replace: true,
        });
      }}
      onWork={(next) => {
        // Moving from work to work replaces the address: Back leaves the Board, not each sheet.
        void navigate({ search: next === null ? shows : { work: next, ...shows }, replace: true });
      }}
      onSources={(next) => {
        // The Task sources page and each form are pages of their own: Back returns through them.
        void navigate({
          search:
            next === null
              ? shows
              : { sub: "sources", ...(next.kind === null ? {} : { source: next.kind }), ...shows },
        });
      }}
      sources={sub === "sources" ? { kind: source ?? null } : null}
      work={work ?? null}
    />
  );
}

/**
 * An application's Board on its own page: the address a link to its tasks opens (the project
 * page's Board and its rows, the menu's, a task waiting for its putter's answer), with the work
 * picked in `?work=`, so a reload, Back or Forward lands on its sheet again, or its Task sources
 * page in `?sub=sources`, and the Mate whose work alone it shows in `?mate=` (`boardSearch`).
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
