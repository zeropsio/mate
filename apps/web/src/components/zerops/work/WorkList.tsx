import { Link } from "@tanstack/react-router";
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import type { ReactElement } from "react";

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
import type { BoardView } from "../projectAutomation/boardView";
import type { WorkRow } from "./work.logic";

type Task = Extract<WorkRow, { kind: "task" }>["row"];
type Change = Extract<WorkRow, { kind: "change" }>;

interface WorkListContext {
  readonly groupId: string;
  readonly faceOf: BoardView["faceOf"];
  readonly mateOf: BoardChangeMateOf;
  readonly onOpen: (work: WorkReference) => void;
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

function WorkListRow({
  title,
  number,
  mate,
  words,
  working,
  render,
}: {
  readonly title: string;
  readonly number: string | undefined;
  readonly mate: Pick<BoardFace, "shape" | "tint"> | undefined;
  readonly words: string;
  readonly working: boolean;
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
          <span className="truncate">{words}</span>
        </span>
      }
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

function WorkChangeRow({ row, mateOf, onOpen }: WorkListContext & { readonly row: Change }) {
  const { pull, numberLabel, status, who } = row.change;
  const mate = mateOf(pull.mateProjectId);
  const name = mate?.name ?? null;
  const taskHolder = row.task?.holder?.projectId === pull.mateProjectId ? row.task : null;
  const holder = pull.mateGone
    ? null
    : ((taskHolder === null ? null : whose(taskHolder, name)) ??
      (mate?.automated || who === name ? name : mateHolderName(name, who === "You" ? "you" : who)));
  const parts = [
    holder,
    lowerFirst(status.accepted ?? status.short),
    status.accepted === undefined ? row.age : null,
  ];
  return (
    <WorkListRow
      mate={pull.mateGone ? undefined : { shape: mate?.shape, tint: mate?.tint ?? "slate" }}
      number={numberLabel}
      render={<button onClick={() => onOpen(pull)} type="button" />}
      title={displayChangeTitle(pull)}
      words={parts.filter(Boolean).join(" · ")}
      working={!pull.mateGone && pull.standing?.draft?.kind === "working"}
    />
  );
}

function WorkRows({
  rows,
  ...context
}: WorkListContext & { readonly rows: ReadonlyArray<WorkRow> }) {
  if (rows.length === 0) return null;
  return (
    <ul className="m-0 list-none p-0">
      {rows.map((row) => (
        <li key={row.key}>
          {row.kind === "change" ? (
            <WorkChangeRow {...context} row={row} />
          ) : (
            <WorkTaskRow {...context} row={row.row} />
          )}
        </li>
      ))}
    </ul>
  );
}

export function WorkList({
  rows,
  waits = 0,
  ...context
}: WorkListContext & { readonly rows: ReadonlyArray<WorkRow>; readonly waits?: number }) {
  return (
    <>
      {waits > 0 ? (
        <>
          <Text
            className="flex items-center gap-1.5 px-2.5 py-1 text-primary"
            render={<h2 />}
            variant="label"
          >
            <ChangeGlyph className="size-3" />
            <span>Waits for you · {waits}</span>
          </Text>
          <WorkRows {...context} rows={rows.slice(0, waits)} />
          {waits < rows.length ? <Separator className="my-2" /> : null}
        </>
      ) : null}
      <WorkRows {...context} rows={rows.slice(waits)} />
    </>
  );
}
