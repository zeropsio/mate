/**
 * A task for the Board, as its card in the conversation draws it, the one look of every card there
 * (`ConversationCard`) for its whole life: its mark is the face of the Mate that has it, in the
 * mood of its work, or the Board's mark while nobody has it and once it landed or ended; under the
 * title one drawn line (`TaskLine`) — who put it (the proposing Mate's face while it is a
 * proposal), its five stops, where it stands in a few words, its crew's count. While it is a
 * proposal the first lines of its brief stand under it, with **Put on board** and Edit — which
 * opens its title and brief under it as New task writes them (`BoardTaskFields`) — at its end and
 * Not now beside its title. On the Board, its end holds the reader's one press (Take, Review), and
 * taken into this conversation's Mate, the press and ··· of the task's head here (`TaskAskHead`).
 * Under it only what asks something: a Mate's question with the answer field. Once on the Board
 * its title opens the task beside the conversation, and so does the card wherever nothing else is
 * pressed. Props only: `BoardAskCardContainer` reads its sources.
 */
import { Link } from "@tanstack/react-router";
import { EllipsisIcon } from "lucide-react";
import { messageWords } from "@t3tools/shared/messagePreview";
import { type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { AskCard, AskFooter, ConversationCard, askMarks } from "../../ask/AskCard";
import type { AskState } from "../../ask/ask.logic";
import { NOT_NOW } from "../../ask/ask.logic";
import { useReportAskOnScreen } from "../../ask/askReveal";
import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Text } from "../../ui/text";
import { BoardTaskFields } from "./BoardTaskFields";
import { BoardTaskQuestion, type BoardAnswerState } from "./BoardTaskRow";
import { TaskLine, type TaskPutBy } from "./TaskLine";
import type { TaskLife } from "./taskLife.logic";

/** The card's main press and its title: what it does. */
export const PUT_ON_BOARD = "Put on board";

/** What a Mate asks of the task's putter, with the field that answers it where it is theirs. */
export interface BoardCardQuestion {
  readonly asker: string;
  readonly question: string;
  readonly answer?:
    | { readonly state: BoardAnswerState; readonly onSend: (text: string) => void }
    | undefined;
}

export function BoardAskCardView({
  requestId,
  appName,
  title,
  brief,
  state,
  editable: mayEdit,
  ready,
  life,
  mark,
  putBy,
  question,
  press,
  menu,
  onBoard = null,
  onTitle,
  onBrief,
  onPut,
  onNotNow,
  onOpenTask,
  dock = null,
}: {
  readonly requestId: string;
  /** The application whose Board it goes on; `null` while not known. */
  readonly appName: string | null;
  readonly title: string;
  readonly brief: string;
  /** Where its asking stands: waiting, its put under way or refused, or told (put, put off, closed). */
  readonly state: AskState;
  /**
   * Its title and brief stand as fields: it waits, its put is under way (held), or failed before
   * HQ took it.
   */
  readonly editable: boolean;
  /** Put on board may be pressed: both are written and the application is known. */
  readonly ready: boolean;
  /** Its life, drawn under its title (`taskLife`). */
  readonly life: TaskLife;
  /** Its mark: the face of the Mate that has it, or the Board's (`TaskLeadMark`). */
  readonly mark: ReactNode;
  /** Who put it, at the start of its line. */
  readonly putBy: TaskPutBy | null;
  /** What its Mate asks of its putter; `null`: nothing. */
  readonly question: BoardCardQuestion | null;
  /** On the Board, the reader's one press at its end (Take, Review, the head's); `null`: none. */
  readonly press: ReactNode | null;
  /** Taken here, its quiet presses beside its title (the head's ···); absent: its place's. */
  readonly menu?: ReactNode | undefined;
  /** Where it stands on its application's Board, once there: ··· offers its place there. */
  readonly onBoard?: { readonly groupId: string; readonly taskId: string } | null | undefined;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  readonly onPut: () => void;
  readonly onNotNow: () => void;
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
  const cardRef = useReportAskOnScreen(requestId);
  const shownTitle = title.trim() === "" ? "A task for the Board" : title;
  const asking = state.kind === "waiting" || state.kind === "working";
  const presses = (density: "full" | "compact") => (
    <AskFooter
      also={
        editable && !fields ? (
          <Button onClick={() => setEditing(true)} size="sm" variant="ghost">
            Edit
          </Button>
        ) : undefined
      }
      density={density}
      main={{ label: PUT_ON_BOARD, onPress: onPut, disabled: !ready }}
      // In the conversation Not now stands beside the title, under ···.
      onNotNow={density === "compact" ? onNotNow : undefined}
      state={state}
    />
  );
  if (dock !== null)
    return (
      <AskCard
        askId={requestId}
        density="compact"
        face={dock.face}
        footer={presses("compact")}
        kind="board"
        note={
          appName === null
            ? "Everyone in the project can read it."
            : `Everyone in ${appName} can read it.`
        }
        onShowInConversation={dock.onShowInConversation}
        state={state.kind}
        title={shownTitle}
        where={{ scope: "project", detail: appName }}
      />
    );
  const end = asking ? (
    presses("full")
  ) : state.kind === "failed" ? (
    <Button onClick={onPut} size="sm" variant="secondary">
      Try again
    </Button>
  ) : (
    // On the Board its end is as wide whichever press it holds, or none: the title keeps its lines
    // as the task moves on.
    <span className="flex min-w-24 justify-end">{press}</span>
  );
  return (
    <div data-board-request={requestId} data-board-request-face={state.kind}>
      <ConversationCard
        cardRef={cardRef}
        end={end}
        lines={
          <span className="col-start-2 flex h-5 min-w-0 items-center">
            <TaskLine life={life} putBy={putBy} />
          </span>
        }
        mark={mark}
        marks={askMarks({
          askId: requestId,
          density: "full",
          kind: "board",
          state: state.kind,
          title: shownTitle,
        })}
        onGround={onOpenTask}
        title={
          <>
            <span className="sr-only">For the Board: </span>
            {onOpenTask === undefined ? (
              shownTitle
            ) : (
              <Button
                aria-label={`Open task ${shownTitle}`}
                className="text-start"
                onClick={onOpenTask}
                variant="bare"
              >
                {shownTitle}
              </Button>
            )}
          </>
        }
        titleEnd={
          asking && !watching ? (
            <Menu>
              <MenuTrigger
                disabled={state.kind === "working"}
                render={<Button aria-label="More" size="icon-sm" variant="ghost" />}
              >
                <EllipsisIcon aria-hidden="true" />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem data-ask-not-now="" onClick={onNotNow}>
                  {NOT_NOW}
                </MenuItem>
              </MenuPopup>
            </Menu>
          ) : (
            (menu ??
            (onBoard === null ? undefined : (
              <Menu>
                <MenuTrigger
                  render={<Button aria-label="The task's menu" size="icon-sm" variant="ghost" />}
                >
                  <EllipsisIcon aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuItem
                    render={
                      <Link
                        params={{ groupId: onBoard.groupId }}
                        search={{ task: onBoard.taskId }}
                        to="/group/$groupId/board"
                      />
                    }
                  >
                    Open on the Board
                  </MenuItem>
                </MenuPopup>
              </Menu>
            )))
          )
        }
        told={false}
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
        ) : asking && brief.trim() !== "" ? (
          // A proposal is judged by its brief: its first lines stand here, the whole of it in its
          // fields at Edit. Once on the Board the card draws where it stands instead.
          <Text className="line-clamp-2" render={<p />} variant="remark">
            {messageWords(brief)}
          </Text>
        ) : null}
        {state.kind === "failed" ? (
          <Text render={<p />} role="alert" variant="error">
            {state.words}
          </Text>
        ) : null}
        {question === null ? null : (
          <BoardTaskQuestion
            answer={question.answer}
            asker={question.asker}
            question={question.question}
          />
        )}
      </ConversationCard>
    </div>
  );
}
