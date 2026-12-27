import { oneOrMany } from "@t3tools/shared/listWords";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { BotIcon, ChevronRight, ListTodoIcon, SquareTerminalIcon } from "lucide-react";
import { use } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Row } from "../ui/row";
import { rises } from "./RunBubble";
import { DidMark, type Failure, FailedMark } from "./RunMarks";
import { PlanSteps } from "./RunPlanSteps";
import { DisclosureButton, Headline, OutputBlock, useDisclosure } from "./RunDisclosure";
import { CallRow } from "./RunCallRow";
import type { TurnPlanEntry, WorkLogEntry } from "../../session-logic";
import { helperGroupsOf, helperRecordLine } from "./helperGroups.logic";
import { spanOf, ToneDot } from "./DetailRow";
import { opensOnto } from "./opens.logic";
import { usePanelDraws } from "./conversationWatch";
import { showHelpers } from "./helperFocus";
import { backgroundItemWord, backgroundTaskItem } from "./backgroundLine.logic";
import { TimelineHelpersCtx, TimelineRowCtx, TimelineWorkingCtx } from "./timelineContext";

/** The record at the call's place in the transcript. */
export function HelpersBubble({ entry }: { readonly entry: WorkLogEntry }) {
  const ctx = use(TimelineRowCtx);
  const dock = use(TimelineWorkingCtx);
  const reading = use(TimelineHelpersCtx);
  const opens = usePanelDraws({ kind: "agents" });
  const group =
    reading?.groups?.get(entry.id) ?? helperGroupsOf(ctx.agentPanelModel, [entry]).get(entry.id);
  if (group === undefined) return null;

  const { count, states, names, tone, clock, target } = helperRecordLine(
    group,
    dock?.helpers?.helperIds,
    reading?.waitingOn ?? null,
  );
  const threadRef = ctx.threadRef;
  const pressable = opens && threadRef !== null && target !== null;
  // One named subagent is said by its name, its sign saying what it is: three rows of "1
  // subagent · …" said the same word three times over the names that tell them apart.
  const alone = count === 1 && names.length === 1 ? (names[0] ?? null) : null;
  const title = [alone ?? oneOrMany(count, "1 subagent", `${count} subagents`), ...states].join(
    " · ",
  );
  const namesLine = alone === null ? names.join(", ") : "";
  return (
    <CallRow
      kind="helpers"
      mark={
        tone === null ? (
          <DidMark icon={BotIcon} />
        ) : (
          <span aria-hidden="true">
            <ToneDot tone={tone} />
          </span>
        )
      }
    >
      <Row
        size="xs"
        className="[&_[data-slot=row-title]]:w-full"
        title={
          <span className="flex min-w-0 items-center">
            <span className={alone === null ? "shrink-0" : "min-w-0 truncate"}>{title}</span>
            {namesLine === "" ? null : (
              <span className="@container/helper-names min-w-0 flex-1">
                <span className="hidden truncate text-muted-foreground @min-[11ch]/helper-names:block">
                  {/* A block's leading space collapses; this one has to stay. */}
                  {` · ${namesLine}`}
                </span>
              </span>
            )}
          </span>
        }
        meta={
          <span className="flex items-center gap-2 text-muted-foreground">
            {clock === null ? null : (
              <span className="tabular-nums">{spanOf(clock.startedAt, clock.endedAt)}</span>
            )}
            {pressable ? <ChevronRight aria-hidden className="size-4" /> : null}
          </span>
        }
        pressable={pressable}
        render={
          pressable ? (
            <Button
              variant="bare"
              aria-label={[title, namesLine].filter(Boolean).join(" · ")}
              onClick={() => {
                showHelpers(scopedThreadKey(threadRef), target);
                ctx.onOpenAgents();
              }}
            />
          ) : undefined
        }
      />
    </CallRow>
  );
}

/** A background task or a helper reporting back, where its result reached the run; its report under it. */
export function TaskBubble({
  entry,
  undone = false,
}: {
  readonly entry: WorkLogEntry;
  /** A background job that failed, in a run that ended well: quiet, not red (K9). */
  readonly undone?: boolean;
}) {
  const disclosure = useDisclosure();
  const item = backgroundTaskItem(entry);
  const failed = item.state === "failed";
  const failure: Failure | null = !failed ? null : undone ? "undone" : "broken";
  const words = `${item.title} ${backgroundItemWord(item)}`;
  const where = entry.agentRole !== undefined ? "subagent" : "ran in the background";
  const report =
    entry.detail === undefined ? null : item.mono ? item.report : entry.detail.trim() || null;
  const line = (
    <Headline column opens={report !== null}>
      <span className="text-foreground/75">{words}</span>
      <span className="text-muted-foreground">{` · ${where}`}</span>
    </Headline>
  );
  return (
    <CallRow
      failure={failure}
      kind="task"
      mark={
        failure !== null ? (
          <FailedMark failure={failure} />
        ) : (
          <DidMark icon={entry.agentRole !== undefined ? BotIcon : SquareTerminalIcon} />
        )
      }
    >
      {report !== null ? (
        <DisclosureButton
          label={`${words}. ${disclosure.open ? "Hide" : "Show"} what it reported`}
          onToggle={disclosure.toggle}
          open={disclosure.open}
        >
          {line}
        </DisclosureButton>
      ) : (
        <div>{line}</div>
      )}
      {disclosure.open && report !== null ? (
        <div
          className={cn("pt-2", rises(disclosure.made))}
          data-chat-detail
          data-chat-detail-rises={disclosure.made ? "" : undefined}
        >
          <OutputBlock mono={entry.agentRole === undefined} text={report} />
        </div>
      ) : null}
    </CallRow>
  );
}

/** Its to-do list: how far it got, the step in hand; the list under it. */
export function PlanBubble({ plan }: { readonly plan: TurnPlanEntry }) {
  const disclosure = useDisclosure();
  const { steps } = plan.plan;
  const done = steps.filter((step) => step.status === "completed").length;
  const current =
    steps.find((step) => step.status === "inProgress")?.step ??
    steps.find((step) => step.status === "pending")?.step ??
    null;
  // A list of the one step its line names is the whole of it.
  const opens = opensOnto({ control: "plan", steps: steps.map((step) => step.step), current });
  const head = (
    <Headline column opens={opens} time={`${done}/${steps.length}`}>
      <span>
        <span className="text-foreground/75">To-do list</span>
        {current !== null ? <span className="text-muted-foreground">{` · ${current}`}</span> : null}
      </span>
    </Headline>
  );
  return (
    <CallRow kind="plan" mark={<DidMark icon={ListTodoIcon} />}>
      {opens ? (
        <DisclosureButton
          label={`To-do list, ${done} of ${steps.length} done. ${disclosure.open ? "Hide" : "Show"} it`}
          onToggle={disclosure.toggle}
          open={disclosure.open}
        >
          {head}
        </DisclosureButton>
      ) : (
        <div>{head}</div>
      )}
      {opens && disclosure.open ? (
        <div
          className={cn("pt-2", rises(disclosure.made))}
          data-chat-detail
          data-chat-detail-rises={disclosure.made ? "" : undefined}
        >
          <PlanSteps steps={steps} />
        </div>
      ) : null}
    </CallRow>
  );
}
