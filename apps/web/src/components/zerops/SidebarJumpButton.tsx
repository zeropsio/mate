/**
 * Search, in the menu's logo row: a quiet 32 px press with the magnifier and, in the open menu, its
 * key (⌘K) in quiet ink beside it, which is how a person learns of it. In the closed menu's rail and
 * under a finger it is the magnifier alone, a square. The row is the logo's, and a field across it
 * was "a waste of space" (the owner, 2026-10-11).
 *
 * It opens the jump box, which finds a Mate, a project, a change, a stop or a setting,
 * and writes to a Mate (`JumpBox.tsx`); `/` opens it too.
 */
import {
  ArrowBigUpIcon,
  ChevronUpIcon,
  CommandIcon,
  OptionIcon,
  SearchIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type HeadRoom, searchKeyShown } from "./SidebarScopeButton";

export function SidebarJumpButton({
  shortcut,
  onJump,
  room = "all",
}: {
  readonly room?: HeadRoom;
  /** The palette's key as this platform writes it (`⌘K`); nothing where it has none. */
  readonly shortcut: string | undefined;
  readonly onJump: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-keyshortcuts={shortcut === undefined ? "/" : `${ariaShortcut(shortcut)} /`}
            aria-label="Search"
            data-zerops-surface="sidebar-jump"
            onClick={onJump}
            size="icon-md-key"
            variant="sidebar"
          />
        }
      >
        <SearchIcon aria-hidden="true" className="size-5" />
        {shortcut === undefined ? null : (
          <span className={cn("hidden pointer-coarse:hidden", searchKeyShown(room))}>
            <Kbd size="sm" tone="plain">
              <KeyLabel label={shortcut} />
            </Kbd>
          </span>
        )}
      </TooltipTrigger>
      <TooltipPopup
        shortcut={shortcut === undefined ? undefined : <KeyLabel label={shortcut} />}
        side="bottom"
      >
        Search
      </TooltipPopup>
    </Tooltip>
  );
}

/** The Mac's modifier keys, drawn: their glyphs sit in a font file of their own (Roboto's
 * "symbols"), fetched for one character and swapped in after the menu paints. */
const MODIFIER_ICON: Readonly<Record<string, LucideIcon | undefined>> = {
  "⌘": CommandIcon,
  "⌥": OptionIcon,
  "⇧": ArrowBigUpIcon,
  "⌃": ChevronUpIcon,
};

/**
 * A key as this platform writes it: its modifiers — first, as a Mac writes them — drawn, the key
 * itself in the menu's type.
 */
function KeyLabel({ label }: { readonly label: string }) {
  const chars = [...label];
  const drawn = chars.filter((char) => MODIFIER_ICON[char] !== undefined);
  return (
    <>
      {drawn.map((char) => {
        const Icon = MODIFIER_ICON[char]!;
        return (
          <Icon
            aria-hidden="true"
            className="size-3"
            data-key={char}
            key={char}
            strokeWidth={2.25}
          />
        );
      })}
      {chars.filter((char) => MODIFIER_ICON[char] === undefined).join("")}
    </>
  );
}

/** `⌘K` as `aria-keyshortcuts` spells it: `Meta+K`. */
function ariaShortcut(label: string): string {
  return label
    .replace("⌘", "Meta+")
    .replace("⌃", "Control+")
    .replace("⌥", "Alt+")
    .replace("⇧", "Shift+")
    .replace(/^Ctrl\+?/u, "Control+")
    .replace(/\+{2,}/gu, "+");
}
