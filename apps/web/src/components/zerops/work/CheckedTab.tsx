import type { HqChange } from "@t3tools/shared/hqChanges";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";

import {
  workBatchBar,
  workBatchList,
  workBatchQueue,
  type WorkBatchState,
} from "./workBatch.logic";
import { useWorkBatch } from "./useWorkBatch";
import { OfferedWorkBar } from "./WorkBar";
import { WorkList } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface CheckedRows extends Omit<
  ComponentProps<typeof WorkList>,
  "leading" | "notes" | "notStarted" | "remainingLabel" | "waitsAction"
> {
  readonly tabs: ComponentProps<typeof WorkTabs>;
  readonly children?: ReactNode;
  readonly reading?: boolean;
  readonly readFailed?: boolean;
}

export function CheckedTab({
  changes,
  detail,
  ...props
}: CheckedRows & {
  readonly changes: ReadonlyArray<HqChange> | undefined;
  readonly detail?: ReactNode;
}) {
  const queue = useMemo(() => workBatchQueue("merge", props.rows, changes), [props.rows, changes]);
  const mergeAll = useWorkBatch("merge", queue);
  return detail === undefined ? (
    <CheckedTabView
      {...props}
      count={queue.length}
      mergeAll={mergeAll.state}
      onBatchPress={mergeAll.press}
    />
  ) : (
    <>
      <WorkTabs {...props.tabs} />
      <div className="min-h-0 flex-1 overflow-y-auto">{detail}</div>
    </>
  );
}

export function CheckedTabView({
  tabs,
  children,
  reading,
  readFailed,
  count,
  mergeAll,
  onBatchPress,
  rows,
  ...context
}: CheckedRows & {
  readonly count: number;
  readonly mergeAll: WorkBatchState;
  readonly onBatchPress: ReturnType<typeof useWorkBatch>["press"];
}) {
  const bar = workBatchBar("merge", mergeAll, count);
  return (
    <>
      <WorkTabs {...tabs} />
      <div className="flex min-h-0 flex-1 flex-col" data-slot="checked-tab">
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
          {children}
          {rows.length > 0 ? (
            <WorkList
              {...context}
              {...workBatchList("merge", mergeAll, rows)}
              remainingLabel="Checked work"
            />
          ) : readFailed ? null : reading ? (
            <Loading label="Work" shape="lines" />
          ) : (
            <EmptyState size="line">Nothing checked yet</EmptyState>
          )}
        </div>
        {bar === null ? null : <OfferedWorkBar {...bar} edge="top" onPress={onBatchPress} />}
      </div>
    </>
  );
}
