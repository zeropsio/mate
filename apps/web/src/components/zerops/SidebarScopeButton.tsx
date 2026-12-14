/**
 * Whose Mates the menu lists, on the closed menu's rail (the owner, 2026-10-12: "the show is more
 * important than compact"): a quiet square that flips Mine and All, its icon saying which one the
 * menu shows now. The open menu says it on its switch under its head (`SidebarScopeSwitch`).
 */
import { UserIcon, UsersIcon } from "lucide-react";

import type { MateScope } from "~/zerops/mateScope";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export function SidebarScopeButton({
  scope,
  onScope,
}: {
  readonly scope: MateScope;
  readonly onScope: (next: MateScope) => void;
}) {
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
      <TooltipPopup side="bottom">{words}</TooltipPopup>
    </Tooltip>
  );
}
