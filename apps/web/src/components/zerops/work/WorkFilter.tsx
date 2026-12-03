import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useRightPanelStore } from "~/rightPanelStore";

export function WorkFilter({
  groupId,
  hasOthers,
  mine,
}: {
  readonly groupId: string;
  readonly hasOthers: boolean;
  readonly mine: boolean;
}) {
  if (!hasOthers) return null;

  return (
    <ToggleGroup
      aria-label="Show work"
      className="ms-auto"
      onValueChange={([choice]) => {
        if (choice !== undefined)
          useRightPanelStore.getState().setWorkMine(groupId, choice === "mine");
      }}
      size="segmented-sm"
      value={[mine ? "mine" : "everyone"]}
    >
      <Toggle value="everyone">Everyone</Toggle>
      <Toggle value="mine">Mine</Toggle>
    </ToggleGroup>
  );
}
