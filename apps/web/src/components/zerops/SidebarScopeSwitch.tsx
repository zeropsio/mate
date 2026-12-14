/**
 * Whose Mates the open menu lists, on a track under its head (the owner, 2026-12-14: "Add slider at
 * the top (under the header) with two options: MINE and ALL"): Mine and All, the chosen one raised,
 * starting on the Mates' faces' column and standing still while the list scrolls under it. The
 * rail, too narrow for a track, keeps its square (`SidebarScopeButton`).
 */
import { MATE_SCOPE_CHOICES, type MateScope } from "~/zerops/mateScope";

import { Toggle, ToggleGroup } from "../ui/toggle-group";

export function SidebarScopeSwitch({
  scope,
  onScope,
}: {
  readonly scope: MateScope;
  readonly onScope: (next: MateScope) => void;
}) {
  return (
    <div className="shrink-0 ps-6.25 pe-4 pb-2">
      <ToggleGroup
        aria-label="Show Mates"
        data-zerops-surface="sidebar-scope-switch"
        onValueChange={(next) => {
          // Pressing the chosen one again leaves it chosen: one of the two always is.
          const choice = MATE_SCOPE_CHOICES.find((entry) => entry.value === next[0]);
          if (choice !== undefined) onScope(choice.value);
        }}
        value={[scope]}
        variant="segmented"
      >
        {MATE_SCOPE_CHOICES.map((choice) => (
          <Toggle data-zerops-scope={choice.value} key={choice.value} value={choice.value}>
            {choice.label}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  );
}
