import type { ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import {
  conversationRows,
  historyAge,
  type ConversationReader,
} from "@t3tools/client-runtime/zerops";

import { Text } from "~/components/ui/text";
import { unreadCommentsWords } from "@t3tools/client-runtime/zerops/phaseWords";

import { PersonAvatar } from "../primitives";
import { ReviewFailed, ReviewSection, type ReviewFoldState } from "./ZeropsReviewSurface";

export function ReviewConversation({
  comments,
  fold,
  now,
  reader,
}: {
  readonly comments: ChangeDiscussion;
  readonly fold: ReviewFoldState;
  readonly now: number;
  readonly reader: ConversationReader;
}) {
  const { state } = comments;
  if (state.kind === "reading") return null;
  if (state.kind === "failed")
    return (
      <ReviewFailed
        onRetry={comments.retry}
        reason={state.reason}
        what="The comments couldn't be read."
      />
    );

  const rows = conversationRows(state.comments, reader);
  const unread = unreadCommentsWords(state.unread ?? 0);
  if (rows.length === 0 && unread === undefined) return null;
  return (
    <ReviewSection
      count={String(rows.length + (state.unread ?? 0))}
      fold={fold}
      title="Conversation"
    >
      {rows.length === 0 ? null : <Remarks now={now} rows={rows} />}
      {unread === undefined ? null : (
        <Text render={<p />} variant="remark">
          {unread}
        </Text>
      )}
    </ReviewSection>
  );
}

function Remarks({
  now,
  rows,
}: {
  readonly now: number;
  readonly rows: ReturnType<typeof conversationRows>;
}) {
  return (
    <ol className="mb-3.5 grid gap-3.5">
      {rows.map(({ comment, by, told, untold }) => (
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
            {told === undefined && untold === undefined ? null : (
              <span className="font-normal text-muted-foreground">
                {untold ?? `${told?.mate ?? "Mate"} was told`}
              </span>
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
