import { useEffect, type Ref } from "react";

import {
  NewBoardTaskView,
  useBoardTaskDraft,
  type BoardTaskInputHandle,
} from "../zerops/projectAutomation/NewBoardTask";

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
