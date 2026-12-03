import { WORK_EMPTY_WORDS } from "@t3tools/client-runtime/zerops";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { workBatchBar, workBatchQueue, type WorkBatchState } from "./workBatch.logic";
import { useWorkBatch } from "./useWorkBatch";
import { WorkBatchPress } from "./WorkGroupHead";
import { WorkEmptyLine } from "./WorkEmptyLine";
import { WorkList } from "./WorkList";
import { WorkTabs } from "./WorkTabs";

interface PhaseRows extends Omit<ComponentProps<typeof WorkList>, "batch"> {
  readonly tabs: ComponentProps<typeof WorkTabs>;
  readonly children?: ReactNode;
  readonly reading?: boolean;
  readonly readFailed?: boolean;
}

export function WorkingOnTab(props: PhaseRows) {
  const queue = useMemo(() => workBatchQueue("accept", props.rows), [props.rows]);
  const acceptAll = useWorkBatch(queue);
  return (
    <WorkingOnTabView
      {...props}
      count={queue.length}
      acceptAll={acceptAll.state}
      onBatchPress={acceptAll.press}
    />
  );
}

export function WorkingOnTabView({
  tabs,
  children,
  reading,
  readFailed,
  count,
  acceptAll,
  onBatchPress,
  ...list
}: PhaseRows & {
  readonly count: number;
  readonly acceptAll: WorkBatchState;
  readonly onBatchPress: ReturnType<typeof useWorkBatch>["press"];
}) {
  const offer = workBatchBar("accept", acceptAll, count);
  const empty = list.rows.length === 0 && (list.notStarted?.length ?? 0) === 0;
  return (
    <>
      <WorkTabs {...tabs} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {children}
        {empty && offer === null ? (
          <WorkEmptyLine readFailed={readFailed} reading={reading} words={WORK_EMPTY_WORDS.draft} />
        ) : (
          <WorkList
            {...list}
            batch={
              offer === null
                ? undefined
                : {
                    preferred:
                      acceptAll.kind === "running" || acceptAll.kind === "stopping"
                        ? "checking"
                        : "waits",
                    action: <WorkBatchPress offer={offer} onPress={onBatchPress} />,
                  }
            }
          />
        )}
      </div>
    </>
  );
}
