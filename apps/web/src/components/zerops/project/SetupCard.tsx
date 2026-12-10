/**
 * The project page's setup: what is set up once — who has access, merging, spend, code — as the
 * cells of one card. Its facts stand one under another in the first column, each its quiet label,
 * its one action at the label's end, then what it says; the one cell that is a picture (`side`:
 * spend's chart) fills the second column beside them, as tall as they are; a cell that is a list
 * (`wide`: the code repositories) takes the card's width under both. A setup with nothing to say
 * is not drawn, so the card holds only what is there; with no picture the facts take the card's
 * width. On a phone it is one column, in the order written (a flex column: no cell is placed).
 */
import { createContext, useContext, type ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { PAGE_GROUP, PAGE_SIDE } from "./pageLayout";
import { SectionHeader } from "~/components/ui/section";

const InSetupCard = createContext(false);

/**
 * The card's cells: facts in the first column with a hairline between them, the `side` cell in
 * the second over the two rows the facts beside it take, a `wide` cell across both under them.
 */
const SETUP_GRID =
  "grid grid-cols-2 max-sm:flex max-sm:flex-col [&>*]:col-start-1 [&>*]:border-border [&>:not([data-setup-side])~:not([data-setup-side])]:border-t [&>[data-setup-wide]]:col-span-2 [&:not(:has(>[data-setup-side]))>*]:col-span-2 [&>[data-setup-side]]:col-start-2 [&>[data-setup-side]]:[grid-row:1/span_2] [&>[data-setup-side]]:border-l max-sm:[&>[data-setup-side]]:border-t max-sm:[&>[data-setup-side]]:border-l-0";

export function SetupCard({ children }: { readonly children: ReactNode }) {
  return (
    <div aria-label="Setup" className={PAGE_SIDE} data-zerops-surface="project-setup" role="group">
      <Card>
        <div className={SETUP_GRID}>
          <InSetupCard.Provider value>{children}</InSetupCard.Provider>
        </div>
      </Card>
    </div>
  );
}

/**
 * One setup: its quiet label, then what it says, its one action a secondary button. Inside the
 * setup card the action stands at the label's end; on its own, at its card's end. `rows`: it
 * holds rows with padding of their own. `empty`: nothing is set up yet — what it is for, its one
 * verb.
 */
export function SetupRow({
  label,
  action,
  busy = false,
  rows = false,
  empty = false,
  side = false,
  wide = false,
  children,
  surface,
}: {
  readonly label: string;
  readonly action?: ReactNode;
  /** Read still: its line holds its room. */
  readonly busy?: boolean;
  readonly rows?: boolean;
  readonly empty?: boolean;
  /** A picture, not a fact: it fills the card's second column, and what it holds may grow. */
  readonly side?: boolean;
  /** A list, not a fact: it takes the card's width, under the facts and the picture. */
  readonly wide?: boolean;
  readonly children: ReactNode;
  /** Its `data-zerops-surface`, where a scenario or a harness finds it. */
  readonly surface?: string;
}) {
  const cell = useContext(InSetupCard);
  if (cell)
    return (
      <section
        aria-busy={busy ? "true" : undefined}
        aria-label={label}
        className={
          side
            ? "flex min-w-0 flex-col gap-2 px-4 pt-3 pb-4"
            : "grid min-w-0 content-start gap-2 px-4 pt-3 pb-4"
        }
        data-setup-side={side ? "" : undefined}
        data-setup-wide={wide ? "" : undefined}
        data-zerops-surface={surface}
      >
        <SectionHeader action={action} size="panel" title={label} />
        <div
          className={
            side
              ? "flex min-h-0 flex-1 flex-col gap-3"
              : rows
                ? "-mx-2 grid gap-1"
                : empty
                  ? "grid gap-3 [&>p]:text-line [&>p]:leading-5 [&>p]:text-muted-foreground"
                  : "grid gap-3"
          }
        >
          {children}
        </div>
      </section>
    );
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
