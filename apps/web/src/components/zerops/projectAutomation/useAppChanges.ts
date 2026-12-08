import type { NeedsYouItem } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import { flowChange, workGoesLive } from "@t3tools/client-runtime/zerops";
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import { useProjection } from "~/zerops/accountData";
import { NO_MATE_ROWS, rowName } from "~/zerops/mateRowFallback";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { workAsksOf } from "~/zerops/useNeedsYou";
import { useHeldAppWork } from "~/zerops/useAppWork";

import { applicationChangeStandings } from "../SidebarProjectReview.logic";
import { overviewSections } from "./boardChanges.logic";
import type { BoardView } from "./boardView";
import { boardStagesOf } from "./taskBoard.logic";

/**
 * The application's changes for this reader, as the Board draws them: HQ's standing of each
 * (`sections`, `"reading"` until HQ said the changes and the Work they stand in) and the Mate each
 * is by (`mateOf`).
 */
export function useAppChanges(
  groupId: string,
  detail: HqAppDetailRead,
  waits: ReadonlyArray<NeedsYouItem>,
  faceOf?: BoardView["faceOf"],
) {
  const address = useHqAddress();
  const placement = useChangePlacement(groupId);
  const { user, activeOrganization } = useZeropsSession();
  const person = useHqPersonNames(activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
  );
  const mateRows = useProjection(orgMateRows, activeOrganization?.id ?? null, NO_MATE_ROWS);
  const mateOf = useMemo(() => {
    const mates = new Map(
      members?.flatMap((member) => {
        if (member.kind !== "mate" || member.projectId === null || member.placement?.mate == null)
          return [];
        const face = faceOf?.(member.projectId);
        return [
          [
            member.projectId,
            {
              // Until its face is read: the Mate door's name of it, which a face's name is, so
              // the row never names the Mate two ways while it loads.
              name: face?.name ?? rowName(mateRows, member.projectId),
              tint: face?.tint,
              shape: face?.shape,
              mine: member.placement.person?.mine,
              automated: member.placement.mate.automated === true,
              previews: member.placement.mate.preview,
            },
          ] as const,
        ];
      }),
    );
    return (projectId: string) => mates.get(projectId);
  }, [faceOf, mateRows, members]);
  const changes = detail.changes;
  // The Board's own read holds the application's Work (`useTaskBoard`): its rows say which build
  // of a change runs or failed.
  const workRows = useHeldAppWork(groupId).rows;
  const stages = useMemo(
    () => boardStagesOf(changes, placement, workRows),
    [changes, placement, workRows],
  );
  const reading = detail.read !== "read" && detail.failure === null;
  const sections = useMemo(
    () =>
      reading
        ? ("reading" as const)
        : overviewSections({
            changes: applicationChangeStandings(changes)?.map((change) =>
              flowChange(change, address),
            ),
            workAsks: workAsksOf(waits),
            workRows,
            mateOf,
            ladder: placement.ladder,
            reader: {
              userId: user?.id,
              person,
              clock: (at) => formatShortTimestamp(at, timestampFormat),
            },
          }),
    [
      address,
      changes,
      mateOf,
      person,
      placement.ladder,
      reading,
      timestampFormat,
      user?.id,
      waits,
      workRows,
    ],
  );
  return { sections, stages, mateOf, goesLive: workGoesLive(placement.ladder) };
}
