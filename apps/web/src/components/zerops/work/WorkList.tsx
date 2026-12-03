import { workActivityWords, workStateWords } from "@t3tools/client-runtime/zerops";
import { Fragment, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { WorkSelection } from "~/rightPanelStore";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { MateFace } from "../primitives";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import { RECENT_SHOWN } from "../projectAutomation/taskBoard.logic";
import type { BoardView } from "../projectAutomation/boardView";
import type { WorkBatchRowNote } from "./workBatch.logic";
import { workGroups, type WorkGroup, type WorkRow } from "./work.logic";
import { formatWorkTime } from "./workTime";

const noWorkRows: ReadonlyArray<WorkRow> = [];

interface WorkListContext {
  readonly faceOf: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly onOpen: (work: WorkSelection) => void;
  readonly notes?: ReadonlyMap<string, WorkBatchRowNote> | undefined;
}

export function WorkListRow({
  title,
  number,
  mate,
  words,
  working = false,
  failure,
  onOpen,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly words: string;
  readonly working?: boolean;
  readonly failure?: boolean;
  readonly onOpen?: (() => void) | undefined;
}) {
  const row = {
    lead:
      mate === undefined ? (
        <Dot hollow />
      ) : (
        <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint} />
      ),
    line: (
      <span className="flex min-w-0 items-center gap-1.5">
        {working ? (
          <Spinner aria-label="Working now" className="shrink-0" size="xs" tone="busy" />
        ) : null}
        {failure === true ? (
          <Text variant="error">{words}</Text>
        ) : (
          <span className="truncate">{words}</span>
        )}
      </span>
    ),
    lineWraps: failure === true,
    meta: number,
    title,
  };
  if (onOpen === undefined) return <Row {...row} />;
  return <Row {...row} pressable render={<button onClick={onOpen} type="button" />} />;
}

function WorkRows({
  rows,
  notes,
  faceOf,
  mateOf,
  onOpen,
}: WorkListContext & { readonly rows: ReadonlyArray<WorkRow> }) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row) => {
        const { change, task, mateProjectId, failed, busy } = row;
        const mate =
          mateProjectId === undefined
            ? undefined
            : (faceOf?.(mateProjectId) ?? mateOf(mateProjectId));
        const open =
          change !== null
            ? () => onOpen({ repository: change.repo, number: change.number })
            : task === null
              ? undefined
              : () => onOpen({ taskId: task });
        const note = notes?.get(row.key);
        const words =
          note?.words ??
          (failed.length > 0
            ? workActivityWords(failed[0], true)
            : workStateWords(row.state, busy));
        const time =
          row.state === "checked" && row.acceptedAt !== undefined
            ? formatWorkTime(row.acceptedAt)
            : undefined;
        return (
          <li key={row.key}>
            <WorkListRow
              failure={note?.kind === "failed" || failed.length > 0}
              mate={
                mate === undefined ? undefined : { shape: mate.shape, tint: mate.tint ?? "slate" }
              }
              number={change === null ? undefined : `#${change.number}`}
              onOpen={open}
              title={row.title}
              words={[row.holderName, words, time].filter(Boolean).join(" · ")}
              working={note?.kind === "running" || busy.length > 0}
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
  readonly rows: ReadonlyArray<WorkRow>;
  readonly notStarted?: ReadonlyArray<WorkRow>;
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
