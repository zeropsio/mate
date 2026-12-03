import type { HqChange } from "@t3tools/shared/hqChanges";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";

import { useWorkBatch } from "./useWorkBatch";
import { OfferedWorkBar } from "./WorkBar";
import {
  workBatchBar,
  workBatchList,
  workBatchQueue,
  type WorkBatchState,
} from "./workBatch.logic";
import { WorkList } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface WorkingRows extends Omit<
  ComponentProps<typeof WorkList>,
  "leading" | "notes" | "remainingLabel" | "waitsAction"
> {
  readonly tabs: ComponentProps<typeof WorkTabs>;
  readonly children?: ReactNode;
  readonly notStarted: NonNullable<ComponentProps<typeof WorkList>["notStarted"]>;
  readonly reading: boolean;
  readonly readFailed: boolean;
}

export function WorkingOnTab({
  changes,
  detail,
  ...props
}: WorkingRows & {
  readonly changes: ReadonlyArray<HqChange> | undefined;
  readonly detail?: ReactNode;
}) {
  const queue = useMemo(() => workBatchQueue("accept", props.rows, changes), [props.rows, changes]);
  const acceptAll = useWorkBatch("accept", queue);
  return detail === undefined ? (
    <WorkingOnTabView
      {...props}
      count={queue.length}
      acceptAll={acceptAll.state}
      onBatchPress={acceptAll.press}
    />
  ) : (
    <>
      <WorkTabs {...props.tabs} />
      <div className="min-h-0 flex-1 overflow-y-auto">{detail}</div>
    </>
  );
}

export function WorkingOnTabView({
  tabs,
  children,
  count,
  acceptAll,
  onBatchPress,
  rows,
  notStarted,
  reading,
  readFailed,
  ...context
}: WorkingRows & {
  readonly count: number;
  readonly acceptAll: WorkBatchState;
  readonly onBatchPress: ReturnType<typeof useWorkBatch>["press"];
}) {
  const empty = rows.length === 0 && notStarted.length === 0;
  const bar = workBatchBar("accept", acceptAll, count);
  return (
    <>
      <WorkTabs {...tabs} />
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {children}
        {empty && readFailed && bar === null ? null : empty && reading && bar === null ? (
          <Loading label="Work" shape="lines" />
        ) : (
          <>
            {rows.length === 0 && !readFailed && !reading ? (
              <EmptyState size="line">Nothing in progress</EmptyState>
            ) : null}
            <WorkList
              {...context}
              {...workBatchList("accept", acceptAll, rows)}
              notStarted={notStarted}
              remainingLabel="In the making"
              waitsAction={
                bar === null ? undefined : (
                  <OfferedWorkBar {...bar} edge="none" onPress={onBatchPress} />
                )
              }
            />
          </>
        )}
      </div>
    </>
  );
}
