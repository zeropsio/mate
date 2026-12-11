/**
 * What a project's places page reads of its stops beside the stops themselves: the ones the
 * reader's grant withholds, each Stage's first deploy, a stop not yet read, and the project's read
 * failures. Apart from the change page (`ZeropsGroupDetail`), so Settings does not load its review.
 */
import { NOT_READ_INVENTORY } from "@t3tools/client-runtime/data";
import {
  type CanonicalEnvironmentRow as EnvironmentRow,
  stageFirstDeploy,
  type FirstDeploy,
} from "@t3tools/client-runtime/zerops";
import type { Deployment } from "@t3tools/client-runtime/zerops/flow";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useCallback, useMemo } from "react";

import { useInventoryRead, withheldProjectNotice } from "~/zerops/inventoryContext";
import { useStopDeploymentsShown, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useCandidateHoldings, useZeropsCandidates } from "~/zerops/useZeropsCandidates";

import { ZeropsReadFailure } from "./ZeropsReadFailure";

/** Nobody to name, before the flow is read. */
const EMPTY_STOPS: ReadonlyArray<EnvironmentRow> = [];

/** A stop whose project the flow has no listing for: not read, never "nothing". */
export const UNREAD_DEPLOYMENT: Shown<Deployment> = { state: "unread", waitingFor: null };

/**
 * What a stop says in place of its content while the grant withholds its
 * project (DESIGN §3.4), and the stops whose content may be read — what the
 * attention panel is drawn from.
 */
export function useWithheldStops(environments: ReadonlyArray<EnvironmentRow> | undefined): {
  readonly withheldNotice: (projectId: string) => string | null;
  readonly shown: ReadonlyArray<EnvironmentRow>;
} {
  const inventory = useInventoryRead() ?? NOT_READ_INVENTORY;
  const withheldNotice = useCallback(
    // A row of the project's page: a removal is its own route's to say (a rename proves one).
    (projectId: string) =>
      withheldProjectNotice(inventory, projectId, undefined, { removal: false }),
    [inventory],
  );
  const shown = useMemo(
    () =>
      environments === undefined
        ? EMPTY_STOPS
        : environments.filter(
            (environment) =>
              environment.target.kind !== "zerops" ||
              withheldNotice(environment.target.projectId) === null,
          ),
    [environments, withheldNotice],
  );
  return { withheldNotice, shown };
}

/**
 * Where each declared stage of the group that runs nothing stands on its first deploy
 * (`stageFirstDeploy`), as its cell on the projects page and the menu say it: from what the
 * platform runs, HQ's jobs of its deploys, and whether HQ is still bringing it up.
 */
export function useStageFirstDeploys(
  flow: ZeropsProjectFlow | undefined,
): (projectId: string) => FirstDeploy | undefined {
  const { listing } = useZeropsCandidates();
  const deployments = useStopDeploymentsShown();
  const holdings = useCandidateHoldings(
    (flow?.environments ?? []).flatMap((entry) =>
      entry.target.kind === "zerops" && entry.tier === "stage" ? [entry.target.projectId] : [],
    ),
  );
  return (projectId) => {
    const row = flow?.environments.find(
      (entry) =>
        entry.target.kind === "zerops" &&
        entry.target.projectId === projectId &&
        entry.tier === "stage",
    );
    const candidate = heldCandidates(listing).rows.find((entry) => entry.project.id === projectId);
    return stageFirstDeploy({
      birth: row?.birth,
      projectStatus: candidate?.project.status,
      services: holdings.get(projectId)?.services?.statuses,
      deployment: deployments.get(projectId),
      deploys: row?.deploys,
      keyGap: row?.keyGap ?? false,
    });
  };
}

export function ProjectReadFailures({
  recipe,
  comparison,
}: {
  /** Why HQ cannot read the application's setup, with the person's *Try again*; `undefined` otherwise. */
  readonly recipe: { readonly reason: string; readonly again: () => void } | undefined;
  readonly comparison: ZeropsProjectFlow["release"]["comparisonFailure"];
}) {
  return (
    <>
      {recipe === undefined ? null : <ZeropsReadFailure action="Read setup again" {...recipe} />}
      {comparison === undefined ? null : (
        <ZeropsReadFailure action="Compare again" {...comparison} />
      )}
    </>
  );
}
