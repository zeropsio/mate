import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import type { ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import { memo, type ReactElement } from "react";

import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useAppMergers } from "~/zerops/useAppMergers";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { MatesDraftRule } from "./MatesDraftRule";
import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import {
  isComingMate,
  mateSettingsLocation,
  mateTabOffers,
  settingsMateRowReading,
} from "./mates.logic";
import { useComingMateReading, useSettingsMateRowReading } from "./useMateConfigurationReading";

const ExistingMateRow = memo(function ExistingMateRow({
  member,
  groupId,
  projectId,
  candidate,
}: {
  readonly member: ProjectMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
}) {
  const { name, face, reading } = useSettingsMateRowReading(member, projectId, candidate);
  return (
    <SettingsMateRow
      name={name}
      face={reading.opens ? face : { ...face, state: "idle" }}
      state={reading.state}
      meta={reading.meta}
      automated={reading.automated}
      render={reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined}
    />
  );
});

function ComingMateRow({
  member,
  render,
}: {
  readonly member: ProjectMate;
  readonly render: ReactElement;
}) {
  const { name, face, chip } = useComingMateReading(member);
  const row = settingsMateRowReading(chip, member.visibility, undefined, member.automated);
  return (
    <SettingsMateRow
      name={name}
      face={face}
      state={row.state}
      meta={row.meta}
      automated={row.automated}
      render={row.opens ? render : undefined}
    />
  );
}

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

export function MatesSection({
  groupId,
  ladder,
}: {
  readonly groupId: string;
  /** The application's ladder, which words how its drafts start. */
  readonly ladder: ApplicationLadder | undefined;
}) {
  const tree = useAtomValue(menuTreeAtom);
  const orgId = useAccountOrgId();
  // In the order the menu's group draws them (`projectMatesInOrder`).
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const door = useAddMateDoor()(groupId);
  const retry = useAccountDataOptional()?.retry;
  const addMate = useAddMate();
  const candidates = useHeldZeropsDetailCandidates();
  const app = useAppMergers(groupId);
  const names = usePersonNames(orgId ?? undefined);
  const offers = mateTabOffers(door.kind);
  const add = offers.addMate && <AddMateButton onSelect={() => addMate(groupId)} />;

  if (tree.state === "refused" || tree.state === "unreachable") {
    return (
      <MatesView
        kind="failure"
        add={add}
        retry={retry}
        cause={
          tree.state === "refused"
            ? "HQ refused the Mates list."
            : "HQ couldn’t read the Mates list."
        }
      />
    );
  }
  if (members === undefined) return <MatesView kind="loading" add={add} />;

  function row(member: ProjectMate) {
    const render = <Link {...mateSettingsLocation(groupId, member.key)} />;
    if (isComingMate(member)) {
      return <ComingMateRow key={member.key} member={member} render={render} />;
    }
    if (member.projectId === null) return null;
    return (
      <ExistingMateRow
        key={member.key}
        member={member}
        groupId={groupId}
        projectId={member.projectId}
        candidate={candidates.find((row) => row.project.id === member.projectId)}
      />
    );
  }
  return (
    <MatesView
      kind="list"
      rows={members.map(row)}
      add={add}
      drafts={<MatesDraftRule app={app} ladder={ladder} nameOf={names} />}
    />
  );
}
