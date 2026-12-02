/**
 * The crew's standing on the conversation's line, after its faces (the owner, 2026-12-02: the
 * crew strip "has extremely little information value"): how many crewmates need you, how far the
 * crew's plan is, and — while the crew works on its own and the Crew tab is not open beside the
 * conversation, whose head says it — what its run spent against its limits.
 *
 * - *N need you* opens a row per crewmate that needs you: its face and mark, its name (which
 *   opens its chat), the piece of work it is on, what it needs, and *Review* where that is
 *   finished work. Every other press on the crew stands in the Crew tab, the popover's last line.
 * - *N of M done* opens the crew's plan: what waits on you, what is being built, what is next,
 *   what is in the Mate's code, and the Crew tab.
 *
 * Read off the crew's feed (`crewStripStanding`); a count or a share changing redraws in place.
 */
import {
  CREW_STRIP_OPEN_TAB,
  CREW_STRIP_PLAN,
  CREW_ROW_VERBS,
  crewStripInCodeWord,
  crewStripMoreWord,
  crewStripNeedsWord,
  crewStripPlanLabel,
  crewStripPlanShortWord,
  crewStripPlanWord,
  crewOpenConversationWord,
  crewRowVerbLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ThreadId } from "@t3tools/contracts";
import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { DiffStat } from "~/components/ui/diff-stat";
import { Dot } from "~/components/ui/dot";
import { Meter } from "~/components/ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type {
  CrewStripPiece,
  CrewStripPlan,
  CrewStripStanding,
} from "~/components/zerops/crew/CrewStrip.logic";
import type { CrewRowLine } from "~/components/zerops/crew/CrewRows.logic";
import { cn } from "~/lib/utils";

import { MateFace } from "../zerops/primitives";
import { MateDot } from "../zerops/MateDot";
import type { LineCrewmate } from "./ConversationStrip.logic";

/** A line's ink, as the Crew tab's rows have it. */
const TONE_CLASS: Readonly<Record<CrewRowLine["tone"], string>> = {
  "ink-2": "text-foreground/76",
  muted: "text-muted-foreground",
  ink: "text-foreground",
  failed: "text-status-failed-text",
};

function Line({ line }: { readonly line: CrewRowLine }) {
  return (
    <span className={cn("flex min-w-0 items-baseline gap-1.5", TONE_CLASS[line.tone])}>
      <span className="min-w-0 truncate">{line.text}</span>
      {line.diff === undefined ? null : (
        <DiffStat additions={line.diff.insertions} compact deletions={line.diff.deletions} />
      )}
    </span>
  );
}

/** A crewmate's face in a popover's row, with its mark cut out of the popover's ground. */
function Face({
  crewmate,
  size,
  atRest = false,
}: {
  readonly crewmate: LineCrewmate | undefined;
  readonly size: 16 | 20;
  /** A piece nobody is on yet: its crewmate at rest, with no mark of what it does now. */
  readonly atRest?: boolean;
}) {
  if (crewmate?.tint == null) return null;
  return (
    <span className="relative flex shrink-0">
      <MateFace size={size} state={atRest ? "idle" : crewmate.face} tint={crewmate.tint} />
      {atRest || crewmate.mark == null ? null : (
        <MateDot ground="popover" place="corner" tone={crewmate.mark} />
      )}
    </span>
  );
}

function PieceRow({
  piece,
  crew,
  atRest = false,
}: {
  readonly piece: CrewStripPiece;
  readonly crew: ReadonlyArray<LineCrewmate>;
  readonly atRest?: boolean;
}) {
  const owner = crew.find((crewmate) => crewmate.handle === piece.handle);
  return (
    <Row
      lead={<Face atRest={atRest} crewmate={owner} size={16} />}
      line={piece.note === null ? undefined : <Line line={piece.note} />}
      meta={owner?.name}
      size="xs"
      title={piece.title}
    />
  );
}

function Group({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <Text className="px-2" variant="label">
        {label}
      </Text>
      {children}
    </div>
  );
}

/** *N need you*'s and the plan's presses: their words, or — `compact` — their figures alone. */
function NeedsWords({ count, compact }: { readonly count: number; readonly compact: boolean }) {
  return compact ? String(count) : crewStripNeedsWord(count);
}

function PlanWords({
  plan,
  compact,
  needs,
}: {
  readonly plan: CrewStripPlan;
  readonly compact: boolean;
  /** How many need you: compact, the plan's press says it with the amber dot. */
  readonly needs: number;
}) {
  return (
    <>
      {compact && needs > 0 ? <Dot size="sm" tone="warning" /> : null}
      {compact ? null : (
        <span className="w-12">
          <Meter tone="success" value={plan.done / plan.total} />
        </span>
      )}
      <span className="tabular-nums">
        {compact
          ? crewStripPlanShortWord(plan.done, plan.total)
          : crewStripPlanWord(plan.done, plan.total)}
      </span>
    </>
  );
}

/**
 * One form of the standing, unseen and inert, so the line knows its width whichever form stands
 * (`crewStandingForm`): the same separator, gaps and presses, opening nothing.
 */
function MeasuredForm({
  standing,
  compact,
}: {
  readonly standing: CrewStripStanding;
  readonly compact: boolean;
}) {
  const { needs, plan } = standing;
  return (
    <span
      aria-hidden="true"
      className="invisible absolute start-0 top-0 flex items-center gap-3.5"
      data-conversation-standing-measure={compact ? "compact" : "full"}
      inert
    >
      <Separator className="h-4 shrink-0" orientation="vertical" />
      <span className="flex items-center gap-2">
        {needs.length === 0 || (compact && plan !== null) ? null : (
          <Button shape="round" size="xs" tabIndex={-1} variant="warning">
            <NeedsWords compact={compact} count={needs.length} />
          </Button>
        )}
        {plan === null ? null : (
          <Button size="xs" tabIndex={-1} variant="ghost-muted">
            <PlanWords compact={compact} needs={needs.length} plan={plan} />
          </Button>
        )}
      </span>
    </span>
  );
}

export function ConversationCrewStanding({
  standing,
  crew,
  mateName,
  tabOpen,
  compact,
  onOpen,
  onOpenTab,
  onReview,
}: {
  readonly standing: CrewStripStanding;
  readonly crew: ReadonlyArray<LineCrewmate>;
  readonly mateName: string;
  /** The Crew tab stands open beside the conversation: its head says the run. */
  readonly tabOpen: boolean;
  /** The line is short of room: the presses say their figures alone (`crewStandingForm`). */
  readonly compact: boolean;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onOpenTab: () => void;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
}) {
  const { needs, plan, run } = standing;
  if (needs.length === 0 && plan === null) {
    return run === null || tabOpen ? null : <RunWords run={run} />;
  }
  const crewmateOf = (handle: string) => crew.find((crewmate) => crewmate.handle === handle);
  const openTab = (
    <InlineButton onClick={onOpenTab}>
      {CREW_STRIP_OPEN_TAB}
      <ArrowRightIcon />
    </InlineButton>
  );
  return (
    <>
      <MeasuredForm compact={false} standing={standing} />
      <MeasuredForm compact standing={standing} />
      <span className="flex shrink-0 items-center gap-3.5" data-conversation-standing>
        <Separator aria-hidden="true" className="h-4 shrink-0" orientation="vertical" />
        <span className="flex items-center gap-2">
          {/* Short of room, the plan's press carries what needs you: its popover lists it first. */}
          {needs.length === 0 || (compact && plan !== null) ? null : (
            <Popover>
              <PopoverTrigger
                aria-label={crewStripNeedsWord(needs.length)}
                data-conversation-needs=""
                render={<Button shape="round" size="xs" variant="warning" />}
              >
                <NeedsWords compact={compact} count={needs.length} />
              </PopoverTrigger>
              <PopoverPopup align="start">
                <div className="flex w-104 max-w-full flex-col gap-2 py-1">
                  <div className="flex flex-col gap-1">
                    {needs.map((need) => {
                      const crewmate = crewmateOf(need.handle);
                      const threadId = crewmate?.threadId ?? null;
                      const name = crewmate?.name ?? need.handle;
                      return (
                        <Row
                          control={
                            need.review === null ? undefined : (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      onClick={(event) =>
                                        need.review === null
                                          ? undefined
                                          : onReview(need.review, event.currentTarget)
                                      }
                                      size="xs"
                                      variant="secondary"
                                    />
                                  }
                                >
                                  {CREW_ROW_VERBS.review}
                                </TooltipTrigger>
                                <TooltipPopup>{crewRowVerbLine("review", mateName)}</TooltipPopup>
                              </Tooltip>
                            )
                          }
                          key={need.handle}
                          lead={<Face crewmate={crewmate} size={20} />}
                          line={<Line line={need.line} />}
                          size="md"
                          title={
                            <span className="flex min-w-0 items-baseline gap-1.5">
                              {threadId === null ? (
                                <span className="shrink-0">{name}</span>
                              ) : (
                                <InlineButton
                                  aria-label={crewOpenConversationWord(name)}
                                  onClick={() => onOpen(threadId)}
                                  tone="plain"
                                >
                                  {name}
                                </InlineButton>
                              )}
                              {need.piece === null ? null : (
                                <Text truncate variant="remark">
                                  {need.piece}
                                </Text>
                              )}
                            </span>
                          }
                        />
                      );
                    })}
                  </div>
                  <span className="px-2">{openTab}</span>
                </div>
              </PopoverPopup>
            </Popover>
          )}
          {plan === null ? null : (
            <Popover>
              <PopoverTrigger
                aria-label={
                  compact && needs.length > 0
                    ? `${crewStripPlanLabel(plan.done, plan.total)}, ${crewStripNeedsWord(needs.length)}`
                    : crewStripPlanLabel(plan.done, plan.total)
                }
                data-conversation-plan=""
                render={<Button size="xs" variant="ghost-muted" />}
              >
                <PlanWords compact={compact} needs={needs.length} plan={plan} />
              </PopoverTrigger>
              <PopoverPopup align="start">
                <PlanPopup mateName={mateName} crew={crew} openTab={openTab} plan={plan} />
              </PopoverPopup>
            </Popover>
          )}
        </span>
      </span>
      {run === null || tabOpen ? null : <RunWords run={run} />}
    </>
  );
}

/** The crew's plan at a glance, and the way into the Crew tab. */
function PlanPopup({
  plan,
  crew,
  mateName,
  openTab,
}: {
  readonly plan: CrewStripPlan;
  readonly crew: ReadonlyArray<LineCrewmate>;
  readonly mateName: string;
  readonly openTab: ReactNode;
}) {
  return (
    <div className="flex w-96 max-w-full flex-col gap-3 py-1">
      <div className="flex flex-col gap-2 px-2">
        <div className="flex items-baseline justify-between gap-3">
          <Text variant="heading">{CREW_STRIP_PLAN.title}</Text>
          <Text variant="meta">{crewStripPlanWord(plan.done, plan.total)}</Text>
        </div>
        <Meter
          label={crewStripPlanLabel(plan.done, plan.total)}
          size="md"
          tone="success"
          value={plan.done / plan.total}
        />
      </div>
      {plan.waiting.length === 0 ? null : (
        <Group label={CREW_STRIP_PLAN.waiting}>
          {plan.waiting.map((piece) => (
            <PieceRow crew={crew} key={piece.id} piece={piece} />
          ))}
        </Group>
      )}
      {plan.building.length === 0 ? null : (
        <Group label={CREW_STRIP_PLAN.building}>
          {plan.building.map((piece) => (
            <PieceRow crew={crew} key={piece.id} piece={piece} />
          ))}
        </Group>
      )}
      {plan.next.length === 0 ? null : (
        <Group label={CREW_STRIP_PLAN.next}>
          {plan.next.map((piece) => (
            <PieceRow atRest crew={crew} key={piece.id} piece={piece} />
          ))}
          {plan.moreNext === 0 ? null : (
            <Text className="px-2" variant="note">
              {crewStripMoreWord(plan.moreNext)}
            </Text>
          )}
        </Group>
      )}
      <div className="flex items-center justify-between gap-3 px-2">
        <Text variant="note">{crewStripInCodeWord(mateName, plan.done)}</Text>
        {openTab}
      </div>
    </div>
  );
}

/** What the run spent against its limits, in whatever room the faces leave: it truncates first. */
function RunWords({ run }: { readonly run: NonNullable<CrewStripStanding["run"]> }) {
  return (
    <span className="flex min-w-0 flex-1 basis-0 items-center" data-conversation-run>
      <Tooltip>
        <TooltipTrigger render={<span className="flex min-w-0" />}>
          <Text truncate variant="meta">
            {run.limits}
          </Text>
        </TooltipTrigger>
        <TooltipPopup side="bottom">{run.words}</TooltipPopup>
      </Tooltip>
    </span>
  );
}
