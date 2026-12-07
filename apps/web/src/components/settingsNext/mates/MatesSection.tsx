import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MenuMate } from "@t3tools/client-runtime/data";
import { memo, type ReactElement } from "react";

import { hqMateVersionsAtom } from "~/state/zerops";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import {
  isAutomatedMate,
  mateSettingsLocation,
  mateTabOffers,
  projectMateVersionsBehind,
  projectMates,
  settingsMateRowReading,
} from "./mates.logic";
import { useComingMateReading, useSettingsMateRowReading } from "./useMateConfigurationReading";

const ExistingMateRow = memo(function ExistingMateRow({
  member,
  groupId,
  projectId,
  candidate,
  version,
}: {
  readonly member: MenuMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly version: string | undefined;
}) {
  const { name, face, reading } = useSettingsMateRowReading(member, projectId, candidate);
  return (
    <SettingsMateRow
      name={name}
      face={reading.opens ? face : { ...face, state: "idle" }}
      line={reading.line}
      facts={{
        kind: "personal",
        owner: reading.owner,
        version: reading.opens ? version : undefined,
      }}
      render={reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined}
    />
  );
});

function ComingMateRow({
  member,
  groupName,
  render,
}: {
  readonly member: MenuMate;
  readonly groupName: string | undefined;
  readonly render: ReactElement;
}) {
  const { name, face, chip } = useComingMateReading(member, groupName);
  const automated = isAutomatedMate(member);
  const row = settingsMateRowReading(chip, member.visibility, undefined, automated);
  return (
    <SettingsMateRow
      name={name}
      face={face}
      line={row.line}
      facts={{ kind: "personal" }}
      render={row.opens ? render : undefined}
    />
  );
}

export function MatesSection({ groupId }: { readonly groupId: string }) {
  const tree = useAtomValue(menuTreeAtom);
  const members =
    projectMates(tree.groups, groupId) ?? (tree.undrawn.includes(groupId) ? [] : undefined);
  const groupName = tree.groups.find((group) => group.id === groupId)?.name;
  const door = useAddMateDoor()(groupId);
  const retry = useAccountDataOptional()?.retry;
  const addMate = useAddMate();
  const candidates = useHeldZeropsDetailCandidates();
  const offers = mateTabOffers(door.kind);
  const versions = useAtomValue(hqMateVersionsAtom);
  const behind = members === undefined ? undefined : projectMateVersionsBehind(members, versions);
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

  function row(member: MenuMate) {
    const render = <Link {...mateSettingsLocation(groupId, member.key)} />;
    if (member.birth !== null && member.placement?.mate == null) {
      return (
        <ComingMateRow key={member.key} member={member} groupName={groupName} render={render} />
      );
    }
    if (member.projectId === null) return null;
    return (
      <ExistingMateRow
        key={member.key}
        member={member}
        groupId={groupId}
        projectId={member.projectId}
        candidate={candidates.find((row) => row.project.id === member.projectId)}
        version={behind?.get(member.projectId)}
      />
    );
  }
  // Automated Mates stay out of the default view (Settings r5).
  const personal = members.filter((member) => !isAutomatedMate(member));
  return <MatesView kind="list" rows={personal.map(row)} add={add} />;
}
