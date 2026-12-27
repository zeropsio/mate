import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Card } from "../../ui/card";

/**
 * One wait, a row on the card's own ground inside the callout: who wants it, a sentence, its one
 * verb; a narrow card puts the verb under the sentence, and `stacked` always does, for two presses
 * would leave the sentence no room beside them. What it opens to stands under them, its
 * sentence then whole, as `whole` always has it.
 */
export function WaitRow({
  waitKey,
  face,
  text,
  verb,
  stacked = false,
  whole = false,
  children,
}: {
  readonly waitKey: string;
  readonly face: ReactNode;
  readonly text: string;
  readonly verb: ReactNode;
  readonly stacked?: boolean;
  readonly whole?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <Card data-zerops-wait={waitKey} size="rows" variant="flat">
      <div
        className={cn(
          "grid gap-x-2",
          stacked
            ? "grid-cols-[24px_minmax(0,1fr)] items-start gap-y-1.5"
            : "grid-cols-[24px_minmax(0,1fr)_auto] items-center @max-[17rem]/waits:grid-cols-[24px_minmax(0,1fr)] @max-[17rem]/waits:items-start @max-[17rem]/waits:gap-y-1.5",
        )}
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-control text-primary"
        >
          {face}
        </span>
        <span
          className={cn("text-body leading-4.75", !whole && children == null && "line-clamp-3")}
        >
          {text}
        </span>
        <span className={cn("flex", stacked ? "col-start-2" : "@max-[17rem]/waits:col-start-2")}>
          {verb}
        </span>
        {children}
      </div>
    </Card>
  );
}
