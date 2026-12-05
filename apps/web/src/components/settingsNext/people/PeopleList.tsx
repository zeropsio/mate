import { Link } from "@tanstack/react-router";
import type { AccessOperationRow as AccessOperation } from "@t3tools/client-runtime/data";
import { ChevronRightIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
import {
  shownTeam,
  teamCards,
  teamSearchShown,
  type TeamCard,
  type TeamPerson,
  type TeamSendAgain,
  type TeamView,
} from "~/components/settings/teamSettings.logic";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { PersonAvatar } from "~/components/zerops/primitives";

import { memberProjectLine } from "./people.logic";

const NO_OPERATIONS: ReadonlyArray<AccessOperation> = [];
const NO_PRESSES: Readonly<Record<string, TeamSendAgain>> = {};

interface OperationPresses {
  readonly onContinue?: (id: string) => Promise<void>;
  readonly onDelete?: (id: string) => Promise<void>;
}

export function PeopleList({
  groupId,
  organizationName,
  view,
  operations = NO_OPERATIONS,
  presses = NO_PRESSES,
  onSendAgain,
  ...operationPresses
}: OperationPresses & {
  readonly groupId: string;
  readonly organizationName: string;
  readonly view: TeamView;
  readonly operations?: ReadonlyArray<AccessOperation>;
  readonly presses?: Readonly<Record<string, TeamSendAgain>>;
  readonly onSendAgain?: (person: TeamPerson) => void;
}) {
  const [query, setQuery] = useState("");
  const placed = useMemo(
    () => teamCards(view.kind === "people" ? shownTeam(view.people, "") : [], presses, operations),
    [view, presses, operations],
  );
  const shown = useMemo(() => {
    if (view.kind !== "people" || query.trim() === "") return placed.cards;
    const keys = new Set(shownTeam(view.people, query).map(({ key }) => key));
    return placed.cards.filter(({ person }) => keys.has(person.key));
  }, [placed, query, view]);
  const searchShown = view.kind === "people" && teamSearchShown(view.people.length, query);
  const inviteShown = view.kind === "people" && view.invite.length > 0;

  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="settings-next-people">
      <SectionHeader
        action={
          inviteShown ? (
            <Button
              render={
                <Link
                  params={{ groupId }}
                  search={{ setup: "people", invite: true }}
                  to="/group/$groupId/settings"
                />
              }
              size="sm"
            >
              <PlusIcon aria-hidden="true" />
              Invite people
            </Button>
          ) : undefined
        }
        count={view.kind === "people" ? view.count : undefined}
        line={organizationName}
        title="People"
      />
      {searchShown ? (
        <InputGroup className="max-w-80">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search people"
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Search by name or email"
            size="sm"
            type="search"
            value={query}
          />
        </InputGroup>
      ) : null}
      {view.kind === "reading" ? (
        <Loading count={4} label="Reading organization members" shape="rows" />
      ) : view.kind === "unreadable" ? (
        <Failure cause={view.line} />
      ) : (
        <>
          {placed.unplaced.map((operation) => (
            <AccessOperationRow key={operation.id} operation={operation} {...operationPresses} />
          ))}
          {shown.length === 0 ? (
            <EmptyState size="row">
              {query.trim() === "" ? "No people listed." : "Nobody matches your search."}
            </EmptyState>
          ) : (
            <List aria-label="People and invitations" edges render={<ul />}>
              {shown.map((card) => (
                <li key={card.person.key}>
                  <PersonRow
                    card={card}
                    groupId={groupId}
                    {...(onSendAgain === undefined ? {} : { onSendAgain })}
                    {...operationPresses}
                  />
                </li>
              ))}
            </List>
          )}
        </>
      )}
    </div>
  );
}

function PersonRow({
  card,
  groupId,
  onSendAgain,
  ...operationPresses
}: OperationPresses & {
  readonly card: TeamCard;
  readonly groupId: string;
  readonly onSendAgain?: (person: TeamPerson) => void;
}) {
  const { person } = card;
  const projects = memberProjectLine(person.reach);
  const email = person.email === person.name ? null : person.email;
  const details = [projects, card.invited].filter((value) => value !== null).join(" · ");
  const resend = onSendAgain !== undefined && card.offer === "send-again";

  return (
    <>
      <Row
        badges={person.you ? <Badge>You</Badge> : undefined}
        lead={<PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />}
        line={
          email === null && details === "" ? undefined : (
            <>
              {email === null ? null : <span className="block truncate">{email}</span>}
              {details === "" ? null : <span className="block">{details}</span>}
            </>
          )
        }
        lineWraps
        meta={
          <span className="flex items-center gap-2">
            {person.role === "" ? null : <Badge tone="info">{person.role}</Badge>}
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </span>
        }
        pressable
        render={
          <Link
            params={{ groupId }}
            search={{ setup: "people", member: person.key }}
            to="/group/$groupId/settings"
          />
        }
        size="md"
        title={person.name}
      />
      {card.operations.length > 0 || card.trouble !== null || resend ? (
        <div className="grid justify-items-start gap-1 pb-2 ps-14 pe-3">
          {card.operations.map((operation) => (
            <AccessOperationRow
              address={person.email}
              key={operation.id}
              operation={operation}
              {...operationPresses}
            />
          ))}
          {card.trouble === null ? null : <Failure cause={card.trouble} role="alert" size="line" />}
          {resend ? (
            <InlineButton
              aria-busy={card.busy || undefined}
              disabled={card.busy || person.userId === undefined}
              onClick={() => onSendAgain(person)}
            >
              {card.busy ? "Sending again…" : "Send again"}
            </InlineButton>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
