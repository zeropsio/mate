import type { ComponentProps, ReactNode } from "react";

import { EmptyState } from "~/components/ui/empty";
import { Loading } from "~/components/ui/loading";

import { WorkList } from "./WorkList";
import { WorkNewTask } from "./WorkNewTask";

export function WorkingOnTab({
  active,
  children,
  defaultNewTaskOpen,
  notStarted,
  reading,
  readFailed,
  ...list
}: Omit<ComponentProps<typeof WorkList>, "notStarted"> & {
  readonly active: boolean;
  readonly children: ReactNode;
  readonly defaultNewTaskOpen: boolean;
  readonly notStarted: NonNullable<ComponentProps<typeof WorkList>["notStarted"]>;
  readonly reading: boolean;
  readonly readFailed: boolean;
}) {
  const empty = list.rows.length === 0 && notStarted.length === 0;
  return (
    <>
      {active ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4">
          {children}
          {empty && readFailed ? null : empty && reading ? (
            <Loading label="Work" shape="lines" />
          ) : (
            <>
              {list.rows.length === 0 ? (
                <EmptyState size="line">Nothing in progress</EmptyState>
              ) : null}
              <WorkList {...list} notStarted={notStarted} />
            </>
          )}
        </div>
      ) : null}
      <WorkNewTask
        active={active}
        appId={list.groupId}
        defaultOpen={defaultNewTaskOpen}
        key={list.groupId}
      />
    </>
  );
}
