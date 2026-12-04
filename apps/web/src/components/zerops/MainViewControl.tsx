import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { MainView } from "~/zerops/mainViewSwitch";

export function MainViewControl({
  view,
  chatOffered,
  onChange,
}: {
  readonly view: MainView;
  readonly chatOffered: boolean;
  readonly onChange: (view: MainView) => void;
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
        Board
      </Toggle>
    </ToggleGroup>
  );
}
