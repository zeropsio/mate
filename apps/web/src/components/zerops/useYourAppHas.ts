/**
 * A Mate's Previews as Sites says them (`mateSitesRows`), from the same reads: each part's
 * Preview, its address and the change it runs. The top bar's track puts a Preview's address on
 * the change it runs.
 */
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useMemo } from "react";
import { usePreviewStandingRead } from "~/zerops/usePreviewStandingRead";
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { useZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { useProjectsServiceValues } from "~/zerops/ZeropsAccountData";
import { mateSitesRows, type MatePreview } from "./SidebarProjectSites.logic";

const NONE: ReadonlyArray<string> = [];

const NO_PREVIEWS: ReadonlyArray<MatePreview> = [];

export function useMatePreviews(
  /** The Mate's own project and its application; undefined where the conversation has neither. */
  mate: { readonly projectId: string; readonly groupId: string } | undefined,
): ReadonlyArray<MatePreview> {
  const projectId = mate?.projectId;
  const groupId = mate?.groupId;
  const services = useProjectsServiceValues(projectId === undefined ? [] : [projectId])[
    projectId ?? ""
  ];
  const { listing } = useZeropsDetailCandidates();
  const row =
    projectId === undefined
      ? undefined
      : heldCandidates(listing).rows.find((entry) => entry.project.id === projectId);
  const { changes, history, projects } = usePreviewStandingRead(groupId);
  const preview = projects?.find((project) => project.projectId === projectId)?.mate?.preview;
  // The copy feed supplies the mapping from a pool to its Preview parts.
  const pooled = projectId !== undefined && (row?.services?.pools ?? NONE).length > 0;
  const copies = useMatesLeases(pooled ? [{ projectId }] : [])[projectId ?? ""];
  return useMemo(() => {
    if (projectId === undefined) return NO_PREVIEWS;
    const links = mateSitesRows({
      projectId,
      name: "",
      owner: undefined,
      routes: row?.routes,
      hostnames: row?.services?.hostnames,
      controlPlane: row?.service?.name,
      pools: row?.services?.pools,
      leases: copies?.leases,
      poolPairs: copies?.poolPairs,
      standIns: copies?.standIns,
      activeVersions: new Map(
        services?.flatMap(({ name, activeAppVersion }) =>
          activeAppVersion == null ? [] : [[name, activeAppVersion] as const],
        ),
      ),
      yourApp: { preview, changes, history },
    });
    return (links?.services ?? []).filter(
      (entry): entry is MatePreview => entry.kind === "preview",
    );
  }, [changes, copies, history, preview, projectId, row, services]);
}
