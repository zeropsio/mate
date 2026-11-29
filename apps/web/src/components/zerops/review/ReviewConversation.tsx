import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Failure } from "~/components/ui/failure";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import {
  changeConversationCount,
  conversationRows,
  historyAge,
  type ConversationReader,
  type ConversationRow,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { useState, type KeyboardEvent } from "react";

import { PersonAvatar } from "../primitives";
import { remarkFold, type ReviewFrame } from "./ZeropsReview.logic";
import { ReviewFailed, ReviewSection, type ReviewFoldState } from "./ZeropsReviewSurface";

/** What was being written on each change, kept while the tab is open. */
const drafts = new Map<string, string>();

export function ReviewConversation({
  change,
  comments,
  commentable,
  count,
  draftKey,
  fold,
  frame,
  now,
  reader,
  unavailable,
}: {
  readonly change: Pick<HqChange, "authorUserId" | "mateProjectId">;
  readonly comments: ChangeDiscussion;
  readonly commentable: boolean;
  readonly count: number;
  readonly draftKey: string;
  readonly fold: ReviewFoldState;
  readonly frame: ReviewFrame;
  readonly now: number;
  readonly reader: ConversationReader;
  readonly unavailable: boolean;
}) {
  const { state } = comments;
  const { rows, field } = conversationRows(
    state.kind === "read" ? state.comments : [],
    reader,
    change,
  );
  return (
    <ReviewSection
      count={state.kind === "read" ? changeConversationCount(rows.length) : undefined}
      fold={fold}
      title="Conversation"
    >
      {state.kind === "reading" ? (
        <RemarksSkeleton count={count} frame={frame} />
      ) : state.kind === "failed" ? (
        <ReviewFailed
          onRetry={comments.retry}
          reason={state.reason}
          what="The conversation couldn't be read."
        />
      ) : (
        <Remarks now={now} rows={rows} />
      )}
      {commentable ? (
        <SayBox
          comments={comments}
          draftKey={draftKey}
          key={draftKey}
          prompt={`Tell ${field.to.join(" and ")} what to change`}
          unavailable={unavailable}
        />
      ) : null}
    </ReviewSection>
  );
}

function Remarks({
  rows,
  now,
}: {
  readonly rows: ReadonlyArray<ConversationRow>;
  readonly now: number;
}) {
  if (rows.length === 0) return null;
  return (
    <ol className="mb-3.5 grid gap-3.5">
      {rows.map(({ comment, by, told }) => (
        <li
          className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-0.5 *:first:row-span-2"
          data-zerops-surface="zerops-change-remark"
          key={comment.id}
        >
          <PersonAvatar name={by} size={20} />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-body font-medium">
            {by}
            <span className="font-normal text-muted-foreground tabular-nums">
              {historyAge(comment.createdAt, now)}
            </span>
            {told === undefined ? null : (
              <span className="font-normal text-muted-foreground">{told.mate} was told</span>
            )}
          </span>
          <p className="col-start-2 text-body leading-5.5 wrap-anywhere whitespace-pre-wrap">
            {comment.body}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** The room of the comments being read: one line each, the dialog's newest three. */
function RemarksSkeleton({
  count,
  frame,
}: {
  readonly count: number;
  readonly frame: ReviewFrame;
}) {
  if (count === 0) return null;
  const { hidden } = remarkFold({ frame, total: count, all: false });
  return (
    // A comment on its way holds a one-line comment's room: its mark, its name, its line.
    <ol aria-busy="true" className="mb-3.5 grid gap-3.5">
      {hidden === 0 ? null : (
        <li
          aria-hidden="true"
          className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-0.5 h-6"
        />
      )}
      {Array.from({ length: count - hidden }, (_, index) => (
        <li
          aria-hidden="true"
          className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-0.5 h-11"
          key={index}
        >
          <Skeleton className="row-span-2 size-5" shape="pill" surface="card" />
          <Skeleton className="my-1.25 h-2.5 w-24" shape="pill" surface="card" />
          <Skeleton className="my-1.5 h-2.5 w-[64%]" shape="pill" surface="card" />
        </li>
      ))}
    </ol>
  );
}

function SayBox({
  draftKey,
  comments,
  prompt,
  unavailable,
}: {
  readonly draftKey: string;
  readonly comments: ChangeDiscussion;
  readonly prompt: string;
  readonly unavailable: boolean;
}) {
  const [said, setSaid] = useState(() => drafts.get(draftKey) ?? "");
  const [trouble, setTrouble] = useState<string | null>(null);
  const { say, saying, waiting, pending, landed } = comments;
  const empty = said.trim().length === 0;

  const write = (next: string) => {
    setSaid(next);
    if (next.length === 0) drafts.delete(draftKey);
    else drafts.set(draftKey, next);
  };
  // Words whose answer was lost are the change's once HQ shows them as the person's: no draft.
  const [cleared, setCleared] = useState<string | null>(null);
  if (landed !== null && landed !== cleared) {
    setCleared(landed);
    if (said.trim() === landed) write("");
    setTrouble(null);
  }
  const comment = async () => {
    const body = said.trim();
    if (body.length === 0 || saying || unavailable) return;
    const refusal = await say(body);
    setTrouble(refusal);
    if (refusal === null) write("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.repeat) {
      event.preventDefault();
      void comment();
    }
  };

  return (
    <>
      <ComposerFrame size="card">
        <Textarea
          aria-label={prompt}
          className="flex-1"
          onChange={(event) => {
            write(event.target.value);
          }}
          onKeyDown={onKeyDown}
          placeholder={prompt}
          readOnly={pending !== null}
          rows={1}
          size="line"
          value={pending?.body ?? said}
        />
        {unavailable ? null : (
          <Tooltip>
            <TooltipTrigger
              aria-disabled={saying || empty ? "true" : undefined}
              onClick={() => void comment()}
              render={<Button data-zerops-primary-action="Comment" size="sm" variant="ghost" />}
            >
              Comment
            </TooltipTrigger>
            <TooltipPopup>Comment for everyone on the change</TooltipPopup>
          </Tooltip>
        )}
      </ComposerFrame>
      {trouble === null ? null : (
        <Failure cause={trouble} className="mt-1.5" role="alert" size="line" />
      )}
      {waiting ? (
        <Text className="mt-1.5" render={<p />} role="status" variant="description">
          Sends once HQ has read the conversation.
        </Text>
      ) : null}
      {pending?.reconnecting === true ? (
        <Text className="mt-1.5" render={<p />} role="status" variant="description">
          HQ is reconnecting. Your comment shows here once HQ has it.
        </Text>
      ) : null}
    </>
  );
}
