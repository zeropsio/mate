/**
 * What stands in the crews' card under the top bar (`CrewsCard`) where the task of the Mate's one
 * crew will, while it has none (`useCrewResting`), on the edges a task's own line has there. *Give it a
 * task* (`TaskSlot`); its builders' copies being made; the copy that could not be made, which opens its
 * card in the Crew tab, where the Mate is asked to fix it; else nothing. Its reads live only while
 * the card stands open. Its New task stands over the card, not in the slot: what is written there stays when
 * the crew gets a task, or is read again, under it.
 */
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { PopoverClose } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { type CrewResting, useCrewResting } from "~/zerops/crew/useCrewResting";

import { NewBoardTaskDialog } from "../projectAutomation/NewBoardTask";
import { TaskSlot } from "./TaskSlot";

/** One line in the slot's place, on its edges: a mark and what it says. */
function RestingLine({
  mark,
  children,
}: {
  readonly mark: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2 py-1">
      <span className="flex h-5 shrink-0 items-center">
        <Chip form="mark">{mark}</Chip>
      </span>
      <span className="line-clamp-3 min-w-0 flex-1 text-body leading-5 text-foreground">
        {children}
      </span>
    </span>
  );
}

/** The crew's New task over the card `children` draws with the crew's slot in it, whatever the slot says. */
export function CrewRestingOver({
  onCrew,
  children,
  ...of
}: Parameters<typeof useCrewResting>[0] & {
  /** Opens the crew in the Crew tab; `null` where the panel shows none. */
  readonly onCrew: ((crewId: string) => void) | null;
  readonly children: (slot: ReactNode) => ReactNode;
}) {
  const { resting, newTask } = useCrewResting(of);
  return (
    <>
      {children(
        <CrewRestingSlot
          onCrew={onCrew === null ? null : () => onCrew(of.crew.id)}
          resting={resting}
        />,
      )}
      {newTask === null ? null : <NewBoardTaskDialog {...newTask} />}
    </>
  );
}

function CrewRestingSlot({
  resting,
  onCrew,
}: {
  readonly resting: CrewResting;
  readonly onCrew: (() => void) | null;
}) {
  switch (resting.kind) {
    case "named":
      return null;
    case "setup":
      return (
        <RestingLine
          mark={<Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />}
        >
          {CREW_WORDS.settingUp}
        </RestingLine>
      );
    case "setup-failed": {
      const said = <RestingLine mark={<Dot size="md" tone="danger" />}>{resting.said}</RestingLine>;
      return onCrew === null ? (
        said
      ) : (
        <PopoverClose
          onClick={onCrew}
          render={<Button className="flex min-w-0 text-start" variant="bare" />}
        >
          {said}
        </PopoverClose>
      );
    }
    case "give":
      return (
        <div className="grid min-w-0">
          <TaskSlot busy={resting.busy} give={resting.giving} head off={resting.off} />
          {resting.failure === null ? null : (
            <Failure cause={resting.failure} className="mb-2" role="alert" size="line" />
          )}
        </div>
      );
  }
}
