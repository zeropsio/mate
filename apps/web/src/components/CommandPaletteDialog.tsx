"use client";
import { COMMAND_PALETTE_ID } from "../commandPaletteBus";
import { cn } from "../lib/utils";
import type { SearchOverlayMode } from "./CommandPalette.logic";
import { ProjectFilePicker } from "./files/ProjectFilePicker";
import { ProjectContentSearchDialog } from "./search/ProjectContentSearchDialog";
import { EMPTY_JUMP_INDEX } from "./zerops/JumpBox.logic";
import { SharedFilesBox } from "./zerops/SharedFilesBox";
import { SidebarJumpBox } from "./zerops/SidebarJumpBox";
import { useSidebarJump } from "./zerops/sidebarJump";
import { CommandDialogPopup } from "./ui/command";
import { useComposerHandleContext } from "../composerHandleContext";

/**
 * The palette: the jump box (`SidebarJumpBox`), which finds what the left menu holds and does
 * the few things done from where the person is, the file finder or code search one of its
 * actions or keys hands over to, or which Mate gets the files shared to the app.
 */
export function CommandPaletteDialog(props: {
  readonly mode: SearchOverlayMode;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly openOverlayMode: (mode: SearchOverlayMode) => void;
  /** Words to a Mate are typed, kept nowhere but here. */
  readonly onWords: () => void;
}) {
  const composerHandleRef = useComposerHandleContext();
  // Before the menu has drawn, the box finds the app's own pages and does its actions.
  const jumpIndex = useSidebarJump((store) => store.index);

  return (
    <CommandDialogPopup
      aria-label={
        props.mode === "files"
          ? "File picker"
          : props.mode === "content"
            ? "Search project contents"
            : "Command palette"
      }
      // The box's five Mates and three actions stand whole before anything is typed.
      className={cn(
        "overflow-hidden",
        (props.mode === "command" || props.mode === "share") && "max-h-132",
        props.mode === "content" && "h-105",
      )}
      data-command-palette="true"
      id={COMMAND_PALETTE_ID}
      data-palette-mode={props.mode}
      data-testid="command-palette"
      finalFocus={() => {
        composerHandleRef?.current?.focusAtEnd();
        return false;
      }}
      onBackdropPointerDown={() => {
        props.setOpen(false);
      }}
    >
      {props.mode === "files" ? (
        <ProjectFilePicker setOpen={props.setOpen} />
      ) : props.mode === "content" ? (
        <ProjectContentSearchDialog onOpenChange={props.setOpen} />
      ) : props.mode === "share" ? (
        <SharedFilesBox />
      ) : (
        <SidebarJumpBox
          index={jumpIndex ?? EMPTY_JUMP_INDEX}
          reading={jumpIndex === null}
          open={props.open}
          openOverlayMode={props.openOverlayMode}
          onWords={props.onWords}
          setOpen={props.setOpen}
        />
      )}
    </CommandDialogPopup>
  );
}
