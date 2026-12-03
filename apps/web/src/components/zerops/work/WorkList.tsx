import { Fragment, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { SectionHeader } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import type { WorkSelection } from "~/rightPanelStore";

import { ChangeGlyph } from "../board/ChangeGlyph";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import { RECENT_SHOWN } from "../projectAutomation/taskBoard.logic";
import type { BoardView } from "../projectAutomation/boardView";
import type { WorkBatchRowNote } from "./workBatch.logic";
import { workGroups, workRowLine, type WorkGroup, type WorkRow as WorkEntry } from "./work.logic";
import { WorkRow } from "./WorkRow";

const noWorkRows: ReadonlyArray<WorkEntry> = [];

interface WorkListContext {
  readonly faceOf?: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly onOpen: (work: WorkSelection) => void;
  readonly notes?: ReadonlyMap<string, WorkBatchRowNote> | undefined;
}

export function WorkRows({
  rows,
  notes,
  faceOf,
  mateOf,
  onOpen,
}: WorkListContext & { readonly rows: ReadonlyArray<WorkEntry> }) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row) => {
        const { change, task, mateProjectId } = row;
        const mate =
          row.holder === null || mateProjectId === undefined
            ? undefined
            : (faceOf?.(mateProjectId) ?? mateOf(mateProjectId));
        const open =
          change !== null
            ? () => onOpen({ repository: change.repo, number: change.number })
            : task === null
              ? undefined
              : () => onOpen({ taskId: task });
        const note = notes?.get(row.key);
        const line = workRowLine(row);
        return (
          <li key={row.key}>
            <WorkRow
              line={
                note === undefined
                  ? line
                  : {
                      owner: line.owner,
                      words: note.words,
                      tone: note.kind === "running" ? "busy" : "failed",
                    }
              }
              mate={
                mate === undefined ? undefined : { shape: mate.shape, tint: mate.tint ?? "slate" }
              }
              number={change === null ? undefined : `#${change.number}`}
              onOpen={open}
              title={row.title}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** Use the row's 10 px inset, 32 px face column and 12 px gap. A fold keeps its own 22 px lead. */
export function WorkListHead(
  props: Omit<ComponentProps<typeof SectionHeader>, "className" | "size">,
) {
  return (
    <div className={props.folds ? "relative ps-8 pe-2.5" : "relative ps-13.5 pe-2.5"}>
      <SectionHeader {...props} size="panel" />
    </div>
  );
}

function WorkListHeading({
  group,
  action,
  nested = false,
}: {
  readonly group: WorkGroup;
  readonly action?: ReactNode;
  readonly nested?: boolean;
}) {
  return (
    <WorkListHead
      action={action}
      count={group.hideCount ? undefined : group.rows.length}
      folds={group.fold !== undefined}
      level={nested ? 3 : 2}
      title={
        group.key === "waits" ? (
          <span>
            <ChangeGlyph className="absolute start-5 top-1/2 size-3 -translate-y-1/2 text-primary" />
            {group.label}
          </span>
        ) : (
          group.label
        )
      }
    />
  );
}

function FoldedWorkGroup({
  group,
  action,
  nested = false,
  ...context
}: WorkListContext & {
  readonly group: WorkGroup;
  readonly action?: ReactNode;
  readonly nested?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const more = group.rows.length - RECENT_SHOWN;
  return (
    <section className="mt-1">
      <Collapsible defaultOpen={group.fold === "open"}>
        <WorkListHeading action={action} group={group} nested={nested} />
        <CollapsiblePanel>
          <WorkRows {...context} rows={expanded ? group.rows : group.rows.slice(0, RECENT_SHOWN)} />
          {more > 0 ? (
            <Button
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              size="sm"
              variant="link"
            >
              {expanded ? "Show less" : `Show ${more} more`}
            </Button>
          ) : null}
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}

export function WorkList({
  rows,
  notStarted = noWorkRows,
  leading,
  remainingLabel,
  waitsAction,
  ...context
}: WorkListContext & {
  readonly rows: ReadonlyArray<WorkEntry>;
  readonly notStarted?: ReadonlyArray<WorkEntry>;
  readonly leading?: WorkGroup;
  readonly remainingLabel: string;
  readonly waitsAction?: ReactNode;
}) {
  const groups = workGroups(rows, notStarted, remainingLabel, leading);
  return (
    <>
      {groups.some(({ key }) => key === "waits") ? null : waitsAction}
      {groups.map((group, index) => {
        const action = group.key === "waits" ? waitsAction : undefined;
        return (
          <Fragment key={group.key}>
            {group.fold !== undefined ? (
              <FoldedWorkGroup {...context} action={action} group={group} />
            ) : (
              <>
                <WorkListHeading action={action} group={group} />
                {group.holders === undefined ? (
                  <WorkRows {...context} rows={group.rows} />
                ) : (
                  group.holders.map((holder) => (
                    <FoldedWorkGroup {...context} group={holder} key={holder.key} nested />
                  ))
                )}
              </>
            )}
            {group.key === "waits" && index + 1 < groups.length ? (
              <Separator className="my-2" />
            ) : null}
          </Fragment>
        );
      })}
    </>
  );
}
