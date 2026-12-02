import { CHANGE_PLACE_WORDS, type ChangeStatus } from "@t3tools/client-runtime/zerops";

import { CollapsibleTrigger } from "~/components/ui/collapsible";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import { ChangeGlyph } from "../board/ChangeGlyph";
import { TaskGlyph } from "../board/TaskGlyph";

const MARK = "size-3.5 shrink-0 in-data-[variant=meta]:size-3";

function StatusMark({ kind }: { readonly kind: ChangeStatus["kind"] }) {
  switch (kind) {
    case "building":
      return <Spinner aria-hidden="true" className={MARK} tone="busy" />;
    case "waiting":
      return <TaskGlyph className={MARK} glyph="held" />;
    case "failed":
    case "stopped":
    case "live":
      return <TaskGlyph className={MARK} glyph={kind} />;
    case "arrived":
      return <TaskGlyph className={MARK} glyph="merged" />;
    case "asks":
      return <ChangeGlyph className={cn(MARK, "text-primary")} />;
    case "stuck":
      return <ChangeGlyph className={cn(MARK, "text-status-attention")} />;
    case "open":
      return <ChangeGlyph className={cn(MARK, "text-muted-foreground")} />;
  }
}

/**
 * A change's mark and where it stands: its place, its state, and, where the place is shown, how a
 * merged change was merged. With `unfolds`, inside a `Collapsible`, its place and state are the
 * press that unfolds what happened to it.
 */
export function ChangeStatusLine({
  status,
  place = "shown",
  subject,
  unfolds = false,
}: {
  readonly status: ChangeStatus;
  readonly place?: "shown" | "hidden";
  readonly subject?: string | { readonly title: string; readonly number: number };
  readonly unfolds?: boolean;
}) {
  const placeWord =
    place === "shown" && status.place !== undefined ? CHANGE_PLACE_WORDS[status.place] : undefined;
  const subjectTitle = typeof subject === "string" ? subject : subject?.title;
  const numberLabel = typeof subject === "object" ? `#${subject.number}` : undefined;
  const state = (
    <>
      {placeWord === undefined ? null : (
        <>
          <span className="font-medium text-foreground">{placeWord}</span> ·{" "}
        </>
      )}
      {status.short}
    </>
  );
  // A line that names its subject is a tight one: how it was merged is its sheet's.
  const merged = place === "shown" ? status.merged : undefined;
  return (
    <span
      // Unfolding, its press says the sentence; otherwise the group does, over words it hides.
      aria-label={unfolds ? undefined : status.sentence}
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-top"
      role="group"
    >
      <StatusMark kind={status.kind} />
      <span
        aria-hidden={unfolds ? undefined : "true"}
        className={cn(
          "min-w-0 truncate tabular-nums",
          status.kind === "failed"
            ? "text-status-failed-text"
            : status.kind === "asks"
              ? "text-foreground"
              : "text-muted-foreground",
        )}
      >
        {subjectTitle === undefined ? null : (
          <>
            <span className="text-foreground">{subjectTitle}</span>
            {numberLabel === undefined ? null : (
              <span className="text-muted-foreground"> {numberLabel}</span>
            )}
            {" · "}
          </>
        )}
        {unfolds ? (
          <CollapsibleTrigger
            aria-label={status.sentence}
            className="rounded-mark decoration-current/40 decoration-dotted underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring data-panel-open:underline"
          >
            {state}
          </CollapsibleTrigger>
        ) : (
          state
        )}
        {merged === undefined ? null : <span aria-hidden="true"> · {merged}</span>}
      </span>
    </span>
  );
}
