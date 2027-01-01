import { useAppWork } from "~/zerops/useAppWork";
import { useProjectRelease } from "~/zerops/projectDoor";
import { useReleaseFinding } from "~/zerops/useReleaseWayOut";
import { releaseOfferRows } from "../review/ZeropsReview.logic";
/**
 * The release offer reads HQ's offer, the releases made since the ask with how they ended, and
 * HQ's steps of the one on its way. Its action opens the release review. HQ keeps the person's
 * decision by proposal id (`proposalRecord.ts`).
 */
import { projectOperator } from "@t3tools/client-runtime/data";
import {
  productionPlace,
  type ProductionPlace,
} from "@t3tools/client-runtime/data/projections/place";
import { openFrontDoor, productionRelease } from "@t3tools/client-runtime/zerops";
import type { ZeropsProposal } from "@t3tools/client-runtime/zerops/model";
import { releaseMeter, rolloutStepsOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { use, useMemo, useState } from "react";

import { ConversationWatchContext } from "../../chat/conversationWatch";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useProjectFlows } from "~/zerops/projectFlows";
import { useProposalDecision } from "~/zerops/proposalRecord";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useReleaseSheetReader } from "~/zerops/useReleaseSheet";
import { useAppOfProject, useAppReleaseEnded } from "~/zerops/useZeropsChangeLandedEvents";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { releaseAskSays, releaseOfferProcess, releaseOfferView } from "./productionAsk.logic";
import { ReleaseOfferAskCard } from "./ProductionAskCards";
import { approveAuthority } from "./proposal.logic";
import type { ProposalDecision } from "~/zerops/proposalRecord";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import type { ProcessMate } from "@t3tools/client-runtime/zerops/work/processSteps";

const UNDECIDED = Atom.make<boolean | undefined>(undefined);
const NO_PRODUCTION = Atom.make<ProductionPlace | undefined>(undefined);
const NO_APPS: ReadonlyArray<string> = [];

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
  const nameOf = usePersonNames(home?.orgId, "you");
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
    mate: {
      id: proposer?.projectId ?? "",
      name: proposer?.name ?? "Your Mate",
      tint: proposer?.tint ?? "slate",
      shape: proposer?.shape,
    } satisfies ProcessMate,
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
  // Not now is the card's last word: it reads nothing more of production.
  const reading = decision?.state !== "declined";
  const flow = useAskFlow(groupId, reading);
  const ended = useAppReleaseEnded(reading ? groupId : undefined);
  const work = useAppWork(reading ? (groupId ?? null) : null);
  const next = useProjectRelease(reading ? (groupId ?? "") : "");
  const { offered } = next;
  const release = work.answer?.release;
  const says = releaseAskSays(next, release?.gate === "open");
  const carried = releaseOfferRows(work, flow) ?? [];
  const openReview = useOpenReview();
  const live = productionRelease(flow);
  const site = openFrontDoor(usePlaceAddresses(live?.projectId).addresses);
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
            // Work unread: the gate is not known, so the card offers nothing yet.
            gate: work.answer === undefined ? undefined : says.gate,
            permission:
              ask.notTheirs !== undefined
                ? { allowed: false, reason: ask.notTheirs }
                : says.permission,
            // Production's rollout, as the card's steps and the app bar read it; never a second source.
            inFlight: offer.inFlight,
            git: offer.git !== undefined,
            waiting: release?.carries?.length,
          },
    ended,
    releases: flow?.releases ?? [],
    // Production's environments say which release runs: a release's standing needs both.
    releasesRead: flow !== undefined && flow.releasesRead !== "unread" && flow.declarationsRead,
    newerAsk,
    decision,
    decisionKnown: ask.known,
    by: ask.by,
    at: ask.at,
  });
  // The release the card became, once made: who pressed it, what it carried, HQ's steps of it.
  const made = flow?.releases.find((each) => each.tag === view.suggestion);
  const orgId = useAccountOrgId();
  const production = useProjection(
    productionPlace,
    orgId === null || groupId === undefined || !reading ? null : { orgId, appId: groupId },
    NO_PRODUCTION,
  );
  const steps = rolloutStepsOf(production?.release, view.suggestion);
  const { personOf, readerAt } = useReleaseSheetReader();
  const watching = use(ConversationWatchContext);
  const finding = useReleaseFinding(flow, view.suggestion);
  const process = releaseOfferProcess({
    state: view.state,
    tag: view.suggestion,
    steps,
    released:
      made === undefined
        ? undefined
        : { by: made.by === undefined ? undefined : personOf(made.by), at: made.taggedAt },
    frontDoor: site && { host: site.host, part: site.service, open: site.open },
    git: offer?.git !== undefined,
    watching,
    finding,
  });

  return (
    <>
      {offered && made === undefined && groupId !== undefined ? (
        <ReleaseAhead groupId={groupId} />
      ) : null}
      <ReleaseOfferAskCard
        changes={
          made !== undefined
            ? (made.history?.changes.length ?? 0)
            : view.state.kind === "waiting" || view.state.kind === "othersToAnswer"
              ? Math.max(carried.length, offer?.summary?.changeCount ?? 0)
              : 0
        }
        mate={ask.mate}
        meter={releaseMeter(steps)}
        process={process}
        reader={readerAt(Date.parse(askedAt))}
        site={site === undefined ? undefined : { host: site.host, url: site.url }}
        onNotNow={() => void ask.decide({ state: "declined", at: new Date().toISOString() })}
        onReview={() => {
          if (groupId === undefined) return;
          const pressed = document.activeElement;
          // A release made from this ask opens its own sheet; one not made yet, the next release's.
          openReview(
            { kind: "release", groupId, tag: made?.tag },
            { from: pressed instanceof HTMLElement ? pressed : null },
          );
        }}
        proposal={proposal}
        refusal={ask.refusal}
        view={view}
      />
    </>
  );
}
