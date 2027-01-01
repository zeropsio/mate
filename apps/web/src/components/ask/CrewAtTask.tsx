/**
 * A crew on the crews' card under the top bar. At a task its name and the task, which opens that
 * work's own sheet, head the very body its card in the conversation holds (`CrewBody`); the card's
 * head has the task and its path to Production instead. With no task (`CrewHead`) it says what it runs
 * on, where a task goes, and who is in it.
 */
import { crewRunsSaid, type CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import type { ComponentProps, ReactNode } from "react";

import { useIsMobile } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { OpensSign } from "../ui/opens";
import { PopoverClose } from "../ui/popover";
import { Text } from "../ui/text";
import { RunsOnGlyph } from "../zerops/crew/RunsOnMark";
import { pressRefused } from "../zerops/process/ChangeCard";
import { CrewBody } from "./CrewBody";
import type { CrewCardActions, CrewOnCard } from "./crewOnCard.logic";
import { CrewPeople, CrewSays, crewSaysFirst, CrewTurn, useReplyDraft } from "./CrewWorker";

/** A crew with no task: its name and what it runs on, the place its task goes, and its people. */
export function CrewHead({
  name,
  task,
  people,
  picked,
  faceOpens,
  runsOn,
}: {
  readonly name: string;
  readonly task: ReactNode;
  readonly people: Pick<ComponentProps<typeof CrewPeople>, "seats" | "you">;
  /** The crewmate whose conversation is open: its face stands marked. */
  readonly picked: string | null;
  /** A crewmate's press; `null` where it opens nothing. */
  readonly faceOpens: (handle: string) => (() => void) | null;
  /**
   * What a crewmate runs on: its agent's mark on its face, all of it on hover. The crew's line ends
   * in it (`crewRunsSaid`): each agent's mark with its models, and under a name stands only an
   * effort that differs, on one line.
   */
  readonly runsOn: (handle: string) => CrewRunsOnMark | undefined;
}) {
  // Seven people stand on one line on a phone too.
  const phone = useIsMobile();
  const said = crewRunsSaid(
    people.seats.map(({ handle }) => runsOn(handle)),
    !phone,
  );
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
          {said.length === 0 ? null : (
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
          return on === undefined ? null : <RunsOnGlyph runsOn={on} />;
        }}
        under={(handle) => {
          const on = runsOn(handle);
          // A phone's faces stand too close for a word each: the crew's line says it.
          if (on === undefined || on.effort === null || phone) return null;
          if (!said.some(({ mark, apart }) => apart && mark.driver === on.driver)) return null;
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

/** The crew at its task: its name, the work it is on, then its body (`CrewBody`). */
export function CrewAtTask({
  crew,
  actions,
  refused,
  task,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** Why the last press did not take, until the next one. */
  readonly refused: string | null;
  /** The work it is on: its mark (its number, or who gave it), its title and its sheet. */
  readonly task: { readonly mark: ReactNode; readonly title: string; readonly onOpen: () => void };
}) {
  const draftState = useReplyDraft();
  const says = <CrewSays actions={actions} crew={crew} listed />;
  return (
    <section aria-label={crew.name} className="grid min-w-0 gap-2.5 px-4 pt-3.5 pb-4">
      <div className="grid min-w-0 gap-1">
        <Text render={<h4 />} truncate variant="headline">
          {crew.name}
        </Text>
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
      </div>
      <CrewBody actions={actions} crew={crew}>
        {crew.waits ? (
          <CrewTurn actions={actions} crew={crew} draftState={draftState} listed>
            {pressRefused(refused)}
          </CrewTurn>
        ) : crewSaysFirst(crew) ? (
          says
        ) : null}
      </CrewBody>
      {crewSaysFirst(crew) ? null : says}
      {crew.waits ? null : pressRefused(refused)}
    </section>
  );
}
