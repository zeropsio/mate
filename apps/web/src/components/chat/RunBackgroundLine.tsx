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
} from "./backgroundLine.logic";
import { useHoldReading } from "./runCardContext";
import { Text } from "~/components/ui/text";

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

/**
 * Background work as one quiet line (`backgroundLine.logic`): what woke the run under it, or a
 * turn's own jobs at the foot of its opened card — what happened first, in the conversation's
 * quiet ink, then the task's own label — and, opened, each task once, a failure first, with what
 * it reported; never the line's own words again. It is a line about the work, so it reads as an
 * event does: in ink under a bullet it read as the first words of the answer under it.
 * Red is a failure that still stands (`line.failed`): a run that ended well
 * says what failed of its jobs in the same words, as quiet as the rest (K9).
 */
export function BackgroundLine({ line }: { readonly line: BackgroundLineModel }) {
  const hold = useHoldReading();
  const [open, setOpen] = useState(false);
  const { words, detail, failed, items, single: lone } = line;
  const opens = items.length > 0;
  const head = (
    <Text className="flex min-w-0 items-center gap-2" render={<span />} variant="voice">
      <LineMark>
        <StateMark standing={failed} state={line.mark} />
      </LineMark>
      <span className="min-w-0 truncate">
        {/* Several: the mark says one failed, the words say which in their own. */}
        <span className={failed && lone ? "text-status-failed-text" : undefined}>{words}</span>
        {detail === null ? null : ` · ${detail}`}
      </span>
      {opens ? (
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground transition-[rotate] duration-150 group-aria-expanded/disclose:rotate-180"
        />
      ) : null}
    </Text>
  );
  const said = backgroundSaid(line);
  return (
    <div className="grid min-w-0 gap-2" data-background-line>
      {opens ? (
        <Collapsible
          className="contents"
          open={open}
          onOpenChange={(next) => {
            hold(next);
            setOpen(next);
          }}
        >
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
