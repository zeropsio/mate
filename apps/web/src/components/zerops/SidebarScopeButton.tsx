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

/**
 * What the open menu's head has room for beside the organization's switch, by the head's width.
 * Without the switch both scopes always stand there. In the menu of a 320 px phone only Search
 * fits.
 */
const BESIDE_SWITCH = {
  chief: {
    both: "hidden @min-[24.5rem]/sidebar-header:contents",
    one: "contents @min-[24.5rem]/sidebar-header:hidden @max-[19rem]/sidebar-header:hidden",
    key: "@min-[26.5rem]/sidebar-header:inline-flex",
  },
  /** "Set up Chief" is longer than "Chief". */
  offer: {
    both: "hidden @min-[27.5rem]/sidebar-header:contents",
    one: "contents @min-[27.5rem]/sidebar-header:hidden @max-[19rem]/sidebar-header:hidden",
    key: "@min-[29.5rem]/sidebar-header:inline-flex",
  },
  /** HQ's sign stands there too. */
  outage: {
    both: "hidden",
    one: "hidden @min-[24.5rem]/sidebar-header:contents",
    key: "",
  },
} as const;

export type HeadRoom = keyof typeof BESIDE_SWITCH | "all";

/** Where Search shows its key in the head. */
export const searchKeyShown = (room: HeadRoom): string =>
  room === "all" ? "@min-[22.25rem]/sidebar-header:inline-flex" : BESIDE_SWITCH[room].key;

/** The scope in the open menu's head: both in sight, one square where they do not fit. */
export function SidebarHeadScope({ room, ...scope }: ScopeProps & { readonly room: HeadRoom }) {
  if (room === "all") return <SidebarScopeToggle {...scope} />;
  const { both, one } = BESIDE_SWITCH[room];
  return (
    <>
      <span className={both}>
        <SidebarScopeToggle {...scope} />
      </span>
      <span className={one}>
        <SidebarScopeButton {...scope} />
      </span>
    </>
  );
}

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
