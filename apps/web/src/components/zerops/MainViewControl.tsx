import type { MainView } from "~/zerops/mainViewSwitch";
import { useAppWork } from "~/zerops/useAppWork";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";

import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { boardBoxAsks, boardOnlyWaitCount } from "./projectAutomation/taskBoard.logic";
import { useReleaseOfferFromWork } from "./ZeropsReleaseVerb";

interface ViewSwitch {
  readonly chatOffered: boolean;
  readonly onChange: (view: MainView) => void;
}

export function ChatMainViewControl({
  groupId,
  mateProjectId,
  ...control
}: ViewSwitch & {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  const { items } = useBoardWaits(groupId);
  const work = useAppWork(groupId);
  const { releasing } = useReleaseOfferFromWork(groupId, work);
  const count = boardOnlyWaitCount(boardBoxAsks(items, releasing), work.rows, mateProjectId);
  return <MainViewControl {...control} boardWaitCount={count} view="chat" />;
}

export function MainViewControl({
  view,
  chatOffered,
  boardWaitCount,
  onChange,
}: ViewSwitch & {
  readonly view: MainView;
  readonly boardWaitCount?: number;
}) {
  return (
    <ToggleGroup
      aria-label="Main view"
      className="shrink-0"
      onValueChange={([next]) => {
        if (next === "chat" || next === "board") onChange(next);
      }}
      size="segmented-sm"
      value={[view]}
    >
      <Toggle disabled={!chatOffered} type="button" value="chat">
        Chat
      </Toggle>
      <Toggle type="button" value="board">
        {boardWaitCount === undefined ? "Board" : `Board · ${boardWaitCount}`}
      </Toggle>
    </ToggleGroup>
  );
}
