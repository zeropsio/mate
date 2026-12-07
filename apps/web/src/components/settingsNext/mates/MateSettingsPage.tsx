import { useAtomValue } from "@effect/atom-react";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { shownHqMenuNavigationAtom, type MenuMate } from "@t3tools/client-runtime/data";

import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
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
import type { MateSubPage, SettingsSearch } from "../settingsNext.logic";

export function MateSettingsPage({
  groupId,
  mateKey,
  sub,
  addresses,
}: {
  readonly groupId: string;
  readonly mateKey: string;
  /** One of the Mate's pages below its own, drawn in the column with a trail back. */
  readonly sub: MateSubPage | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const tree = useAtomValue(menuTreeAtom);
  const target = mateSettingsTarget(tree, groupId, mateKey);
  const projectName = useAtomValue(
    shownHqMenuNavigationAtom,
    ({ structure }) => structure?.apps.find(({ id }) => id === groupId)?.name,
  );
  const organization = useZeropsSessionOptional()?.activeOrganization?.name;
  switch (target.kind) {
    case "moved":
      return <Navigate {...mateSettingsLocation(target.groupId, mateKey, sub)} replace />;
    case "loading":
      return <MatesView kind="mate-loading" />;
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
        />
      );
    case "missing":
      return (
        <MatesView
          kind="mate-unavailable"
          title="This Mate is not here"
          line="It was deleted, or moved to a project you do not reach"
        />
      );
    case "no-access":
      return (
        <MatesView
          kind="mate-unavailable"
          title="You have no access to this Mate"
          line={`An Owner or Admin of ${organization ?? "this organization"} can give it to you`}
        />
      );
    case "coming":
      return <ComingMatePage member={target.member} projectName={projectName} />;
    case "mate":
      return (
        <ExistingMatePage
          member={target.member}
          projectId={target.projectId}
          groupId={groupId}
          organization={organization}
          mateKey={mateKey}
          sub={sub}
          addresses={addresses}
        />
      );
  }
}

function ComingMatePage({
  member,
  projectName,
}: {
  readonly member: MenuMate;
  readonly projectName: string | undefined;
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
  organization,
  mateKey,
  sub,
  addresses,
}: {
  readonly member: MenuMate;
  readonly projectId: string;
  readonly groupId: string;
  readonly organization: string | undefined;
  readonly mateKey: string;
  readonly sub: MateSubPage | undefined;
  readonly addresses: Pick<SettingsSearch, "domain" | "intent">;
}) {
  const candidates = useHeldZeropsDetailCandidates();
  const candidate = candidates.find((row) => row.project.id === projectId);
  const { linkTarget } = useEnvironmentLinks();
  const spent = useAutomatedSpend(groupId, isAutomatedMate(member));
  return (
    <MateDetail
      member={member}
      projectId={projectId}
      page={{ groupId, mateKey, sub, addresses }}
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
