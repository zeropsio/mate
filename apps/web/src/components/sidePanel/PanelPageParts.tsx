/**
 * The bones every side-panel page is built from, so no page draws its own: its bar of tools, what
 * it says while it holds nothing (on the quiet ground of a well, never floating), while it reads,
 * and when its own source failed, with Try again. A page has no head: the frame names its place or
 * its visit.
 */
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading, type LoadingShape } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { PanelBar } from "~/components/ui/panel-bar";

/**
 * A page's tools across its top, under the frame's head: where it is (an address, a path, a
 * table), its few presses at the end. The rule under it parts it from what it heads.
 */
export function PanelPageBar({
  children,
  end,
}: {
  /** Where the page is, from its start edge. */
  readonly children?: ReactNode;
  /** Its presses, at its end. */
  readonly end?: ReactNode;
}) {
  return (
    <PanelBar data-panel-page-bar="" edge="frame" size="lg">
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {end === undefined || end === null ? null : (
        <div className="flex shrink-0 items-center">{end}</div>
      )}
    </PanelBar>
  );
}

/**
 * A page that holds nothing yet: its mark, what will be here and how it comes, and at most one
 * press, on a well's quiet ground inset from the page's edges.
 */
export function PanelEmpty({
  mark,
  title,
  children,
  action,
}: {
  /** The place's own icon. */
  readonly mark: ReactNode;
  readonly title: ReactNode;
  /** The one line: what will be here, true for this viewer. */
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-3" data-panel-page-state="empty">
      <Card className="flex-1 justify-center" variant="well">
        <EmptyState
          action={action}
          level={2}
          mark={<LogoTile size="lg">{mark}</LogoTile>}
          size="section"
          title={title}
        >
          {children}
        </EmptyState>
      </Card>
    </div>
  );
}

/** A page reading its source: its own shape held, in its place, until the answer replaces it. */
export function PanelReading({
  label,
  shape = "rows",
}: {
  /** What is being read, for assistive technology. */
  readonly label: string;
  readonly shape?: LoadingShape;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-5" data-panel-page-state="reading">
      <Loading label={label} shape={shape} />
    </div>
  );
}

/** A page whose own source failed: what failed, why where it helps, and Try again. */
export function PanelFailure({
  cause,
  why,
  onRetry,
}: {
  readonly cause: ReactNode;
  readonly why?: ReactNode;
  /** Reads the source again; none where nothing here can. */
  readonly onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col p-3" data-panel-page-state="failed">
      <Failure
        action={
          onRetry === undefined ? undefined : (
            <Button onClick={onRetry} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
        cause={cause}
      >
        {why}
      </Failure>
    </div>
  );
}
