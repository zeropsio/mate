import { CHANGE_PLACE_WORDS, type ChangeStatus } from "@t3tools/client-runtime/zerops";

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

export function ChangeStatusLine({
  status,
  place = "shown",
  subject,
}: {
  readonly status: ChangeStatus;
  readonly place?: "shown" | "hidden";
  readonly subject?: string | { readonly title: string; readonly number: number };
}) {
  const placeWord =
    place === "shown" && status.place !== undefined ? CHANGE_PLACE_WORDS[status.place] : undefined;
  const subjectTitle = typeof subject === "string" ? subject : subject?.title;
  const numberLabel = typeof subject === "object" ? `#${subject.number}` : undefined;
  return (
    <span
      aria-label={status.sentence}
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-top"
      role="group"
    >
      <StatusMark kind={status.kind} />
      <span
        aria-hidden="true"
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
        {placeWord === undefined ? null : (
          <>
            <span className="font-medium text-foreground">{placeWord}</span> ·{" "}
          </>
        )}
        {status.short}
      </span>
    </span>
  );
}
