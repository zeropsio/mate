/**
 * Work proposed for the application's Board, as its card in the conversation draws it: where it
 * goes (the project), the task's title and the start of its brief, with **Put on board**, Edit —
 * which opens its title and brief under it as New task writes them (`BoardTaskFields`) — and Not
 * now; on the Board and still free, its one press is Take, into this conversation's Mate. Once it
 * is there, it stays the same card: what became of it in its presses' place, the task it became
 * under its title: its row (`BoardTaskRowView`) — who has it, its change, a pool Mate's question
 * with the answer field. Taken into this conversation's Mate, the card is the task's one element
 * here, its head: where the task stands, its press and ··· in its presses' place (`head`), and no
 * row unless its Mate asks. Once on the Board, its title opens the task beside the conversation,
 * and so does the card wherever nothing else is pressed. Props only: `BoardAskCardContainer` reads
 * its sources.
 */
import { type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { AskCard, AskFooter } from "../../ask/AskCard";
import { type AskState, askStanding } from "../../ask/ask.logic";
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
  head,
  onOpenTask,
  dock = null,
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
  /**
   * The task it put was taken into this conversation's Mate (`taskAskHeads`): the end of its head
   * (`TaskAskHead`), said where its told words stood.
   */
  readonly head?: ReactNode;
  /** Opens the task it put beside the conversation (`taskBeside`); absent for a proposal. */
  readonly onOpenTask?: (() => void) | undefined;
  /** Above the composer while it waits: the asking Mate's face and the way to its card. */
  readonly dock?: {
    readonly face: ReactNode;
    readonly onShowInConversation: () => void;
  } | null;
}) {
  const watching = use(ConversationWatchContext);
  // Its title and brief are edited on its card; above the composer, its presses alone.
  const editable = mayEdit && !watching && dock === null;
  // Its fields open at Edit, and stand open where the put failed before HQ took it.
  const [editing, setEditing] = useState(false);
  const fields = editable && (editing || state.kind === "failed");
  // The task's own row under the told line: none where the card heads it and its Mate asks nothing.
  const here = head !== undefined;
  const row = task !== null && here && task.question === null ? null : task;
  const told = askStanding(state.kind) === "told";
  const shownTitle = title.trim() === "" ? "A task for the Board" : title;
  return (
    <div data-board-request={requestId} data-board-request-face={state.kind}>
      <AskCard
        askId={requestId}
        density={dock === null ? "full" : "compact"}
        face={dock?.face}
        onShowInConversation={dock?.onShowInConversation}
        footer={
          here && told ? (
            head
          ) : (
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
              density={dock === null ? "full" : "compact"}
              main={{ label: PUT_ON_BOARD, onPress: onPut, disabled: !ready }}
              onNotNow={onNotNow}
              state={state}
            />
          )
        }
        kind="board"
        note={
          appName === null
            ? "Everyone in the project can read it."
            : `Everyone in ${appName} can read it.`
        }
        open={
          onOpenTask === undefined
            ? undefined
            : { name: `Open task ${shownTitle}`, onOpen: onOpenTask }
        }
        state={state.kind}
        title={shownTitle}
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
          <BoardTaskRowView {...row} here={here} named />
        ) : null}
      </AskCard>
    </div>
  );
}
