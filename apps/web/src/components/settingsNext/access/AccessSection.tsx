import {
  appEnvironments,
  settingsAccess,
  type AppEnvironmentsRead,
  type CanonicalProjectFlow,
  type SettingsAccessKey,
  type SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import { readMateFace } from "@t3tools/shared/mateFaces";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { ProjectMergingLimit } from "~/components/zerops/projectMerging/ProjectMerging";
import {
  MERGING_TITLE,
  mergingLine,
  openMains,
} from "~/components/zerops/projectMerging/projectMerging.logic";
import {
  accessTable,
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
import { useAppMergers, type AppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import type { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { addAccessKey } from "./access.logic";
import { AccessView } from "./AccessView";

const UNREAD_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({ environments: undefined, unread: [] });
const UNREAD_ACCESS = Atom.make<SettingsAccessRead>({
  organization: { state: "reading" },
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
    <AccessView
      access={access}
      changes={changes}
      faces={faces}
      gitStages={gitStages}
      grants={grants}
      groupId={groupId}
      merging={<Merging groupId={groupId} repos={repos} />}
      projectIds={projectIds}
      requests={requests.read}
      {...(requests.available ? { requestActions: requests } : {})}
      {...(writable
        ? { onContinue, onDelete, grantActions: { changeGrant, addAccess, saving, troubles } }
        : {})}
    />
  );
}

function Merging({
  groupId,
  repos,
}: {
  readonly groupId: string;
  readonly repos: CanonicalProjectFlow["codeRepos"];
}) {
  const merging = useAppMergers(groupId);
  const [dialog, setDialog] = useState(false);
  return (
    <Section
      action={
        merging.editable ? (
          <Button onClick={() => setDialog(true)} size="sm" variant="secondary">
            Change
          </Button>
        ) : undefined
      }
      level={3}
      line="Who merges and releases"
      title="Merging"
    >
      {merging.people === undefined ? (
        <Skeleton aria-label="Reading merge permissions" className="h-4 w-32" />
      ) : (
        <Text render={<p />} variant="remark">
          {mergingLine(merging.people)}
        </Text>
      )}
      {dialog ? (
        <MergeLimitDialog
          groupId={groupId}
          merging={merging}
          onClose={() => setDialog(false)}
          repos={repos}
        />
      ) : null}
    </Section>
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
