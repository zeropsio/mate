/**
 * A task for the Board, as its card in the conversation draws it, the one look of every card there
 * (`ConversationCard`) for its whole life: its mark is the face of the Mate that has it, in the
 * mood of its work, or the Board's mark while nobody has it and once it landed or ended; under the
 * title one drawn line (`TaskLine`) — who put it (the proposing Mate's face while it is a
 * proposal), its five stops, where it stands in a few words, its crew's count. While it is a
 * proposal the first lines of its brief stand under it, with **Put on board** and Edit — which
 * opens its title and brief under it as New task writes them (`BoardTaskFields`) — in its last row
 * and Not now under ··· on its head. On the Board, its last row holds the reader's one press (Take,
 * Review), and taken into this conversation's Mate, the press of the task's head here (`TaskAskHead`).
 * Under it only what asks something: a Mate's question with the answer field. Once on the Board
 * its title opens the task beside the conversation, and so does the card wherever nothing else is
 * pressed. Props only: `BoardAskCardContainer` reads its sources.
 */
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";
import { taskWorkKey } from "@t3tools/shared/hqWork";
import { Link } from "@tanstack/react-router";
import { EllipsisIcon, SquareKanbanIcon } from "lucide-react";
import { messageWords } from "@t3tools/shared/messagePreview";
import { type ReactNode, use, useState } from "react";
import { AskUnderRowContext, ConversationWatchContext } from "~/components/chat/conversationWatch";

import { AskFooter, AskUnderRow, ConversationCard, askMarks } from "../../ask/AskCard";
import type { AskState } from "../../ask/ask.logic";
import { NOT_NOW } from "../../ask/ask.logic";
import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { Text } from "../../ui/text";
import { BoardTaskFields } from "./BoardTaskFields";
import type { TaskAnswer } from "~/zerops/waiting.logic";
import { BoardTaskQuestion } from "./BoardTaskRow";
import { TaskLine, TaskPutLine, type TaskPutBy } from "./TaskLine";
import type { TaskLife } from "./taskLife.logic";

/**
 * A markdown heading's line: its brief's structure ("Context"), which its preview drops so it never
 * runs into the sentence after it.
 */
const HEADING_LINE = /^\s{0,3}#{1,6}\s.*$/gmu;

/** The card's main press and its title: what it does. */
export const PUT_ON_BOARD = NEED_WORDS.putOnBoard;

/** What a Mate asks of the task's putter, with the field that answers it where it is theirs. */
export interface BoardCardQuestion {
  readonly asker: string;
  readonly question: string;
  readonly answer?: TaskAnswer | undefined;
}

export function BoardAskCardView({
  requestId,
  title,
  taskTitle,
  brief,
  state,
  editable: mayEdit,
  ready: mayPut,
  life,
  mark,
  putBy,
  question,
  press,
  menu,
  headed = false,
  notTaken,
  onBoard = null,
  onTitle,
  onBrief,
  onPut,
  onNotNow,
  onOpenTask,
  already = false,
}: {
  readonly requestId: string;
  readonly title: string;
  /** The task's own title, once the Board holds it: `title` is then only what the fields hold. */
  readonly taskTitle?: string | undefined;
  readonly brief: string;
  /** Where its asking stands: waiting, its put under way or refused, or told (put, put off, closed). */
  readonly state: AskState;
  /**
   * Its title and brief stand as fields: it waits, its put is under way (held), failed before HQ
   * took it, or its changed words are not in the task already on the Board.
   */
  readonly editable: boolean;
  /** Both are written, its brief within its limit, and the application is known. */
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
  /** Taken here, the head's ··· beside its press at the card's end; absent: its place's. */
  readonly menu?: ReactNode | undefined;
  /**
   * It heads the task taken into this conversation: the Board's mark leads it, and as the change's
   * card says where the work stands, its line names only who put it.
   */
  readonly headed?: boolean | undefined;
  /** Headed here, why the crew its Take named did not take it (`CrewNotTakenLine`), under its line. */
  readonly notTaken?: ReactNode;
  /** Where it stands on its application's Board, once there: ··· offers its place there. */
  readonly onBoard?: { readonly groupId: string; readonly taskId: string } | null | undefined;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  readonly onPut: () => void;
  readonly onNotNow: () => void;
  /** Opens the task it put beside the conversation (`taskBeside`); absent for a proposal. */
  readonly onOpenTask?: (() => void) | undefined;
  /** The card made its task before this press: the draft stays, beside the way to that task. */
  readonly already?: boolean | undefined;
}) {
  const watching = use(ConversationWatchContext);
  const underRow = use(AskUnderRowContext);
  const editable = mayEdit && !watching;
  const ready = mayPut && title.trim().length <= BOARD_TITLE_MAX;
  // Its fields open at Edit, and stand open where its words did not go: the put failed, or the task
  // was on the Board before it.
  const [editing, setEditing] = useState(false);
  const fields = editable && (editing || state.kind === "failed" || already);
  const shownTitle = taskTitle ?? (title.trim() === "" ? "A task for the Board" : title);
  const asking = state.kind === "waiting" || state.kind === "working";
  // Still a proposal the reader may not put (one for another Mate's Board): its line says why, and
  // its brief and Not now stand as while it asks.
  const proposed = asking || state.kind === "othersToAnswer";
  // Its last row: Put on board and Edit while it asks, a refused put's line with Try again, and
  // on the Board the reader's one press (Take, Review), or no row where there is none.
  const end =
    proposed || state.kind === "failed" || already ? (
      <AskFooter
        action={
          already ? (
            onOpenTask === undefined ? undefined : (
              <Button onClick={onOpenTask} variant="secondary">
                Open task
              </Button>
            )
          ) : state.kind === "failed" ? (
            <Button disabled={!ready} onClick={onPut} variant="secondary">
              Try again
            </Button>
          ) : undefined
        }
        also={
          editable && !fields ? (
            <Button className="@max-md:basis-full" onClick={() => setEditing(true)} variant="ghost">
              Edit
            </Button>
          ) : undefined
        }
        main={{ label: PUT_ON_BOARD, onPress: onPut, disabled: !ready }}
        state={state}
      />
    ) : (
      press
    );
  const marks = askMarks({
    askId: requestId,
    kind: "board",
    state: state.kind,
    title: shownTitle,
  });
  const line = (
    <span className="flex min-h-5 min-w-0 items-center">
      {headed && putBy !== null ? (
        <TaskPutLine outcome={life.outcome} putBy={putBy} />
      ) : (
        <TaskLine life={life} putBy={putBy} />
      )}
    </span>
  );
  const more =
    proposed && !watching ? (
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
                  search={{ work: taskWorkKey(onBoard.taskId) }}
                  to="/group/$groupId/board"
                />
              }
            >
              Open on the Board
            </MenuItem>
          </MenuPopup>
        </Menu>
      )))
    );
  const holds = (
    <>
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
      ) : proposed && brief.trim() !== "" ? (
        // A proposal is judged by its brief: its first lines stand here, the whole of it in its
        // fields at Edit. Once on the Board the card draws where it stands instead.
        <Text className="line-clamp-2" render={<p />} variant="remark">
          {messageWords(brief.replace(HEADING_LINE, ""))}
        </Text>
      ) : null}
      {question === null ? null : (
        <BoardTaskQuestion
          answer={question.answer}
          asker={question.asker}
          question={question.question}
        />
      )}
    </>
  );
  // Under a row that says the ask: its brief and its presses, and its line where it says why not.
  if (underRow && (proposed || state.kind === "failed" || already))
    return (
      <div data-board-request={requestId} data-board-request-face={state.kind}>
        <AskUnderRow
          end={end}
          lines={state.kind === "othersToAnswer" ? line : null}
          marks={marks}
          more={more}
        >
          {holds}
        </AskUnderRow>
      </div>
    );
  return (
    <div data-board-request={requestId} data-board-request-face={state.kind}>
      <ConversationCard
        end={end}
        lines={
          <>
            {line}
            {notTaken}
          </>
        }
        mark={headed ? <SquareKanbanIcon aria-hidden="true" /> : mark}
        marks={marks}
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
        more={more}
        told={false}
        waits={state.kind === "waiting" && !watching}
      >
        {holds}
      </ConversationCard>
    </div>
  );
}
