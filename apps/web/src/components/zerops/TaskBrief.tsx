/**
 * A task's brief, written in markdown for whoever takes the task: drawn as markdown, at the
 * conversation's size, on a quiet inset surface of its own, so it reads as the document it is and
 * never as the Mate's words around it. Long, it scrolls inside its surface.
 */
import ChatMarkdown from "../ChatMarkdown";
import { Card } from "../ui/card";

export function TaskBrief({
  text,
  surface = true,
}: {
  readonly text: string;
  /** On its own inset surface (in the conversation); off, plain on the panel's ground. */
  readonly surface?: boolean;
}) {
  const words = <ChatMarkdown className="min-w-0" cwd={undefined} text={text} variant="answer" />;
  if (!surface) return words;
  return (
    <Card size="sm" variant="inset">
      <div className="max-h-[28rem] min-w-0 overflow-y-auto overscroll-contain">{words}</div>
    </Card>
  );
}
