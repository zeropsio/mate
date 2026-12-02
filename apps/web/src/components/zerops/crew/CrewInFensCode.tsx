/**
 * "In Fen's code": the crew's work that went into the Mate's code, newest
 * first — the crewmate's face at 20 px, what it was, and when — the last
 * three, and *Show all N*, which opens every one (D4: every fold opens). A
 * line opens that work's review. While some of it has not shipped, each such
 * line is marked *Not shipped* and the list ends in *Ask Fen to ship them* —
 * the ask only where Fen's chat is the viewer's to run; where the lines can't
 * carry the marks, the footer says it: "Fen hasn't shipped these yet" ("one
 * of these" where it is not all of it). Nothing is drawn while nothing went in.
 *
 * The engine's board holds each crewmate's newest finished work only: while a
 * crewmate's board is full, more may have gone in past it, so *Show all* is
 * offered without a count — with three lines or fewer, or none, too — and its
 * press reads the rest of those crewmates' finished work, once.
 */
import {
  CREW_NOT_SHIPPED_MARK,
  CREW_WHAT_CHANGED,
  crewInCodeHeading,
  crewNotShippedShort,
  crewNotShippedWords,
  crewShipLine,
  crewShipWord,
  crewShowAllWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  CREW_BOARD_FINISHED_PER_CREWMATE,
  type CrewTask,
  type CrewTaskPage,
  type CrewTaskPageInput,
  type Crewmate,
} from "@t3tools/contracts";
import { useRef, useState } from "react";

import { formatRelativeTimeLabel } from "../../../timestampFormat";
import { compactSidebarTimeLabel } from "../../Sidebar.logic";
import { Badge } from "../../ui/badge";
import { Failure } from "../../ui/failure";
import { Row } from "../../ui/row";
import { MateFace } from "../primitives";
import { readFinishedWork } from "./CrewmateEmptyState.logic";
import { crewNotShippedWork, crewWorkInCode } from "./CrewInFensCode.logic";
import { CrewHeading, CrewTextButton, CrewTip } from "./CrewParts";

/** How many pieces the list shows before *Show all*. */
const SHOWN = 3;

export function CrewInFensCode({
  busy,
  tasks,
  crewmates,
  notShipped,
  unread,
  mateName,
  error,
  onReview,
  onShip,
  readTaskPage,
}: {
  readonly tasks: ReadonlyArray<CrewTask>;
  readonly crewmates: ReadonlyArray<Crewmate>;
  /** How much of it the Mate read as not shipped yet. */
  readonly notShipped: number;
  /** How much of it the Mate has not read yet: offered to ship, said of nothing. */
  readonly unread: number;
  readonly mateName: string;
  /** *Ask Fen to ship them*'s refusal. */
  readonly error: string | null;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
  /** *Ask Fen to ship them*; `null` where the viewer may not run the chat it asks in. */
  readonly onShip: (() => void) | null;
  readonly busy?: boolean;
  /** A page of a crewmate's finished work past the board; absent, the list holds the board's only. */
  readonly readTaskPage?: (input: CrewTaskPageInput) => Promise<CrewTaskPage>;
}) {
  const [all, setAll] = useState(false);
  // Finished work read past the board by *Show all*; `null` while not read.
  const [older, setOlder] = useState<ReadonlyArray<CrewTask> | null>(null);
  const pressed = useRef(false);
  // Crewmates whose board is full: their older finished work is past it.
  const atBound =
    readTaskPage === undefined
      ? []
      : crewmates.filter(
          (crewmate) =>
            tasks.filter(
              (task) =>
                task.owner === crewmate.handle &&
                (task.state === "landed" || task.state === "discarded"),
            ).length >= CREW_BOARD_FINISHED_PER_CREWMATE,
        );
  const more = atBound.length > 0;
  const held = new Set(tasks.map((task) => task.id));
  const work = crewWorkInCode([...tasks, ...(older ?? []).filter((task) => !held.has(task.id))]);
  if (work.length === 0 && !more) return null;
  // Marked over the board's own work, so *Show all*'s older pieces never take a mark back.
  const pending = crewNotShippedWork(crewWorkInCode(tasks), notShipped, unread);
  // "these" only when the count is every line the list holds.
  const allPending = !more && notShipped === work.length;
  const shown = all ? work : work.slice(0, SHOWN);
  // What hasn't shipped is said once: by its lines' marks where they carry them, else by the footer.
  const says = notShipped > 0 && pending.size === 0;
  const offers = onShip !== null && notShipped + unread > 0;
  const showAll = () => {
    if (pressed.current) return;
    pressed.current = true;
    setAll(true);
    if (readTaskPage === undefined || !more) return;
    void Promise.all(
      atBound.map((crewmate) => readFinishedWork(readTaskPage, crewmate.handle)),
    ).then((pages) => setOlder(pages.flat()));
  };
  return (
    <div className="mt-8.5 flex flex-col @max-md:mt-7.5" data-crew-in-code>
      <CrewHeading>{crewInCodeHeading(mateName)}</CrewHeading>
      <div className="mt-1 flex flex-col px-2.5">
        {shown.map((task) => {
          const owner = crewmates.find((mate) => mate.handle === task.owner);
          const when =
            task.landedAt === null
              ? ""
              : compactSidebarTimeLabel(formatRelativeTimeLabel(task.landedAt));
          return (
            <CrewTip key={task.id} tip={CREW_WHAT_CHANGED}>
              <Row
                data-crew-in-code-task={task.id}
                badges={pending.has(task.id) ? <Badge>{CREW_NOT_SHIPPED_MARK}</Badge> : undefined}
                lead={<MateFace size={16} state="idle" tint={owner?.tint ?? "slate"} />}
                meta={when}
                pressable
                render={
                  <button
                    onClick={(event) => onReview(task.id, event.currentTarget)}
                    type="button"
                  />
                }
                size="xs"
                title={task.title}
              />
            </CrewTip>
          );
        })}
      </div>
      {all || (!more && work.length <= SHOWN) ? null : (
        <div className="flex h-7 items-center ps-14 pe-4 text-line leading-4.5">
          <CrewTextButton label={crewShowAllWord(more ? null : work.length)} onPress={showAll} />
        </div>
      )}
      {!says && !offers ? null : (
        <div className="mt-0.5 flex h-7 items-center gap-1.5 ps-14 pe-4 text-line leading-4.5 text-muted-foreground @max-md:h-8">
          {/* A phone's width says it short. Work not read yet is offered, and claims nothing. */}
          {says ? (
            <>
              <span className="truncate @max-md:hidden">
                {crewNotShippedWords(mateName, notShipped, allPending)}
              </span>
              <span className="hidden @max-md:inline">
                {crewNotShippedShort(notShipped, allPending)}
              </span>
            </>
          ) : null}
          {offers ? (
            <>
              {says ? <span aria-hidden="true">·</span> : null}
              <CrewTextButton
                disabled={busy === true}
                label={crewShipWord(mateName, notShipped + unread)}
                line={crewShipLine(mateName)}
                onPress={onShip}
              />
            </>
          ) : null}
        </div>
      )}
      {error === null ? null : (
        <div className="ps-14 pe-4">
          <Failure cause={error} role="alert" size="line" />
        </div>
      )}
    </div>
  );
}
