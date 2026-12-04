import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";
import { createFileRoute } from "@tanstack/react-router";

import { BoardPage } from "../components/zerops/projectAutomation/BoardPage";

/** Restore the Work panel or the Production domain step from its link. */
function boardSearch(raw: Record<string, unknown>): {
  readonly task?: string;
  readonly change?: string;
  readonly domain?: true;
} {
  if (raw.domain === true) return { domain: true };
  if (typeof raw.change === "string" && workReference(raw.change).change !== null)
    return { change: raw.change };
  return typeof raw.task === "string" && raw.task !== "" ? { task: raw.task } : {};
}

function BoardRoute() {
  const { groupId } = Route.useParams();
  const { domain, task, change } = Route.useSearch();
  const pull = change === undefined ? null : workReference(change).change;
  const navigate = Route.useNavigate();
  return (
    <BoardPage
      domainOpen={domain === true}
      groupId={groupId}
      onDomain={(open) => void navigate({ search: open ? { domain: true } : {}, replace: true })}
      onSelect={(next) => {
        const search =
          next === null
            ? {}
            : "taskId" in next
              ? { task: next.taskId }
              : { change: changeWorkKey(next.repository, next.number) };
        // Back leaves the Board after switching between rows.
        void navigate({ search, replace: true });
      }}
      selection={
        pull !== null
          ? { repository: pull.repo, number: pull.number }
          : task === undefined
            ? null
            : { taskId: task }
      }
    />
  );
}

/**
 * An application's home opens its Board. Its address restores the selected work.
 */
export const Route = createFileRoute("/_chat/group/$groupId/board")({
  validateSearch: boardSearch,
  component: BoardRoute,
});
