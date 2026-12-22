import { createFileRoute, type HistoryState } from "@tanstack/react-router";
import { useMemo } from "react";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";
import { boardSearch, searchMates } from "../components/zerops/projectAutomation/boardSearch";

/** An address that replaces the Board's own keeps how far its way off lies (`useCloseBoard`). */
const keepDepth = (from: HistoryState): HistoryState => ({ boardDepth: from.boardDepth });

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { work, sub, source, mate } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The Mates whose work alone it shows stay through every sheet and page.
  const mates = useMemo(() => searchMates(mate), [mate]);
  const shows = mate === undefined ? {} : { mate };
  return (
    <BoardPage
      groupId={groupId}
      mates={mates}
      onMates={(next) => {
        // Picking whose work it shows replaces the address, as moving from work to work does.
        void navigate({
          search: {
            ...(work === undefined ? {} : { work }),
            ...(sub === undefined ? {} : { sub }),
            ...(source === undefined ? {} : { source }),
            ...(next.length === 0 ? {} : { mate: next.join(",") }),
          },
          replace: true,
          state: keepDepth,
        });
      }}
      onWork={(next) => {
        // Moving from work to work replaces the address: Back leaves the Board, not each sheet.
        void navigate({
          search: next === null ? shows : { work: next, ...shows },
          replace: true,
          state: keepDepth,
        });
      }}
      onSources={(next) => {
        // The Task sources page and each form are pages of their own: Back returns through them.
        void navigate({
          search:
            next === null
              ? shows
              : { sub: "sources", ...(next.kind === null ? {} : { source: next.kind }), ...shows },
          state: (from) => ({ boardDepth: (from.boardDepth ?? 0) + 1 }),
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
 * page in `?sub=sources`, and the Mates whose work alone it shows in `?mate=` (`boardSearch`).
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
