import type { HqChange } from "@t3tools/shared/hqChanges";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";

import { mergeAllBar, mergeAllList, mergeAllQueue, type MergeAllState } from "./mergeAll.logic";
import { useMergeAll } from "./useMergeAll";
import { OfferedWorkBar } from "./WorkBar";
import { WorkList } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface CheckedRows extends Omit<
  ComponentProps<typeof WorkList>,
  "leading" | "notes" | "notStarted"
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
  const queue = useMemo(() => mergeAllQueue(props.rows, changes), [props.rows, changes]);
  const mergeAll = useMergeAll(queue);
  return detail === undefined ? (
    <CheckedTabView
      {...props}
      count={queue.length}
      mergeAll={mergeAll.state}
      onMergeAll={mergeAll.start}
      onStop={mergeAll.stop}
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
  onMergeAll,
  onStop,
  rows,
  ...context
}: CheckedRows & {
  readonly count: number;
  readonly mergeAll: MergeAllState;
  readonly onMergeAll: () => void;
  readonly onStop: () => void;
}) {
  const bar = mergeAllBar(mergeAll, count);
  return (
    <>
      <WorkTabs {...tabs} />
      <div className="flex min-h-0 flex-1 flex-col" data-slot="checked-tab">
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
          {children}
          {rows.length > 0 ? (
            <WorkList {...context} {...mergeAllList(mergeAll, rows)} />
          ) : readFailed ? null : reading ? (
            <Loading label="Work" shape="lines" />
          ) : (
            <EmptyState size="line">Nothing checked yet</EmptyState>
          )}
        </div>
        {bar === null ? null : (
          <OfferedWorkBar
            {...bar}
            edge="top"
            onPress={(intent) => {
              if (intent.kind === "press") {
                if (intent.action === "start") onMergeAll();
                else onStop();
              }
            }}
          />
        )}
      </div>
    </>
  );
}
