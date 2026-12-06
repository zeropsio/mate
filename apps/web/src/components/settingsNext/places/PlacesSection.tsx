import { Link } from "@tanstack/react-router";
import { applicationEnvironments } from "@t3tools/client-runtime/zerops";
import { mergedStageStanding } from "@t3tools/client-runtime/data";
import { activeStopVersion } from "@t3tools/client-runtime/zerops/groupFlow";
import { placeLine } from "@t3tools/client-runtime/zerops/work/placeLine";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useMemo } from "react";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { useWithheldStops } from "~/components/zerops/ZeropsGroupDetail";
import { addressTime } from "~/components/zerops/browserSites.logic";
import {
  ALREADY_LIVE_ELSEWHERE,
  OutsideProductionForm,
} from "~/components/zerops/project/OutsideProduction";
import {
  HiddenEnvironmentAsks,
  useHiddenEnvironments,
} from "~/components/zerops/projects/ReadAccessRequests";
import { BROUGHT_SHOWN, liveBrought } from "~/components/zerops/project/projectPage.logic";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId } from "~/zerops/accountData";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useOpenPutLive } from "~/zerops/putLive";
import { environmentSetUpLocation } from "~/zerops/setUpEnvironment";
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useEnvironmentSetup } from "~/zerops/useEnvironmentSetup";
import { useProjectCapabilities } from "~/zerops/usePlatformCapabilities";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import { PlaceInformation } from "./PlaceInformation";
import { PlacesView } from "./PlacesView";
import {
  placePlaceholder,
  placesOffers,
  settingsPlaceRow,
  type SettingsPlaceRow,
} from "./places.logic";
import { PlacesDraftSettings } from "./PlacesDraftSettings";

const reader = { kind: "settings", canAdd: false } as const;

export function PlacesSection({
  application,
  groupId,
  place,
  domain,
}: {
  readonly application: ApplicationPlaces;
  readonly groupId: string;
  readonly place?: string | undefined;
  readonly domain?: string | undefined;
}) {
  const { flow, groupFlow, productionChip, stageChips, down } = application;
  const openPutLive = useOpenPutLive();
  const orgId = useAccountOrgId();
  const app = useAppMergers(groupId);
  const structure = app.editable === true;
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const mayAsk = useProjectCapabilities(fixer?.mateProjectId).operate;
  const askToFix = useAskMateToFix();
  const names = usePersonNames(orgId ?? undefined);
  const outsideControl = useAppOutsideProduction(groupId);
  const environmentFacts = useApplicationEnvironmentFacts();
  const { blocked } = useEnvironmentCreationActivity();
  const environment = applicationEnvironments(
    environmentFacts(
      groupId,
      flow === undefined
        ? undefined
        : {
            environments: flow.environmentInputs,
            recipeRead: flow.recipeRead,
            recipeTiers: flow.recipeTiers,
            merged: flow.merged,
            pullRequests: flow.pullRequests,
            changesKnown: flow.changesKnown,
            outside: flow.outside,
          },
    ),
  );
  const available = !blocked.has(groupId);
  const offers = placesOffers({
    structure,
    stageAvailable: environment.addable.stage && available,
    drafts: app.modes.rows,
  });
  const addStage = offers.addStage ? (
    <Button
      render={<Link {...environmentSetUpLocation(groupId, "stage")} />}
      size="sm"
      variant="secondary"
    >
      Add a Stage
    </Button>
  ) : null;
  const stage = mergedStageStanding(flow, undefined);
  const { withheldNotice } = useWithheldStops(undefined);
  const hidden = useHiddenEnvironments(groupId) ?? [];
  const hiddenById = new Map(hidden.map((entry) => [entry.id, entry]));
  const { listing } = useZeropsCandidates();
  const { halfMade, finishing } = useEnvironmentSetup(
    useMemo(() => heldCandidates(listing).rows.map(({ project }) => project.id), [listing]),
  );
  const unfinished = halfMade.filter((entry) => entry.groupId === groupId);
  const repairs = new Map(unfinished.map((entry) => [entry.projectId, entry]));
  const withheldTiers = new Set(hidden.map(({ tier }) => tier));
  const repairingTiers = new Set(unfinished.map(({ tier }) => tier));
  const production = groupFlow?.production;
  const brought = liveBrought(flow);
  const titles = brought.slice(0, BROUGHT_SHOWN).map(({ title }) => title);
  if (brought.length > BROUGHT_SHOWN) titles.push(`+${brought.length - BROUGHT_SHOWN} more`);
  const productionBrought = titles.length === 0 ? undefined : `Brought ${titles.join(" · ")}`;
  const rows = application.places.flatMap((line) => {
    // The line is keyed by HQ environment id. Only its target can name the Platform project.
    const environment = flow?.environments.find(({ id }) => id === line.projectId);
    const target = environment?.target;
    const projectId = target?.kind === "zerops" ? target.projectId : undefined;
    if (
      (projectId !== undefined && hiddenById.has(projectId)) ||
      (line.projectId !== undefined && hiddenById.has(line.projectId)) ||
      (line.projectId === undefined &&
        (withheldTiers.has(line.kind) || repairingTiers.has(line.kind)))
    )
      return [];
    const withheld = projectId === undefined ? null : withheldNotice(projectId);
    const isProduction = line.kind === "production";
    const outside = isProduction && production?.kind === "outside";
    const slot = isProduction && production?.kind === "absent";
    const stage = isProduction
      ? undefined
      : groupFlow?.stages.find(({ id }) => id === line.projectId);
    const chip = isProduction
      ? productionChip
      : line.projectId === undefined
        ? undefined
        : stageChips?.get(line.projectId);
    const failure = isProduction && line.trouble ? flow?.releaseFailure : undefined;
    const standing =
      withheld !== null
        ? undefined
        : isProduction
          ? placeLine(
              {
                kind: "production",
                addresses: line.addresses,
                standing: {
                  ...flow?.productionRelease,
                  production,
                  chip: productionChip,
                },
              },
              reader,
            )
          : line.stageStanding?.tier === "stage"
            ? line.stageStanding
            : undefined;
    const row = settingsPlaceRow(line, {
      projectId: withheld === null ? projectId : undefined,
      branch:
        target?.kind === "git" ? target.branch : stage?.source === "—" ? undefined : stage?.source,
      outside,
      slot,
      standing,
      withheld,
      version: isProduction
        ? (failure?.tag ?? flow?.productionRelease?.tag ?? chip?.version)
        : stage?.version?.label,
      since: isProduction ? addressTime(failure?.at ?? application.productionSince) : undefined,
      brought: isProduction && !outside && !slot ? productionBrought : undefined,
      fix:
        chip === undefined
          ? undefined
          : {
              chip,
              failure,
              down: line.projectId === undefined ? [] : (down?.get(line.projectId) ?? []),
              serving: stage === undefined ? undefined : activeStopVersion(stage)?.label,
            },
    });
    return projectId !== undefined && repairs.has(projectId)
      ? [
          {
            ...row,
            state: "other" as const,
            text: "Setup isn't finished",
            tone: "warning" as const,
          },
        ]
      : [row];
  });
  rows.push(
    ...hidden.map((entry) =>
      placePlaceholder(entry.id, entry.tier, "Zerops doesn’t show you this place", "warning", true),
    ),
    ...unfinished.flatMap(({ projectId, tier }) =>
      rows.some((row) => row.projectId === projectId) || hiddenById.has(projectId)
        ? []
        : [placePlaceholder(projectId, tier, "Setup isn't finished", "warning")],
    ),
  );
  const stageSetup =
    stage !== undefined && !("place" in stage) && !rows.some(({ kind }) => kind === "stage")
      ? placeLine(
          { kind: "stage", standing: stage, addresses: [] },
          {
            kind: "settings",
            canAdd: environment.addable.stage,
          },
        )
      : undefined;
  const outside = production?.kind === "outside";
  const outsideAddress = flow?.outside?.target;
  const mayPutLive = environment.addable.production && available;
  const outsideName =
    outsideControl.editable === true &&
    (production?.kind === "absent" || (outside && outsideAddress !== undefined))
      ? application.groupName
      : undefined;
  const productionActions =
    !mayPutLive && outsideName === undefined ? null : (
      <div className="flex flex-wrap gap-2 px-3 pb-2">
        {mayPutLive ? (
          <Button onClick={() => openPutLive(groupId)} size="sm" variant="secondary">
            Put it live
          </Button>
        ) : null}
        {outsideName === undefined ? null : (
          <OutsideProductionForm
            control={outsideControl}
            current={outsideAddress ?? null}
            name={outsideName}
          >
            {outside ? "Change" : ALREADY_LIVE_ELSEWHERE}
          </OutsideProductionForm>
        )}
      </div>
    );
  const actions = (row: SettingsPlaceRow) => {
    if (row.hidden) {
      const entry = row.id === undefined ? undefined : hiddenById.get(row.id);
      return entry === undefined ? null : (
        <div className="min-w-0 px-3">
          <HiddenEnvironmentAsks hidden={[entry]} />
        </div>
      );
    }
    const id = row.projectId ?? row.id;
    const repair = id === undefined ? undefined : repairs.get(id);
    if (repair === undefined) return row.kind === "production" ? productionActions : null;
    const active = finishing.finishing.has(groupId);
    const reason = finishing.refused.get(groupId);
    return repair.finish ? (
      <div className="flex flex-wrap items-center gap-2 px-3 pb-2">
        {active ? (
          "Finishing setup"
        ) : (
          <Button onClick={() => finishing.finish(repair)} size="sm" variant="secondary">
            Finish setup
          </Button>
        )}
        {reason === undefined ? null : <Failure cause={reason} size="line" />}
      </div>
    ) : null;
  };

  return (
    <PlacesView
      actions={actions}
      domain={domain}
      drafts={
        <PlacesDraftSettings
          app={app}
          change={offers.changeDrafts}
          ladder={flow?.ladder}
          nameOf={names}
        />
      }
      fixer={
        fixer === undefined || !mayAsk
          ? undefined
          : {
              mate: fixer.name,
              ask: (problem) => askToFix(fixer.mateProjectId, problem),
            }
      }
      groupId={groupId}
      information={PlaceInformation}
      place={place}
      places={rows}
      read={application.groupRead}
      stageSetup={
        offers.addStage || stageSetup?.tier === "stage"
          ? {
              line: offers.addStage
                ? "A copy of Production to try changes on before they go live"
                : (stageSetup?.text ?? ""),
              action: addStage,
            }
          : undefined
      }
      structure={structure}
    />
  );
}
