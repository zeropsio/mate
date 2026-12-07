import { useAtomValue } from "@effect/atom-react";
import {
  mateDeletionOf,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  menuFaceOf,
  projectMoveOf,
  shownHqAppChangesAtom,
  shownHqMateDirectoryAtom,
  shownHqMateIdentitiesAtom,
  shownHqMenuNavigationAtom,
  type MenuMate,
} from "@t3tools/client-runtime/data";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import {
  candidateContainerRuns,
  type ZeropsCandidate,
} from "@t3tools/client-runtime/zerops/candidates";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import type { EnvironmentId } from "@t3tools/contracts";
import { readMateFace } from "@t3tools/shared/mateFaces";

import {
  mateDeletionLine,
  mateHandOverLine,
  mateMoveLine,
  mateProjectChangeLine,
  mateRestartLine,
} from "~/components/zerops/SidebarMateRow.logic";
import { useEnvironment } from "~/state/environments";
import { useAccountOrgId } from "~/zerops/accountData";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useHqProjectPerson, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { isAutomatedMate, mateStateChip } from "./mates.logic";

/** Overview, the Mates row and the detail share the account's selected Work and Mate state. */
export function useSettingsMateState(
  projectId: string,
  candidate: ZeropsCandidate | undefined,
  name: string,
  signIn: MateSignInStanding,
) {
  const placement = useAtomValue(
    shownHqMateDirectoryAtom,
    (directory) => directory.mates[projectId],
  );
  const appId = placement?.appId;
  const current = placement?.mate?.work;
  const changes = useAtomValue(shownHqAppChangesAtom, (apps) =>
    appId == null || current == null ? undefined : apps[appId],
  );
  const asks = useAtomValue(shownHqMenuNavigationAtom, ({ structure }) =>
    current == null ? undefined : structure?.apps.find(({ id }) => id === appId)?.asks,
  );
  const userId = useZeropsSessionOptional()?.user?.id;
  const person = usePersonNames(useAccountOrgId() ?? undefined);
  const work = currentWorkLine(placement?.mate, changes, asks, {
    mateName: name,
    projectId,
    userId,
    person,
  });
  const activity = mateActivityAtom(projectId);
  const activityKind = useAtomValue(activity, (reading) => reading?.kind);
  const paused = useAtomValue(
    activity,
    (reading) =>
      menuFaceOf(reading) === "sleep" &&
      (reading?.usageLimited === true || reading?.pausedUntil !== undefined),
  );
  const errorLine = useAtomValue(activity, (reading) =>
    reading?.kind === "failed" ? reading.errorLine : undefined,
  );
  const operation = { hq: { operation: placement?.operation } };
  const deletion = mateDeletionOf({
    operation: operation.hq.operation,
    status: candidate?.project.status,
  });
  const inFlight =
    mateDeletionLine(deletion) ??
    mateRestartLine(mateRestartOf(operation)) ??
    mateProjectChangeLine(mateProjectChangeOf(operation.hq.operation)) ??
    mateHandOverLine(mateHandOverOf(operation)) ??
    mateMoveLine(projectMoveOf(operation), candidate?.project.name ?? name);
  const chip = mateStateChip({
    name,
    operation: inFlight,
    stop: candidate === undefined ? undefined : mateStopStanding(candidate),
    running: candidate !== undefined && candidateContainerRuns(candidate),
    signIn,
    work,
    working: activityKind === "working",
    needsInput: activityKind === "input" || activityKind === "approval",
    paused,
    failedRun: activityKind === "failed" ? { errorLine } : undefined,
    workFailures: current?.failed,
  });
  return { chip, deletion };
}

export function useMateConfigurationReading(
  member: MenuMate,
  projectId: string,
  candidate: ZeropsCandidate | undefined,
  environmentId: EnvironmentId | undefined,
  organization: string | undefined,
) {
  const orgId = useAccountOrgId();
  const identity = useAtomValue(shownHqMateIdentitiesAtom, (identities) => identities[projectId]);
  const activity = mateActivityAtom(projectId);
  const state = useAtomValue(activity, menuFaceOf);
  const at = useAtomValue(activity, (reading) => reading?.at) ?? member.bornAt;
  const person = useHqProjectPerson(projectId);
  const update = useEnvironment(environmentId ?? null)?.serverConfig?.environment.update;
  const version = update?.available === true ? "v" + update.installed : undefined;
  const signIn = useMateSignIn(projectId);
  const automatedKey = isAutomatedMate(member) ? { organization } : undefined;
  const name = identity?.name ?? member.placement?.name ?? "Mate";
  const placed = member.placement?.mate;
  const faceTag = placed?.face;
  const namedFace = faceTag === undefined ? undefined : readMateFace(faceTag);
  const face = {
    tint: identity?.tint ?? namedFace?.tint ?? "slate",
    shape: identity?.shape ?? namedFace?.shape,
    state,
  } as const;
  const owner = person?.mine ? "Yours" : person?.owner ? person.owner.called + "’s" : undefined;
  const { chip, deletion } = useSettingsMateState(projectId, candidate, name, signIn);
  return {
    orgId,
    identity,
    name,
    face,
    person,
    owner,
    version,
    signIn,
    automatedKey,
    at,
    chip,
    deletion,
  };
}
