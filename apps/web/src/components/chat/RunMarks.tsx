import { BotIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react";
import { use, useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { MateFace } from "../zerops/primitives";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { WearsFaceContext } from "./runCardContext";
import { TimelineRowCtx } from "./timelineContext";
import { ElapsedSince } from "./ConversationRows";

/** What kind of thing a bubble is, in the muted ink: the mark it wears in the Mate's column. */
export function DidMark({ icon: Icon }: { readonly icon: LucideIcon }) {
  return <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />;
}

/**
 * A call's mark: its Mate's own face at work while it runs, its kind's once it is done (the
 * owner, 2026-10-12: "the active row should always have the mate avatar do the job, it should
 * change to the icon only after it's done") — the kind's arriving by a short fade; of several at
 * once the first wears it (`WearsFaceContext`). A command whose
 * job runs on in the background (`busy`) is no work of the Mate's hands: the spinner, until its
 * job ends.
 */
export function StepMark({
  did,
  running,
  busy = false,
}: {
  /** Its kind's mark. */
  readonly did: ReactNode;
  readonly running: boolean;
  readonly busy?: boolean;
}) {
  const ctx = use(TimelineRowCtx);
  const wearsFace = use(WearsFaceContext);
  const [ran, setRan] = useState(running || busy);
  if ((running || busy) && !ran) setRan(true);
  if (busy && !running)
    return <Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />;
  if (running && wearsFace)
    return ctx.speaker.helper ? (
      <HelperFace />
    ) : (
      <MateFace shape={ctx.speaker.shape} size={20} state="working" tint={ctx.speaker.tint} />
    );
  return (
    <span className={ran ? "flex animate-run-mark-done motion-reduce:animate-none" : "contents"}>
      {did}
    </span>
  );
}

/**
 * A call running in the working row, with its own elapsed time and spinner.
 */
export function RunsNow({ since }: { readonly since: string }) {
  return (
    <span className="flex h-[1lh] shrink-0 items-center gap-1.5 ps-2" data-runs-now>
      <Text variant="remark">
        <ElapsedSince since={since} />
      </Text>
      <Spinner aria-hidden="true" role="presentation" size="xs" tone="muted" />
    </span>
  );
}

/**
 * Whether a failure still stands, or stands quiet: a later step undid it, or
 * its run ended well (K9, `recoveredFailures`).
 */
export type Failure = "broken" | "undone";

/**
 * A failure's mark, in place of its kind's: red while it is still broken,
 * quiet once a later step undid it or its run ended well — red always means
 * still broken (K9).
 */
export function FailedMark({ failure }: { readonly failure: Failure }) {
  return (
    <TriangleAlertIcon
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0",
        failure === "broken" ? "text-status-failed-text" : "text-muted-foreground",
      )}
    />
  );
}

/**
 * The mark column of a run's lines: 20 px on the card's text edge, the width of the Mate's face,
 * 8 px off the words. A mark stands in it centred on its line's first line: the Mate's face on
 * what it does now, a step's kind on each line of the log.
 */
export const MARK_COLUMN = "w-5 shrink-0";
export const MARK_GAP = "gap-2";

/** Which first line a mark stands beside: the words', another voice's, a call's or a thought's. */
export type MarkLine = "words" | "voice" | "call" | "thought";

/** Each first line's top and height: the Mate's words 8 px under their bubble's top, a row's at its top. */
const MARK_LINE: Record<MarkLine, string> = {
  words: "pt-2 text-prose",
  // Another voice's line: the words' size, with no bubble's room over it.
  voice: "text-prose",
  call: "text-body",
  thought: "text-body",
};

/**
 * A bubble's mark, where the Mate's column meets its first line: under the
 * bubble's top, one line of its words tall.
 */
export function Mark({
  line = "words",
  children,
}: {
  readonly line?: MarkLine | undefined;
  readonly children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(MARK_COLUMN, "flex justify-center", MARK_LINE[line])}
      data-run-mark=""
    >
      <span className="flex h-[1lh] items-center">{children}</span>
    </span>
  );
}

/** A helper's mark where the Mate's face stands in its own run: it works under the Mate. */
export function HelperFace() {
  return (
    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">
      <BotIcon className="size-4 text-muted-foreground" />
    </span>
  );
}
