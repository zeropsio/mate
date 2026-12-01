/**
 * The project page's setup: what is set up once — who has access, who merges, code, spend — each
 * its own part of the page. A part of a section (`part`: who has access, who can merge) is a quiet
 * label over a card, its one action at the card's end; a section of its own (code, spend) is a
 * page heading, its one action at the heading's end, over its card.
 */
import type { ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { SectionHeader } from "~/components/ui/section";
import { PAGE_GROUP, PAGE_SECTION } from "./pageLayout";

/**
 * One setup: its label, its one action, then what it says. `part`: a part of a section, its
 * label quiet and its action inside its card at its end. `rows`: it holds rows with padding of
 * their own. `empty`: nothing is set up yet — what it is for, its one verb.
 */
export function SetupRow({
  label,
  action,
  busy = false,
  part = false,
  rows = false,
  empty = false,
  children,
  surface,
}: {
  readonly label: string;
  readonly action?: ReactNode;
  /** Read still: its line holds its room. */
  readonly busy?: boolean;
  readonly part?: boolean;
  readonly rows?: boolean;
  readonly empty?: boolean;
  readonly children: ReactNode;
  /** Its `data-zerops-surface`, where a scenario or a harness finds it. */
  readonly surface?: string;
}) {
  const drawnAction = action === undefined || action === null ? null : action;
  return (
    <section
      aria-busy={busy ? "true" : undefined}
      aria-label={label}
      className={part ? PAGE_GROUP : PAGE_SECTION}
      data-zerops-surface={surface}
    >
      <SectionHeader
        action={part ? undefined : drawnAction}
        level={part ? 3 : 2}
        size={part ? "panel" : "lead"}
        title={label}
      />
      {empty ? (
        // A setup nobody made yet: a dashed slot saying what it is for, beside its one verb.
        <Card variant="slot">
          <div className="flex items-center justify-between gap-3.5 px-4 py-3.5 [&>p]:text-line [&>p]:leading-5 [&>p]:text-muted-foreground">
            {children}
          </div>
        </Card>
      ) : (
        <Card>
          {part ? (
            <div className="flex min-h-16 items-center gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">{children}</div>
              {drawnAction === null ? null : <div className="shrink-0">{drawnAction}</div>}
            </div>
          ) : (
            // A card of rows (the code repositories): the rows' own padding stands in for its.
            <div className={rows ? "grid gap-3 px-2 py-1" : "grid gap-3 px-4 py-3.5"}>
              {children}
            </div>
          )}
        </Card>
      )}
    </section>
  );
}
