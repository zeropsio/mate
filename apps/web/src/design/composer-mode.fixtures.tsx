import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { ComposerDraftTools, type ComposerModeView } from "~/components/chat/ComposerModeView";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { NewBoardTaskView } from "~/components/zerops/projectAutomation/NewBoardTask";
import type { DraftId } from "~/composerDraftStore";

type ModeProps = ComponentProps<typeof ComposerModeView>;
const nothing = () => {};
const chat = (
  <form className="space-y-2 px-4 py-3">
    <Textarea aria-label="Message" defaultValue="Show me how we group postcard replies." />
    <div className="flex items-center justify-end gap-2">
      <ComposerDraftTools disabled={false} onFiles={nothing} pickerRef={{ current: null }} />
      <Button size="sm" type="submit" variant="send">
        Send
      </Button>
    </div>
  </form>
);

function task(put: TaskWriteAction): ModeProps {
  return {
    mode: { kind: "task", taskOffered: true },
    onMode: nothing,
    task: (
      <NewBoardTaskView
        autoFocus={false}
        brief="Group replies by city and show the total in each group."
        onBrief={nothing}
        onPut={nothing}
        onTitle={nothing}
        pictures={"postcards:new-task" as DraftId}
        put={put}
        title="Group postcard replies"
      />
    ),
  };
}

export const composerModeFixtures = {
  chat: { mode: { kind: "chat", taskOffered: true }, onMode: nothing, children: chat },
  "chat-alone": { mode: { kind: "chat", taskOffered: false }, onMode: nothing, children: chat },
  task: task({ kind: "idle" }),
  "task-sending": task({ kind: "working", verb: "task-put" }),
  "task-refused": task({ kind: "failed", words: "HQ is not answering right now." }),
  "task-unresolved": task({ kind: "unresolved", words: "The task's answer was lost." }),
} satisfies Record<string, ModeProps>;
