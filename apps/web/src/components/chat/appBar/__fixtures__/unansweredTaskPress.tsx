import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";
import { TaskPress } from "~/components/chat/appBar/TasksPanel";

const nothing = () => undefined;

/** A row's press whose answer was lost: its row says so and can ask again. */
export function UnansweredTaskPress({ label }: { readonly label: string }) {
  return (
    <TaskPress
      busyLabel="Accepting…"
      held={undefined}
      label={label}
      onPress={nothing}
      pending
      said={{ line: HQ_UNFOLLOWED, failed: true, onAskAgain: nothing }}
    />
  );
}
