import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MenuMate } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { compactAgoParts } from "@t3tools/shared/timeWords";
import type { ReactElement } from "react";

import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";
import { usePlatformCapabilities } from "~/zerops/usePlatformCapabilities";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import { AutomatedMates, AutomationSettingsLink } from "./AutomatedMates";
import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import { isAutomatedMate, mateSettingsLocation, mateTabOffers, projectMates } from "./mates.logic";
import { useComingMateReading, useMateConfigurationReading } from "./useMateConfigurationReading";

function ExistingMateRow({
  member,
  projectId,
  candidate,
  environmentId,
  organization,
  spent,
  render,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly environmentId: EnvironmentId | undefined;
  readonly organization: string | undefined;
  readonly spent: string | undefined;
  readonly render: ReactElement;
}) {
  const { name, face, owner, signIn, version, automatedKey, chip, at } =
    useMateConfigurationReading(member, projectId, candidate, environmentId, organization);
  const nowMs = useNowMs(at !== undefined);
  return (
    <SettingsMateRow
      name={name}
      face={face}
      chip={chip}
      automated={automatedKey !== undefined}
      line={{ spent, owner, signIn, version, automatedKey }}
      time={compactAgoParts(at, nowMs)?.value}
      render={render}
    />
  );
}

function ComingMateRow({
  member,
  groupName,
  render,
}: {
  readonly member: MenuMate;
  readonly groupName: string | undefined;
  readonly render: ReactElement;
}) {
  const { name, face, chip, line } = useComingMateReading(member, groupName);
  const nowMs = useNowMs(member.bornAt !== undefined);
  return (
    <SettingsMateRow
      name={name}
      face={face}
      chip={chip}
      automated={isAutomatedMate(member)}
      line={line}
      time={compactAgoParts(member.bornAt, nowMs)?.value}
      render={render}
    />
  );
}

export function MatesSection({ groupId }: { readonly groupId: string }) {
  const tree = useAtomValue(menuTreeAtom);
  const members =
    projectMates(tree.groups, groupId) ?? (tree.undrawn.includes(groupId) ? [] : undefined);
  const groupName = tree.groups.find((group) => group.id === groupId)?.name;
  const door = useAddMateDoor()(groupId);
  const { manageOrganization } = usePlatformCapabilities(null);
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  const addMate = useAddMate();
  const addAutomatedMates = useAddAutomatedMates();
  const candidates = useHeldZeropsDetailCandidates();
  const { linkTarget } = useEnvironmentLinks();
  const automated = members?.filter(isAutomatedMate) ?? [];
  const offers = mateTabOffers(door.kind, manageOrganization, automated.length > 0);
  const spent = useAutomatedSpend(groupId, automated.length > 0);

  if (tree.state === "refused" || tree.state === "unreachable") {
    return (
      <MatesView
        kind="failure"
        cause={
          tree.state === "refused"
            ? "HQ refused the Mates list."
            : "HQ couldn’t read the Mates list."
        }
      />
    );
  }
  if (members === undefined) return <MatesView kind="loading" />;

  function target(projectId: string) {
    const candidate = candidates.find((row) => row.project.id === projectId);
    const environmentId = linkTarget({
      key: candidate?.key ?? projectId,
      project: { id: projectId },
    });
    return { candidate, environmentId };
  }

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
        projectId={member.projectId}
        {...target(member.projectId)}
        organization={organization}
        spent={
          spent !== undefined && isAutomatedMate(member)
            ? automatedMateSpent(spent.get(member.projectId) ?? 0)
            : undefined
        }
        render={render}
      />
    );
  }
  const personal = members.filter((member) => !isAutomatedMate(member));
  return (
    <MatesView
      kind="list"
      count={personal.length}
      rows={personal.map(row)}
      add={offers.addMate && <AddMateButton onSelect={() => addMate(groupId)} />}
      automated={
        offers.showAutomated && (
          <AutomatedMates
            count={automated.length}
            rows={automated.map(row)}
            add={offers.addAutomatedMate ? () => addAutomatedMates(groupId) : undefined}
            organization={organization}
            automationLink={
              offers.automationLink ? (
                <AutomationSettingsLink render={<Link to="/settings/automation" />} />
              ) : undefined
            }
          />
        )
      }
    />
  );
}
