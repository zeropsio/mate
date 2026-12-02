/**
 * The crew's one item on the conversation's line, after its faces (the owner, 2026-12-02: "this
 * is a huge mess, it needs to be simplified"): how far the crew's plan is, in words, with the
 * amber dot while anything of the crew waits on you. A face says who; the item says how far.
 *
 * Its popover is the crew's plan: where the run stands against its limits under its title — money
 * only where the crew's logins cost money (`crewMetered`) — then what waits on you, a row per
 * crewmate with *Review* for finished work or its conversation otherwise; what is being built;
 * what is next; what is in the Mate's code, and the Crew tab.
 *
 * Read off the crew's feed (`crewStripStanding`, `crewStripItem`); a count changing redraws in
 * place and never moves the faces.
 */
import {
  CREW_MINI_NEEDS_WORD,
  CREW_ROW_VERBS,
  CREW_STRIP_OPEN_CONVERSATION,
  CREW_STRIP_OPEN_TAB,
  CREW_STRIP_PLAN,
  crewOpenConversationWord,
  crewRowVerbLine,
  crewStripInCodeWord,
  crewStripMoreWord,
  crewStripPlanLabel,
  crewStripPlanWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ThreadId } from "@t3tools/contracts";
import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { DiffStat } from "~/components/ui/diff-stat";
import { Dot } from "~/components/ui/dot";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import {
  crewStripItem,
  type CrewStripNeed,
  type CrewStripPiece,
  type CrewStripStanding,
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

/** One crewmate that waits on you: who, on what, what for, and the press that settles it. */
function NeedRow({
  need,
  crewmate,
  mateName,
  onOpen,
  onReview,
}: {
  readonly need: CrewStripNeed;
  readonly crewmate: LineCrewmate | undefined;
  readonly mateName: string;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
}) {
  const name = crewmate?.name ?? need.handle;
  const threadId = crewmate?.threadId ?? null;
  const review = need.review;
  const press =
    review !== null ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              onClick={(event) => onReview(review, event.currentTarget)}
              size="xs"
              variant="secondary"
            />
          }
        >
          {CREW_ROW_VERBS.review}
        </TooltipTrigger>
        <TooltipPopup>{crewRowVerbLine("review", mateName)}</TooltipPopup>
      </Tooltip>
    ) : threadId === null ? undefined : (
      <Button
        aria-label={crewOpenConversationWord(name)}
        onClick={() => onOpen(threadId)}
        size="xs"
        variant="secondary"
      >
        {CREW_STRIP_OPEN_CONVERSATION}
      </Button>
    );
  return (
    <Row
      control={press}
      lead={<Face crewmate={crewmate} size={16} />}
      line={<Line line={need.line} />}
      size="xs"
      title={
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0">{name}</span>
          {need.piece === null ? null : (
            <Text truncate variant="note">
              {need.piece}
            </Text>
          )}
        </span>
      }
    />
  );
}

export function ConversationCrewStanding({
  standing,
  crew,
  mateName,
  onOpen,
  onOpenTab,
  onReview,
}: {
  readonly standing: CrewStripStanding;
  readonly crew: ReadonlyArray<LineCrewmate>;
  readonly mateName: string;
  readonly onOpen: (threadId: ThreadId) => void;
  readonly onOpenTab: () => void;
  readonly onReview: (taskId: string, from: HTMLElement) => void;
}) {
  const item = crewStripItem(standing);
  if (item === null) return null;
  const { needs, plan, run } = standing;
  const crewmateOf = (handle: string) => crew.find((crewmate) => crewmate.handle === handle);
  const words =
    item.plan === null ? CREW_MINI_NEEDS_WORD : crewStripPlanWord(item.plan.done, item.plan.total);
  const label =
    item.plan === null
      ? CREW_MINI_NEEDS_WORD
      : item.waits
        ? `${crewStripPlanLabel(item.plan.done, item.plan.total)}, ${CREW_MINI_NEEDS_WORD.toLowerCase()}`
        : crewStripPlanLabel(item.plan.done, item.plan.total);
  return (
    <span className="flex shrink-0 items-center gap-3.5" data-conversation-standing>
      <Separator aria-hidden="true" className="h-4 shrink-0" orientation="vertical" />
      <Popover>
        <PopoverTrigger
          aria-label={label}
          data-conversation-plan=""
          render={<Button size="xs" variant="ghost-muted" />}
        >
          {item.waits ? <Dot size="sm" tone="warning" /> : null}
          <span className="tabular-nums">{words}</span>
        </PopoverTrigger>
        <PopoverPopup align="start">
          <div className="flex w-104 max-w-full flex-col gap-3 py-1">
            <div className="flex flex-col gap-0.5 px-2">
              <div className="flex items-baseline justify-between gap-3">
                <Text variant="heading">{CREW_STRIP_PLAN.title}</Text>
                {plan === null ? null : (
                  <Text variant="meta">{crewStripPlanWord(plan.done, plan.total)}</Text>
                )}
              </div>
              {run === null ? null : <Text variant="note">{run}</Text>}
            </div>
            {needs.length === 0 ? null : (
              <Group label={CREW_STRIP_PLAN.waiting}>
                {needs.map((need) => (
                  <NeedRow
                    crewmate={crewmateOf(need.handle)}
                    key={need.handle}
                    mateName={mateName}
                    need={need}
                    onOpen={onOpen}
                    onReview={onReview}
                  />
                ))}
              </Group>
            )}
            {plan === null || plan.building.length === 0 ? null : (
              <Group label={CREW_STRIP_PLAN.building}>
                {plan.building.map((piece) => (
                  <PieceRow crew={crew} key={piece.id} piece={piece} />
                ))}
              </Group>
            )}
            {plan === null || plan.next.length === 0 ? null : (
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
              {plan === null ? (
                <span />
              ) : (
                <Text variant="note">{crewStripInCodeWord(mateName, plan.done)}</Text>
              )}
              <InlineButton onClick={onOpenTab}>
                {CREW_STRIP_OPEN_TAB}
                <ArrowRightIcon />
              </InlineButton>
            </div>
          </div>
        </PopoverPopup>
      </Popover>
    </span>
  );
}
