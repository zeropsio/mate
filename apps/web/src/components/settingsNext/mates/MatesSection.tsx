import { useAtomValue } from "@effect/atom-react";
import { Link, useMatch } from "@tanstack/react-router";
import { hqMateOverviewAtom, hqOperationOf, type MenuMate } from "@t3tools/client-runtime/data";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import { mateSignInLine, mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { isZeropsAgentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { automatedMateSpent } from "~/components/zerops/project/projectPage.logic";
import { useAutomatedSpend } from "~/components/zerops/projects/ProjectSpend";
import { projectMateOffers } from "~/components/zerops/SidebarProjectRow.logic";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { comingMember, menuTreeAtom } from "~/zerops/menuRows";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { sharedBirthPresentation, useSharedBirths } from "~/zerops/sharedBirths";
import { useMateSignIn } from "~/zerops/useMateSignIn";

import { MateDetail } from "./MateDetail";
import { MateDoor, MatesBack, MatesView, SettingsMateRow } from "./MatesView";
import { projectMates } from "./mates.logic";
import { useMateConfigurationReading } from "./useMateConfigurationReading";

function ExistingMateRow({
  member,
  groupId,
  projectId,
  automatedSpend,
}: {
  readonly member: MenuMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly automatedSpend?: string | undefined;
}) {
  const { identity, face, person, owner, version } = useMateConfigurationReading(projectId);
  const signIn = useMateSignIn(projectId);
  const agents = useAtomValue(hqMateOverviewAtom(projectId), (answer) => answer?.logins);
  const signedIn =
    agents &&
    Object.entries(agents).flatMap(([id, login]) =>
      isZeropsAgentId(id) && login.state === "authorized" && !login.token
        ? [ZEROPS_AGENT_NAMES[id]]
        : [],
    );
  const operation = member.placement?.operation;
  const standing = operation == null ? undefined : hqOperationOf(operation, operation.kind);
  const waiting = standing?.kind === "waiting" && standing.yours;
  const agentLine = identity?.automated
    ? "Organization key"
    : (mateSignInLine(signIn, false) ??
      (signedIn?.length ? signedIn.join(" and ") + " signed in" : undefined));
  const line = [
    owner,
    person?.entry === "watches" || member.visibility === "listed" ? "Read access" : undefined,
    waiting ? standing.why : agentLine,
    identity?.automated ? automatedSpend : version ? "v" + version : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <SettingsMateRow
      name={identity?.name ?? member.placement?.name ?? "Mate"}
      face={face}
      line={line || undefined}
      attention={waiting || (mateSignInNeeded(signIn) && signIn.waitsOnViewer)}
      render={
        <Link
          to="/group/$groupId/settings"
          params={{ groupId }}
          search={{ setup: "mates", mate: member.key }}
        />
      }
    />
  );
}

function ComingMateRow({
  member,
  groupName,
}: {
  readonly member: MenuMate;
  readonly groupName: string | undefined;
}) {
  const birth = useSharedBirths().find((reading) => reading.id === member.key);
  const reading = birth === undefined ? undefined : sharedBirthPresentation(birth);
  const shown = comingMember(member, groupName);
  return (
    <SettingsMateRow
      name={shown.name}
      line={reading?.row ?? "Setting up Mate"}
      face={{
        tint: shown.face?.tint ?? "slate",
        shape: shown.face?.shape,
        state: reading?.stopped ? "closed" : "waking",
      }}
      attention={reading?.attention}
      render={<Link to="/mate/new/$birthId" params={{ birthId: member.key }} />}
    />
  );
}

export function MatesSection({ groupId }: { readonly groupId: string }) {
  const mateKey = useMatch({ from: "/_chat/group/$groupId/settings", shouldThrow: false })?.search
    .mate;
  const tree = useAtomValue(menuTreeAtom);
  const members = useMemo(
    () => projectMates(tree.groups, groupId) ?? (tree.undrawn.includes(groupId) ? [] : undefined),
    [tree.groups, tree.undrawn, groupId],
  );
  const groupName = tree.groups.find((group) => group.id === groupId)?.name;
  const door = useAddMateDoor()(groupId);
  const addMate = useAddMate();
  const addAutomatedMates = useAddAutomatedMates();
  const offers = projectMateOffers({ door, automatedMates: true });
  const spent = useAutomatedSpend(
    groupId,
    mateKey === undefined && members?.some((member) => member.placement?.mate?.automated) === true,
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
  if (members === undefined) {
    return <MatesView kind="loading" />;
  }
  if (mateKey !== undefined) {
    const member = members.find((row) => row.key === mateKey);
    const back = (
      <MatesBack
        render={
          <Link to="/group/$groupId/settings" params={{ groupId }} search={{ setup: "mates" }} />
        }
      />
    );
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
      />
    );
  }
  return (
    <MatesView
      kind="list"
      message={members.length === 0 ? "No Mates in this project yet." : undefined}
      rows={members.map((member) =>
        member.birth !== null && member.placement?.mate == null ? (
          <ComingMateRow key={member.key} member={member} groupName={groupName} />
        ) : member.projectId !== null ? (
          <ExistingMateRow
            key={member.key}
            member={member}
            groupId={groupId}
            projectId={member.projectId}
            automatedSpend={
              spent === undefined ? undefined : automatedMateSpent(spent.get(member.projectId) ?? 0)
            }
          />
        ) : null,
      )}
      doorway={
        <>
          {offers.automatedMates && (
            <MateDoor label="Add automated Mates" onSelect={() => addAutomatedMates(groupId)} />
          )}
          {offers.newMate && (
            <MateDoor
              label="Add a Mate"
              onSelect={() => addMate(groupId)}
              why={door.kind === "off" ? door.why : undefined}
            />
          )}
        </>
      }
    />
  );
}
