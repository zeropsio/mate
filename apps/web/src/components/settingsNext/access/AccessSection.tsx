import {
  settingsAccess,
  type CanonicalProjectFlow,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { TeamInvitation } from "~/components/settings/TeamInvitePage";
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
import { useHqStructure } from "~/zerops/useHqOffers";
import { useTeamOffers } from "~/zerops/usePlatformCapabilities";
import { useAppMergers, type AppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { addAccessKey } from "./access.logic";
import { AccessView } from "./AccessView";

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
  const merging = useAppMergers(groupId);
  const { invite } = useTeamOffers();
  const [inviting, setInviting] = useState(false);
  const [changingMergers, setChangingMergers] = useState(false);
  const { base, projects, hidden } = useProjectAccessFacts(groupId);
  const { changes, onContinue, onDelete, saving, start, troubles, writable } = accessChanges;
  const orgId = useAccountOrgId();
  const structure = useHqStructure();
  const app = structure?.apps.find(({ id }) => id === groupId);
  const places = useMemo(() => [...projects, ...hidden], [hidden, projects]);
  const projectIds = useMemo(() => places.map(({ projectId }) => projectId), [places]);
  // Hold the same reads when a place is renamed or HQ publishes new job progress.
  const identity =
    orgId === null || app === undefined
      ? null
      : JSON.stringify({
          orgId,
          appId: groupId,
          projectIds,
          stageIds: [],
        } satisfies SettingsAccessKey);
  const accessKey = useMemo(
    () => (identity === null ? null : (JSON.parse(identity) as SettingsAccessKey)),
    [identity],
  );
  const { projects: offers } = useProjection(settingsAccess, accessKey, UNREAD_ACCESS);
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
          appId: groupId,
          availability:
            structure === null ? "reading" : app === undefined ? "unavailable" : "known",
          changes,
          merging,
          offers,
          people: { ...base, projects: places },
          requests: requests.read,
        }}
        {...(merging.save === undefined ? {} : { onMerging: () => setChangingMergers(true) })}
        {...(requests.available ? { requestActions: requests } : {})}
        {...(invite && writable ? { onInvite: () => setInviting(true) } : {})}
        {...(writable
          ? { grantActions: { changeGrant, addAccess, onContinue, onDelete, saving, troubles } }
          : {})}
      />
      {inviting ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setInviting(false);
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>Invite a person</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <TeamInvitation embedded from={groupId} onSent={() => setInviting(false)} />
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : null}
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
