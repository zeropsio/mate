import { stageCoversRelease } from "@t3tools/client-runtime/data";
/**
 * What the overview's cards are handed from the page's reads: each project's places' lines
 * (`placeLine`, the answer the menu's chips draw too), production's rarer verbs for the card's ···,
 * and a project's changes and history.
 */
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import {
  formatRunClock,
  rollBackTarget,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import type { PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";
import { EnvironmentId, ThreadId, type ProviderApprovalDecision } from "@t3tools/contracts";
import { useState, type ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { buildPlanImplementationPrompt } from "~/proposedPlan";
import { findLatestProposedPlan } from "~/session-logic";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useOpenReview } from "~/zerops/review";
import { mateDecision } from "~/zerops/mateDecision.logic";
import { SidebarMateAge } from "../SidebarMateAge";
import type { MateRowSlot } from "../SidebarMateRow.logic";
import type { FixProblem } from "~/zerops/fixRequest";
import { fixProblemOf } from "../SidebarProductionChip.logic";
import type { PlaceItem } from "~/components/zerops/system/placeItem";
import type { CardProductionVerbs } from "./CardGroupMenu";
import { ApprovalDetail } from "../../chat/ApprovalDetail";
import { CardMateLiftActions } from "./ProjectCards";
import { ProjectHistory } from "./ProjectHistory";
import {
  historyOffered,
  placeLines,
  releaseProductionRuns,
  type CardMateReading,
} from "./projectCard.logic";
import type { ProjectsFlowGroup } from "./ZeropsProjectsFlow";

export function useOverviewSlots<T extends PlaceItem>(input: {
  readonly flows: ReadonlyMap<string, ZeropsProjectFlow>;
  /** Each application's places' lines, by application id (`placeLine`). */
  readonly placeLines: ReadonlyMap<string, PlaceLineRead>;
  /** A Mate's face, small: whose a change is, beside it. */
  readonly mateFace: (item: T) => ReactNode;
}) {
  const { flows, placeLines: lines } = input;
  const openReview = useOpenReview();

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
   * What a Mate is told of a broken production when asked to fix it, as the menu's production chip
   * tells it (`fixProblemOf`); `undefined` where the chip is unread or production is well.
   */
  const productionFix = (entry: ProjectsFlowGroup<T>): FixProblem | undefined => {
    const placed = lines.get(entry.group.groupId);
    const chip = placed?.production;
    if (placed === undefined || chip === undefined) return undefined;
    const { production } = entry.flow;
    const prodStop = "stop" in production ? production.stop : undefined;
    return fixProblemOf({
      chip,
      failure: placed.releases.kind === "answered" ? placed.releases.failure : undefined,
      down: prodStop === undefined ? [] : (placed.places[prodStop.id]?.down ?? []),
    });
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

  const openChange = (
    groupId: string,
    change: Pick<FlowPullRequest, "number">,
    from: HTMLElement,
  ) => {
    openReview({ kind: "change", groupId, number: change.number }, { from });
  };

  /** A project page's History: its releases, each opening to the changes it put live. */
  const renderHistory = (entry: ProjectsFlowGroup<T>): ReactNode => (
    <ProjectHistory
      face={(projectId) => {
        const item = entry.mates.get(projectId);
        return item === undefined ? undefined : input.mateFace(item);
      }}
      flow={flows.get(entry.group.groupId)}
      groupId={entry.group.groupId}
      mateName={(projectId) => entry.flow.mates.find((mate) => mate.projectId === projectId)?.name}
      onOpen={(change, from) => {
        openChange(entry.group.groupId, change, from);
      }}
    />
  );

  return {
    cardPlaces,
    productionBroken,
    productionVerbs,
    productionFix,
    renderHistory,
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

/**
 * A lifted Mate's buttons, answered in place as the menu's Needs you list answers them
 * (`useMateWrite`): Accept sends its plan to be built, Ask <Mate> to change it asks for another; a
 * question's options and Answer… answer it; an approval's choices decide it. What cannot be
 * answered here — several questions at once, a Mate with no conversation open — opens it.
 */
export function CardMateWrite({
  name,
  lift,
  environmentId,
  threadId,
  onOpen,
  onAsk,
  onFix,
}: {
  readonly name: string;
  readonly lift: NonNullable<CardMateReading["lift"]>;
  readonly environmentId: string | undefined;
  readonly threadId: string | undefined;
  /** Opens its conversation. */
  readonly onOpen: () => void;
  /** Asks it in words through its conversation, where nothing answers in place. */
  readonly onAsk: (text: string) => void;
  readonly onFix: () => void;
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
    lift,
    onFix,
    act: act.view,
    pressed: act.which,
    error: unread
      ? "Not sent: its conversation is still being read."
      : (act.view.failure ?? undefined),
  };
  const inPlace = environmentId !== undefined && threadId !== undefined;
  if (lift.kind === "plan") {
    const plan =
      detail === undefined
        ? null
        : findLatestProposedPlan(detail.proposedPlans, detail.latestTurn?.turnId ?? null);
    return (
      <CardMateLiftActions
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
  if (lift.kind !== "question") {
    return <CardMateLiftActions {...shared} onApprove={undefined} onReply={onAsk} />;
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
        <CardMateLiftActions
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
      <CardMateLiftActions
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
    <CardMateLiftActions
      {...shared}
      onApprove={undefined}
      onReply={(text) => (decision?.kind === "questions" ? onOpen() : onAsk(text))}
    />
  );
}
