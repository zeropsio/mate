import { Button } from "~/components/ui/button";
import type { ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import {
  conversationRows,
  historyAge,
  type ConversationReader,
  type ConversationRow,
} from "@t3tools/client-runtime/zerops";
import { useState } from "react";

import { PersonAvatar } from "../primitives";
import { remarkFold, type ReviewFrame } from "./ZeropsReview.logic";
import { ReviewFailed, ReviewSection, useReviewFold } from "./ZeropsReviewSurface";

export function ReviewComments({
  comments,
  frame,
  initiallyOpen = false,
  now,
  reader,
}: {
  readonly comments: ChangeDiscussion;
  readonly frame: ReviewFrame;
  readonly initiallyOpen?: boolean;
  readonly now: number;
  readonly reader: ConversationReader;
}) {
  const fold = useReviewFold(initiallyOpen);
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
  if (rows.length === 0) return null;
  return (
    <ReviewSection count={String(rows.length)} fold={fold} title="Comments">
      <Remarks frame={frame} now={now} rows={rows} />
    </ReviewSection>
  );
}

function Remarks({
  frame,
  now,
  rows,
}: {
  readonly frame: ReviewFrame;
  readonly now: number;
  readonly rows: ReadonlyArray<ConversationRow>;
}) {
  const [all, setAll] = useState(false);
  const { hidden } = remarkFold({ frame, total: rows.length, all });
  return (
    <ol className="mb-3.5 grid gap-3.5">
      {hidden === 0 ? null : (
        <li className="flex ps-5.5">
          <Button onClick={() => setAll(true)} size="xs" variant="link">
            Show {hidden} earlier
          </Button>
        </li>
      )}
      {rows.slice(hidden).map(({ comment, by, told }) => (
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
