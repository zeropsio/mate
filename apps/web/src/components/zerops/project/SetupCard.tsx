import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { SectionHeader } from "~/components/ui/section";
import { PAGE_GROUP } from "./pageLayout";

/** A titled setup card, with its action at the card’s end. */
export function SetupRow({
  label,
  action,
  busy = false,
  rows = false,
  empty = false,
  children,
  surface,
}: {
  readonly label: string;
  readonly action?: ReactNode;
  /** Read still: its line holds its room. */
  readonly busy?: boolean;
  readonly rows?: boolean;
  readonly empty?: boolean;
  readonly children: ReactNode;
  /** Its `data-zerops-surface`, where a scenario or a harness finds it. */
  readonly surface?: string;
}) {
  return (
    <section
      aria-busy={busy ? "true" : undefined}
      aria-label={label}
      className={PAGE_GROUP}
      data-zerops-surface={surface}
    >
      <SectionHeader size="panel" title={label} />
      {empty ? (
        // A setup nobody made yet: a dashed slot saying what it is for, beside its one verb.
        <Card variant="slot">
          <div className="flex items-center justify-between gap-3.5 px-4 py-3.5 [&>p]:text-line [&>p]:leading-5 [&>p]:text-muted-foreground">
            {children}
          </div>
        </Card>
      ) : (
        <Card>
          {/* A card of rows (the code repositories): the rows' own padding stands in for its. */}
          <div
            className={
              rows ? "flex items-center gap-3 px-2 py-1" : "flex items-center gap-3.5 px-4 py-3.5"
            }
          >
            <div className="grid min-w-0 flex-1 gap-3">{children}</div>
            {action === undefined || action === null ? null : (
              <div className="flex shrink-0 items-center">{action}</div>
            )}
          </div>
        </Card>
      )}
    </section>
  );
}
