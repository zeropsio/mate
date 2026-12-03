import { WORK_STATE_WORDS, type ChangeStatus } from "@t3tools/client-runtime/zerops";

import { CollapsibleTrigger } from "~/components/ui/collapsible";
import { Spinner } from "~/components/ui/spinner";
import { cn } from "~/lib/utils";
import { ChangeGlyph } from "../board/ChangeGlyph";
import { TaskGlyph } from "../board/TaskGlyph";

const MARK = "size-3.5 shrink-0 in-data-[variant=meta]:size-3";

/**
 * A build's progress as a still ring in the busy ink, filled to the step it is on: a result card
 * says where its build stands without motion, the live work being the working card's.
 */
function BuildRing({ share }: { readonly share: number }) {
  // The arc's length on a ring of radius 5.25 (a circumference of 33).
  const arc = 33 * Math.min(1, Math.max(0, share));
  return (
    <svg
      aria-hidden="true"
      className={cn(MARK, "-rotate-90 text-status-busy")}
      data-build-ring=""
      fill="none"
      viewBox="0 0 14 14"
    >
      <circle cx="7" cy="7" r="5.25" stroke="currentColor" strokeOpacity={0.25} strokeWidth={1.5} />
      <circle
        className="transition-[stroke-dasharray] duration-260 ease-out-strong motion-reduce:transition-none"
        cx="7"
        cy="7"
        r="5.25"
        stroke="currentColor"
        strokeDasharray={`${arc} 33`}
        strokeLinecap="round"
        strokeWidth={1.5}
      />
    </svg>
  );
}

function StatusMark({ status, still }: { readonly status: ChangeStatus; readonly still: boolean }) {
  const { kind } = status;
  switch (kind) {
    case "building": {
      if (!still) return <Spinner aria-hidden="true" className={MARK} tone="busy" />;
      const progress = status.build?.kind === "building" ? status.build.progress : undefined;
      return <BuildRing share={progress === undefined ? 0 : progress.number / progress.total} />;
    }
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

/** Its state's words without the step count its ring draws: "Build", not "Build · 1 of 3". */
function withoutCount(status: ChangeStatus): string {
  const progress = status.build?.kind === "building" ? status.build.progress : undefined;
  if (progress === undefined) return status.short;
  const count = ` · ${progress.number} of ${progress.total}`;
  return status.short.endsWith(count) ? status.short.slice(0, -count.length) : status.short;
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
  summary,
  unfolds = false,
  still = false,
}: {
  readonly status: ChangeStatus;
  readonly place?: "shown" | "hidden";
  readonly subject?: string | { readonly title: string; readonly number: number };
  readonly summary?: { readonly phase: string; readonly detail?: string | undefined } | undefined;
  readonly unfolds?: boolean;
  /**
   * Its build is drawn still, its progress in its ring and not in words: where the live work
   * stands elsewhere (a turn's result, under which the Mate works on).
   */
  readonly still?: boolean;
}) {
  const phaseWord =
    summary?.phase ?? (place === "shown" ? WORK_STATE_WORDS[status.phase] : undefined);
  const detail =
    summary === undefined ? (still ? withoutCount(status) : status.short) : summary.detail;
  const spoken =
    summary === undefined ? status.sentence : [summary.phase, detail].filter(Boolean).join(" · ");
  const subjectTitle = typeof subject === "string" ? subject : subject?.title;
  const numberLabel = typeof subject === "object" ? `#${subject.number}` : undefined;
  const state = (
    <>
      {phaseWord === undefined ? null : (
        <span className="font-medium text-foreground">{phaseWord}</span>
      )}
      {detail === undefined ? null : phaseWord === undefined ? detail : ` · ${detail}`}
    </>
  );
  // A line that names its subject is a tight one: how it was merged is its sheet's.
  const merged = summary === undefined && place === "shown" ? status.merged : undefined;
  return (
    <span
      // Unfolding, its press says the sentence; otherwise the group does, over words it hides.
      aria-label={unfolds ? undefined : spoken}
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-top"
      role="group"
    >
      <StatusMark status={status} still={still} />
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
            aria-label={spoken}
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
