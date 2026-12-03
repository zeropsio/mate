import { Link } from "@tanstack/react-router";
import { SquareKanbanIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";

export function BoardDoor({
  groupId,
  count,
}: {
  readonly groupId: string;
  readonly count: number | undefined;
}) {
  const waiting = count !== undefined && count > 0;
  return (
    <Button
      aria-label={waiting ? `Board, ${String(count)} waiting for you` : "Board"}
      data-zerops-surface="board-door"
      render={<Link params={{ groupId }} to="/group/$groupId/board" />}
      size="sm"
      variant="secondary"
    >
      <SquareKanbanIcon aria-hidden="true" />
      <span>Board</span>
      {waiting ? <Badge count>{count}</Badge> : null}
    </Button>
  );
}
