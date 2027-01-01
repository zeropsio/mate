import { useAtomValue } from "@effect/atom-react";
import { standingFace } from "~/components/zerops/mateFaceLine.logic";
import { useMateRow } from "~/zerops/useMateRow";
import type { ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { mateComingChip, mateStateChip } from "@t3tools/client-runtime/data/mateStatus";

import { useAccountOrgId } from "~/zerops/accountData";
import { sharedMateStandingAtom } from "~/zerops/mateActivityAtoms";
import { comingMember } from "~/zerops/menuRows";
import { sharedBirthPresentation, useSharedBirths } from "~/zerops/sharedBirths";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useHeldZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";

import { settingsMateOperation } from "./mates.logic";

/** A project's held row, as every Mate surface reads it; undefined where none is held. */
type HeldCandidate = ReturnType<typeof useHeldZeropsDetailCandidates>[number] | undefined;

export function useComingMateReading(member: ProjectMate) {
  const birth = useSharedBirths().find((reading) => reading.id === member.key);
  const reading = birth === undefined ? undefined : sharedBirthPresentation(birth);
  const shown = comingMember(member);
  const face = {
    tint: shown.face?.tint ?? "slate",
    shape: shown.face?.shape,
    state: reading?.stopped ? "closed" : "waking",
  } as const;
  const chip = mateComingChip(reading?.stopped === true, reading?.row);
  return {
    name: shown.name,
    face,
    chip,
    line: reading?.row,
    birthId: birth?.id,
  };
}

export function useMateConfigurationReading(
  member: ProjectMate,
  projectId: string,
  candidate: HeldCandidate,
  organization?: string,
) {
  const orgId = useAccountOrgId();
  const row = useMateRow(projectId);
  const standing = useAtomValue(sharedMateStandingAtom(projectId));
  const person = useHqProjectPerson(projectId);
  const signIn = useMateSignIn(projectId);
  const operation = standing?.beside.operation;
  const nowMs = useNowMs(operation?.failure?.code === "busy");
  const { deletion, operationLine } = settingsMateOperation(
    operation,
    candidate?.project.status,
    candidate?.project.name ?? row.name,
    nowMs,
  );
  const chip = mateStateChip(standing, row.name, operationLine);
  const word = standing?.word;
  const state = standingFace(word, row.up);
  return {
    orgId,
    name: row.name,
    face: { ...row.face, state } as const,
    person,
    signIn,
    automatedKey: member.automated ? { organization } : undefined,
    chip,
    deletion,
    operationLine,
    held: operation !== undefined && !operation.failure && !operation.needs,
    away: word === "not_answering",
    stop: word === "stopped" || word === "starting" || word === "stopping" ? word : undefined,
    noContainer: word === "no_computer",
  } as const;
}
