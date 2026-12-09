/**
 * A task's brief, written in markdown for whoever takes the task: drawn as markdown, at the
 * conversation's size, on a quiet inset surface of its own, so it reads as the document it is and
 * never as the Mate's words around it. Long, it scrolls inside its surface. Its pictures stand
 * as thumbnails where they stood in its words (`TaskBriefPictures`), never as their markdown
 * (`taskBriefShown`).
 */
import type { EnvironmentId } from "@t3tools/contracts";

import type { ChatImageAttachment } from "~/types";

import ChatMarkdown from "../ChatMarkdown";
import { Card } from "../ui/card";
import { taskBriefShown } from "./TaskBrief.logic";
import { AttachedBriefPictures, HqBriefPictures } from "./TaskBriefPictures";

/** The pictures a brief's message carries in its Mate's conversation, and that Mate. */
export interface TaskBriefAttached {
  readonly environmentId: EnvironmentId;
  readonly images: ReadonlyArray<ChatImageAttachment>;
}

export function TaskBrief({
  text,
  surface = true,
  attached,
}: {
  readonly text: string;
  /** On its own inset surface (in the conversation); off, plain on the panel's ground. */
  readonly surface?: boolean;
  /** Where the brief is its Mate's message: the pictures that message carries. */
  readonly attached?: TaskBriefAttached | undefined;
}) {
  const shown = taskBriefShown(text, attached?.images.length ?? 0);
  // A lone picture needs no number: there is no other to tell it from.
  const numbered =
    shown.parts.reduce(
      (count, part) => count + (part.kind === "pictures" ? part.pictures.length : 0),
      0,
    ) > 1;
  const body = (
    <div className="grid min-w-0 gap-3" data-task-brief="">
      {shown.parts.map((part, index) =>
        part.kind === "words" ? (
          <ChatMarkdown
            className="min-w-0"
            cwd={undefined}
            // oxlint-disable-next-line no-array-index-key -- a brief's parts never move.
            key={`words-${String(index)}`}
            text={part.text}
            // On a sheet it reads at the sheet's size, as the Description beside it does.
            variant={surface ? "answer" : "remark"}
          />
        ) : shown.from === "hq" ? (
          <HqBriefPictures
            key={`pictures-${String(part.pictures[0]!.n)}`}
            numbered={numbered}
            pictures={part.pictures}
          />
        ) : attached === undefined ? null : (
          <AttachedBriefPictures
            environmentId={attached.environmentId}
            images={attached.images}
            key={`pictures-${String(part.pictures[0]!.n)}`}
            numbered={numbered}
            pictures={part.pictures}
          />
        ),
      )}
    </div>
  );
  if (!surface) return body;
  return (
    <Card size="sm" variant="inset">
      <div className="max-h-[28rem] min-w-0 overflow-y-auto overscroll-contain">{body}</div>
    </Card>
  );
}
