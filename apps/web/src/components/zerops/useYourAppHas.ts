/**
 * What Your app has, for its pane's header: the change Sites says each of the Mate's stages has
 * (`mateSitesRows`, `yourAppHas`), from the same reads, by the stage's hostname.
 */
import type { YourAppHas } from "@t3tools/client-runtime/zerops/yourAppHas";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { useMemo } from "react";
import { usePreviewStandingRead } from "~/zerops/usePreviewStandingRead";
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { useZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { mateSitesRows } from "./SidebarProjectSites.logic";

const NONE: ReadonlyArray<string> = [];
const NOTHING: ReadonlyMap<string, YourAppHas> = new Map();

export function useYourAppHas(
  /** The Mate's own project and its application; undefined where the conversation has neither. */
  mate: { readonly projectId: string; readonly groupId: string } | undefined,
): ReadonlyMap<string, YourAppHas> {
  const projectId = mate?.projectId;
  const groupId = mate?.groupId;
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
    if (projectId === undefined) return NOTHING;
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
      yourApp: { preview, changes, history },
    });
    return new Map(
      (links?.services ?? []).flatMap((entry) =>
        entry.kind === "preview" &&
        entry.standing.kind === "version" &&
        entry.standing.has !== undefined
          ? [[entry.service, entry.standing.has]]
          : [],
      ),
    );
  }, [changes, copies, history, preview, projectId, row]);
}
