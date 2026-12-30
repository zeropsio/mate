import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import type {
  AccessCandidate,
  GivenLevel,
  ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { Link } from "@tanstack/react-router";
import { PlusIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { AccessOperationRow } from "~/components/settings/AccessOperationRow";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Loading } from "~/components/ui/loading";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { PageBody } from "~/components/ui/page";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { PersonAvatar } from "~/components/zerops/primitives/PersonAvatar";
import {
  ADD_TROUBLE,
  AccessBadge,
  ChipMenu,
  HoverCard,
  useAskFirst,
  type AccessChoice,
  type AccessPick,
} from "~/components/zerops/projects/ProjectAccessChips";
import { cn } from "~/lib/utils";

import { PageRow, PageRows } from "../pageRows";
import {
  accessEveryone,
  FIND_FROM,
  findsPerson,
  placeKey,
  type AccessEveryone,
  type PlaceReach,
} from "./access.logic";

type People = Extract<ProjectAccessRead["people"], { readonly kind: "ready" }>;
type RequestActions = Pick<
  ReturnType<typeof import("~/zerops/useReadAccessRequests").useReadAccessRequests>,
  "busy" | "troubles" | "grant" | "decline" | "retry"
>;

interface GrantActions {
  /** A level or the way out, chosen for one person on one place. */
  readonly onChoose: (projectId: string, person: ProjectPerson, choice: AccessChoice) => void;
  /** People added to one place. */
  readonly onAdd: (projectId: string, picks: ReadonlyArray<AccessPick>) => void;
  readonly onContinue: (id: string) => Promise<void>;
  readonly onDelete: (id: string) => Promise<void>;
  /** Presses being written now, and what a refusal said, by `placeKey`. */
  readonly saving: Pick<ReadonlySet<string>, "has">;
  readonly troubles: Readonly<Record<string, string>>;
}

/**
 * Who has access to the project, its page under the project: asks for access first with their
 * presses, then everybody once, as chips that say something only where a person reaches less or
 * more than the rest (`accessEveryone`), invitations with their state. A chip opens what that
 * person has on each place and, for who may change it, the same menu and writes a place's own
 * people have. A view of `projectAccess`: presses arrive only where HQ offers them.
 */
export function AccessView({
  access,
  grantActions,
  requestActions,
}: {
  readonly access: ProjectAccessRead;
  readonly grantActions?: GrantActions | undefined;
  readonly requestActions?: RequestActions | undefined;
}) {
  const { people, requests } = access;
  const recovery = access.canRecover ? grantActions : undefined;
  return (
    <PageBody data-part="project-access">
      {access.requestFailure === undefined || requestActions === undefined ? null : (
        <Section title="Asks for access">
          <Failure
            action={
              <Button onClick={requestActions.retry} size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause={access.requestFailure}
            size="line"
          />
        </Section>
      )}
      {requests.length > 0 && requestActions ? (
        <AccessRequests actions={requestActions} requests={requests} />
      ) : null}
      {people.kind === "reading" ? (
        // About two lines of chips: what most projects' people take.
        <Loading className="h-20" label="Reading who has access" shape="area" />
      ) : people.kind === "unreadable" ? (
        <Failure cause={people.line} size="line" />
      ) : (
        <Everyone actions={grantActions} activeChanges={access.activeChanges} people={people} />
      )}
      {access.changes.length === 0 ? null : (
        <Card aria-label="Access changes" render={<ul role="list" />} size="rows">
          {access.changes.map(({ operation, person }) => (
            <li className="grid gap-1 px-2.5 py-2" key={operation.id}>
              {person === undefined ? null : <Text variant="heading">{person.name}</Text>}
              <AccessOperationRow
                address={person?.email ?? null}
                operation={operation}
                {...(recovery === undefined
                  ? {}
                  : { onContinue: recovery.onContinue, onDelete: recovery.onDelete })}
              />
            </li>
          ))}
        </Card>
      )}
    </PageBody>
  );
}

function AccessRequests({
  requests,
  actions,
}: {
  readonly requests: ProjectAccessRead["requests"];
  readonly actions: RequestActions;
}) {
  return (
    <Section count={requests.length} title="Asks for access">
      <PageRows>
        {requests.map(({ request, person, place, canGrant, canDecline, grantHeld, granting }) => {
          const name = person?.name ?? "Someone";
          const sending = actions.busy.has(request.id);
          const trouble = actions.troubles[request.id];
          return (
            <PageRow
              end={
                canDecline || canGrant ? (
                  <span className="flex items-center gap-1.5">
                    {canDecline ? (
                      <Button
                        disabled={granting || sending}
                        onClick={() => actions.decline(request)}
                        size="sm"
                        variant="ghost"
                      >
                        Decline
                      </Button>
                    ) : null}
                    {canGrant ? (
                      <Button
                        disabled={grantHeld || sending}
                        onClick={() => actions.grant(request)}
                        size="sm"
                        variant="secondary"
                      >
                        Let them read
                      </Button>
                    ) : null}
                  </span>
                ) : undefined
              }
              key={request.id}
              lead={<PersonAvatar name={name} picture={person?.avatarUrl} size={32} />}
              line={
                trouble === undefined ? (
                  `Asks to read ${place ?? "a place in this project"}`
                ) : (
                  <Failure cause={trouble} role="alert" size="line" />
                )
              }
              title={name}
            />
          );
        })}
      </PageRows>
    </Section>
  );
}

/** Everybody, each once, with the find field over a long list and what a change of theirs said. */
function Everyone({
  people,
  actions,
  activeChanges,
}: {
  readonly people: People;
  readonly actions: GrantActions | undefined;
  readonly activeChanges: ProjectAccessRead["activeChanges"];
}) {
  const everyone = useMemo(() => accessEveryone(people), [people]);
  const [query, setQuery] = useState("");
  const shown = everyone.filter(({ person }) => findsPerson(person, query));
  // Two people of one name are told apart by their e-mail.
  const namesakes = new Set(
    everyone
      .map(({ person }) => person.name)
      .filter((name, index, names) => names.indexOf(name) !== index),
  );
  // What a refusal said, by the person and the place it was about.
  const said = Object.entries(actions?.troubles ?? {}).flatMap(([key, line]) => {
    const place = people.places.find(({ projectId }) => key.startsWith(`${projectId}:`));
    if (place === undefined) return [];
    const who = key.slice(place.projectId.length + 1);
    const person = everyone.find((one) => one.key === who)?.person.name;
    return [
      {
        key,
        line: `${who === ADD_TROUBLE ? "Adding" : (person ?? "A change")} on ${place.label}: ${line}`,
      },
    ];
  });
  const linked = people.places.some(({ view }) => view.kind === "people" && view.invite);
  return (
    <div className="grid min-w-0 gap-4">
      {everyone.length < FIND_FROM ? null : (
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Find a person"
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Find a person"
            type="search"
            value={query}
          />
        </InputGroup>
      )}
      {shown.length === 0 ? (
        <Text render={<p />} variant="description">
          {query.trim() === "" ? "Nobody has access yet." : `Nobody matches “${query.trim()}”.`}
        </Text>
      ) : (
        <ul aria-label="Who has access" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {shown.map((one) => (
            <PersonChip
              actions={actions}
              busy={activeChanges.has(one.person.userId)}
              everyone={one}
              key={one.key}
              label={
                namesakes.has(one.person.name) && one.person.email !== null
                  ? one.person.email
                  : one.person.name
              }
              linked={linked}
            />
          ))}
        </ul>
      )}
      {said.map(({ key, line }) => (
        <Failure cause={line} key={key} role="alert" size="line" />
      ))}
    </div>
  );
}

/** One person: their face, name and what sets them apart; pressed, what they reach on each place. */
function PersonChip({
  everyone: { person, places, note },
  label,
  busy,
  linked,
  actions,
}: {
  readonly everyone: AccessEveryone;
  readonly label: string;
  /** HQ is changing their access: their menus are held. */
  readonly busy: boolean;
  /** Their own Team page opens from here. */
  readonly linked: boolean;
  readonly actions: GrantActions | undefined;
}) {
  const word = busy ? "Saving…" : person.pending ? "Invited" : note;
  return (
    // An invitation is a person not here yet: drawn faint.
    <li className={cn("flex min-w-0 max-w-full", person.pending && "opacity-70")}>
      <Popover>
        <PopoverTrigger
          render={<Button className="max-w-full" shape="round" size="bar" variant="secondary" />}
        >
          <span className="-ms-2 flex">
            <PersonAvatar name={person.name} picture={person.avatarUrl} size={24} />
          </span>
          <span className="truncate" data-part="name">
            {label}
          </span>
          {word === null ? null : (
            <Text render={<span />} variant="meta">
              {word}
            </Text>
          )}
        </PopoverTrigger>
        <PopoverPopup align="start" padding="compact" width="lg">
          <div className="grid gap-2">
            <div className="flex items-start gap-3 px-1">
              <PersonAvatar name={person.name} picture={person.avatarUrl} size={32} />
              <HoverCard person={person} />
            </div>
            <ul aria-label={`What ${person.name} reaches`} className="m-0 grid list-none p-0">
              {places.map((place) => (
                <PlaceLevel
                  actions={actions}
                  busy={busy}
                  key={place.projectId}
                  name={person.name}
                  place={place}
                />
              ))}
            </ul>
            {linked ? (
              <Button
                className="justify-self-start"
                render={
                  <Link params={{ clientUserId: person.key }} to="/settings/team/$clientUserId" />
                }
                size="sm"
                variant="ghost"
              >
                Open {person.name}’s page
              </Button>
            ) : null}
          </div>
        </PopoverPopup>
      </Popover>
    </li>
  );
}

/** One place in a person's card: their level there and, for who may change it, its menu. */
function PlaceLevel({
  place: { projectId, label, person, candidate },
  name,
  busy,
  actions,
}: {
  readonly place: PlaceReach;
  readonly name: string;
  readonly busy: boolean;
  readonly actions: GrantActions | undefined;
}) {
  const held = busy || (person != null && actions?.saving.has(placeKey(projectId, person.key)));
  return (
    <Row
      control={
        person === undefined ? (
          <Text render={<span />} variant="meta">
            Not shown to you
          </Text>
        ) : person === null ? (
          <>
            <Text render={<span />} variant="meta">
              None
            </Text>
            {actions === undefined || candidate === undefined ? null : (
              <GiveAccess
                adding={actions.saving.has(placeKey(projectId, ADD_TROUBLE))}
                busy={busy}
                candidate={candidate}
                onAdd={(picks) => actions.onAdd(projectId, picks)}
                place={label}
              />
            )}
          </>
        ) : (
          <PersonLevel
            busy={held === true}
            name={name}
            onChoose={
              actions === undefined
                ? undefined
                : (choice) => actions.onChoose(projectId, person, choice)
            }
            person={person}
          />
        )
      }
      controlStays
      render={<li />}
      size="sm"
      title={label}
    />
  );
}

/** A person's level on a place and its ⋮, asked first where it takes the reader's own access down. */
function PersonLevel({
  person,
  name,
  busy,
  onChoose,
}: {
  readonly person: ProjectPerson;
  readonly name: string;
  readonly busy: boolean;
  readonly onChoose: ((choice: AccessChoice) => void) | undefined;
}) {
  const { choose, asking } = useAskFirst(person, busy, onChoose);
  return (
    <>
      <AccessBadge busy={busy} level={person.level} />
      {person.change === null || onChoose === undefined ? null : (
        <ChipMenu busy={busy} change={person.change} name={name} onChoose={choose} size="icon-xs" />
      )}
      {asking}
    </>
  );
}

const GIVEN: ReadonlyArray<readonly [Extract<GivenLevel, "read" | "full">, string]> = [
  ["full", "Give full access"],
  ["read", "Give read access"],
];

/** For a place a person reaches none of: the same adding a place's own people offer. */
function GiveAccess({
  candidate,
  place,
  adding,
  busy,
  onAdd,
}: {
  readonly candidate: AccessCandidate;
  readonly place: string;
  readonly adding: boolean;
  readonly busy: boolean;
  readonly onAdd: (picks: ReadonlyArray<AccessPick>) => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Give ${candidate.name} access to ${place}`}
        disabled={adding || busy}
        render={<Button size="icon-xs" variant="ghost" />}
      >
        <PlusIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        {GIVEN.map(([level, words]) => (
          <MenuItem key={level} onClick={() => onAdd([{ candidate, level }])}>
            {words}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}
