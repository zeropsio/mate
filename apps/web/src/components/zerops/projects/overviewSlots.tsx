import { stageCoversRelease } from "@t3tools/client-runtime/data";
/**
 * What the overview's cards are handed from the page's reads: each project's places' lines
 * (`placeLine`, the answer the menu's chips draw too), production's rarer verbs for the card's ···,
 * and a project's changes.
 */
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import { formatRunClock, rollBackTarget } from "@t3tools/client-runtime/zerops";
import type { PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";
import { EnvironmentId, ThreadId, type ProviderApprovalDecision } from "@t3tools/contracts";
import { useState } from "react";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Text } from "~/components/ui/text";
import type { ActView } from "~/zerops/act";
import { cn } from "~/lib/utils";

import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { buildPlanImplementationPrompt } from "~/proposedPlan";
import { findLatestProposedPlan } from "~/session-logic";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { mateDecision } from "~/zerops/mateDecision.logic";
import { SidebarMateAge } from "../SidebarMateAge";
import type { MateRowSlot } from "../SidebarMateRow.logic";
import type { PlaceItem } from "~/components/zerops/system/placeItem";
import type { CardProductionVerbs } from "./CardGroupMenu";
import { ApprovalDetail } from "../../chat/ApprovalDetail";
import { historyOffered, placeLines, releaseProductionRuns } from "./projectCard.logic";
import type { ProjectsFlowGroup } from "./ZeropsProjectsFlow";

export function useOverviewSlots<T extends PlaceItem>(input: {
  readonly flows: ReadonlyMap<string, ZeropsProjectFlow>;
  /** Each application's places' lines, by application id (`placeLine`). */
  readonly placeLines: ReadonlyMap<string, PlaceLineRead>;
}) {
  const { flows, placeLines: lines } = input;

  /** Whether the main-following Stage runs every change a release would carry, or `undefined` if unknown. */
  const stageOf = (entry: ProjectsFlowGroup<T>) =>
    stageCoversRelease(flows.get(entry.group.groupId));

  const cardPlaces = (entry: ProjectsFlowGroup<T>) => ({
    lines: lines.get(entry.group.groupId),
    read: flows.get(entry.group.groupId),
    releaseOnStage: stageOf(entry),
  });

  /** Production is down, or its last release failed, as its card's line says it. */
  const productionBroken = (entry: ProjectsFlowGroup<T>): boolean => {
    const line = placeLines({ flow: entry.flow, ...cardPlaces(entry) }).find(
      (place) => place.kind === "production",
    );
    return line?.dot === "failed" || line?.dot === "down";
  };

  /**
   * What production's rarer verbs need on its card's ···: its place, the release it would roll
   * back to while it runs well, and whether it has a history to open — `undefined` with no
   * production to speak of.
   */
  const productionVerbs = (entry: ProjectsFlowGroup<T>): CardProductionVerbs | undefined => {
    const { production } = entry.flow;
    if (!("stop" in production) || production.stop.git !== undefined) return undefined;
    const read = flows.get(entry.group.groupId);
    const releases = read?.releasesRead === "answered" ? read.releases : [];
    return {
      projectId: production.stop.id,
      rollBack: productionBroken(entry) ? undefined : rollBackTarget(releases),
      history: historyOffered({
        releases: releases.length,
        runs:
          releaseProductionRuns(
            releases,
            production.kind === "releasing" ? production.tag : undefined,
          ) !== undefined,
      }),
      runs: production.stop.version !== undefined || production.stop.state === "deployed",
    };
  };

  return {
    cardPlaces,
    productionBroken,
    productionVerbs,
  };
}

/** A working Mate's clock, a step a second (R6). */
function CardClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  return <>{formatRunClock(nowMs - Date.parse(since))}</>;
}

/**
 * The right of a Mate's name on a card, as its menu row says it: when it last did something, the
 * run's clock while it works, or when it picks up again after a usage limit.
 */
export function CardMateSlot({
  slot,
  at,
}: {
  readonly slot: MateRowSlot;
  readonly at: string | undefined;
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  switch (slot.kind) {
    case "none":
      return null;
    case "clock":
      return <CardClock since={slot.since} />;
    case "paused":
      return <>{formatUpcomingTimestamp(slot.until, timestampFormat)}</>;
    case "age":
      return <SidebarMateAge at={at} />;
  }
}

/** What a waiting Mate asks that its card answers in place. */
type CardMateAsk = "plan" | "question";

/**
 * A waiting Mate's plan or question answered in place, under its row in its card's Needs you
 * (`useMateWrite`): Accept sends its plan to be built, Ask <Mate> to change it asks for another; a
 * question's options and Answer… answer it; an approval's choices decide it. What cannot be
 * answered here — several questions at once, a Mate with no conversation open — opens it.
 */
export function CardMateWrite({
  name,
  asks,
  environmentId,
  threadId,
  onOpen,
  onAsk,
}: {
  readonly name: string;
  readonly asks: CardMateAsk;
  readonly environmentId: string | undefined;
  readonly threadId: string | undefined;
  /** Opens its conversation. */
  readonly onOpen: () => void;
  /** Asks it in words through its conversation, where nothing answers in place. */
  readonly onAsk: (text: string) => void;
}) {
  const write = useMateWrite(
    environmentId === undefined ? null : EnvironmentId.make(environmentId),
    threadId === undefined ? null : ThreadId.make(threadId),
    name,
  );
  // Pressed before its conversation was read: nothing went, and that is said.
  const [unread, setUnread] = useState(false);
  const { detail, requests, act } = write;
  const settle = (pressed: boolean) => setUnread(!pressed && !act.view.busy);
  const shared = {
    name,
    asks,
    act: act.view,
    pressed: act.which,
    error: unread
      ? "Not sent: its conversation is still being read."
      : (act.view.failure ?? undefined),
  };
  const inPlace = environmentId !== undefined && threadId !== undefined;
  if (asks === "plan") {
    const plan =
      detail === undefined
        ? null
        : findLatestProposedPlan(detail.proposedPlans, detail.latestTurn?.turnId ?? null);
    return (
      <CardMateAnswer
        {...shared}
        onApprove={
          !inPlace
            ? onOpen
            : plan === null
              ? undefined
              : () =>
                  settle(
                    write.send(
                      buildPlanImplementationPrompt(plan.planMarkdown),
                      undefined,
                      "approve",
                    ),
                  )
        }
        onReply={(text) => {
          const request = `Revise the proposed plan using the changes below. Present the revised plan for approval before implementing it.\n\n${text}`;
          if (inPlace) settle(write.send(request, undefined, "reply"));
          else onAsk(request);
        }}
      />
    );
  }
  const decision = mateDecision({
    name,
    kind: requests.approvals.length > 0 ? "approval" : "input",
    read: detail !== undefined,
    approvals: requests.approvals,
    userInputs: requests.userInputs,
    failure: undefined,
  });
  if (decision?.kind === "approval")
    return (
      <>
        {/* What Approve lets it do, read before it is pressed, as the composer's approval shows it. */}
        {decision.detail ? (
          <span className="flex min-w-0 basis-full flex-col gap-1">
            <ApprovalDetail
              compact
              label={decision.title}
              prose={requests.approvals[0]?.requestKind === "mcp-elicitation"}
              text={decision.detail}
            />
          </span>
        ) : null}
        <CardMateAnswer
          {...shared}
          allowText={false}
          choices={decision.choices.map((choice) => ({
            label: choice.label,
            primary: choice.primary,
            onPick: () =>
              settle(
                write.decide(
                  decision.requestId,
                  choice.value as ProviderApprovalDecision,
                  choice.label,
                ),
              ),
          }))}
          onApprove={undefined}
          onReply={onAsk}
        />
      </>
    );
  if (decision?.kind === "question")
    return (
      <CardMateAnswer
        {...shared}
        allowText={decision.allowText}
        choices={decision.choices.map((choice) => ({
          label: choice.label,
          primary: false,
          onPick: () =>
            settle(
              write.answer(
                decision.requestId,
                decision.questionId,
                choice.value,
                undefined,
                choice.label,
              ),
            ),
        }))}
        onApprove={undefined}
        onReply={(text) =>
          settle(write.answer(decision.requestId, decision.questionId, text, undefined, "reply"))
        }
      />
    );
  // Still being read, several questions at once, or nothing open to answer in: its conversation.
  return (
    <CardMateAnswer
      {...shared}
      onApprove={undefined}
      onReply={(text) => (decision?.kind === "questions" ? onOpen() : onAsk(text))}
    />
  );
}

const NO_CHOICES: ReadonlyArray<CardMateChoice> = [];

/** A choice offered in place: a question's option, an approval's decision. */
interface CardMateChoice {
  readonly label: string;
  readonly primary: boolean;
  readonly onPick: () => void;
}

/**
 * A waiting Mate's buttons: a plan's Accept and Ask <Mate> to change it, a question's options and
 * Answer…. Ask <Mate> to change it and Answer… open a reply in the card; Escape gives the buttons back. What its conversation answers in
 * place (`useMateWrite`) is one act (`act`): the pressed button says its working word, every press holds while it
 * is under way, and its wait and failure are said under them.
 */
export function CardMateAnswer({
  name,
  asks,
  onApprove,
  onReply,
  choices = NO_CHOICES,
  allowText = true,
  act,
  pressed = null,
  error,
}: {
  readonly name: string;
  readonly asks: CardMateAsk;
  /** Approves the plan in place; `undefined` while its plan is still being read. */
  readonly onApprove: (() => void) | undefined;
  readonly onReply: (text: string) => void;
  /** A question's options, an approval's choices. */
  readonly choices?: ReadonlyArray<CardMateChoice>;
  /** Whether it takes an answer in words. */
  readonly allowText?: boolean;
  /** The act its presses send, where it answers in place. */
  readonly act?: ActView;
  /** Which press sent the act under way (`approve`, `reply`, a choice's label). */
  readonly pressed?: string | null;
  readonly error?: string | undefined;
}) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const label = asks === "plan" ? `Tell ${name} what to change` : `Answer ${name}`;
  const busy = act?.busy === true;
  /** A press's words: the act's working word on the press that sent it. */
  const wordOf = (which: string, words: string) =>
    busy && pressed === which ? (
      <span className={cn(act?.cue === true && "animate-clock-breathe")}>{act?.word}</span>
    ) : (
      words
    );
  const said =
    error !== undefined ? (
      <Failure className="basis-full" cause={error} role="status" size="line" />
    ) : act?.line == null ? null : (
      <Text className="basis-full" role="status" variant="remark">
        {act.line}
      </Text>
    );
  if (replying)
    return (
      <>
        <form
          className="relative z-1 flex basis-full flex-nowrap gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim().length === 0) return;
            onReply(text.trim());
            setReplying(false);
            setText("");
          }}
        >
          <Input
            aria-label={label}
            autoFocus
            className="min-w-0 flex-1"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setReplying(false);
            }}
            placeholder={label}
            value={text}
          />
          <Button disabled={busy} type="submit">
            {wordOf("reply", "Send")}
          </Button>
        </form>
        {said}
      </>
    );
  switch (asks) {
    case "plan":
      return (
        <>
          <Button disabled={onApprove === undefined || busy} onClick={onApprove}>
            {wordOf("approve", WORK_PRESS_WORDS.accept)}
          </Button>
          <Button disabled={busy} onClick={() => setReplying(true)} variant="secondary">
            {wordOf("reply", WORK_PRESS_WORDS.change(name))}
          </Button>
          {said}
        </>
      );
    case "question":
      return (
        <>
          {choices.map((choice) => (
            <Button
              disabled={busy}
              key={choice.label}
              onClick={choice.onPick}
              variant={choice.primary ? "primary" : "secondary"}
            >
              {wordOf(choice.label, choice.label)}
            </Button>
          ))}
          {allowText ? (
            <Button disabled={busy} onClick={() => setReplying(true)} variant="secondary">
              {wordOf("reply", "Answer…")}
            </Button>
          ) : null}
          {said}
        </>
      );
  }
}
