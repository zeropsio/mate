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

export function CheckedTab(props: PhaseRows) {
  const queue = useMemo(() => workBatchQueue("merge", props.rows), [props.rows]);
  const mergeAll = useWorkBatch(queue);
  return (
    <CheckedTabView
      {...props}
      count={queue.length}
      mergeAll={mergeAll.state}
      onBatchPress={mergeAll.press}
    />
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
  ...list
}: PhaseRows & {
  readonly count: number;
  readonly mergeAll: WorkBatchState;
  readonly onBatchPress: ReturnType<typeof useWorkBatch>["press"];
}) {
  const offer = workBatchBar("merge", mergeAll, count);
  const empty = list.rows.length === 0 && (list.notStarted?.length ?? 0) === 0;
  return (
    <>
      <WorkTabs {...tabs} />
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {children}
        {empty && offer === null ? (
          <WorkEmptyLine
            readFailed={readFailed}
            reading={reading}
            words={WORK_EMPTY_WORDS.preview}
          />
        ) : (
          <WorkList
            {...list}
            batch={
              offer === null
                ? undefined
                : {
                    preferred:
                      mergeAll.kind === "running" || mergeAll.kind === "stopping"
                        ? "merging"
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
