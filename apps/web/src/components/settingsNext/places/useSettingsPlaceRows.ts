import { zeropsProjectOf } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { placeLine } from "@t3tools/client-runtime/zerops/work/placeLine";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { useMemo } from "react";

import { BROUGHT_SHOWN, liveBrought } from "~/components/zerops/project/projectPage.logic";
import { useHiddenEnvironments } from "~/components/zerops/projects/ReadAccessRequests";
import { useAddressTime } from "~/components/zerops/system/useAddressTime";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useWithheldStops } from "~/components/zerops/ZeropsGroupDetail";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useEnvironmentSetup } from "~/zerops/useEnvironmentSetup";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { usePlacesInOrder } from "~/zerops/usePlacesInOrder";

import { placePlaceholder, settingsPlaceRow } from "./places.logic";

const reader = { kind: "settings", canAdd: false } as const;
const rowId = (row: { readonly id: string | undefined }) => row.id;
export function useSettingsPlaceRows(application: ApplicationPlaces, groupId: string) {
  const { flow, groupFlow, productionChip, stageChips, down } = application;
  const orgId = useAccountOrgId();
  const { shown } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const { withheldNotice } = useWithheldStops(undefined);
  // Place lines read the clock the person chose in Settings.
  const addressTime = useAddressTime();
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
  // What the release production runs brought: HQ's membership of it, said for the version shown.
  const broughtWords = (tag: string | undefined) => {
    const brought = liveBrought(
      { answer: application.workAnswer, rows: application.workRows },
      tag,
    );
    const titles = brought.slice(0, BROUGHT_SHOWN);
    if (brought.length > BROUGHT_SHOWN) titles.push(`+${brought.length - BROUGHT_SHOWN} more`);
    return titles.length === 0 ? undefined : `Brought ${titles.join(" · ")}`;
  };
  const rows = application.places.flatMap((line) => {
    // The line is keyed by HQ environment id. Only its target can name the Platform project.
    const environment = flow?.environments.find(({ id }) => id === line.projectId);
    const target = environment?.target;
    const projectId = zeropsProjectOf(environment);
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
    // What runs there, as every surface writes it (`placeVersion`).
    const runs = line.addressVersion?.label;
    const since = isProduction
      ? application.productionSince
      : stage === undefined
        ? undefined
        : application.stageSince.get(stage.id);
    const branch = target?.kind === "git" ? target.branch : stage?.source;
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
    const version = isProduction ? (chip?.version ?? flow?.productionRelease?.tag) : undefined;
    const row = settingsPlaceRow(line, {
      projectId: withheld === null ? projectId : undefined,
      gitBranch: branch === "—" ? undefined : branch,
      gitTarget: target?.kind === "git",
      sourceRepos:
        target?.kind === "git"
          ? undefined
          : shown?.flatMap(({ name, remote }) =>
              remote == null ? [] : [{ repo: name, url: remote.url }],
            ),
      stage,
      outside,
      doors: isProduction && production?.kind === "outside" ? production.addresses : undefined,
      slot,
      standing,
      withheld,
      version,
      since: addressTime(since),
      brought: isProduction && !outside && !slot ? broughtWords(version) : undefined,
      fix:
        chip === undefined
          ? undefined
          : {
              chip,
              failure,
              down: line.projectId === undefined ? [] : (down?.get(line.projectId) ?? []),
              serving: runs,
            },
    });
    return projectId !== undefined && repairs.has(projectId)
      ? [
          {
            ...row,
            state: "other" as const,
            text: "Setup isn't finished",
            tone: "warning" as const,
            version: undefined,
            since: undefined,
            previewUrl: undefined,
            problem: undefined,
          },
        ]
      : [row];
  });
  rows.push(
    ...hidden.map((entry) =>
      placePlaceholder(entry.id, entry.tier, "You have no access to it", true),
    ),
    ...unfinished.flatMap(({ projectId, tier }) =>
      rows.some((row) => row.projectId === projectId) || hiddenById.has(projectId)
        ? []
        : [placePlaceholder(projectId, tier, "Setup isn't finished")],
    ),
  );
  return { rows: usePlacesInOrder(groupId, rows, rowId), hiddenById, repairs, finishing };
}
