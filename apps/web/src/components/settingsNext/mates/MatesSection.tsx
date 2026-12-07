import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MenuMate } from "@t3tools/client-runtime/data";
import { memo, type ReactElement } from "react";

import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { hqMateVersionsAtom } from "~/state/zerops";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { usePlatformCapabilities } from "~/zerops/usePlatformCapabilities";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { AutomatedMates } from "./AutomatedMates";
import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import {
  isAutomatedMate,
  mateSettingsLocation,
  mateTabOffers,
  projectMateVersionsBehind,
  projectMates,
  settingsMateRowReading,
  type MateChip,
} from "./mates.logic";
import { useComingMateReading, useMateConfigurationReading } from "./useMateConfigurationReading";

const ExistingMateRow = memo(function ExistingMateRow({
  member,
  groupId,
  projectId,
  candidate,
  spent,
  version,
}: {
  readonly member: MenuMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly spent: string | undefined;
  readonly version: string | undefined;
}) {
  const { name, face, person, chip } = useMateConfigurationReading(
    member,
    projectId,
    candidate,
    undefined,
    undefined,
  );
  const automated = isAutomatedMate(member);
  const reading = settingsMateRowReading(chip, member.visibility, person, automated);
  return (
    <SettingsMateRow
      name={name}
      face={reading.opens ? face : { ...face, state: "idle" }}
      line={reading.line}
      facts={
        automated
          ? { kind: "automated", spent: reading.opens ? spent : undefined }
          : { kind: "personal", owner: reading.owner, version: reading.opens ? version : undefined }
      }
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
  const { name, face, chip, line, birthId } = useComingMateReading(member, groupName);
  const automated = isAutomatedMate(member);
  const rowChip: MateChip =
    chip.needsAttention === true
      ? { ...chip, row: { text: line ?? chip.label, mark: { kind: "dot", tone: "danger" } } }
      : { ...chip, row: { text: chip.label } };
  // An admitted birth has a setup page before it has a project access verdict.
  const visibility =
    member.visibility === "unknown" && birthId !== undefined ? "open" : member.visibility;
  const row = settingsMateRowReading(rowChip, visibility, undefined, automated);
  return (
    <SettingsMateRow
      name={name}
      face={face}
      line={row.line}
      facts={automated ? { kind: "automated" } : { kind: "personal" }}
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
  const { manageOrganization } = usePlatformCapabilities(null);
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  const addMate = useAddMate();
  const addAutomatedMates = useAddAutomatedMates();
  const candidates = useHeldZeropsDetailCandidates();
  const automated = members?.filter(isAutomatedMate) ?? [];
  const offers = mateTabOffers(door.kind, manageOrganization, automated.length > 0);
  const spent = useAutomatedSpend(groupId, automated.length > 0);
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
        spent={
          spent !== undefined && isAutomatedMate(member)
            ? automatedMateSpent(spent.get(member.projectId) ?? 0)
            : undefined
        }
        version={behind?.get(member.projectId)}
      />
    );
  }
  const personal = members.filter((member) => !isAutomatedMate(member));
  return (
    <MatesView
      kind="list"
      rows={personal.map(row)}
      add={add}
      automated={
        offers.showAutomated && (
          <AutomatedMates
            rows={automated.map(row)}
            add={offers.addAutomatedMate ? () => addAutomatedMates(groupId) : undefined}
            organization={organization}
          />
        )
      }
    />
  );
}
