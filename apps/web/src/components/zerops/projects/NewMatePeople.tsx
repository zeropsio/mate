/**
 * Who can work with a new Mate, as a press beside its Add: their faces and how many, over the card
 * that changes it. The card lists the people who can, each with their level and its menu, then the
 * rest of the organization, each given Read or Full at once. A row keeps its place while the card is
 * open, whatever is given or taken on it, and its group too: nobody moves under the hand.
 *
 * A pure view like `ProjectAccessChips`: the draft (`ProjectAccessDraft`) keeps every choice.
 */
import type { AccessCandidate, ProjectPerson } from "@t3tools/client-runtime/zerops/projectPeople";
import { countWords } from "@t3tools/shared/listWords";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { List } from "~/components/ui/list";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

import { PersonAvatar, PersonAvatarStack } from "../primitives";
import {
  PersonAccessRow,
  GIVEN_LEVELS,
  LEVEL_WORDS,
  matches,
  type ProjectAccessChips,
} from "./ProjectAccessChips";

type AccessProps = ComponentProps<typeof ProjectAccessChips>;

export type PeopleAnchor = ComponentProps<typeof PopoverPopup>["anchor"];

/** The faces the press shows before its count. */
const FACES = 3;

export function NewMatePeople({
  view,
  mate,
  organization,
  anchor,
  onChoose,
  onAdd,
}: Required<Pick<AccessProps, "view" | "onChoose" | "onAdd">> & {
  /** The Mate as its words name it: its name, or "this Mate". */
  readonly mate: string;
  readonly organization: string | null;
  /** The line it stands on, which its card is as wide as. */
  readonly anchor: PeopleAnchor;
}) {
  // Those whose access can change first: an organization's admins reach it whatever is chosen.
  const people =
    view.kind === "people"
      ? [
          ...view.people.filter((person) => person.change !== null),
          ...view.people.filter((person) => person.change === null),
        ]
      : [];
  const openers = people.filter((person) => person.level !== "hidden");
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            aria-label={`Who can work with ${mate}${view.kind === "people" ? `: ${countWords(openers.length, "person", "people")}` : ""}`}
            className="flex-none"
            data-zerops-surface="new-mate-people"
            size="md"
            variant="ghost-muted"
          />
        }
      >
        {view.kind === "people" ? (
          <>
            <PersonAvatarStack people={openers.slice(0, FACES)} shown={FACES} size={24} />
            <span className="text-foreground tabular-nums">{openers.length}</span>
          </>
        ) : view.kind === "reading" ? (
          <span className="flex -space-x-1.5">
            {["first", "second", "third"].map((seat) => (
              <Skeleton className="size-6" key={seat} shape="pill" />
            ))}
          </span>
        ) : (
          <PersonAvatar nobody size={24} />
        )}
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup align="end" anchor={anchor} collisionPadding={16} padding="none" width="anchor">
        {view.kind === "people" ? (
          <PeopleCard
            candidates={view.invite ? view.candidates : []}
            mate={mate}
            onAdd={onAdd}
            onChoose={onChoose}
            organization={organization}
            people={people}
          />
        ) : view.kind === "unreadable" ? (
          <div className="p-4">
            <Failure cause={view.line} size="line" />
          </div>
        ) : (
          <div className="grid gap-3 p-4">
            {["first", "second", "third"].map((seat) => (
              <Skeleton className="h-5" key={seat} />
            ))}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}

/** Someone listed: who they are, whether they reach it now and as what. */
interface Listed {
  readonly id: string;
  readonly person: ProjectPerson | undefined;
  readonly candidate: AccessCandidate | undefined;
}

function PeopleCard({
  people,
  candidates,
  mate,
  organization,
  onChoose,
  onAdd,
}: Required<Pick<AccessProps, "onChoose" | "onAdd">> & {
  readonly people: ReadonlyArray<ProjectPerson>;
  readonly candidates: ReadonlyArray<AccessCandidate>;
  readonly mate: string;
  readonly organization: string | null;
}) {
  const [query, setQuery] = useState("");
  // Each group as the card opened: what is given or taken on a row leaves it where it stands.
  const [opened] = useState(() => ({
    can: people.map((person) => person.key),
    others: candidates.map((candidate) => candidate.clientUserId),
    // Whom a taken row names, once neither list holds them as they were.
    known: new Map<string, AccessCandidate>([
      ...people.map((person) => [person.key, { ...person, clientUserId: person.key }] as const),
      ...candidates.map((candidate) => [candidate.clientUserId, candidate] as const),
    ]),
  }));
  const listed = (ids: ReadonlyArray<string>): ReadonlyArray<Listed> =>
    ids
      .map((id) => ({
        id,
        person: people.find((person) => person.key === id),
        candidate: candidates.find((one) => one.clientUserId === id) ?? opened.known.get(id),
      }))
      .filter(({ candidate }) => candidate !== undefined && matches(candidate, query));
  const can = listed(opened.can);
  const others = listed(opened.others);
  const given = ({ id, person, candidate }: Listed) =>
    candidate === undefined ? null : (
      <Row
        className="min-h-9 py-1"
        control={
          // One choice, its two answers the same width on every row; the picked one pressed again
          // takes it back.
          <ToggleGroup
            aria-label={`Access for ${candidate.name}`}
            onValueChange={([level]) => {
              if (level === "read" || level === "full") onAdd([{ candidate, level }]);
              else if (person !== undefined) onChoose(person, "remove");
            }}
            value={person?.level === "read" || person?.level === "full" ? [person.level] : []}
          >
            {GIVEN_LEVELS.map((level) => (
              <Toggle className="w-12" key={level} size="segmented-sm" value={level}>
                {LEVEL_WORDS[level]}
              </Toggle>
            ))}
          </ToggleGroup>
        }
        controlStays
        key={id}
        lead={<PersonAvatar name={candidate.name} picture={candidate.avatarUrl} size={20} />}
        render={<li />}
        size="sm"
        title={candidate.name}
      />
    );
  return (
    <div className="flex max-h-98 min-h-0 flex-col" ref={holdHeight}>
      <div className="p-3 pb-1">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search people"
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              // The card stands over the dialog's form: Enter here adds no Mate.
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder="Search by name or email"
            size="sm"
            type="search"
            value={query}
          />
        </InputGroup>
      </div>
      <ScrollArea scrollFade>
        <div className="flex flex-col gap-3 px-1.5 pt-1 pb-3">
          {can.length + others.length === 0 ? (
            <EmptyState size="row">{`Nobody matches “${query.trim()}”.`}</EmptyState>
          ) : null}
          {can.length === 0 ? null : (
            <PeopleGroup label={`Can work with ${mate}`}>
              {can.map((row) => {
                const { person } = row;
                return person === undefined ? (
                  given(row)
                ) : (
                  <PersonAccessRow
                    busy={false}
                    key={row.id}
                    linked={false}
                    onChoose={(choice) => onChoose(person, choice)}
                    person={person}
                  />
                );
              })}
            </PeopleGroup>
          )}
          {others.length === 0 ? null : (
            <PeopleGroup
              label={
                organization === null ? "Others in the organization" : `Others in ${organization}`
              }
            >
              {others.map(given)}
            </PeopleGroup>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

/** The card keeps the height it opened with: a search that leaves two rows moves nothing. */
const holdHeight = (card: HTMLElement | null) => {
  if (card !== null) card.style.minHeight = `${String(card.offsetHeight)}px`;
};

function PeopleGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ComponentProps<typeof List>["children"];
}) {
  return (
    <section aria-label={label} className="flex flex-col gap-0.5">
      <Text className="px-3 pt-1" render={<h3 />} variant="label">
        {label}
      </Text>
      <ul className="m-0 flex list-none flex-col p-0">{children}</ul>
    </section>
  );
}
