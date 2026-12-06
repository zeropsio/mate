import {
  appEnvironments,
  settingsAccess,
  type AppEnvironmentsRead,
  type CanonicalProjectFlow,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { ProjectMergingLimit } from "~/components/zerops/projectMerging/ProjectMerging";
import { MERGING_TITLE, openMains } from "~/components/zerops/projectMerging/projectMerging.logic";
import {
  cellChange,
  type AccessRow,
  type CellChoice,
} from "~/components/zerops/projects/accessTable.logic";
import type { AccessPick } from "~/components/zerops/projects/ProjectAccessChips";
import { cellKey } from "~/components/zerops/projects/ProjectAccessTable";
import { hqProjectsChanges } from "~/components/zerops/projects/projectPeople.logic";
import {
  type useAccessChanges,
  useProjectAccessFacts,
} from "~/components/zerops/projects/ProjectPeople";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useAppMergers, type AppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { addAccessKey } from "./access.logic";
import { AccessView } from "./AccessView";

const UNREAD_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({ environments: undefined, unread: [] });
const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({
  projects: {},
  stages: {},
});

export function AccessSection({
  accessChanges,
  groupId,
  requests,
  repos,
}: {
  readonly accessChanges: ReturnType<typeof useAccessChanges>;
  readonly groupId: string;
  readonly requests: ReturnType<typeof useReadAccessRequests>;
  readonly repos: CanonicalProjectFlow["codeRepos"];
}) {
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  const merging = useAppMergers(groupId);
  const [changingMergers, setChangingMergers] = useState(false);
  const { base, projects, hidden } = useProjectAccessFacts(groupId);
  const { changes, onContinue, onDelete, saving, start, troubles, writable } = accessChanges;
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
  const gitStages = useMemo(
    () =>
      environments?.flatMap(({ id, name, tier, target }) =>
        tier === "stage" && target.kind === "git"
          ? [{ id, label: environmentTitle(tier, name) }]
          : [],
      ) ?? [],
    [environments],
  );
  // Hold the same reads when a place is renamed or HQ publishes new job progress.
  const identity =
    orgId === null || app === undefined
      ? null
      : JSON.stringify({
          orgId,
          appId: groupId,
          projectIds,
          stageIds: gitStages.map(({ id }) => id),
        } satisfies SettingsAccessKey);
  const accessKey = useMemo(
    () => (identity === null ? null : (JSON.parse(identity) as SettingsAccessKey)),
    [identity],
  );
  const access = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
  const host = useSettingsReadHost("access");
  useEffect(() => {
    if (accessKey !== null && host !== null) return host.demand(accessKey);
  }, [accessKey, host]);

  const changeGrant = (row: AccessRow, projectId: string, choice: CellChoice) =>
    start(
      cellKey(row, projectId),
      hqProjectsChanges(
        [
          cellChange({
            clientUserId: row.key,
            memberRole: row.organizationRole,
            projectId,
            choice,
          }),
        ],
        base.members.list,
      ),
    );
  const addAccess = (projectId: string, picks: ReadonlyArray<AccessPick>) =>
    start(
      addAccessKey(projectId),
      hqProjectsChanges(
        picks.map(({ candidate, level }) =>
          cellChange({
            clientUserId: candidate.clientUserId,
            memberRole: undefined,
            projectId,
            choice: level,
          }),
        ),
        base.members.list,
      ),
    );

  return (
    <>
      <AccessView
        facts={{
          access,
          appId: groupId,
          availability:
            structure === null ? "reading" : app === undefined ? "unavailable" : "known",
          changes,
          merging,
          people: { ...base, projects: places },
          requests: requests.read,
        }}
        gitStages={gitStages}
        organization={organization}
        {...(merging.save === undefined ? {} : { onMerging: () => setChangingMergers(true) })}
        {...(requests.available ? { requestActions: requests } : {})}
        {...(writable
          ? { onContinue, onDelete, grantActions: { changeGrant, addAccess, saving, troubles } }
          : {})}
      />
      {changingMergers ? (
        <MergeLimitDialog
          groupId={groupId}
          merging={merging}
          onClose={() => setChangingMergers(false)}
          repos={repos}
        />
      ) : null}
    </>
  );
}

function MergeLimitDialog({
  groupId,
  merging,
  onClose,
  repos,
}: {
  readonly groupId: string;
  readonly merging: AppMergers;
  readonly onClose: () => void;
  readonly repos: CanonicalProjectFlow["codeRepos"];
}) {
  const rules = useRepoGovernance(groupId).of;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{MERGING_TITLE}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <ProjectMergingLimit merging={merging} open={openMains(repos, rules)} />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
