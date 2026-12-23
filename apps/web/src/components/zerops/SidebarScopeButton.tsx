/**
 * Whose Mates the menu lists: the person's own or everyone's. Both in sight at the open menu's head;
 * in the closed one a square that flips them, its icon saying which it shows now.
 */
import { UserIcon, UsersIcon } from "lucide-react";

import type { MateScope } from "~/zerops/mateScope";

import { Button } from "../ui/button";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

interface ScopeProps {
  readonly scope: MateScope;
  readonly onScope: (next: MateScope) => void;
}

const SCOPES = [
  { value: "mine", label: "Your Mates", Icon: UserIcon },
  { value: "everyone", label: "Everyone's Mates", Icon: UsersIcon },
] as const;

export function SidebarScopeToggle({ scope, onScope }: ScopeProps) {
  return (
    <ToggleGroup
      aria-label="Whose Mates"
      data-zerops-surface="sidebar-scope"
      onValueChange={(next) => {
        const picked = SCOPES.find(({ value }) => value === next[0]);
        if (picked !== undefined) onScope(picked.value);
      }}
      value={[scope]}
    >
      {SCOPES.map(({ value, label, Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger render={<Toggle aria-label={label} value={value} />}>
            <Icon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup side="bottom">{label}</TooltipPopup>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

export function SidebarScopeButton({ scope, onScope }: ScopeProps) {
  const mine = scope === "mine";
  const words = mine
    ? "Showing your Mates · show everyone's"
    : "Showing everyone's Mates · show yours";
  const Icon = mine ? UserIcon : UsersIcon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={words}
            aria-pressed={mine}
            data-zerops-surface="sidebar-scope"
            onClick={() => {
              onScope(mine ? "everyone" : "mine");
            }}
            size="icon-md"
            variant="sidebar"
          />
        }
      >
        <Icon aria-hidden="true" className="size-5" />
      </TooltipTrigger>
      <TooltipPopup side="right">{words}</TooltipPopup>
    </Tooltip>
  );
}
