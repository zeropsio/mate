import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { WorkSelection } from "~/rightPanelStore";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { taskStatusWords } from "~/zerops/taskStatus";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { useTaskLife } from "../board/TaskLine";
import { mateHolderName, whose } from "../board/taskLife.logic";
import { MateFace } from "../primitives";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import { RECENT_SHOWN } from "../projectAutomation/taskBoard.logic";
import type { BoardView } from "../projectAutomation/boardView";
import type { WorkBatchRowNote } from "./workBatch.logic";
import { workGroups, workTaskHolder, type WorkGroup, type WorkRow } from "./work.logic";

type Task = Extract<WorkRow, { kind: "task" }>["row"];
type Change = Extract<WorkRow, { kind: "change" }>;
const noWorkRows: ReadonlyArray<WorkRow> = [];

interface WorkListContext {
  readonly faceOf: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly onOpen: (work: WorkSelection) => void;
  readonly notes?: ReadonlyMap<string, WorkBatchRowNote> | undefined;
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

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

function WorkTaskRow({ row, onOpen, faceOf, mateOf }: WorkListContext & { readonly row: Task }) {
  const projectId = row.holder?.projectId;
  const face = projectId === undefined ? undefined : faceOf?.(projectId);
  const mate = projectId === undefined ? undefined : mateOf(projectId);
  const { life } = useTaskLife(row, face, null);
  const parts =
    row.lane === "notStarted"
      ? [row.why ?? row.origin.words, row.age]
      : [
          whose(row, mate?.name ?? null),
          lowerFirst(row.state ?? taskStatusWords(row.status, row.linkedStanding)),
          row.age,
        ];
  return (
    <WorkListRow
      mate={
        projectId === undefined
          ? undefined
          : { shape: face?.shape ?? mate?.shape, tint: face?.tint ?? mate?.tint ?? "slate" }
      }
      number={row.change?.said}
      onOpen={() => onOpen({ taskId: row.id })}
      title={row.title}
      words={parts.filter(Boolean).join(" · ")}
      working={life.pulse}
    />
  );
}

export function WorkChangeRow({
  row,
  mateOf,
  onOpen,
  note,
  merged = false,
}: Pick<WorkListContext, "mateOf"> & {
  readonly onOpen: (change: Change["change"]["pull"]) => void;
  readonly row: Change;
  readonly note?: WorkBatchRowNote | undefined;
  readonly merged?: boolean;
}) {
  const { pull, numberLabel, status, who } = row.change;
  const mate = mateOf(pull.mateProjectId);
  const name = mate?.name ?? null;
  const holder = pull.mateGone
    ? null
    : (whose({ holder: workTaskHolder(row) }, name) ??
      (mate?.automated || who === name ? name : mateHolderName(name, who === "You" ? "you" : who)));
  const parts = [
    holder,
    merged
      ? lowerFirst(row.stage?.short ?? status.short)
      : (note?.words ?? lowerFirst(status.accepted ?? status.short)),
    merged || (note === undefined && status.accepted === undefined) ? row.age : null,
  ];
  return (
    <WorkListRow
      failure={note?.kind === "failed"}
      mate={pull.mateGone ? undefined : { shape: mate?.shape, tint: mate?.tint ?? "slate" }}
      number={numberLabel}
      onOpen={() => onOpen(pull)}
      title={(merged ? row.task?.title : undefined) ?? displayChangeTitle(pull)}
      words={parts.filter(Boolean).join(" · ")}
      working={
        !merged &&
        (note?.kind === "running" || (!pull.mateGone && pull.standing?.draft?.kind === "working"))
      }
    />
  );
}

function WorkRows({
  rows,
  notes,
  ...context
}: WorkListContext & {
  readonly rows: ReadonlyArray<WorkRow>;
}) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row) => (
        <li key={row.key}>
          {row.kind === "change" ? (
            <WorkChangeRow {...context} note={notes?.get(row.key)} row={row} />
          ) : (
            <WorkTaskRow {...context} row={row.row} />
          )}
        </li>
      ))}
    </ul>
  );
}

function WorkGroupTitle({ group }: { readonly group: WorkGroup }) {
  return (
    <>
      {group.key === "waits" ? <ChangeGlyph className="size-3 text-primary" /> : null}
      <span className={group.key === "waits" ? "text-primary" : undefined}>
        {group.label}
        {group.hideCount ? null : ` · ${group.rows.length}`}
      </span>
    </>
  );
}

function WorkGroupHead({
  title,
  action,
}: {
  readonly title: ReactElement;
  readonly action: ReactNode;
}) {
  return action == null ? (
    title
  ) : (
    <div className="flex items-center">
      {title}
      <div className="min-w-0 flex-1">{action}</div>
    </div>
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
        <WorkGroupHead
          action={action}
          title={
            <Text render={nested ? <h3 /> : <h2 />} variant="label">
              <CollapsibleTrigger
                render={<Button className="group w-full justify-start" size="sm" variant="ghost" />}
              >
                <ChevronRightIcon aria-hidden="true" className="group-aria-expanded:rotate-90" />
                <WorkGroupTitle group={group} />
              </CollapsibleTrigger>
            </Text>
          }
        />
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
  const groups = workGroups(rows, notStarted, context.mateOf, remainingLabel, leading);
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
                <WorkGroupHead
                  action={action}
                  title={
                    <Text
                      className="flex items-center gap-1.5 px-2.5 py-1"
                      render={<h2 />}
                      variant="label"
                    >
                      <WorkGroupTitle group={group} />
                    </Text>
                  }
                />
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
