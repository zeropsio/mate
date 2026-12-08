import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MateComing } from "@t3tools/client-runtime/data";
import {
  mateRow,
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { matePoseOf } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import { memo, type ReactElement } from "react";

import { CardMateSlot } from "~/components/zerops/projects/overviewSlots";
import {
  mateAutomation,
  mateRowLife,
  mateRowReading,
} from "~/components/zerops/SidebarMateRow.logic";
import { useClientSettings } from "~/hooks/useSettings";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useMateAwayNow, useMateComingOf, useMateOfflineSince } from "~/zerops/useMenuMateReadings";
import { useNowMs } from "~/zerops/useNowMs";
import { useProjectMateActivity } from "~/zerops/useZeropsAgentActivity";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import {
  isComingMate,
  mateSettingsLocation,
  mateTabOffers,
  settingsMateRowReading,
  settingsMateRowTime,
} from "./mates.logic";
import { useComingMateReading, useSettingsMateRowReading } from "./useMateConfigurationReading";

const NO_MATE_ROW = Atom.make({
  mate: false,
  name: "Mate",
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
});

/** When the Mate last did something (`mateRow.moment`), as its menu row dates it (`mateRowTime`): none while it is deleted or still coming. */
function MateRowTime({
  candidate,
  coming,
  name,
}: {
  readonly candidate: ZeropsCandidatePresentation;
  readonly coming: MateComing | undefined;
  readonly name: string;
}) {
  const projectId = candidate.project.id;
  const activity = useProjectMateActivity(projectId);
  const orgId = useAccountOrgId();
  const { up, moment } = useProjection(
    mateRow,
    orgId === null ? null : { orgId, projectId },
    NO_MATE_ROW,
  );
  const offlineSince = useMateOfflineSince(projectId, candidate.key);
  const awayNowMs = useMateAwayNow(offlineSince);
  const nowMs = useNowMs();
  const mine = useHqProjectPerson(projectId)?.waitsOnViewer === true;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const life = mateRowLife(candidate.project, coming);
  const read = mateRowReading({
    name,
    connected: up,
    offlineSince,
    nowMs: awayNowMs,
    timestampFormat,
    activity,
    mine,
    pose: matePoseOf(candidate, nowMs, life),
  });
  const time = settingsMateRowTime(
    read,
    life,
    coming,
    moment === undefined ? undefined : new Date(moment).toISOString(),
    mateAutomation(candidate.project.hq?.mate),
  );
  return <CardMateSlot slot={time.slot} at={time.at} />;
}

const ExistingMateRow = memo(function ExistingMateRow({
  member,
  groupId,
  projectId,
  candidate,
  comingOf,
}: {
  readonly member: ProjectMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly comingOf: (candidate: ZeropsCandidatePresentation) => MateComing | undefined;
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
        reading.opens && candidate !== undefined ? (
          <MateRowTime candidate={candidate} coming={comingOf(candidate)} name={name} />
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
  readonly member: ProjectMate;
  readonly groupName: string | undefined;
  readonly render: ReactElement;
}) {
  const { name, face, chip } = useComingMateReading(member, groupName);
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

export function MatesSection({ groupId }: { readonly groupId: string }) {
  const tree = useAtomValue(menuTreeAtom);
  const orgId = useAccountOrgId();
  // In the order the menu's group draws them (`projectMatesInOrder`).
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const groupName = tree.groups.find((group) => group.id === groupId)?.name;
  const door = useAddMateDoor()(groupId);
  const retry = useAccountDataOptional()?.retry;
  const addMate = useAddMate();
  const candidates = useHeldZeropsDetailCandidates();
  const comingOf = useMateComingOf(candidates);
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
        comingOf={comingOf}
      />
    );
  }
  return <MatesView kind="list" rows={members.map(row)} add={add} />;
}
