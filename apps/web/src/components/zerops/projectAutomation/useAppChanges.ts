import { useAtomValue } from "@effect/atom-react";
import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import { flowChange } from "@t3tools/client-runtime/zerops";
import { useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useHqAddress } from "~/zerops/projectFlows";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import { applicationChangeStandings } from "../SidebarProjectReview.logic";
import { overviewSections } from "./boardChanges.logic";
import type { BoardView } from "./boardView";

/**
 * The application's open changes for this reader, as the Board draws them: HQ's standing of each
 * (`sections`) and the Mate each is by (`mateOf`).
 */
export function useAppChanges(
  groupId: string,
  detail: HqAppDetailRead,
  faceOf?: BoardView["faceOf"],
) {
  const address = useHqAddress();
  const { user, activeOrganization } = useZeropsSession();
  const person = useHqPersonNames(activeOrganization?.id);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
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
              name: face?.name ?? member.placement.name ?? "Mate",
              tint: face?.tint,
              shape: face?.shape,
              mine: member.placement.person?.mine,
              automated: member.placement.mate.automated === true,
            },
          ] as const,
        ];
      }),
    );
    return (projectId: string) => mates.get(projectId);
  }, [faceOf, members]);
  const changes = detail.changes;
  const sections = useMemo(
    () =>
      overviewSections({
        changes: applicationChangeStandings(changes)?.map((change) => flowChange(change, address)),
        mateOf,
        reader: {
          userId: user?.id,
          person,
          clock: (at) => formatShortTimestamp(at, timestampFormat),
        },
      }),
    [address, changes, mateOf, person, timestampFormat, user?.id],
  );
  return { sections, mateOf };
}
