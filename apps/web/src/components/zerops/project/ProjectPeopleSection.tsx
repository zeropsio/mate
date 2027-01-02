import type { AccessTableView } from "@t3tools/client-runtime/zerops/accessTable";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { useProjectInvite } from "~/components/settingsNext/access/useProjectInvite";
import { Button } from "~/components/ui/button";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { useIsMobile } from "~/hooks/useMediaQuery";

import { PersonAvatar } from "../primitives";
import { ProjectPeopleRead, useAccessChanges } from "../projects/ProjectPeople";
import { ProjectLinksRow } from "./ProjectLinksRow";
import { ACCESS_TITLE, AccessHelp } from "./projectHelp";
import { peopleCount } from "./projectSetup.logic";

/**
 * The project page's Who has access: how many reach the project at its heading, *Invite* for who
 * may invite, then one row of everybody's faces (as many as stand, then "+N"), how many have not
 * joined yet at its end, which opens the access page; then Public links, only where some page has
 * one. Where Zerops shows nobody, the row says why.
 */
export function ProjectPeopleSection({ groupId }: { readonly groupId: string }) {
  return (
    <ProjectPeopleRead groupId={groupId}>
      {(view) => <PeopleSection groupId={groupId} view={view} />}
    </ProjectPeopleRead>
  );
}

function PeopleSection({
  groupId,
  view,
}: {
  readonly groupId: string;
  readonly view: AccessTableView;
}) {
  const invitation = useProjectInvite(groupId, useAccessChanges().writable);
  const phone = useIsMobile();
  const counted = peopleCount(view);
  const people = view.kind === "table" ? view.rows : [];
  return (
    <Section
      action={
        invitation.open === undefined ? undefined : (
          <Button onClick={invitation.open} size="sm" variant="secondary">
            <PlusIcon aria-hidden="true" />
            Invite
          </Button>
        )
      }
      aria-busy={view.kind === "reading" ? "true" : undefined}
      count={counted?.count}
      data-zerops-surface="project-people"
      help={<AccessHelp />}
      title={ACCESS_TITLE}
    >
      <PageRows>
        <PageRow
          end={
            <>
              {counted === null || counted.invited === 0 ? null : (
                <Text className="whitespace-nowrap" render={<span />} variant="description">
                  {`${String(counted.invited)} invited`}
                </Text>
              )}
              <RowOpens />
            </>
          }
          render={
            <Link params={{ groupId }} search={{ tab: "access" }} to="/group/$groupId/settings" />
          }
          title={
            view.kind === "unreadable" ? (
              <Text variant="remark">{view.line}</Text>
            ) : counted === null ? (
              <Skeleton className="h-6 w-48" />
            ) : people.length === 0 ? (
              <Text variant="remark">Nobody yet</Text>
            ) : (
              <Faces people={people} shown={phone ? FACES_ON_PHONE : FACES_SHOWN} />
            )
          }
        />
        <ProjectLinksRow groupId={groupId} />
      </PageRows>
      {invitation.dialog}
    </Section>
  );
}

/** Everybody by face, side by side while they fit the row; past that, how many more. */
function Faces({
  people,
  shown,
}: {
  readonly people: Extract<AccessTableView, { readonly kind: "table" }>["rows"];
  readonly shown: number;
}) {
  const more = people.length - shown;
  return (
    <span className="flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
      {people.slice(0, shown).map((person) => (
        <PersonAvatar key={person.key} name={person.name} picture={person.avatarUrl} size={24} />
      ))}
      {more <= 0 ? null : <Text variant="meta">+{more}</Text>}
    </span>
  );
}

/** How many faces stand for who has access before "+N" says the rest: as many as a row holds. */
const FACES_SHOWN = 24;
const FACES_ON_PHONE = 6;
