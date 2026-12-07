import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { MenuMate } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { compactAgoParts } from "@t3tools/shared/timeWords";
import type { ReactElement, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { comingMember, menuTreeAtom } from "~/zerops/menuRows";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { sharedBirthPresentation, useSharedBirths } from "~/zerops/sharedBirths";
import { useNowMs } from "~/zerops/useNowMs";
import { usePlatformCapabilities } from "~/zerops/usePlatformCapabilities";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { AutomatedMates, AutomationSettingsLink } from "./AutomatedMates";
import { MateDetail } from "./MateDetail";
import {
  AddMateButton,
  MatePageMenu,
  MatesBack,
  MatesView,
  SettingsMateRow,
  type MateFaceReading,
} from "./MatesView";
import {
  isAutomatedMate,
  mateSettingsLocation,
  matePageOffers,
  mateTabOffers,
  projectMates,
  type MateChip,
} from "./mates.logic";
import { useMateConfigurationReading } from "./useMateConfigurationReading";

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

function ComingMatePage({
  name,
  face,
  chip,
  line,
  back,
  birthId,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly chip: MateChip;
  readonly line: string | undefined;
  readonly back: ReactNode;
  readonly birthId: string | undefined;
}) {
  const actions = useMateActions(useZeropsContainers());
  const entries = birthId === undefined ? [] : actions.birthActionsFor(birthId);
  const offers = matePageOffers(entries);
  return (
    <MatesView
      kind="detail"
      name={name}
      face={face}
      chip={chip}
      line={line}
      back={back}
      menu={<MatePageMenu name={name} offers={offers} />}
      actions={
        birthId !== undefined && (
          <Button
            size="sm"
            variant="secondary"
            render={<Link to="/mate/new/$birthId" params={{ birthId }} />}
          >
            View setup
          </Button>
        )
      }
      trouble={actions.trouble}
      dialogs={actions.dialogs}
    />
  );
}

function ComingMate({
  member,
  groupName,
  door,
}: {
  readonly member: MenuMate;
  readonly groupName: string | undefined;
  readonly door:
    | { readonly kind: "row"; readonly render: ReactElement }
    | { readonly kind: "page"; readonly back: ReactNode };
}) {
  const birth = useSharedBirths().find((reading) => reading.id === member.key);
  const reading = birth === undefined ? undefined : sharedBirthPresentation(birth);
  const shown = comingMember(member, groupName);
  const face = {
    tint: shown.face?.tint ?? "slate",
    shape: shown.face?.shape,
    state: reading?.stopped ? "closed" : "waking",
  } as const;
  const chip: MateChip = reading?.stopped
    ? { label: "Setup stopped", tone: "warning", needsAttention: true }
    : { label: "Setting up", tone: "info" };
  const line = reading?.row;
  const nowMs = useNowMs(door.kind === "row" && member.bornAt !== undefined);
  if (door.kind === "page") {
    return (
      <ComingMatePage
        back={door.back}
        name={shown.name}
        face={face}
        chip={chip}
        line={line}
        birthId={birth?.id}
      />
    );
  }
  return (
    <SettingsMateRow
      name={shown.name}
      face={face}
      chip={chip}
      automated={isAutomatedMate(member)}
      line={line}
      time={compactAgoParts(member.bornAt, nowMs)?.value}
      render={door.render}
    />
  );
}

export function MatesSection({
  groupId,
  mateKey,
  projectReadOnly,
}: {
  readonly groupId: string;
  readonly mateKey?: string | undefined;
  readonly projectReadOnly: boolean;
}) {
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
  const spent = useAutomatedSpend(
    groupId,
    automated.some((mate) => mateKey === undefined || mate.key === mateKey),
  );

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
  if (mateKey !== undefined) {
    const member = members.find((row) => row.key === mateKey);
    const back = (
      <MatesBack
        render={
          <Link to="/group/$groupId/settings" params={{ groupId }} search={{ tab: "mates" }} />
        }
      />
    );
    if (member?.birth != null && member.placement?.mate == null) {
      return (
        <ComingMate
          key={mateKey}
          member={member}
          groupName={groupName}
          door={{ kind: "page", back }}
        />
      );
    }
    if (member === undefined || member.projectId === null || member.placement?.mate == null) {
      return (
        <MatesView kind="failure" cause="This Mate’s configuration is unavailable." back={back} />
      );
    }
    return (
      <MateDetail
        key={mateKey}
        member={member}
        projectId={member.projectId}
        groupId={groupId}
        back={back}
        organization={organization}
        projectReadOnly={projectReadOnly}
        {...target(member.projectId)}
        spent={
          spent === undefined || !isAutomatedMate(member)
            ? undefined
            : automatedMateSpent(spent.get(member.projectId) ?? 0)
        }
      />
    );
  }

  function row(member: MenuMate) {
    const render = <Link {...mateSettingsLocation(groupId, member.key)} />;
    if (member.birth !== null && member.placement?.mate == null) {
      return (
        <ComingMate
          key={member.key}
          member={member}
          groupName={groupName}
          door={{ kind: "row", render }}
        />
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
