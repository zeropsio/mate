import type { ProjectAccessRead } from "@t3tools/client-runtime/data/projections/project";
import { RequestsHelp } from "~/components/zerops/project/projectHelp";
import type {
  AccessCandidate,
  GivenLevel,
  ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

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
 * people have. For who may add people, a quiet Add after the chips opens the members who reach none
 * of the project, each picked into the same card. A view of `projectAccess`: presses arrive only where HQ offers them.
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
  const { people, requests, lateAnswers } = access;
  const recovery = access.canRecover ? grantActions : undefined;
  return (
    <PageBody data-part="project-access">
      {access.requestFailure === undefined || requestActions === undefined ? null : (
        <Section help={<RequestsHelp />} title="Asks for access">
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
      {(lateAnswers.length > 0 || requests.length > 0) && requestActions ? (
        <AccessRequests actions={requestActions} late={lateAnswers} requests={requests} />
      ) : null}
      {people.kind === "reading" ? (
        // About two lines of chips: what most projects' people take.
        <Loading className="h-20" label="Reading who has access" shape="area" />
      ) : people.kind === "unreadable" ? (
        <Failure cause={people.line} size="line" />
      ) : (
        <AccessPeople actions={grantActions} activeChanges={access.activeChanges} people={people} />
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
  late,
  actions,
}: {
  readonly requests: ProjectAccessRead["requests"];
  readonly late: ProjectAccessRead["lateAnswers"];
  readonly actions: RequestActions;
}) {
  return (
    <Section
      {...(requests.length > 0 ? { count: requests.length } : {})}
      help={<RequestsHelp />}
      title="Asks for access"
    >
      {/* The row that would say it is gone. */}
      {late.map(({ id, words }) => (
        <Text key={id} render={<p />} role="status" variant="note">
          {words}
        </Text>
      ))}
      {requests.length === 0 ? null : (
        <PageRows>
          {requests.map(({ request, person, place, canGrant, canDecline, grantHeld, granting }) => {
            const name = person?.name ?? "Someone";
            const sending = actions.busy.has(request.id);
            const trouble = actions.troubles[request.id];
            return (
              <div className="scroll-mt-4" id={`read-ask-${request.id}`} key={request.id}>
                <PageRow
                  fix={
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
              </div>
            );
          })}
        </PageRows>
      )}
    </Section>
  );
}

/**
 * Everybody, each once, with the find field over a long list and what a change of theirs said. For
 * who may add people, a quiet Add after them opens the members who reach none of the project; the
 * find field finds those too, after the others.
 */
export function AccessPeople({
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
  const linked = people.places.some(({ view }) => view.kind === "people" && view.invite);
  const inside = everyone.filter(({ person }) => person !== null);
  // Only who may add people is shown whom they could add.
  const outside =
    linked && actions !== undefined ? everyone.filter(({ person }) => person === null) : [];
  const finding = query.trim() !== "";
  const shown = (finding ? [...inside, ...outside] : inside).filter(({ face }) =>
    findsPerson(face, query),
  );
  // Two people of one name are told apart by their e-mail.
  const names = everyone.map(({ face }) => face.name);
  const namesakes = new Set(names.filter((name, index) => names.indexOf(name) !== index));
  const labelOf = ({ face }: AccessEveryone) =>
    namesakes.has(face.name) && face.email !== null ? face.email : face.name;
  // What a refusal said, by the person and the place it was about.
  const said = Object.entries(actions?.troubles ?? {}).flatMap(([key, line]) => {
    const place = people.places.find(({ projectId }) => key.startsWith(`${projectId}:`));
    if (place === undefined) return [];
    const who = key.slice(place.projectId.length + 1);
    const person = everyone.find((one) => one.key === who)?.face.name;
    return [
      {
        key,
        line: `${who === ADD_TROUBLE ? "Adding" : (person ?? "A change")} on ${place.label}: ${line}`,
      },
    ];
  });
  const card = (one: AccessEveryone) => (
    <PersonCard
      actions={actions}
      busy={activeChanges.has(one.face.userId)}
      everyone={one}
      linked={linked}
    />
  );
  return (
    <div className="grid min-w-0 gap-4">
      {inside.length < FIND_FROM ? null : <FindPerson onChange={setQuery} value={query} />}
      {shown.length === 0 && (finding || outside.length === 0) ? (
        <Text render={<p />} variant="description">
          {finding ? `Nobody matches “${query.trim()}”.` : "Nobody has access yet."}
        </Text>
      ) : (
        <ul aria-label="Who has access" className="m-0 flex list-none flex-wrap gap-2 p-0">
          {shown.map((one) => (
            <PersonChip
              busy={activeChanges.has(one.face.userId)}
              card={card(one)}
              everyone={one}
              key={one.key}
              label={labelOf(one)}
            />
          ))}
          {outside.length === 0 || finding ? null : (
            <li className="flex">
              <AddPerson card={card} everyone={everyone} labelOf={labelOf} outside={outside} />
            </li>
          )}
        </ul>
      )}
      {said.map(({ key, line }) => (
        <Failure cause={line} key={key} role="alert" size="line" />
      ))}
    </div>
  );
}

function FindPerson({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        aria-label="Find a person"
        onChange={(event) => onChange(event.currentTarget.value)}
        placeholder="Find a person"
        type="search"
        value={value}
      />
    </InputGroup>
  );
}

/** One person: their face, name and what sets them apart; pressed, their card. */
function PersonChip({
  everyone: { face, person, note },
  label,
  busy,
  card,
}: {
  readonly everyone: AccessEveryone;
  readonly label: string;
  /** HQ is changing their access. */
  readonly busy: boolean;
  readonly card: ReactNode;
}) {
  const word = busy ? "Saving…" : person !== null && face.pending ? "Invited" : note;
  return (
    // An invitation, or somebody who reaches none of it, is drawn faint.
    <li
      className={cn("flex min-w-0 max-w-full", (face.pending || person === null) && "opacity-70")}
    >
      <Popover>
        <PopoverTrigger
          render={<Button className="max-w-full" shape="round" size="bar" variant="secondary" />}
        >
          <span className="-ms-2 flex">
            <PersonAvatar name={face.name} picture={face.avatarUrl} size={24} />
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
          {card}
        </PopoverPopup>
      </Popover>
    </li>
  );
}

/** Who a person is and their level on each place, with the menus and adding of who may change it. */
function PersonCard({
  everyone: { key, face, person, places },
  busy,
  linked,
  actions,
}: {
  readonly everyone: AccessEveryone;
  /** HQ is changing their access: their menus are held. */
  readonly busy: boolean;
  /** Their own Team page opens from here. */
  readonly linked: boolean;
  readonly actions: GrantActions | undefined;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-start gap-3 px-1">
        <PersonAvatar name={face.name} picture={face.avatarUrl} size={32} />
        {person === null ? (
          <div className="grid min-w-0 gap-0.5">
            <Text render={<span />} variant="heading">
              {face.name}
            </Text>
            {face.email === null || face.email === face.name ? null : (
              <Text render={<span />} variant="note">
                {face.email}
              </Text>
            )}
            <Text render={<span />} variant="note">
              {face.pending ? `${face.role}, invited` : face.role}
            </Text>
          </div>
        ) : (
          <HoverCard person={person} />
        )}
      </div>
      <ul aria-label={`What ${face.name} reaches`} className="m-0 grid list-none p-0">
        {places.map((place) => (
          <PlaceLevel
            actions={actions}
            busy={busy}
            key={place.projectId}
            name={face.name}
            place={place}
          />
        ))}
      </ul>
      {linked ? (
        <Button
          className="justify-self-start"
          render={<Link params={{ clientUserId: key }} to="/settings/team/$clientUserId" />}
          size="sm"
          variant="ghost"
        >
          Open {face.name}’s page
        </Button>
      ) : null}
    </div>
  );
}

/**
 * After the chips: the members who reach none of the project, a find field over a long list;
 * picking one opens the card their chip would, where access is given place by place.
 */
function AddPerson({
  outside,
  everyone,
  labelOf,
  card,
}: {
  readonly outside: ReadonlyArray<AccessEveryone>;
  /** Everybody: a person picked stays shown once they are given access. */
  readonly everyone: ReadonlyArray<AccessEveryone>;
  readonly labelOf: (one: AccessEveryone) => string;
  readonly card: (one: AccessEveryone) => ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const shown = outside.filter(({ face }) => findsPerson(face, query));
  const one = picked === null ? undefined : everyone.find(({ key }) => key === picked);
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) return;
        setPicked(null);
        setQuery("");
      }}
    >
      <PopoverTrigger
        aria-label="Give someone in the organization access"
        render={<Button shape="round" size="bar" variant="ghost" />}
      >
        <PlusIcon aria-hidden="true" />
        Add
      </PopoverTrigger>
      <PopoverPopup align="start" padding="compact" width="lg">
        {one === undefined ? (
          <div className="grid gap-2">
            {outside.length < FIND_FROM ? null : <FindPerson onChange={setQuery} value={query} />}
            {shown.length === 0 ? (
              <Text className="px-1" render={<p />} variant="description">
                {`Nobody matches “${query.trim()}”.`}
              </Text>
            ) : (
              <ul aria-label="Members without access" className="m-0 grid list-none p-0">
                {shown.map((other) => (
                  <li key={other.key}>
                    <Row
                      lead={
                        <PersonAvatar
                          name={other.face.name}
                          picture={other.face.avatarUrl}
                          size={24}
                        />
                      }
                      line={other.face.pending ? `${other.face.role}, invited` : other.face.role}
                      onPress={() => setPicked(other.key)}
                      pressable
                      size="sm"
                      title={labelOf(other)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="grid gap-1">
            <Button
              className="justify-self-start"
              onClick={() => setPicked(null)}
              size="sm"
              variant="ghost"
            >
              <ChevronLeftIcon aria-hidden="true" />
              Everyone without access
            </Button>
            {card(one)}
          </div>
        )}
      </PopoverPopup>
    </Popover>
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
