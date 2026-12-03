import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import {
  environmentSlots,
  productionRunsOf,
  releaseContentsSummary,
} from "@t3tools/client-runtime/zerops";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useStopDeploymentsShown, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useEnvironmentSetup } from "~/zerops/useEnvironmentSetup";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { repositoryRemoteNeedsAttention } from "../gitMirror.logic";
import type { SettingsAttention } from "./projectSettings.logic";
import { projectSettingsReads, type SettingsReads } from "./projectSettingsReads";

const UNREAD_SETTINGS = Atom.make<SettingsReads>({ places: [] });
const NO_ENVIRONMENTS: ZeropsProjectFlow["environments"] = [];

export function useProjectSettingsReads(groupId: string) {
  const orgId = useAccountOrgId();
  return useProjection(
    projectSettingsReads,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_SETTINGS,
  );
}

/** The same attention marks for the Board's Settings link and the sections it opens. */
export function useProjectSettings(
  groupId: string,
  flow: ZeropsProjectFlow | undefined,
  releaseOffered: boolean,
) {
  const settings = useProjectSettingsReads(groupId);
  const mayGrant = roleAtLeast(useZeropsSession().activeOrganization?.roleCode, "ADMIN");
  const { read: access } = useReadAccessRequests(mayGrant);
  const deployments = useStopDeploymentsShown();
  const environmentFacts = useApplicationEnvironmentFacts();
  const { listing } = useZeropsCandidates();
  const { halfMade, finishing } = useEnvironmentSetup(
    useMemo(() => heldCandidates(listing).rows.map(({ project }) => project.id), [listing]),
  );
  const halfMadeHere = halfMade.filter((entry) => entry.groupId === groupId);
  const environments = flow?.environments ?? NO_ENVIRONMENTS;
  const production = environments.find((entry) => entry.tier === "production");
  const waiting =
    flow === undefined
      ? undefined
      : (flow.release.summary ?? releaseContentsSummary(flow.release.contents, 20));
  const slots =
    flow === undefined || !flow.declarationsRead || waiting === undefined
      ? []
      : environmentSlots({
          ...environmentFacts(groupId, flow),
          halfMade: halfMadeHere.map((entry) => ({
            id: entry.projectId,
            tier: entry.tier,
            finish: entry.finish,
          })),
          productionRuns:
            production?.target.kind !== "zerops"
              ? "unknown"
              : productionRunsOf(deployments.get(production.target.projectId)),
          waiting: {
            count: waiting.total,
            atLeast: waiting.atLeast,
            changeCount: waiting.changeCount,
          },
          // A read recipe and repository list can affirm that main has no release code.
          mainHasCode:
            flow.release.entries.length > 0
              ? true
              : flow.repos === undefined || !flow.recipeRead
                ? undefined
                : false,
          releaseAvailable: releaseOffered,
          releasing: flow.release.inFlight,
        });
  const attention: SettingsAttention = {
    ...settings,
    accessRequest:
      mayGrant &&
      access.state === "known" &&
      access.requests.some(({ projectId }) =>
        settings.places.some((place) => place.projectId === projectId),
      ),
    codeKey:
      flow?.repos?.some(
        (repo) => repo.name !== RECIPE_REPO && repositoryRemoteNeedsAttention(repo),
      ) === true,
    finishSetup: slots.some((slot) => slot.kind === "half-made" && slot.finish),
  };
  return { attention, environments, slots, placeReads: settings.places, halfMadeHere, finishing };
}
