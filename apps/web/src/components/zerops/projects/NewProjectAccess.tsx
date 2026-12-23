/**
 * The New project page's *Project access*: its name and who can open it in one line
 * (`draftSummary`), *Add people to this project*, which opens the *Add people* card in place, then
 * everyone the project will reach, those whose access can be changed first, one person a row with
 * their level and a ··· to change it.
 *
 * A pure view like `ProjectAccessChips`: the draft (`ProjectAccessDraft`) keeps every choice.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { PlusIcon, SearchIcon, UsersIcon, XIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { EmptyState } from "../../ui/empty";
import { Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../../ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "../../ui/toggle-group";
import { PersonAvatar } from "../primitives";
import { searchEnterPick } from "./accessDraft.logic";
import {
  matches,
  ProjectAccessChips,
  type AccessChoice,
  type AccessPick,
} from "./ProjectAccessChips";
import {
  ACCESS_LEVEL_LINES,
  hasNamesake,
  type AccessCandidate,
  type GivenLevel,
  type ProjectPeopleView,
  type ProjectPerson,
} from "@t3tools/client-runtime/zerops/projectPeople";
import { Text } from "~/components/ui/text";

export function NewProjectAccess({
  label,
  addLabel = "Add people to this project",
  marked = false,
  summary,
  view,
  onChoose,
  onAdd,
}: {
  readonly label: string;
  /** What *Add people* says: to this project, or to this Mate. */
  readonly addLabel?: string;
  /** Its title led by a mark, as the sections beside it are. */
  readonly marked?: boolean;
  /** Who can open it, in words; `null` while the people are still read. */
  readonly summary: { readonly line: string; readonly changes: string | null } | null;
  readonly view: ProjectPeopleView;
  readonly onChoose: (person: ProjectPerson, choice: AccessChoice) => void;
  readonly onAdd: (picks: ReadonlyArray<AccessPick>) => void;
}) {
  const [adding, setAdding] = useState(false);
  // Whose access can be changed here stands first, over those whose role gives it to them.
  const ordered = useMemo<ProjectPeopleView>(
    () =>
      view.kind === "people"
        ? {
            ...view,
            people: [
              ...view.people.filter(({ change }) => change !== null),
              ...view.people.filter(({ change }) => change === null),
            ],
          }
        : view,
    [view],
  );
  const candidates = view.kind === "people" && view.invite ? view.candidates : [];
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-3"
      data-zerops-surface="new-project-access"
    >
      <SectionHeader
        level={3}
        line={
          summary === null ? undefined : (
            <span data-zerops-access="line">
              {summary.line}
              {summary.changes === null ? null : (
                <span className="text-foreground"> · {summary.changes}</span>
              )}
            </span>
          )
        }
        mark={marked ? <UsersIcon aria-hidden className="size-4" /> : undefined}
        title={label}
      />
      {/* The press, or the Add people card, over the people, 24 px apart. */}
      <div className="flex flex-col gap-6">
        {candidates.length === 0 ? null : adding ? (
          <AddPeopleCard
            candidates={candidates}
            onAdd={(picks) => {
              setAdding(false);
              onAdd(picks);
            }}
            onClose={() => setAdding(false)}
          />
        ) : (
          <Button
            className="self-start"
            data-zerops-surface="add-access"
            onClick={() => setAdding(true)}
            size="md"
            variant="secondary"
          >
            <PlusIcon aria-hidden="true" />
            {addLabel}
          </Button>
        )}
        <ProjectAccessChips heading={false} label={label} onChoose={onChoose} rows view={ordered} />
      </div>
    </section>
  );
}

/**
 * *Add people*: a search over the organization's people who reach none of the project yet, each
 * found person given Read or Full, then *Add*. Nobody is listed before something is typed.
 */
function AddPeopleCard({
  candidates,
  onAdd,
  onClose,
}: {
  readonly candidates: ReadonlyArray<AccessCandidate>;
  readonly onAdd: (picks: ReadonlyArray<AccessPick>) => void;
  readonly onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [ticked, setTicked] = useState<Readonly<Record<string, GivenLevel>>>({});
  const titleId = useId();
  const typed = query.trim();
  const shown = useMemo(
    () => (typed === "" ? [] : candidates.filter((candidate) => matches(candidate, typed))),
    [candidates, typed],
  );
  const picks = candidates.flatMap((candidate) => {
    const level = ticked[candidate.clientUserId];
    return level === undefined ? [] : [{ candidate, level }];
  });
  const pick = (clientUserId: string, level: GivenLevel | undefined) =>
    setTicked((held) => {
      const { [clientUserId]: _was, ...rest } = held;
      return level === undefined ? rest : { ...rest, [clientUserId]: level };
    });
  return (
    <Card
      aria-labelledby={titleId}
      data-zerops-surface="add-people"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
      role="group"
      size="md"
    >
      <SectionHeader
        action={
          <Button
            aria-label="Close"
            className="-me-0.5"
            onClick={onClose}
            size="icon-xs"
            variant="ghost"
          >
            <XIcon aria-hidden="true" />
          </Button>
        }
        level={3}
        // The card is named by its title alone, not by the Close beside it.
        title={<span id={titleId}>Add people</span>}
      />
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search people"
          autoFocus
          onChange={(event) => setQuery(event.currentTarget.value)}
          // Enter here never sends the form around the card (Create): it gives the first found
          // person not yet given access Read, or does nothing.
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            // A held Enter, or one that ends a composition, picks nobody more.
            if (event.repeat || event.nativeEvent.isComposing) return;
            const first = searchEnterPick(shown, ticked);
            if (first !== undefined) pick(first, "read");
          }}
          placeholder="Search by name or email"
          type="search"
          value={query}
        />
      </InputGroup>
      {typed === "" ? null : shown.length === 0 ? (
        <EmptyState size="row">Nobody matches “{typed}”.</EmptyState>
      ) : (
        <ul aria-label="People in the organization" className="m-0 flex flex-col">
          {shown.map((candidate) => {
            const level = ticked[candidate.clientUserId];
            const email = hasNamesake(candidate, candidates) ? candidate.email : null;
            return (
              <Row
                badges={
                  <Text variant="meta">
                    {candidate.pending ? `${candidate.role} · invited` : candidate.role}
                  </Text>
                }
                control={
                  <ToggleGroup
                    aria-label={`Access for ${candidate.name}${email === null ? "" : `, ${email}`}`}
                    onValueChange={(value) => {
                      const next = value[0];
                      pick(
                        candidate.clientUserId,
                        next === "read" || next === "full" ? next : undefined,
                      );
                    }}
                    size="segmented-sm"
                    value={level === undefined ? [] : [level]}
                    variant="segmented"
                  >
                    <ToggleGroupItem value="read">Read</ToggleGroupItem>
                    <ToggleGroupItem value="full">Full</ToggleGroupItem>
                  </ToggleGroup>
                }
                controlStays
                key={candidate.clientUserId}
                lead={
                  <PersonAvatar name={candidate.name} picture={candidate.avatarUrl} size={20} />
                }
                line={email}
                lineWraps
                picked={level !== undefined}
                render={<li />}
                size="sm"
                title={candidate.name}
              />
            );
          })}
        </ul>
      )}
      {picks.length === 0 && typed === "" ? null : (
        // What Read and Full give, in caption, the word first.
        <dl
          aria-label="What Read and Full give"
          className="m-0 flex flex-col gap-0.5 text-caption leading-4.25"
        >
          {(["read", "full"] as const).map((one) => (
            <div key={one}>
              <dt className="me-1 inline font-semibold text-foreground">
                {one === "read" ? "Read" : "Full"}
              </dt>
              <dd className="m-0 inline text-muted-foreground">{ACCESS_LEVEL_LINES[one]}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button disabled={picks.length === 0} onClick={() => onAdd(picks)} size="sm">
          {picks.length === 0
            ? "Add people"
            : oneOrMany(picks.length, "Add 1 person", `Add ${String(picks.length)} people`)}
        </Button>
      </div>
    </Card>
  );
}

/** The section shut: how many it reaches (`draftReach`), the people a press that opens it. */
export function NewProjectReach({
  reach,
  onOpen,
}: {
  readonly reach: { readonly who: string; readonly rest: string } | null;
  readonly onOpen: (() => void) | undefined;
}) {
  if (reach === null) return null;
  return (
    <>
      <InlineButton aria-expanded={false} onClick={onOpen} tone="plain">
        {reach.who}
      </InlineButton>
      {reach.rest}
    </>
  );
}
