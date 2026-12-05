import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { TeamInvitation } from "~/components/settings/TeamInvitePage";
import { TeamMember } from "~/components/settings/TeamMemberPage";
import { useTeam, useTeamResend } from "~/components/settings/useTeam";
import type { TeamPerson } from "~/components/settings/teamSettings.logic";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";

import { PeopleList } from "./PeopleList";
import { memberProjectLine } from "./people.logic";

export function PeopleSection({ groupId }: { readonly groupId: string }) {
  const search = useSearch({ from: "/_chat/group/$groupId/settings", shouldThrow: false });
  const navigate = useNavigate();
  const people = {
    to: "/group/$groupId/settings",
    params: { groupId },
    search: { setup: "people" },
  } as const;
  const back = () => void navigate(people);
  const member = search?.member;
  const detail =
    search?.invite === true ? (
      <TeamInvitation embedded from={groupId} onSent={back} />
    ) : member === undefined ? null : (
      <TeamMember
        clientUserId={member}
        embedded
        onRemoved={back}
        projectAccess={memberProjectAccess}
      />
    );
  if (detail === null) return <OrganizationPeople groupId={groupId} />;

  return (
    <div className="grid min-w-0 gap-4">
      <div>
        <Button render={<Link {...people} />} size="sm" variant="sidebar">
          <ChevronLeftIcon aria-hidden="true" />
          People
        </Button>
      </div>
      {detail}
    </div>
  );
}

function OrganizationPeople({ groupId }: { readonly groupId: string }) {
  const team = useTeam();
  const { presses, sendAgain } = useTeamResend(team);
  return (
    <PeopleList
      groupId={groupId}
      onContinue={team.continueAccessChange}
      onDelete={team.deleteAccessChange}
      onSendAgain={sendAgain}
      operations={team.operations}
      organizationName={team.organizationName}
      presses={presses}
      view={team.view}
    />
  );
}

function memberProjectAccess(person: TeamPerson) {
  return <MemberProjects reach={person.reach} />;
}

export function MemberProjects({ reach }: { readonly reach: TeamPerson["reach"] }) {
  const line = memberProjectLine(reach);
  const projects = reach?.kind === "projects" ? reach.projects : [];

  return (
    <div className="grid min-w-0 gap-2">
      <SectionHeader count={line} title="Project access" />
      {projects.length > 0 ? (
        <List aria-label="Projects" edges render={<ul />}>
          {projects.map(({ key, name, groupId }) => (
            <li key={key}>
              {groupId === null ? (
                <Row size="sm" title={name} />
              ) : (
                <Row
                  meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
                  pressable
                  render={
                    <Link
                      params={{ groupId }}
                      search={{ setup: "access" }}
                      to="/group/$groupId/settings"
                    />
                  }
                  size="sm"
                  title={name}
                />
              )}
            </li>
          ))}
        </List>
      ) : null}
    </div>
  );
}
