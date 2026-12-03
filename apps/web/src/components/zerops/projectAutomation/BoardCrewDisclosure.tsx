import { useAtomValue } from "@effect/atom-react";
import { shownMateVisibilityAtom } from "@t3tools/client-runtime/data";
import { crewPieceWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSnapshot, CrewTask, EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { useCrewPiecesFold } from "~/clientPersistenceStorage";
import { cn } from "~/lib/utils";
import { useMateCrew, useMateCrewSnapshots } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useOpenReview } from "~/zerops/review";

import { crewRunTasks } from "../../ask/crewRunCard.logic";
import { crewActionOffered, crewNeedActions } from "../crew/CrewRows.logic";
import { WorkRow } from "../work/WorkRow";
import { shortAge } from "../work/workTime";

const NO_VISIBILITY = Atom.make(null);
const PIECE_LIMIT = 6;

export function BoardCrewDisclosure({
  projectId,
  opens,
  busy,
  taskId,
  change,
  mine,
  mateName,
  onOpenCrew,
  children,
}: {
  readonly projectId: string;
  readonly opens: boolean | undefined;
  readonly busy: boolean | undefined;
  readonly taskId: string | undefined;
  readonly change: { readonly repository: string; readonly number: number } | undefined;
  readonly mine: boolean;
  readonly mateName: string;
  readonly onOpenCrew: () => void;
  readonly children: (toggle?: ReactNode, pieces?: ReactNode) => ReactNode;
}) {
  const visibility = useAtomValue(
    opens === undefined ? shownMateVisibilityAtom(projectId) : NO_VISIBILITY,
  );
  const canOpen = opens ?? visibility === "open";
  const { environmentId } = useMateCrew(canOpen ? projectId : null);
  const read = useMateCrewSnapshots(canOpen ? [projectId] : []).get(projectId);
  const snapshot = read?.snapshot;
  const run = snapshot?.run;
  const fromTask = taskId !== undefined && run?.from?.task === taskId;
  const fromDraft =
    change !== undefined &&
    run?.draft?.repo === change.repository &&
    run.draft.number === change.number;
  if (environmentId === undefined || snapshot == null || run == null || (!fromTask && !fromDraft))
    return children();

  const tasks = crewRunTasks(snapshot.board.tasks, run);
  if (tasks.length === 0) return children();
  return (
    <CrewPieces
      current={read?.current === true}
      defaultOpen={mine && (busy ?? (run.state === "running" || run.state === "finishing"))}
      environmentId={environmentId}
      key={run.id}
      mateName={mateName}
      onOpenCrew={onOpenCrew}
      projectId={projectId}
      runId={run.id}
      snapshot={snapshot}
      tasks={tasks}
    >
      {children}
    </CrewPieces>
  );
}

const PIECE_ORDER: Record<CrewTask["state"], number> = {
  working: 1,
  rework: 1,
  blocked: 1,
  checking: 2,
  merging: 2,
  review: 2,
  ready: 2,
  landing: 2,
  "waiting-on-you": 2,
  proposed: 3,
  queued: 3,
  landed: 4,
  answered: 4,
  reviewed: 4,
  parked: 5,
  discarded: 5,
};

function CrewPieces({
  projectId,
  environmentId,
  runId,
  defaultOpen,
  current,
  snapshot,
  tasks,
  mateName,
  onOpenCrew,
  children,
}: {
  readonly projectId: string;
  readonly environmentId: EnvironmentId;
  readonly runId: string;
  readonly defaultOpen: boolean;
  readonly current: boolean;
  readonly snapshot: CrewSnapshot;
  readonly tasks: ReadonlyArray<CrewTask>;
  readonly mateName: string;
  readonly onOpenCrew: () => void;
  readonly children: (toggle?: ReactNode, pieces?: ReactNode) => ReactNode;
}) {
  const id = useId();
  const [storedOpen, setOpen] = useCrewPiecesFold(projectId, runId);
  const open = storedOpen ?? defaultOpen;
  const access = useCrewAccess(open ? environmentId : null, snapshot);
  const openReview = useOpenReview();
  const toggle = (
    <Button
      aria-controls={open ? id : undefined}
      aria-expanded={open}
      aria-label={open ? "Hide crew pieces" : "Show crew pieces"}
      onClick={() => setOpen(!open)}
      size="icon-sm"
      variant="ghost"
    >
      <ChevronRightIcon className={cn("size-4", open && "rotate-90")} />
    </Button>
  );
  if (!open) return children(toggle);

  const mates = new Map(snapshot.crewmates.map((mate) => [mate.handle, mate]));
  const hasLead = snapshot.crewmates.some((mate) => mate.kind === "lead");
  const attention = Map.groupBy(snapshot.attention, ({ taskId }) => taskId);
  const groups = Map.groupBy(
    tasks
      .map((task) => {
        const offered =
          current && !access.reading
            ? (attention.get(task.id) ?? [])
                .flatMap((need) => crewNeedActions(need, snapshot, mateName))
                .filter(
                  (action) =>
                    (action.kind === "review" ||
                      action.kind === "answer" ||
                      action.kind === "ask") &&
                    crewActionOffered(action, access, access.composer, false),
                )
            : [];
        const review = offered.some((action) => action.kind === "review");
        const waits = offered.length > 0;
        const order = waits ? 0 : PIECE_ORDER[task.state];
        return { task, waits, order, review };
      })
      .toSorted((left, right) => left.order - right.order),
    ({ order }) => (order >= 4 ? order : 0),
  );
  const pieces = (rows: NonNullable<ReturnType<typeof groups.get>>) =>
    rows.map(({ task, waits, review }) => {
      const mate = mates.get(task.owner);
      return {
        id: task.id,
        row: (
          <WorkRow
            line={{
              owner: mate?.displayName,
              words: crewPieceWords(task.state, waits, mateName, hasLead),
              time: shortAge(task.landedAt ?? task.createdAt),
            }}
            mate={mate}
            number={`#${task.number}`}
            onOpen={
              review
                ? (from) =>
                    openReview({ kind: "crew-task", environmentId, taskId: task.id }, { from })
                : onOpenCrew
            }
            title={task.title}
          />
        ),
      };
    });
  return children(
    toggle,
    <div className="ms-7 grid min-w-0" id={id}>
      <PieceList pieces={pieces(groups.get(0) ?? [])} />
      {([4, 5] as const).map((group) => {
        const rows = groups.get(group);
        if (rows === undefined) return null;
        return (
          <details className="ps-3" key={group}>
            <summary className="cursor-pointer rounded-control py-1 focus-visible:ring-2 focus-visible:ring-ring">
              <Text variant="meta">
                {rows.length} {group === 4 ? "in the work" : "set aside"}
              </Text>
            </summary>
            <PieceList pieces={pieces(rows)} />
          </details>
        );
      })}
      <InlineButton className="ms-3 justify-self-start" onClick={onOpenCrew}>
        Open its crew
      </InlineButton>
    </div>,
  );
}

function PieceList({
  pieces,
}: {
  readonly pieces: ReadonlyArray<{ readonly id: string; readonly row: ReactNode }>;
}) {
  const [expanded, setExpanded] = useState(false);
  if (pieces.length === 0) return null;
  return (
    <>
      <ul className="m-0 list-none p-0">
        {(expanded ? pieces : pieces.slice(0, PIECE_LIMIT)).map(({ id, row }) => (
          <li key={id}>{row}</li>
        ))}
      </ul>
      {pieces.length > PIECE_LIMIT ? (
        <InlineButton className="ms-3 justify-self-start" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show ${pieces.length - PIECE_LIMIT} more`}
        </InlineButton>
      ) : null}
    </>
  );
}
