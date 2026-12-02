/**
 * Work proposed for the application's Board, as its card in the conversation draws it: where it
 * goes (the project), the task's title and the start of its brief, with **Put on board**, Edit —
 * which opens its title and brief under it as New task writes them (`BoardTaskFields`) — and Not
 * now; on the Board and still free, its one press is Take, into this conversation's Mate. Once it is there, it stays the same card: where the task stands in its presses' place, the
 * task it became under its title: its row (`BoardTaskRowView`) — who has it, its change, a pool
 * Mate's question with the answer field. Props only:
 * `BoardAskCardContainer` reads its sources.
 */
import { use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { AskCard, AskFooter } from "../../ask/AskCard";
import type { AskState } from "../../ask/ask.logic";
import { Button } from "../../ui/button";
import { BoardTaskFields } from "./BoardTaskFields";
import { BoardTaskRowView } from "./BoardTaskRow";
import { messageWords } from "@t3tools/shared/messagePreview";

/** The card's main press and its title: what it does. */
export const PUT_ON_BOARD = "Put on board";

export function BoardAskCardView({
  requestId,
  appName,
  mateName,
  title,
  brief,
  state,
  editable: mayEdit,
  ready,
  task,
  onTitle,
  onBrief,
  onPut,
  onNotNow,
  onTake,
  taking = false,
}: {
  readonly requestId: string;
  /** The application whose Board it goes on; `null` while not known. */
  readonly appName: string | null;
  readonly mateName: string;
  readonly title: string;
  readonly brief: string;
  readonly state: AskState;
  /**
   * Its title and brief stand as fields: it waits, its put is under way (held), or failed before
   * HQ took it.
   */
  readonly editable: boolean;
  /** Put on board may be pressed: both are written and the application is known. */
  readonly ready: boolean;
  /** The task it became, once on the Board and read (`BoardTaskRowView`'s props). */
  readonly task: Parameters<typeof BoardTaskRowView>[0] | null;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  readonly onPut: () => void;
  readonly onNotNow: () => void;
  /** Takes the task it put into this conversation's Mate, where the Board offers that. */
  readonly onTake?: (() => void) | undefined;
  /** Its Take is under way. */
  readonly taking?: boolean;
}) {
  const watching = use(ConversationWatchContext);
  const editable = mayEdit && !watching;
  // Its fields open at Edit, and stand open where the put failed before HQ took it.
  const [editing, setEditing] = useState(false);
  const fields = editable && (editing || state.kind === "failed");
  // The task's own row under the told line: none where its chapter in this conversation holds it
  // and its Mate asks nothing there.
  const row = task !== null && task.here === true && task.question === null ? null : task;
  return (
    <div data-board-request={requestId} data-board-request-face={state.kind}>
      <AskCard
        askId={requestId}
        density="full"
        footer={
          <AskFooter
            action={
              state.kind === "failed" ? (
                <Button onClick={onPut} size="md" variant="secondary">
                  Try again
                </Button>
              ) : state.kind === "done" && onTake !== undefined && !watching ? (
                <Button disabled={taking} onClick={onTake} size="md" variant="primary">
                  Take
                </Button>
              ) : undefined
            }
            also={
              editable && !fields ? (
                <Button onClick={() => setEditing(true)} size="sm" variant="ghost">
                  Edit
                </Button>
              ) : undefined
            }
            density="full"
            main={{ label: PUT_ON_BOARD, onPress: onPut, disabled: !ready }}
            onNotNow={onNotNow}
            state={state}
          />
        }
        kind="board"
        note={
          appName === null
            ? "Everyone in the project can read it."
            : `Everyone in ${appName} can read it.`
        }
        state={state.kind}
        title={title.trim() === "" ? "A task for the Board" : title}
        where={{ scope: "project", detail: appName }}
        // The brief is markdown for whoever takes the task; its one line here reads as words.
        why={brief.trim() === "" ? null : { who: mateName, words: messageWords(brief) }}
      >
        {fields ? (
          <BoardTaskFields
            brief={brief}
            disabled={state.kind === "working"}
            onBrief={onBrief}
            onSubmit={() => {
              if (ready) onPut();
            }}
            onTitle={onTitle}
            room="card"
            title={title}
          />
        ) : row !== null ? (
          <BoardTaskRowView {...row} named />
        ) : null}
      </AskCard>
    </div>
  );
}
