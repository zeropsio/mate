import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import { useState } from "react";

import { TaskPress } from "~/components/chat/appBar/TasksPanel";

/** A row's press while Mate reconnects: pressed, its row says why. */
export function HeldTaskPress({ label }: { readonly label: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <TaskPress
      busyLabel="Working"
      held={CHANGE_PRESS_WORDS.reconnecting}
      label={label}
      onPress={() => setPressed(true)}
      pending={false}
      said={pressed ? { line: CHANGE_PRESS_WORDS.reconnecting, failed: false } : undefined}
    />
  );
}
