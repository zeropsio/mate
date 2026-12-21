/**
 * A Mate's changes as HQ reads them for this reader (`workReading`): the ones asked and its
 * application's open setup change. `undefined` while unread or outside a project. Read ahead of
 * HQ's navigation, which names the Mate, it wears the name and face the last visit had.
 */
import { workReading, type WorkReading } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./accountData";
import { useZeropsSessionOptional } from "./sessionContext";
import { useMateAhead } from "./useMateGroup";

const NO_WORK = Atom.make<WorkReading | undefined>(undefined);

export function useMateWork(
  groupId: string | undefined,
  projectId: string | undefined,
  asked: ReadonlyArray<number>,
): WorkReading | undefined {
  const orgId = useAccountOrgId();
  const session = useZeropsSessionOptional();
  const reading = useProjection(
    workReading,
    orgId === null || groupId === undefined || projectId === undefined
      ? null
      : {
          orgId,
          appId: groupId,
          mateProjectId: projectId,
          changes: asked,
          userId: session?.user?.id,
          viewer: session?.activeOrganization ?? undefined,
        },
    NO_WORK,
  );
  const ahead = useMateAhead(projectId);
  return useMemo(
    () =>
      reading === undefined || ahead === undefined
        ? reading
        : {
            ...reading,
            mate: { ...reading.mate, name: ahead.name, tint: ahead.tint, shape: ahead.shape },
          },
    [ahead, reading],
  );
}
