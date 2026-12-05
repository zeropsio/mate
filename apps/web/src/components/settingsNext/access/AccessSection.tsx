import { appEnvironments, type AppEnvironmentsRead } from "@t3tools/client-runtime/data";
import { readMateFace } from "@t3tools/shared/mateFaces";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { accessTable } from "~/components/zerops/projects/accessTable.logic";
import {
  useAccessChanges,
  useProjectAccessFacts,
} from "~/components/zerops/projects/ProjectPeople";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { AccessView } from "./AccessView";

const UNREAD_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({ environments: undefined, unread: [] });

export function AccessSection({ groupId }: { readonly groupId: string }) {
  const { base, projects, hidden } = useProjectAccessFacts(groupId);
  const { changes, onContinue, onDelete, writable } = useAccessChanges();
  const { read: requests } = useReadAccessRequests(true, changes);
  const orgId = useAccountOrgId();
  const structure = useHqStructure();
  const app = structure?.apps.find(({ id }) => id === groupId);
  const { environments } = useProjection(
    appEnvironments,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_ENVIRONMENTS,
  );
  const places = useMemo(() => [...projects, ...hidden], [hidden, projects]);
  const projectIds = useMemo(() => places.map(({ projectId }) => projectId), [places]);
  // The existing table projection supplies the levels. HQ supplies recovery through its access
  // operations and sends no offer to start an edit, so the legacy viewer's edit rules stay out.
  const grants = useMemo(() => {
    if (structure === null) return { kind: "reading" } as const;
    if (app === undefined)
      return { kind: "unreadable", line: "This project is unavailable." } as const;
    return accessTable({ ...base, projects: places, viewer: undefined });
  }, [app, base, places, structure]);
  const faces = useMemo(
    () =>
      Object.fromEntries(
        app?.projects.flatMap(({ projectId, mate }) =>
          mate?.face === undefined ? [] : [[projectId, readMateFace(mate.face)]],
        ) ?? [],
      ),
    [app?.projects],
  );

  return (
    <AccessView
      changes={changes}
      faces={faces}
      gitStage={environments?.some(({ tier, target }) => tier === "stage" && target.kind === "git")}
      grants={grants}
      groupId={groupId}
      projectIds={projectIds}
      requests={requests}
      {...(writable ? { onContinue, onDelete } : {})}
    />
  );
}
