import { createContext, use, type ReactNode } from "react";

import { Seam } from "./ConversationRows";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { TimelineLoadEarlierHeader } from "./TimelineLoadEarlierHeader";
import { MateAwaySinceContext } from "./runCardContext";
import {
  TimelineChangesLeftCtx,
  TimelineHelpersCtx,
  TimelineRowCtx,
  type TimelineHelpersReading,
  type TimelineRowSharedState,
} from "./timelineContext";
import type { TimestampFormat } from "@t3tools/contracts/settings";

/**
 * The conversation's earlier turns, where they would stand: provided by the list beside its rows,
 * read only by the line that marks them, so a press loading them redraws no other row.
 */
const EarlierTurnsContext = createContext<EarlierTurns | null>(null);

interface EarlierTurns {
  readonly loading: boolean;
  readonly onLoadEarlier: () => void;
}

/** What the list's rows read: the state they share, and apart from it the earlier turns. */
export function TimelineProviders({
  shared,
  helpers,
  earlier,
  changesLeft,
  awaySince,
  children,
}: {
  readonly shared: TimelineRowSharedState;
  readonly helpers: TimelineHelpersReading;
  readonly earlier: EarlierTurns | null;
  readonly changesLeft: ReadonlySet<number>;
  /** Since when the Mate is out of reach; null while it can be reached. */
  readonly awaySince: string | null;
  readonly children: ReactNode;
}) {
  return (
    <TimelineRowCtx value={shared}>
      <EarlierTurnsContext value={earlier}>
        <TimelineChangesLeftCtx value={changesLeft}>
          <TimelineHelpersCtx value={helpers}>
            <MateAwaySinceContext value={awaySince}>{children}</MateAwaySinceContext>
          </TimelineHelpersCtx>
        </TimelineChangesLeftCtx>
      </EarlierTurnsContext>
    </TimelineRowCtx>
  );
}

/**
 * Where earlier turns not loaded yet stand between rows kept from them on their own (an open
 * request) and the turns loaded: the line says so, and *Load earlier turns* loads them there.
 */
export function TimelineEarlierSeam({
  row,
  timestampFormat,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "seam" }>;
  readonly timestampFormat: TimestampFormat;
}) {
  const earlier = use(EarlierTurnsContext);
  return (
    <div data-timeline-earlier>
      <Seam row={row} timestampFormat={timestampFormat} />
      {earlier === null ? null : (
        <TimelineLoadEarlierHeader
          fade={false}
          loading={earlier.loading}
          onLoadEarlier={earlier.onLoadEarlier}
        />
      )}
    </div>
  );
}
