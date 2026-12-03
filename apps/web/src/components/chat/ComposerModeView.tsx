import { createContext, use, type ComponentProps, type ReactNode } from "react";

import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { ComposerAttachFilesButton } from "./ComposerAttachFilesButton";
import type { ComposerMode, composerMode } from "./composerMode.logic";

const ComposerModeContext = createContext<{
  readonly mode: ReturnType<typeof composerMode>;
  readonly onMode: (mode: ComposerMode) => void;
} | null>(null);

/** Chat and Task share the mode choice while the task draft can stay mounted in Chat. */
export function ComposerModeView({
  mode,
  onMode,
  children,
  task,
}: {
  readonly mode: ReturnType<typeof composerMode>;
  readonly onMode: (mode: ComposerMode) => void;
  readonly children?: ReactNode;
  readonly task?: ReactNode;
}) {
  return (
    <ComposerModeContext value={{ mode, onMode }}>
      {mode.kind === "chat" ? children : null}
      {task}
    </ComposerModeContext>
  );
}

/** In the composer toolbar the mode choice follows the attachment tool. */
export function ComposerDraftTools(attachment: ComponentProps<typeof ComposerAttachFilesButton>) {
  const choice = use(ComposerModeContext);
  return (
    <>
      <ComposerAttachFilesButton {...attachment} />
      {choice?.mode.taskOffered ? (
        <ToggleGroup
          aria-label="Composer mode"
          onValueChange={([next]) => {
            if (next === "chat" || next === "task") choice.onMode(next);
          }}
          size="segmented-sm"
          value={[choice.mode.kind]}
        >
          <Toggle type="button" value="chat">
            Chat
          </Toggle>
          <Toggle type="button" value="task">
            Task
          </Toggle>
        </ToggleGroup>
      ) : null}
    </>
  );
}
