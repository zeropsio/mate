import { useAppWork } from "~/zerops/useAppWork";
import { useReleaseOffer } from "~/components/zerops/ZeropsReleaseVerb";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
/**
 * The release offer reads HQ's plan and how releases made since the ask ended. Its action opens
 * the release review. HQ keeps the person's decision by proposal id (`proposalRecord.ts`).
 */
import { projectOperator } from "@t3tools/client-runtime/data";
import { productionRelease } from "@t3tools/client-runtime/zerops";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import type { EnvironmentId } from "@t3tools/contracts";
import { releasePlanCreates } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useProjection } from "~/zerops/accountData";
import { useProjectFlows } from "~/zerops/projectFlows";
import { useProposalDecision } from "~/zerops/proposalRecord";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useReleaseServicePlan } from "~/zerops/useReleaseServicePlan";
import { useAppOfProject, useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { MateFace } from "../primitives";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { releaseOfferView } from "./productionAsk.logic";
import { ReleaseOfferAskCard, type ReleaseOfferChange } from "./ProductionAskCards";
import { approveAuthority } from "./proposal.logic";
import type { ProposalDecision } from "~/zerops/proposalRecord";

const UNDECIDED = Atom.make<boolean | undefined>(undefined);
const NO_APPS: ReadonlyArray<string> = [];

/** How many changes the release card lists before it counts the rest. */
const CHANGES_LISTED = 5;

/** The application's flow as the review reads it, while the card still has something to say of it. */
function useAskFlow(groupId: string | undefined, reading: boolean) {
  const apps = useMemo(
    () => (groupId === undefined || !reading ? NO_APPS : [groupId]),
    [groupId, reading],
  );
  return useProjectFlows(apps, { plan: true }).flows.get(groupId ?? "");
}

/** The offer's decision record with the viewer's authority and the names it shows. */
function useAskDecision(proposal: ZeropsProposal, environmentId: EnvironmentId) {
  const home = useZeropsEnvironmentProject(environmentId);
  const handle = useProposalDecision(proposal.id, home?.projectId, proposal.kind);
  const nameOf = usePersonNames(home?.orgId);
  const viewer = useZeropsSessionOptional()?.user?.id;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const proposer = useKnownMate(environmentId);
  const operatesHome = useProjection(projectOperator, home ?? null, UNDECIDED);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const { decision, record } = handle;
  /** Records the person's decision at HQ: false, saying why, where HQ did not keep it. */
  const decide = async (next: ProposalDecision): Promise<boolean> => {
    setRefusal(undefined);
    const refused = await record(viewer === undefined ? next : { ...next, by: viewer });
    if (refused !== null) setRefusal(refused);
    return refused === null;
  };
  return {
    home,
    decision,
    known: handle.known && !handle.unreachable,
    decide,
    refusal,
    mateName: proposer?.name ?? "Your Mate",
    /** Why the viewer may not decide it at all; absent where they may. */
    notTheirs: approveAuthority(proposal, operatesHome, undefined),
    by: decision?.by === undefined ? null : (nameOf(decision.by) ?? null),
    at: decision === undefined ? null : formatDayAwareTimestamp(decision.at, timestampFormat),
  };
}

export function ReleaseOfferAsk({
  proposal,
  environmentId,
  askedAt,
  newerAsk,
}: {
  readonly proposal: Extract<ZeropsProposal, { kind: "release.offer" }>;
  readonly environmentId: EnvironmentId;
  /** When the Mate asked: the card's own moment in the conversation. */
  readonly askedAt: string;
  /** A newer release ask stands in the conversation. */
  readonly newerAsk: boolean;
}) {
  const ask = useAskDecision(proposal, environmentId);
  const { home, decision } = ask;
  const groupId = useAppOfProject(home?.projectId);
  // Not now, or another ask in its place: the card reads nothing more of production.
  const reading = decision?.state !== "declined" && !newerAsk;
  const flow = useAskFlow(groupId, reading);
  const ended = useAppReleaseEnded(reading ? groupId : undefined);
  const work = useAppWork(reading ? (groupId ?? null) : null);
  const offered = useReleaseOffer(reading ? (groupId ?? "") : "").offered;
  const release = work.answer?.release;
  const carried = releaseOfferRows(work) ?? [];
  const mates = useZeropsReviewMates(groupId);
  const openReview = useOpenReview();
  const live = productionRelease(flow);
  const host = usePlaceAddresses(live?.projectId).addresses.find(
    ({ state }) => state === "live",
  )?.host;
  const offer = flow?.release;
  const view = releaseOfferView({
    params: proposal.params,
    askedAt,
    live:
      offer === undefined
        ? undefined
        : {
            head: offer.groupHead,
            suggestion: release?.tag ?? "",
            gate: { allowed: release?.gate === "open" },
            permission:
              ask.notTheirs !== undefined
                ? { allowed: false, reason: ask.notTheirs }
                : { allowed: offered },
            inFlight: release?.inFlight ?? undefined,
            waiting: release?.carries?.length,
          },
    ended,
    releases: flow?.releases ?? [],
    newerAsk,
    decision,
    decisionKnown: ask.known,
    host,
    by: ask.by,
    at: ask.at,
  });
  // What the release creates first is HQ's plan's to say, read while the card offers the review.
  const plan = useReleaseServicePlan(
    flow,
    view.suggestion.trim() === "" ? undefined : view.suggestion,
    view.state.kind === "waiting" && offered,
    release?.candidate,
  );
  const creates =
    plan.view.kind === "ready" && releasePlanCreates(plan.view.plan)
      ? plan.view.plan.operations.flatMap((operation) =>
          operation.kind === "create" ? [operation.service] : [],
        )
      : [];
  const titled: ReadonlyArray<ReleaseOfferChange> = carried.map((row) => {
    const mate = row.mateProjectId === undefined ? undefined : mates.get(row.mateProjectId);
    return {
      key: row.key,
      title: row.title,
      number: row.change?.number,
      ...(mate === undefined
        ? {}
        : { face: <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} /> }),
    };
  });
  const listed = titled.slice(0, CHANGES_LISTED);

  return (
    <ReleaseOfferAskCard
      changes={view.state.kind === "waiting" || view.state.kind === "othersToAnswer" ? listed : []}
      creates={creates}
      mateName={ask.mateName}
      more={Math.max(titled.length, offer?.summary?.changeCount ?? 0) - listed.length}
      now={live === undefined || view.state.kind === "done" ? undefined : { tag: live.tag }}
      onNotNow={() => void ask.decide({ state: "declined", at: new Date().toISOString() })}
      onReview={() => {
        if (groupId === undefined) return;
        const pressed = document.activeElement;
        openReview(
          { kind: "release", groupId },
          { from: pressed instanceof HTMLElement ? pressed : null },
        );
      }}
      proposal={proposal}
      refusal={ask.refusal}
      view={view}
    />
  );
}
