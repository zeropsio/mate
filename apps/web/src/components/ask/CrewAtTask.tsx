/**
 * A crew from its own side: the crews' card under the top bar. Its name and how far it is; the task
 * it is on, which opens that work's own sheet, or the place its task goes; its people in their
 * seats, a ring on whoever works. At a task, what of it waits on the reader and every piece follow,
 * as the work's sheet and its card in the conversation list them, led here by who (`CrewPieceList`).
 * Those tell the same work from the work's side: its way to Production leads there, the crew here.
 */
import { crewRunsSaid, type CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import type { ComponentProps, ReactNode } from "react";

import { useIsMobile } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { OpensSign } from "../ui/opens";
import { PopoverClose } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { RunsOnGlyph } from "../zerops/crew/RunsOnMark";
import { pressRefused } from "../zerops/process/ChangeCard";
import {
  type CrewCardActions,
  type CrewLineEnd,
  type CrewOnCard,
  crewLineUpSeats,
} from "./crewOnCard.logic";
import {
  CrewEnd,
  CrewPeople,
  CrewPieceList,
  CrewSays,
  crewSaysFirst,
  CrewTurn,
  useReplyDraft,
} from "./CrewWorker";

/** A crew's name and its people, with its task between them (`task`), or the place one goes. */
export function CrewHead({
  name,
  end = null,
  task,
  people,
  picked,
  faceOpens,
  runsOn,
  rests = false,
}: {
  readonly name: string;
  /** How far it is, or how it stands, in a word. */
  readonly end?: CrewLineEnd | null;
  readonly task: ReactNode;
  readonly people: Pick<ComponentProps<typeof CrewPeople>, "seats" | "you">;
  /** The crewmate whose conversation is open: its face stands marked. */
  readonly picked: string | null;
  /** A crewmate's press; `null` where it opens nothing. */
  readonly faceOpens: (handle: string) => (() => void) | null;
  /**
   * What a crewmate runs on, all of it on hover. At rest the crew's line ends in it (`crewRunsSaid`):
   * each agent's mark with its models. A face wears its agent's mark only where they differ, and
   * under a name stands only an effort that differs, on one line.
   */
  readonly runsOn: (handle: string) => CrewRunsOnMark | undefined;
  /** It has no task, so no piece's row to wear its agents' marks: they stand here. */
  readonly rests?: boolean;
}) {
  // Seven people stand on one line on a phone too.
  const phone = useIsMobile();
  const marks = people.seats.map(({ handle }) => runsOn(handle));
  const said = rests ? crewRunsSaid(marks, !phone) : [];
  const mixed = said.length > 1 || (said.length > 0 && marks.includes(undefined));
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-1">
        {/* A long name beside long models: they go under it, neither is cut. */}
        <div
          className={cn(
            "flex min-w-0 items-center justify-between gap-x-4",
            said.length > 0 && "flex-wrap",
          )}
        >
          <Text className="max-w-full min-w-0" render={<h4 />} truncate variant="headline">
            {name}
          </Text>
          {said.length === 0 ? (
            <CrewEnd end={end} />
          ) : (
            <span className="flex max-w-full min-w-0 flex-wrap items-center gap-x-3">
              {said.map(({ mark, words }) => (
                <Text
                  className="flex max-w-full min-w-0 items-center gap-1"
                  key={mark.driver}
                  render={<span />}
                  variant="meta"
                >
                  <RunsOnGlyph runsOn={mark} />
                  <span className="min-w-0 wrap-anywhere">{words}</span>
                </Text>
              ))}
            </span>
          )}
        </div>
        {task}
      </div>
      <CrewPeople
        {...people}
        marked={picked}
        onFace={(handle) => faceOpens(handle)?.()}
        pressable={(handle) => faceOpens(handle) !== null}
        runsOn={(handle) => runsOn(handle)?.words}
        size={phone ? 32 : 36}
        badge={(handle) => {
          const on = runsOn(handle);
          return !mixed || on === undefined ? null : <RunsOnGlyph runsOn={on} />;
        }}
        under={(handle) => {
          const on = runsOn(handle);
          // A phone's faces stand too close for a word each: the crew's line says it.
          if (on === undefined || on.effort === null || phone) return null;
          if (rests && !said.some(({ mark, apart }) => apart && mark.driver === on.driver))
            return null;
          return (
            <span className="-mt-1 max-w-13 min-w-0 truncate text-3xs text-muted-foreground">
              {on.effort}
            </span>
          );
        }}
      />
    </div>
  );
}

export function CrewAtTask({
  crew,
  actions,
  refused,
  task,
  still = null,
  also = null,
  picked = null,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** Why the last press did not take, until the next one. */
  readonly refused: string | null;
  /** The work it is on: its mark (its number, or who gave it), its title and its sheet. */
  readonly task: { readonly mark: ReactNode; readonly title: string; readonly onOpen: () => void };
  /**
   * While no crewmate works: what the crew does by itself (`moves`), or what it stands for. Said
   * only where nothing of it waits on the reader, which says why it stands already.
   */
  readonly still?: { readonly words: string; readonly moves: boolean } | null;
  /** What else of it waits on the reader and has no piece of its own to say it. */
  readonly also?: ReactNode;
  readonly picked?: string | null;
}) {
  const draftState = useReplyDraft();
  const says = <CrewSays actions={actions} crew={crew} listed />;
  return (
    <section aria-label={crew.name} className="grid min-w-0 gap-4 px-4 pt-3.5 pb-3">
      <CrewHead
        end={crew.end ?? (crew.word === null ? null : { kind: "word", word: crew.word })}
        faceOpens={(handle) => actions.faceOpens?.(handle) ?? null}
        name={crew.name}
        people={{ seats: crewLineUpSeats(crew), you: crew.you }}
        picked={picked}
        runsOn={(handle) => crew.roster.find((face) => face.handle === handle)?.runsOn}
        task={
          <PopoverClose
            onClick={task.onOpen}
            render={<Button className="group/task flex w-full text-start" variant="bare" />}
          >
            <span className="-mx-2 flex w-[calc(100%+1rem)] min-w-0 items-start gap-2 rounded-control px-2 py-1 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/task:bg-item-hover">
              <span className="flex h-5 shrink-0 items-center">{task.mark}</span>
              <span className="line-clamp-2 min-w-0 flex-1 text-body leading-5 text-foreground">
                {task.title}
              </span>
              <span className="flex h-5 shrink-0 items-center">
                <OpensSign />
              </span>
            </span>
          </PopoverClose>
        }
      />
      {crew.waits ? (
        <CrewTurn draftState={draftState} actions={actions} crew={crew} listed>
          {pressRefused(refused)}
        </CrewTurn>
      ) : still === null ? null : (
        <div className="grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-3">
          <span className="flex h-5 items-center justify-center">
            {still.moves ? (
              <Spinner aria-hidden="true" size="sm" tone="busy" />
            ) : (
              <Dot hollow size="md" tone="neutral" />
            )}
          </span>
          <span className="min-w-0 text-body leading-5">{still.words}</span>
        </div>
      )}
      {also}
      {crewSaysFirst(crew) ? says : null}
      {crew.pieces.length === 0 ? null : <CrewPieceList actions={actions} by="crew" crew={crew} />}
      {crewSaysFirst(crew) ? null : says}
      {crew.waits ? null : pressRefused(refused)}
    </section>
  );
}
