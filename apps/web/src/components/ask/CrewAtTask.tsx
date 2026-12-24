/**
 * A crew from its own side: the crews' card under the top bar. Its name and how far it is; the task
 * it is on, which opens that work's own sheet, or the place its task goes; its people in their
 * seats, a ring on whoever works. At a task, what of it waits on the reader and every piece follow,
 * as the work's sheet and its card in the conversation list them, led here by who (`CrewPieceList`).
 * Those tell the same work from the work's side: its way to Production leads there, the crew here.
 */
import type { CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import type { ComponentProps, ReactNode } from "react";

import { useIsMobile } from "../../hooks/useMediaQuery";
import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { OpensSign } from "../ui/opens";
import { PopoverClose } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { RunsOnGlyph } from "../zerops/crew/RunsOnMark";
import {
  type CrewCardActions,
  type CrewLineEnd,
  type CrewOnCard,
  crewLineUpSeats,
} from "./crewOnCard.logic";
import {
  CrewEnd,
  crewHasWords,
  CrewPeople,
  CrewPieceList,
  CrewPresses,
  CrewTurn,
  CrewWords,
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
  /** What a crewmate runs on: how hard it thinks stands under its name, the rest on hover. */
  readonly runsOn: (handle: string) => CrewRunsOnMark | undefined;
  /** It has no task, so no piece's row to wear its agents' marks: they stand here. */
  readonly rests?: boolean;
}) {
  // Seven people stand on one line on a phone too.
  const phone = useIsMobile();
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-1">
        <div className="flex min-w-0 items-center justify-between gap-4">
          <Text className="min-w-0" render={<h4 />} truncate variant="headline">
            {name}
          </Text>
          <CrewEnd end={end} />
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
        under={(handle) => {
          const on = runsOn(handle);
          if (on === undefined || (!rests && (phone || on.effort === null))) return null;
          return (
            <Text className="flex items-center gap-1" render={<span />} variant="meta">
              {rests ? <RunsOnGlyph runsOn={on} /> : null}
              {on.effort}
            </Text>
          );
        }}
      />
    </div>
  );
}

export function CrewAtTask({
  crew,
  actions,
  task,
  still = null,
  also = null,
  picked = null,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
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
  const said =
    crewHasWords(crew) || (!crew.waits && crew.presses.length > 0) ? (
      <div className="grid min-w-0 gap-3">
        <CrewWords crew={crew} />
        {crew.waits ? null : <CrewPresses actions={actions} crew={crew} listed />}
      </div>
    ) : null;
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
        <CrewTurn actions={actions} crew={crew} listed />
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
      {/* A line about the run itself says what happens now: before the pieces, as they are read. */}
      {crew.notice === null ? null : said}
      {crew.pieces.length === 0 ? null : <CrewPieceList actions={actions} by="crew" crew={crew} />}
      {crew.notice === null ? said : null}
    </section>
  );
}
