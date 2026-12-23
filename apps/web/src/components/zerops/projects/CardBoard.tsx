/**
 * A project's Board on its card on the Overview: what is under way (Drafts) and what nobody
 * has started (Backlog), each lane headed as the Board heads it and each task led as the Board leads
 * it. Its phase mark, change number and state use the Board's words. The Board's other
 * lanes are the card's already: a change to review is in Needs you, what merged is Ready for
 * production. A lane with no task draws nothing. A row opens the Board at its task, and "+ N more"
 * the Board.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { taskWorkKey } from "@t3tools/shared/hqWork";
import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";

import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { cn } from "~/lib/utils";
import { keepLane, lanesKept } from "~/zerops/knownAtOnce";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { useTaskLife } from "../board/TaskLine";
import { TaskRowLead, WorkStateLine } from "../projectAutomation/BoardList";
import { useBoardGlance, type BoardTasks } from "../projectAutomation/ProjectAutomation";
import { LANES, rowLead, rowLook, type BoardRow } from "../projectAutomation/taskBoard.logic";
import { CardMoreLink } from "./CardMoreLink";

/** The lanes a card shows, in the Board's order, and how many of each lane's tasks stand on it. */
const CARD_LANES = [
  { id: "progress", rows: 3 },
  { id: "queued", rows: 2 },
] as const;

export function CardBoard({
  groupId,
  project,
  tasks,
}: {
  readonly groupId: string;
  /** The project's name, for what "+ N more" says to a screen reader. */
  readonly project: string;
  /** HQ's tasks of the project as the card read them. */
  readonly tasks: BoardTasks;
}) {
  const glance = useBoardGlance(groupId, tasks);
  return CARD_LANES.map((lane) => (
    <CardLane
      faceOf={glance.faceOf}
      groupId={groupId}
      key={lane.id}
      name={LANES.find((each) => each.id === lane.id)?.name ?? ""}
      project={project}
      rows={glance[lane.id]}
      shown={lane.rows}
    />
  ));
}

/** The Board's lanes before HQ has sent them, in the trial: each lane's head and its rows' room, as
 * the card drew them last. */
export function CardBoardRoom({
  groupId,
  project,
}: {
  readonly groupId: string;
  readonly project: string;
}) {
  const [lanes] = useState(() => lanesKept(groupId));
  return CARD_LANES.map((lane) => {
    const name = LANES.find((each) => each.id === lane.id)?.name ?? "";
    const kept = lanes?.[name];
    return kept === undefined ? null : (
      <section
        aria-busy="true"
        aria-label={`${name} in ${project}`}
        className="min-w-0"
        key={lane.id}
      >
        <div
          className="grid content-start gap-0.5 pt-4 [&>[data-slot=section-header]]:-mb-0.5 [&>[data-slot=section-header]]:px-1.5"
          style={{ height: kept.height }}
        >
          <SectionHeader count={kept.count} level={3} size="panel" title={name} />
        </div>
      </section>
    );
  });
}

function CardLane({
  groupId,
  project,
  name,
  rows,
  shown,
  faceOf,
}: {
  readonly groupId: string;
  readonly project: string;
  readonly name: string;
  readonly rows: ReadonlyArray<BoardRow>;
  readonly shown: number;
  readonly faceOf: (projectId: string) => BoardFace | undefined;
}) {
  // A lane its card painted without grows in when its first task comes, top first.
  const [paintedWith] = useState(rows.length > 0);
  const room = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    keepLane(groupId, name, rows.length, room.current?.offsetHeight ?? 0);
  }, [groupId, name, rows]);
  if (rows.length === 0) return null;
  const more = rows.length - shown;
  return (
    <section
      aria-label={`${name} in ${project}`}
      className={cn("min-w-0", !paintedWith && "grid motion-safe:animate-card-arrive")}
      data-zerops-step={`board-${name}`}
    >
      {/* A card's lanes stand apart by air alone, like its Mates; their label hugs the first row. */}
      <div
        className={cn(
          "grid gap-0.5 pt-4 [&>[data-slot=section-header]]:-mb-0.5 [&>[data-slot=section-header]]:px-1.5",
          !paintedWith && "min-h-0 overflow-clip [overflow-clip-margin:4px]",
        )}
        ref={room}
      >
        <SectionHeader count={rows.length} level={3} size="panel" title={name} />
        {/* A row's own room is 4 px wider than a Mate's: drawn back, its mark, words and time stand
            on theirs. */}
        <div className="-mx-1 grid gap-0.5">
          {rows.slice(0, shown).map((row) => (
            <CardTaskRow
              face={row.holder === null ? undefined : faceOf(row.holder.projectId)}
              groupId={groupId}
              key={row.id}
              row={row}
            />
          ))}
        </div>
        {more > 0 ? (
          <CardMoreLink
            groupId={groupId}
            label={`${String(more)} more ${oneOrMany(more, "task", "tasks")} in ${project}'s ${name}`}
            more={more}
            to="/group/$groupId/board"
          />
        ) : null}
      </div>
    </section>
  );
}

/** One task as the Board shows it. Pressing the row opens the Board at that task. */
function CardTaskRow({
  groupId,
  row,
  face,
}: {
  readonly groupId: string;
  readonly row: BoardRow;
  readonly face: BoardFace | undefined;
}) {
  const { life, state, holderWords } = useTaskLife(row, face, null);
  const lead = rowLead(row);
  const look = rowLook({
    item: { kind: "task", life, press: { kind: "idle" }, change: row.change, need: row.need },
    age: row.age,
  });
  const mark = lead.kind !== "glyph" && look.phase !== null;
  return (
    <Row
      data-zerops-task={row.id}
      lead={
        <TaskRowLead
          face={face}
          holderWords={holderWords}
          lead={lead}
          look={look}
          size={24}
          state={state}
        />
      }
      line={
        mark || look.number !== null || look.word !== null || look.crew !== null ? (
          <WorkStateLine look={look} mark={mark} />
        ) : undefined
      }
      meta={row.age === "" ? undefined : row.age}
      pressable
      render={
        <Link
          params={{ groupId }}
          search={{ work: taskWorkKey(row.id) }}
          to="/group/$groupId/board"
        />
      }
      title={row.title}
    />
  );
}
