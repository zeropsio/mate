import { useAtomValue } from "@effect/atom-react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { shownHqMenuNavigationAtom, type MenuMate } from "@t3tools/client-runtime/data";
import type { ReactNode } from "react";

import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { PageTrail, usePageTrail } from "~/components/zerops/system";
import { useEnvironmentLinks } from "~/routes/-environmentTargets";
import { menuTreeAtom } from "~/zerops/menuRows";
import { newProjectView } from "~/zerops/newProjectBirth";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useOpenMate } from "~/zerops/useOpenMate";
import { useHeldZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsContainers } from "~/zerops/zeropsContainers";

import { MateDetail } from "./MateDetail";
import { MateLeadCard } from "./MateLeadCard";
import { MatesView } from "./MatesView";
import {
  isAutomatedMate,
  matePageOffers,
  mateSettingsLocation,
  mateSettingsTarget,
} from "./mates.logic";
import { useComingMateReading } from "./useMateConfigurationReading";

export function MateSettingsPage({
  groupId,
  mateKey,
}: {
  readonly groupId: string;
  readonly mateKey: string;
}) {
  const navigate = useNavigate();
  const tree = useAtomValue(menuTreeAtom);
  const target = mateSettingsTarget(tree, groupId, mateKey);
  const projectName = useAtomValue(
    shownHqMenuNavigationAtom,
    ({ structure }) => structure?.apps.find(({ id }) => id === groupId)?.name,
  );
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  // The project's name and its Board stand in the page's pill; the trail keeps only Overview and
  // the Mates it came from (navigation I8).
  const overview = usePageTrail({});
  const trail = (
    <PageTrail
      trail={[
        ...overview,
        {
          label: "Mates",
          onClick: () =>
            void navigate({
              to: "/group/$groupId/settings",
              params: { groupId },
              search: { tab: "mates" },
            }),
        },
      ]}
    />
  );
  switch (target.kind) {
    case "moved":
      return <Navigate {...mateSettingsLocation(target.groupId, mateKey)} replace />;
    case "loading":
      return <MatesView kind="mate-loading" trail={trail} />;
    case "unavailable":
      return (
        <MatesView
          kind="mate-unavailable"
          title="Mate settings are unavailable"
          cause={
            tree.state === "refused"
              ? "HQ refused the Mates list."
              : "HQ couldn’t read the Mates list."
          }
          trail={trail}
        />
      );
    case "missing":
      return (
        <MatesView
          kind="mate-unavailable"
          title="This Mate is not here"
          line="It was deleted, or moved to a project you do not reach"
          trail={trail}
        />
      );
    case "no-access":
      return (
        <MatesView
          kind="mate-unavailable"
          title="You have no access to this Mate"
          line={`An Owner or Admin of ${organization ?? "this organization"} can give it to you`}
          trail={trail}
        />
      );
    case "coming":
      return <ComingMatePage member={target.member} projectName={projectName} trail={trail} />;
    case "mate":
      return (
        <ExistingMatePage
          member={target.member}
          projectId={target.projectId}
          groupId={groupId}
          organization={organization}
          trail={trail}
        />
      );
  }
}

function ComingMatePage({
  member,
  projectName,
  trail,
}: {
  readonly member: MenuMate;
  readonly projectName: string | undefined;
  readonly trail: ReactNode;
}) {
  const navigate = useNavigate();
  const openMate = useOpenMate();
  const { name, face, chip, line, birthId } = useComingMateReading(member, projectName);
  const actions = useMateActions(useZeropsContainers());
  const offers = matePageOffers(birthId === undefined ? [] : actions.birthActionsFor(birthId));
  const { projectId } = member;
  return (
    <MatesView
      kind="detail"
      name={name}
      face={face}
      chip={chip}
      trail={trail}
      automated={isAutomatedMate(member)}
      openConversation={() => {
        if (projectId === null) void navigate(newProjectView(member.key));
        else openMate({ projectId });
      }}
      power={{ label: "Restart…", onSelect: undefined }}
      offers={offers}
      recovering={offers.recovery.length > 0}
      dialogs={actions.dialogs}
    >
      <MateLeadCard
        version={{
          title: "Mate",
          line: actions.trouble ?? line ?? "Setting up…",
          ...((actions.trouble !== null || chip.needsAttention) && { tone: "failed" }),
        }}
        computer={{ kind: "waiting" }}
        recovery={offers.recovery}
      />
    </MatesView>
  );
}

function ExistingMatePage({
  member,
  projectId,
  groupId,
  trail,
  organization,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly trail: ReactNode;
  readonly organization: string | undefined;
}) {
  const candidates = useHeldZeropsDetailCandidates();
  const candidate = candidates.find((row) => row.project.id === projectId);
  const { linkTarget } = useEnvironmentLinks();
  const spent = useAutomatedSpend(groupId, isAutomatedMate(member));
  return (
    <MateDetail
      member={member}
      projectId={projectId}
      groupId={groupId}
      trail={trail}
      candidate={candidate}
      environmentId={linkTarget({ key: candidate?.key ?? projectId, project: { id: projectId } })}
      organization={organization}
      spent={
        spent === undefined || !isAutomatedMate(member)
          ? undefined
          : automatedMateSpent(spent.get(projectId) ?? 0)
      }
    />
  );
}
