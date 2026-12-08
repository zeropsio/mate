import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { menuFaceOf, type MenuMate } from "@t3tools/client-runtime/data";
import { memo, type ReactElement } from "react";

import { CardMateSlot } from "~/components/zerops/projects/overviewSlots";
import { mateAutomation, mateRowTime, mateRowView } from "~/components/zerops/SidebarMateRow.logic";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import {
  isAutomatedMate,
  mateSettingsLocation,
  mateTabOffers,
  projectMates,
  settingsMateRowReading,
} from "./mates.logic";
import { useComingMateReading, useSettingsMateRowReading } from "./useMateConfigurationReading";

/** When the Mate last did something, as its menu row dates it (`mateRowView`, `mateRowTime`). */
function MateRowTime({
  projectId,
  name,
  hqMate,
}: {
  readonly projectId: string;
  readonly name: string;
  readonly hqMate: Parameters<typeof mateAutomation>[0];
}) {
  const activity = useProjectMateActivity(projectId);
  const view = mateRowView(activity, menuFaceOf(activity), name);
  const time = mateRowTime({ view, at: activity?.at, automated: mateAutomation(hqMate) });
  return <CardMateSlot slot={time.slot} at={time.at} />;
}

const ExistingMateRow = memo(function ExistingMateRow({
  member,
  groupId,
  projectId,
  candidate,
}: {
  readonly member: MenuMate;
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
      time={
        reading.opens ? (
          <MateRowTime projectId={projectId} name={name} hqMate={member.placement?.mate} />
        ) : undefined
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
  const { name, face, chip } = useComingMateReading(member, groupName);
  const row = settingsMateRowReading(chip, member.visibility, undefined, isAutomatedMate(member));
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
      />
    );
  }
  return <MatesView kind="list" rows={members.map(row)} add={add} />;
}
