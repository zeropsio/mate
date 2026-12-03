import type { HqChange } from "@t3tools/shared/hqChanges";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";
import { buildThreadRouteParams } from "~/threadRoutes";

import { useWorkBatch } from "./useWorkBatch";
import { OfferedWorkBar } from "./WorkBar";
import type { RunningWorkChat } from "./work.logic";
import {
  workBatchBar,
  workBatchList,
  workBatchQueue,
  type WorkBatchState,
} from "./workBatch.logic";
import { WorkList, WorkListRow } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface WorkingRows extends Omit<
  ComponentProps<typeof WorkList>,
  "leading" | "notes" | "remainingLabel" | "waitsAction"
> {
  readonly tabs: ComponentProps<typeof WorkTabs>;
  readonly children?: ReactNode;
  readonly notStarted: NonNullable<ComponentProps<typeof WorkList>["notStarted"]>;
  readonly running?: ReadonlyArray<RunningWorkChat>;
  readonly reading: boolean;
  readonly readFailed: boolean;
}

export function WorkingOnTab({
  changes,
  ...props
}: WorkingRows & {
  readonly changes: ReadonlyArray<HqChange> | undefined;
}) {
  const queue = useMemo(() => workBatchQueue("accept", props.rows, changes), [props.rows, changes]);
  const acceptAll = useWorkBatch("accept", queue);
  const navigate = useNavigate();
  return (
    <WorkingOnTabView
      {...props}
      count={queue.length}
      acceptAll={acceptAll.state}
      onBatchPress={acceptAll.press}
      onOpenChat={(ref) =>
        void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) })
      }
    />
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
  running = [],
  onOpenChat,
  reading,
  readFailed,
  ...context
}: WorkingRows & {
  readonly count: number;
  readonly acceptAll: WorkBatchState;
  readonly onBatchPress: ReturnType<typeof useWorkBatch>["press"];
  readonly onOpenChat?: (ref: RunningWorkChat["ref"]) => void;
}) {
  const noActiveWork = rows.length === 0 && running.length === 0;
  const empty = noActiveWork && notStarted.length === 0;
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
            {noActiveWork && !readFailed && !reading ? (
              <EmptyState size="line">Nothing in progress</EmptyState>
            ) : null}
            {running.length === 0 ? null : (
              <ul aria-label="Running conversations" className="m-0 list-none p-0">
                {running.map(({ projectId, ref, title }) => {
                  const mate = context.mateOf(projectId);
                  return (
                    <li key={scopedThreadKey(ref)}>
                      <WorkListRow
                        mate={
                          mate === undefined
                            ? undefined
                            : { shape: mate.shape, tint: mate.tint ?? "slate" }
                        }
                        number={undefined}
                        onOpen={onOpenChat === undefined ? undefined : () => onOpenChat(ref)}
                        title={title}
                        words={`${mate?.name ?? "Mate"} works on it now`}
                        working
                      />
                    </li>
                  );
                })}
              </ul>
            )}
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
