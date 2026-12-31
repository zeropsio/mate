/**
 * What a release's failed step reads for its way out (`wayOutInputOf`, `failedDeployWayOut`), from
 * the same sources production's Work page reads: the release on its way and the person's own
 * Release press, a deploy running there, the environment's deploy key as it is now and whether the
 * person may keep one, HQ's findings and the failed job the step draws (`releaseFailedJob`), the
 * failed deploys `stopRunAgain` names and HQ's `redeploy` offer, and whether the release created
 * what it needed (`releaseNotCreated`). The same request (`FlowVerbs.redeploy`) runs Run again.
 * Nothing is decided here; the sheets draw the way out.
 */
import { hqNavigation } from "@t3tools/client-runtime/data";
import { flowVerbKey } from "@t3tools/client-runtime/zerops";
import {
  deployCauseOf,
  failedDeployOf,
  notInZerops,
  releaseFailedJob,
  releaseNotCreated,
  stopFailedDeploys,
  stopRunAgain,
  stopView,
  type WayOutFacts,
} from "@t3tools/client-runtime/zerops/flow";
import { Atom } from "effect/reactivity";
import { useState } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useStopServices } from "./accountForge";
import { useFlowVerbs, type FlowVerbOutcome } from "./flowVerbs";
import { findInventoryProjectRef, useInventoryRead } from "./inventoryContext";
import { useStopDeploymentsShown, type ZeropsProjectFlow } from "./projectFlows";
import {
  useEnvironmentDeployHeld,
  useEnvironmentDeployOffer,
  useKeepDeployKeyOffer,
} from "./useChangeOffers";

/** The failed step's *Run again*: on its way, or refused by HQ. Whether it is offered is decided. */
export interface ReleaseRunAgain {
  /** The services it deploys again: every part of the release that failed. */
  readonly services: ReadonlyArray<string>;
  /** Asked, until HQ's navigation brings the new job. */
  readonly running: boolean;
  /** HQ's words for why it refused the last press here; `null` while none did. */
  readonly refused: string | null;
  readonly onRunAgain: () => void;
}

/** The way out's facts, but what the sheet drawing it knows itself (its Mate, log, renewal, go-on). */
export type ReleaseWayOutFacts = Omit<WayOutFacts, "fixer" | "log" | "mayRenewKey" | "goOn">;

/** What a release's failed step reads for its way out. */
export interface ReleaseWayOut {
  readonly facts: ReleaseWayOutFacts;
  /** HQ's cause of the failed job its step draws, which heads the step (`useReleaseFinding`). */
  readonly finding: string | undefined;
  /** *Run again* of its failed deploys, where there is one to ask again. */
  readonly runAgain: ReleaseRunAgain | undefined;
}

const NO_ROUTE_NAVIGATION = Atom.make(undefined);
const NO_FACTS: ReleaseWayOutFacts = {
  production: true,
  inFlight: undefined,
  releasing: false,
  deploying: false,
  notCreated: false,
  key: { keyHeld: true, keyInvalid: false, mayKeep: undefined },
  problems: undefined,
  job: undefined,
  again: undefined,
  mayRunAgain: false,
  runAgainHeld: undefined,
};

/** The failed job the release `tag`'s steps draw in production, by its id (`releaseFailedJob`). */
function failedJobOf(flow: ZeropsProjectFlow | undefined, tag: string | undefined) {
  const production = flow?.environmentInputs.find((entry) => entry.tier === "production");
  return tag !== undefined && production?.release?.tag === tag
    ? releaseFailedJob(production.releaseJobs)?.id
    : undefined;
}

/** HQ's findings on the application, as the Work page reads them. */
function useAppProblems(groupId: string | undefined) {
  return useProjection(hqNavigation, useAccountOrgId(), NO_ROUTE_NAVIGATION)?.structure?.apps.find(
    (app) => app.id === groupId,
  )?.problems;
}

/**
 * HQ's cause of the failed job the release `tag`'s steps draw (`deployCauseOf`): what heads its
 * failed step (`ReleaseProcess.finding`), on every surface that draws it.
 */
export function useReleaseFinding(
  flow: ZeropsProjectFlow | undefined,
  tag: string | undefined,
): string | undefined {
  return deployCauseOf(useAppProblems(flow?.groupId), failedJobOf(flow, tag));
}

/** The way out's facts for the release `tag`'s failed step in production. */
export function useReleaseWayOut(
  flow: ZeropsProjectFlow | undefined,
  tag: string | undefined,
): ReleaseWayOut {
  const verbs = useFlowVerbs();
  const production = flow?.environmentInputs.find((entry) => entry.tier === "production");
  const projectId = production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const mayRunAgain = useEnvironmentDeployOffer()(projectId ?? "");
  const runAgainHeld = useEnvironmentDeployHeld()(projectId ?? "");
  const mayKeepKey = useKeepDeployKeyOffer();
  const deployments = useStopDeploymentsShown();
  const inventory = useInventoryRead();
  const platform = useStopServices(
    projectId !== undefined && inventory !== null
      ? findInventoryProjectRef(inventory, projectId)
      : null,
  );
  const problems = useAppProblems(flow?.groupId);
  const finding = useReleaseFinding(flow, tag);
  const [outcome, setOutcome] = useState<FlowVerbOutcome>();
  if (flow === undefined || production === undefined || projectId === undefined)
    return { facts: NO_FACTS, finding, runAgain: undefined };
  const notCreated = releaseNotCreated({
    tier: "production",
    releases: flow.releases,
    services: production.services,
    creationFailures: production.creationFailures,
    missing: notInZerops({ recipeServices: production.recipeServices, platform }),
  });
  const failed = stopFailedDeploys({
    tier: "production",
    rows: production.services.map((service) => ({
      hostname: service.hostname,
      failed: failedDeployOf(service.deploy?.latest),
      runs: undefined,
      sha: undefined,
    })),
    releases: flow.releases,
  });
  const again = stopRunAgain(failed, notCreated !== undefined);
  const deployment = deployments.get(projectId);
  const facts: ReleaseWayOutFacts = {
    production: true,
    inFlight: flow.release.inFlight,
    releasing: verbs.pending.has(flowVerbKey({ kind: "release", groupId: flow.groupId })),
    deploying:
      deployment !== undefined &&
      stopView({ deployment, row: undefined, nowMs: 0 }).tone === "pending",
    notCreated: notCreated !== undefined,
    key: {
      keyHeld: production.keyHeld,
      keyInvalid: production.keyInvalid,
      mayKeep: production.elsewhereSince === undefined && mayKeepKey(projectId),
    },
    problems,
    job: failedJobOf(flow, tag),
    again,
    tag,
    mayRunAgain,
    runAgainHeld,
  };
  if (again === undefined) return { facts, finding, runAgain: undefined };
  const { redeploys } = again;
  return {
    facts,
    finding,
    runAgain: {
      services: redeploys.map(({ service }) => service),
      running: redeploys.some(({ service }) =>
        verbs.pending.has(
          flowVerbKey({ kind: "redeploy", groupId: flow.groupId, projectId, service }),
        ),
      ),
      refused: outcome === undefined || outcome.ok ? null : outcome.reason,
      onRunAgain: () => {
        setOutcome(undefined);
        for (const redeploy of redeploys)
          void verbs.redeploy(flow, projectId, redeploy).then((answer) => {
            // One part refused is said, whatever the others answered.
            setOutcome((held) => (held !== undefined && !held.ok ? held : answer));
          });
      },
    },
  };
}
