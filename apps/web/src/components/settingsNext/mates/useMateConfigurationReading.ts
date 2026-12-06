import { useAtomValue } from "@effect/atom-react";
import {
  mateDeletionOf,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  menuFaceOf,
  projectMoveOf,
  shownHqMateIdentitiesAtom,
  workReference,
  type MenuMate,
} from "@t3tools/client-runtime/data";
import {
  candidateContainerRuns,
  type ZeropsCandidate,
} from "@t3tools/client-runtime/zerops/candidates";
import { mateAgentSummary } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import type { EnvironmentId } from "@t3tools/contracts";
import { readMateFace } from "@t3tools/shared/mateFaces";
import { agentNameOf } from "@t3tools/shared/threadStatus";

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
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";

import { isAutomatedMate, mateStateChip } from "./mates.logic";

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
  const activityKind = useAtomValue(activity, (reading) => reading?.kind);
  const usagePaused = useAtomValue(
    activity,
    (reading) => reading?.usageLimited === true || reading?.pausedUntil !== undefined,
  );
  const errorLine = useAtomValue(activity, (reading) =>
    reading?.kind === "failed" ? reading.errorLine : undefined,
  );
  const at = useAtomValue(activity, (reading) => reading?.at) ?? member.bornAt;
  const person = useHqProjectPerson(projectId);
  const update = useEnvironment(environmentId ?? null)?.serverConfig?.environment.update;
  const version = update?.available === true ? "v" + update.installed : undefined;
  const signIn = useMateSignIn(projectId);
  const automatedKey = isAutomatedMate(member)
    ? { agent: agentNameOf("opencode") ?? "opencode", organization }
    : undefined;
  const agents = mateAgentSummary(signIn);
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
  const operation = { hq: { operation: member.placement?.operation } };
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
  const work = placed?.work;
  const readyChange =
    work?.standing?.draft?.kind === "ready" ? workReference(work.key).change : null;
  const chip = mateStateChip({
    name,
    operation: inFlight,
    stop: candidate === undefined ? undefined : mateStopStanding(candidate),
    running: candidate !== undefined && candidateContainerRuns(candidate),
    signIn,
    readyToTry: readyChange !== null,
    working: work?.standing?.draft?.kind === "working" || activityKind === "working",
    needsInput: activityKind === "input" || activityKind === "approval",
    paused: state === "sleep" && usagePaused,
    failedRun: activityKind === "failed" ? { errorLine } : undefined,
    workFailures: work?.failed,
  });
  return {
    orgId,
    identity,
    name,
    face,
    person,
    owner,
    version,
    agents,
    automatedKey,
    at,
    chip,
    deletion,
    readyChange,
  };
}
