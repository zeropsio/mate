import { appWorkIsReading, changeWorkKey, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import { flowChange, nameUnderApp, workGoesLive } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useAppWork } from "~/zerops/useAppWork";
import { workAsksOf } from "~/zerops/useNeedsYou";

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
  const work = useAppWork(groupId);
  const placement = useChangePlacement(groupId);
  const { user, activeOrganization } = useZeropsSession();
  const person = useHqPersonNames(activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
  );
  const appName = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.name,
  );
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
              // Until its face is read: its project's name under the application, which a
              // face's name is, so the row never names the Mate two ways while it loads.
              name: face?.name ?? (nameUnderApp(member.placement.name ?? "", appName) || "Mate"),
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
  }, [appName, faceOf, members]);
  const changes = useMemo(
    () =>
      detail.changes?.map((change) => {
        const row = work.rows.get(changeWorkKey(change.repo, change.number));
        return row === undefined ? change : { ...change, work: row };
      }),
    [detail.changes, work.rows],
  );
  const stages = useMemo(() => boardStagesOf(changes, placement), [changes, placement]);
  const reading = (detail.read !== "read" && detail.failure === null) || appWorkIsReading(work);
  const sections = useMemo(
    () =>
      reading
        ? ("reading" as const)
        : overviewSections({
            changes: applicationChangeStandings(changes)?.map((change) =>
              flowChange(change, address),
            ),
            workAsks: workAsksOf(waits),
            mateOf,
            ladder: placement.ladder,
            reader: {
              userId: user?.id,
              person,
              clock: (at) => formatShortTimestamp(at, timestampFormat),
              workRows: work.rows,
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
      work.rows,
    ],
  );
  return { sections, stages, mateOf, goesLive: workGoesLive(placement.ladder) };
}
