/**
 * What a release's failed step reads for its way out (`failedDeployWayOut`), from the same inputs
 * production's Work page reads: the one failed deploy `stopRunAgain` names and HQ's `redeploy` offer
 * for who may press it (held, saying who releases, where the application limits who merges), the
 * same request (`FlowVerbs.redeploy`), whether the release created what it needed
 * (`releaseNotCreated`), and HQ's cause of the failure (its finding on the job). Nothing is decided
 * here; the release sheet draws the way out.
 */
import { hqNavigation } from "@t3tools/client-runtime/data";
import { flowVerbKey } from "@t3tools/client-runtime/zerops";
import {
  deployCauseOf,
  failedDeployOf,
  notInZerops,
  releaseNotCreated,
  stopFailedDeploys,
  stopRunAgain,
} from "@t3tools/client-runtime/zerops/flow";
import { Atom } from "effect/reactivity";
import { useState } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useStopServices } from "./accountForge";
import { useFlowVerbs, type FlowVerbOutcome } from "./flowVerbs";
import { findInventoryProjectRef, useInventoryRead } from "./inventoryContext";
import type { ZeropsProjectFlow } from "./projectFlows";
import { useEnvironmentDeployHeld, useEnvironmentDeployOffer } from "./useChangeOffers";

/** The failed step's *Run again*: on its way, held for who releases, or refused by HQ. */
export interface ReleaseRunAgain {
  /** The service it deploys again. */
  readonly service: string;
  /** Asked, until HQ's navigation brings the new job. */
  readonly running: boolean;
  /** Who may press it, where HQ holds it from this person; `undefined` where they may. */
  readonly held: string | undefined;
  /** HQ's words for why it refused the last press here; `null` while none did. */
  readonly refused: string | null;
  readonly onRunAgain: () => void;
}

/** What the failed step's way out is read from. */
export interface ReleaseWayOutFacts {
  /** *Run again* of its failed deploy; `undefined` where HQ offers this person none. */
  readonly runAgain: ReleaseRunAgain | undefined;
  /** The release created nothing it needed: its way out is the next release. */
  readonly notCreated: boolean;
  /** A release is on its way to production (`ZeropsProjectFlow.release.inFlight`). */
  readonly busy: boolean;
  /** HQ's cause of the failure (`deployCauseOf`), by its finding; `undefined` where it holds none. */
  readonly cause: string | undefined;
}

const NO_ROUTE_NAVIGATION = Atom.make(undefined);
const NO_WAY_OUT: ReleaseWayOutFacts = {
  runAgain: undefined,
  notCreated: false,
  busy: false,
  cause: undefined,
};

/** The way out's facts for the release `tag`'s failed step in production. */
export function useReleaseWayOut(
  flow: ZeropsProjectFlow,
  tag: string | undefined,
): ReleaseWayOutFacts {
  const verbs = useFlowVerbs();
  const production = flow.environmentInputs.find((entry) => entry.tier === "production");
  const projectId = production?.target.kind === "zerops" ? production.target.projectId : undefined;
  const mayRunAgain = useEnvironmentDeployOffer()(projectId ?? "");
  const held = useEnvironmentDeployHeld()(projectId ?? "");
  const inventory = useInventoryRead();
  const platform = useStopServices(
    projectId !== undefined && inventory !== null
      ? findInventoryProjectRef(inventory, projectId)
      : null,
  );
  // HQ's findings on the application, as the Work page reads them: each deploy's cause.
  const problems = useProjection(
    hqNavigation,
    useAccountOrgId(),
    NO_ROUTE_NAVIGATION,
  )?.structure?.apps.find((app) => app.id === flow.groupId)?.problems;
  const [outcome, setOutcome] = useState<FlowVerbOutcome>();
  if (production === undefined || projectId === undefined || tag === undefined) return NO_WAY_OUT;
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
  const release = production.release?.tag === tag ? production.release : undefined;
  const cause = deployCauseOf(problems, again?.redeploy.after ?? release?.failed?.[0]?.job);
  const busy = flow.release.inFlight !== undefined;
  const offered = again !== undefined && again.label === tag && (mayRunAgain || held !== undefined);
  if (again === undefined || !offered)
    return { runAgain: undefined, notCreated: notCreated !== undefined, busy, cause };
  const { redeploy } = again;
  return {
    notCreated: notCreated !== undefined,
    busy,
    cause,
    runAgain: {
      service: redeploy.service,
      running: verbs.pending.has(
        flowVerbKey({
          kind: "redeploy",
          groupId: flow.groupId,
          projectId,
          service: redeploy.service,
        }),
      ),
      held: mayRunAgain ? undefined : held,
      refused: outcome === undefined || outcome.ok ? null : outcome.reason,
      onRunAgain: () => {
        setOutcome(undefined);
        void verbs.redeploy(flow, projectId, redeploy).then(setOutcome);
      },
    },
  };
}
