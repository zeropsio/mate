import {
  BanIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleDashedIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";
import { Collapsible, CollapsibleTrigger } from "../ui/collapsible";
import { Spinner } from "../ui/spinner";
import { LineMark } from "./LineMark";
import { OutputBlock } from "./RunDisclosure";
import {
  backgroundItemWord,
  backgroundSaid,
  reportsInline,
  type BackgroundLineModel,
  type BackgroundState,
  type JobListModel,
  type JobRow,
} from "./backgroundLine.logic";
import { useHoldReading } from "./runCardContext";
import { ElapsedSince } from "./ConversationRows";
import { useEasedRoom } from "./runRoom";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { StepGlyph } from "../zerops/primitives";

// ---------------------------------------------------------------------------
// Background work, outside any card
// ---------------------------------------------------------------------------

/** How it stands, as its mark in the faces' column: an event's mark, never a list's bullet. */
function StateMark({
  state,
  standing,
}: {
  readonly state: BackgroundState;
  readonly standing: boolean;
}) {
  if (state === "running")
    return <Spinner aria-hidden="true" role="presentation" size="xs" tone="muted" />;
  if (state === "failed")
    return <TriangleAlertIcon className={standing ? "text-status-failed-text" : undefined} />;
  if (state === "stopped") return <BanIcon />;
  if (state === "lost") return <CircleDashedIcon />;
  return <CheckIcon />;
}

/** Whether a line stands open, the card holding the reader's place as it opens or closes. */
function useHeldOpen(): readonly [boolean, (next: boolean) => void] {
  const hold = useHoldReading();
  const [open, setOpen] = useState(false);
  return [
    open,
    (next) => {
      hold(next);
      setOpen(next);
    },
  ];
}

/**
 * Background work as one quiet line (`backgroundLine.logic`): what woke the run under it, or work
 * no run owns — what happened first, in the conversation's quiet ink, then the task's own label —
 * and, opened, each task once, a failure first, with what
 * it reported; never the line's own words again. It is a line about the work, so it reads as an
 * event does: in ink under a bullet it read as the first words of the answer under it.
 * Red is a failure that still stands (`line.failed`): a run that ended well
 * says what failed of its jobs in the same words, as quiet as the rest (K9).
 */
export function BackgroundLine({ line }: { readonly line: BackgroundLineModel }) {
  const [open, setOpen] = useHeldOpen();
  const { words, detail, failed, items, single: lone } = line;
  const opens = items.length > 0;
  const head = (
    <Text className="flex min-w-0 items-start gap-2" render={<span />} variant="voice">
      <LineMark>
        <StateMark standing={failed} state={line.mark} />
      </LineMark>
      {/* A line that opens onto nothing is read here or nowhere: it wraps. */}
      <span className={opens ? "min-w-0 truncate" : "min-w-0 wrap-anywhere"}>
        {/* Several: the mark says one failed, the words say which in their own. */}
        <span className={failed && lone ? "text-status-failed-text" : undefined}>{words}</span>
        {detail === null ? null : ` · ${detail}`}
      </span>
      {opens ? (
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 self-center text-muted-foreground transition-[rotate] duration-150 group-aria-expanded/disclose:rotate-180"
        />
      ) : null}
    </Text>
  );
  const said = backgroundSaid(line);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2" data-background-line>
      {opens ? (
        <Collapsible className="contents" open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger
            aria-label={`${said}. ${open ? "Hide" : "Show"} ${lone ? "what it reported" : "each one"}`}
            className="group/disclose -mx-1.5 flex min-h-7 w-[calc(100%+0.75rem)] items-center rounded-control px-1.5 text-start transition-colors hover:bg-item-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset"
          >
            {head}
          </CollapsibleTrigger>
        </Collapsible>
      ) : (
        <div className="flex min-h-7 items-center">{head}</div>
      )}
      {open ? (
        <ul
          className="grid min-w-0 animate-detail-in gap-3 ps-7 motion-reduce:animate-none"
          data-chat-detail
        >
          {items.map((item) => (
            <li key={item.key} className="grid min-w-0 gap-1">
              {/* One task's line says its title and state: only its report opens. */}
              {lone ? null : (
                <span className="text-line text-foreground/85">
                  {item.title}
                  <span
                    className={
                      failed && item.state === "failed"
                        ? "text-status-failed-text"
                        : "text-muted-foreground"
                    }
                  >
                    {` · ${backgroundItemWord(item)}`}
                    {/* A one-line report reads on the row: "· failed · Exit code 3". */}
                    {item.report !== null && !lone && reportsInline(item.report)
                      ? ` · ${item.report}`
                      : null}
                  </span>
                </span>
              )}
              {item.report === null || (!lone && reportsInline(item.report)) ? null : (
                <OutputBlock mono={item.mono} text={item.report} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// A turn's own jobs, on its card
// ---------------------------------------------------------------------------

/** What a job's time says where it has none to count: how it ended. */
const UNTIMED: Partial<Record<BackgroundState, string>> = {
  lost: "Didn't report back",
  stopped: "Stopped",
};

/**
 * How a job stands, as every list of steps marks it (`StepGlyph`): the spinner while it runs, the
 * done check, the failed mark in the failure ink while its failure stands. A mark that changes
 * fades in where the spinner stood.
 */
function JobMark({
  state,
  alarm,
  still = false,
}: {
  readonly state: BackgroundState;
  readonly alarm: boolean;
  /** Its Mate is out of reach (`JobRow.still`). */
  readonly still?: boolean | undefined;
}) {
  const turns = state === "running" && !still;
  const [ran, setRan] = useState(turns);
  if (turns && !ran) setRan(true);
  if (turns) return <Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />;
  const glyph = (
    <StepGlyph
      {...(state === "failed" && !alarm ? { className: "text-muted-foreground" } : {})}
      state={
        state === "failed"
          ? "failed"
          : state === "stopped"
            ? "stopped"
            : state === "lost" || state === "running"
              ? "waiting"
              : "done"
      }
    />
  );
  return ran ? (
    <span className="flex animate-run-mark-done motion-reduce:animate-none">{glyph}</span>
  ) : (
    glyph
  );
}

/** One job: its mark, its plain name, its time at the right; a standing failure's report under it. */
function JobLine({ row }: { readonly row: JobRow }) {
  const untimed = UNTIMED[row.state];
  return (
    <li className="grid min-w-0" data-background-job={row.state}>
      <span className="flex min-h-7 min-w-0 items-center gap-2">
        <LineMark>
          <JobMark alarm={row.alarm} state={row.state} still={row.still} />
        </LineMark>
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-line",
            row.state === "running" || row.alarm ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {row.title}
          {/* Its name never says how it stands: its mark does, and this for a reader without it. */}
          <span className="sr-only"> · {backgroundItemWord(row)}</span>
        </span>
        <Text
          className={cn("shrink-0", row.alarm && "text-status-failed-text")}
          render={<span />}
          variant="meta"
        >
          {untimed ??
            (row.time === null ? null : "since" in row.time ? (
              <ElapsedSince since={row.time.since} />
            ) : (
              row.time.took
            ))}
        </Text>
      </span>
      {row.report === null ? null : (
        <span className="line-clamp-2 ps-7 pb-1 font-mono text-line break-words whitespace-pre-wrap text-muted-foreground">
          {row.report}
        </span>
      )}
    </li>
  );
}

/**
 * The jobs a turn sent to the background, on its card folded to its line (`jobListOf`): a row per
 * job, ticking in place while it runs and changing its mark where it stands as it ends. Past three
 * they fold behind one row that marks how they stand and counts how many ended, in the card's own
 * row look. Rows
 * coming and going, and the fold opening, ease the list's height.
 */
export function JobList({ list }: { readonly list: JobListModel }) {
  const [open, setOpen] = useHeldOpen();
  const roomRef = useEasedRoom<HTMLDivElement>(true);
  const { folded, rows } = list;
  return (
    <div ref={roomRef} className="grid min-w-0" data-background-jobs>
      {folded === null ? null : (
        <Collapsible className="contents" open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger
            aria-label={`Background jobs, ${folded.ended} of ${folded.total} ended. ${open ? "Hide" : "Show"} each one`}
            className="group/disclose -mx-1.5 flex min-h-7 w-[calc(100%+0.75rem)] items-center gap-2 rounded-control px-1.5 text-start text-line text-muted-foreground transition-colors hover:bg-item-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset"
          >
            <LineMark>
              <JobMark alarm={folded.alarm} state={folded.mark} still={folded.still} />
            </LineMark>
            <span className="min-w-0 truncate">
              Background jobs{" "}
              <span className="tabular-nums">
                {folded.ended}/{folded.total}
              </span>
            </span>
            <ChevronDownIcon
              aria-hidden="true"
              className="size-3.5 shrink-0 transition-[rotate] duration-150 group-aria-expanded/disclose:rotate-180 motion-reduce:transition-none"
            />
          </CollapsibleTrigger>
        </Collapsible>
      )}
      {folded === null || open ? (
        <ul
          className={cn(
            "grid min-w-0",
            // Opened from its count, each job stands under the count's words.
            folded !== null && "animate-detail-in ps-7 motion-reduce:animate-none",
          )}
        >
          {rows.map((row) => (
            <JobLine key={row.key} row={row} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
