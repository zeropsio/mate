import { Link } from "@tanstack/react-router";
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, useState, type ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Dot } from "~/components/ui/dot";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { WorkReference } from "~/rightPanelStore";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { taskStatusWords } from "~/zerops/taskStatus";

import { ChangeGlyph } from "../board/ChangeGlyph";
import { useTaskLife } from "../board/TaskLine";
import { mateHolderName, whose } from "../board/taskLife.logic";
import { MateFace } from "../primitives";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import { RECENT_SHOWN } from "../projectAutomation/taskBoard.logic";
import type { BoardView } from "../projectAutomation/boardView";
import type { MergeAllRowNote } from "./mergeAll.logic";
import { workGroups, workTaskHolder, type WorkGroup, type WorkRow } from "./work.logic";

type Task = Extract<WorkRow, { kind: "task" }>["row"];
type Change = Extract<WorkRow, { kind: "change" }>;

interface WorkListContext {
  readonly groupId: string;
  readonly faceOf: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly onOpen: (work: WorkReference) => void;
  readonly notes?: ReadonlyMap<string, MergeAllRowNote> | undefined;
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

function WorkListRow({
  title,
  number,
  mate,
  words,
  working,
  failure,
  render,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly words: string;
  readonly working: boolean;
  readonly failure?: boolean;
  readonly render: ReactElement;
}) {
  return (
    <Row
      lead={
        mate === undefined ? (
          <Dot hollow />
        ) : (
          <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint} />
        )
      }
      line={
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
      }
      lineWraps={failure === true}
      meta={number}
      pressable
      render={render}
      title={title}
    />
  );
}

function WorkTaskRow({ row, groupId, faceOf, mateOf }: WorkListContext & { readonly row: Task }) {
  const projectId = row.holder?.projectId;
  const face = projectId === undefined ? undefined : faceOf?.(projectId);
  const mate = projectId === undefined ? undefined : mateOf(projectId);
  const { life } = useTaskLife(row, face, null);
  const parts =
    row.lane === "queued"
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
      render={<Link params={{ groupId }} search={{ task: row.id }} to="/group/$groupId/board" />}
      title={row.title}
      words={parts.filter(Boolean).join(" · ")}
      working={life.pulse}
    />
  );
}

function WorkChangeRow({
  row,
  mateOf,
  onOpen,
  note,
}: WorkListContext & { readonly row: Change; readonly note: MergeAllRowNote | undefined }) {
  const { pull, numberLabel, status, who } = row.change;
  const mate = mateOf(pull.mateProjectId);
  const name = mate?.name ?? null;
  const holder = pull.mateGone
    ? null
    : (whose({ holder: workTaskHolder(row) }, name) ??
      (mate?.automated || who === name ? name : mateHolderName(name, who === "You" ? "you" : who)));
  const parts = [
    holder,
    note?.words ?? lowerFirst(status.accepted ?? status.short),
    note === undefined && status.accepted === undefined ? row.age : null,
  ];
  return (
    <WorkListRow
      failure={note?.kind === "failed"}
      mate={pull.mateGone ? undefined : { shape: mate?.shape, tint: mate?.tint ?? "slate" }}
      number={numberLabel}
      render={<button onClick={() => onOpen(pull)} type="button" />}
      title={displayChangeTitle(pull)}
      words={parts.filter(Boolean).join(" · ")}
      working={
        note?.kind === "merging" || (!pull.mateGone && pull.standing?.draft?.kind === "working")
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
        {group.label} · {group.rows.length}
      </span>
    </>
  );
}

function FoldedWorkGroup({ group, ...context }: WorkListContext & { readonly group: WorkGroup }) {
  const [expanded, setExpanded] = useState(false);
  const more = group.rows.length - RECENT_SHOWN;
  return (
    <section className="mt-1">
      <Collapsible defaultOpen={group.fold === "open"}>
        <Text render={<h2 />} variant="label">
          <CollapsibleTrigger
            render={<Button className="group w-full justify-start" size="sm" variant="ghost" />}
          >
            <ChevronRightIcon aria-hidden="true" className="group-aria-expanded:rotate-90" />
            <WorkGroupTitle group={group} />
          </CollapsibleTrigger>
        </Text>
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
  notStarted = [],
  leading,
  ...context
}: WorkListContext & {
  readonly rows: ReadonlyArray<WorkRow>;
  readonly notStarted?: ReadonlyArray<WorkRow>;
  readonly leading?: ReadonlyArray<WorkRow>;
}) {
  const groups = workGroups(rows, notStarted, context.mateOf, leading);
  return groups.map((group, index) =>
    group.fold === undefined ? (
      <Fragment key={group.key}>
        {group.label === undefined ? null : (
          <Text
            className="flex items-center gap-1.5 px-2.5 py-1 text-primary"
            render={<h2 />}
            variant="label"
          >
            <WorkGroupTitle group={group} />
          </Text>
        )}
        <WorkRows {...context} rows={group.rows} />
        {group.key === "waits" && index + 1 < groups.length ? <Separator className="my-2" /> : null}
      </Fragment>
    ) : (
      <FoldedWorkGroup {...context} group={group} key={group.key} />
    ),
  );
}
