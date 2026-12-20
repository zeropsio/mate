/**
 * A place's row that opens its run's steps: the whole row is the press, a chevron at its end, as
 * Production's run row (`ProductionRow`). The steps live only there, once something runs.
 */
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../../ui/button";

export function OpensRow({
  label,
  onOpen,
  children,
}: {
  /** What the row says, for its press: "Being created: open its steps". */
  readonly label: string;
  /** None: the row stands as it is. */
  readonly onOpen: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  if (onOpen === undefined) return children;
  return (
    <div className="relative flex w-full min-w-0 items-center gap-x-2">
      <Button
        aria-label={`${label}: open its steps`}
        className="static flex min-w-0 flex-1 after:absolute after:inset-0"
        onClick={onOpen}
        variant="bare"
      >
        <span className="w-full min-w-0 text-start">{children}</span>
      </Button>
      <ChevronRightIcon
        aria-hidden="true"
        className="pointer-events-none size-4 shrink-0 text-muted-foreground"
      />
    </div>
  );
}
