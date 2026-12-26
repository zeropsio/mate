/**
 * The list a person picks from when they ask others for what those may do and they may not: a
 * release (`ReleaseAsk`), or a change's merge (`ChangeCard`). With one possible person its host
 * skips it and its press carries the name.
 */
import { suggestedChoice, type AskChoice } from "@t3tools/client-runtime/zerops/work/mergeAsk";
import { SearchIcon } from "lucide-react";
import { useEffect, useState, type ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { ActView } from "~/zerops/act";

import { PersonAvatar } from "./primitives";

/** Past this many people the list is searched, not only scrolled. */
const SEARCHED_FROM = 9;

/** One act's press: its words, and its cue while HQ answers. */
export function ActButton({
  view,
  disabled = false,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & { readonly view: ActView }) {
  return (
    <Button {...props} aria-busy={view.busy || undefined} disabled={view.busy || disabled}>
      {view.cue ? <Spinner size="xs" /> : null}
      <span className="min-w-0 truncate">{view.word}</span>
    </Button>
  );
}

/** What an act says beside its press: its refusal, or whose wait it is. */
export function ActSaid({ view }: { readonly view: ActView }) {
  return (
    <>
      {view.failure === null ? null : <Failure cause={view.failure} size="line" />}
      {view.line === null ? null : (
        <Text render={<p />} variant="remark">
          {view.line}
        </Text>
      )}
    </>
  );
}

/** What the list says of the act it asks for. */
export interface AskPeopleWords {
  readonly who: string;
  /** Beside the one who did it here last. */
  readonly last: string;
  /** The confirm, naming whom it asks. */
  readonly confirm: (names: ReadonlyArray<string>) => string;
}

/** Whom the list may ask, and how its press stands. */
export interface AskPeoplePick {
  /** Whom to offer; who is asked leaves it. */
  readonly choices: ReadonlyArray<AskChoice>;
  /** Somebody is asked already: the list opens with nobody ticked. */
  readonly more: boolean;
  /** Another press of the same thing is under way. */
  readonly held: boolean;
  /** How asking these people stands, its press saying `word` while nothing is under way. */
  readonly view: (ids: ReadonlyArray<string>, word: string) => ActView;
  readonly onAsk: (ids: ReadonlyArray<string>) => void;
}

const WORDS = {
  cancel: "Cancel",
  declined: "Said not now",
  search: "Search people",
  noMatch: (query: string) => `Nobody matches “${query}”.`,
} as const;

/**
 * Whom to ask, for a release or a merge: the suggested one ticked, the rest a tick away. Its host
 * keys it by `order`, so opened anew it is ticked anew.
 */
export function AskPeople({
  words,
  pick,
  order,
  onClose,
}: {
  readonly words: AskPeopleWords;
  readonly pick: AskPeoplePick;
  /** The order it opened with: nobody moves under the pointer while the reader picks. */
  readonly order: ReadonlyArray<string>;
  readonly onClose: () => void;
}) {
  const [ticked, setTicked] = useState<ReadonlyArray<string>>(() => {
    // Adding to an ask starts from nobody: the first one is asked already.
    const first = pick.more ? undefined : suggestedChoice(pick.choices);
    return first === undefined ? [] : [first.id];
  });
  const [sent, setSent] = useState<ReadonlyArray<string>>();
  const [query, setQuery] = useState("");
  const can = new Map(pick.choices.map((each) => [each.id, each]));
  const choices = order.flatMap((id) => can.get(id) ?? []);
  const people = choices.filter(({ id }) => ticked.includes(id));
  const ids = people.map(({ id }) => id);
  const view = pick.view(ids, words.confirm(people.map(({ name }) => name)));
  // Everyone it asked now owes an answer: the ask is on the card's line, so the list goes.
  const asked = sent !== undefined && !sent.some((id) => can.has(id));
  useEffect(() => {
    if (asked) onClose();
  }, [asked, onClose]);
  const wanted = query.trim().toLowerCase();
  // Whoever is ticked stays in sight: a search never hides whom the press would ask.
  const shown = choices.filter(
    ({ id, name }) => ticked.includes(id) || name.toLowerCase().includes(wanted),
  );
  return (
    <section
      aria-label={words.who}
      className="flex w-full shrink-0 flex-col gap-2"
      data-ask-people=""
    >
      <Text render={<h4 />} variant="heading">
        {words.who}
      </Text>
      {order.length < SEARCHED_FROM ? null : (
        <Input
          aria-label={WORDS.search}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={`${WORDS.search}…`}
          size="sm"
          type="search"
          value={query}
        />
      )}
      <ul className="flex max-h-56 flex-col overflow-y-auto">
        {shown.map((person) => (
          <li className="flex min-h-9 min-w-0 items-center gap-2" key={person.id}>
            <Label className="min-w-0 flex-1 self-stretch">
              <Checkbox
                checked={ticked.includes(person.id)}
                disabled={view.busy}
                onCheckedChange={(checked) =>
                  setTicked((now) =>
                    checked ? [...now, person.id] : now.filter((id) => id !== person.id),
                  )
                }
              />
              <PersonAvatar name={person.name} picture={person.picture} size={20} />
              <span className="min-w-0 truncate">{person.name}</span>
            </Label>
            {person.declined || person.last ? (
              <Text className="shrink-0" variant="remark">
                {person.declined ? WORDS.declined : words.last}
              </Text>
            ) : null}
          </li>
        ))}
      </ul>
      {shown.some(({ name }) => name.toLowerCase().includes(wanted)) ? null : (
        <EmptyState mark={<SearchIcon aria-hidden="true" />} size="row">
          {WORDS.noMatch(query.trim())}
        </EmptyState>
      )}
      <ActSaid view={view} />
      <div className="flex justify-end gap-2">
        <Button disabled={view.busy} onClick={onClose} variant="outline">
          {WORDS.cancel}
        </Button>
        <ActButton
          className="min-w-0"
          disabled={pick.held || people.length === 0}
          onClick={() => {
            setSent(ids);
            pick.onAsk(ids);
          }}
          variant="primary"
          view={view}
        />
      </div>
    </section>
  );
}
