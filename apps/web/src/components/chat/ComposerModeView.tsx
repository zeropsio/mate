import { useEffect, type ReactNode, type Ref } from "react";

import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  NewBoardTaskView,
  useBoardTaskDraft,
  type BoardTaskInputHandle,
} from "../zerops/projectAutomation/NewBoardTask";
import type { ComposerMode, composerMode } from "./composerMode.logic";

/** The mode switch and the visible composer. The task draft can stay mounted while in Chat. */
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
    <>
      {mode.taskOffered ? (
        <div className="px-3 pt-2.5 sm:px-4">
          <ToggleGroup
            aria-label="Composer mode"
            onValueChange={([next]) => {
              if (next === "chat" || next === "task") onMode(next);
            }}
            value={[mode.kind]}
          >
            <Toggle type="button" value="chat">
              Chat
            </Toggle>
            <Toggle type="button" value="task">
              Task
            </Toggle>
          </ToggleGroup>
        </div>
      ) : null}
      {mode.kind === "chat" ? children : null}
      {task}
    </>
  );
}

/** The task draft survives a switch to Chat and ends when the Board holds its put. */
export function ComposerTask({
  active,
  appId,
  inputRef,
  onSent,
}: {
  readonly active: boolean;
  readonly appId: string;
  readonly inputRef: Ref<BoardTaskInputHandle>;
  readonly onSent: () => void;
}) {
  const { form } = useBoardTaskDraft(appId);
  const { kind } = form.put;
  useEffect(() => {
    if (kind === "done") onSent();
  }, [kind, onSent]);

  return active ? <NewBoardTaskView {...form} inputRef={inputRef} /> : null;
}
