/**
 * What stands in the crews' card under the top bar (`CrewsCard`) where the task of the Mate's one
 * crew will, while it has none (`useCrewResting`), on the edges a task's own line has there. *Give it a
 * task* (`TaskSlot`); its builders' copies being made; the copy that could not be made, which opens its
 * card in the Crew tab, where the Mate is asked to fix it; else its name. Its reads live only while
 * the card stands open.
 */
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { PopoverClose } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useCrewResting } from "~/zerops/crew/useCrewResting";

import { NewBoardTaskDialog } from "../projectAutomation/NewBoardTask";
import { TaskSlot } from "./TaskSlot";

/** One line in the slot's place, on its edges: a mark, what it says, the crew's name under it. */
function RestingLine({
  mark,
  crew,
  children,
}: {
  readonly mark: ReactNode;
  readonly crew: string;
  readonly children: ReactNode;
}) {
  return (
    <span className="grid min-w-0 flex-1 grid-cols-[2rem_minmax(0,1fr)] gap-x-3 px-2 py-2">
      <span className="flex h-6 items-center justify-center">{mark}</span>
      <span className="grid min-w-0">
        <Text className="line-clamp-3" render={<span />} variant="headline">
          {children}
        </Text>
        <Text render={<span />} truncate variant="meta">
          {crew}
        </Text>
      </span>
    </span>
  );
}

export function CrewRestingTask({
  onCrew,
  ...of
}: Parameters<typeof useCrewResting>[0] & {
  /** Opens the crew in the Crew tab; `null` where the panel shows none. */
  readonly onCrew: ((crewId: string) => void) | null;
}) {
  const { crew } = of;
  const resting = useCrewResting(of);
  switch (resting.kind) {
    case "named":
      return (
        <Text className="mx-2 truncate px-2 py-2" render={<h4 />} variant="headline">
          {crew.name}
        </Text>
      );
    case "setup":
      return (
        <div className="mx-2 flex min-w-0">
          <RestingLine
            crew={crew.name}
            mark={<Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />}
          >
            {CREW_WORDS.settingUp}
          </RestingLine>
        </div>
      );
    case "setup-failed": {
      const said = (
        <RestingLine crew={crew.name} mark={<Dot size="md" tone="danger" />}>
          {resting.said}
        </RestingLine>
      );
      return onCrew === null ? (
        <div className="mx-2 flex min-w-0">{said}</div>
      ) : (
        <PopoverClose
          onClick={() => onCrew(crew.id)}
          render={<Button className="mx-2 flex min-w-0 text-start" variant="bare" />}
        >
          {said}
        </PopoverClose>
      );
    }
    case "give":
      return (
        <div className="grid min-w-0">
          <TaskSlot busy={resting.busy} crew={crew.name} give={resting.giving} off={resting.off} />
          {resting.failure === null ? null : (
            <Failure cause={resting.failure} className="mx-4 mb-2" role="alert" size="line" />
          )}
          {resting.newTask === null ? null : <NewBoardTaskDialog {...resting.newTask} />}
        </div>
      );
  }
}
