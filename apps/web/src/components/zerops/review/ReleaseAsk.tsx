/**
 * Asking for a release where others have the slide. One person can release: one press asks them.
 * Several can: the press opens a list in the card with whoever released here last ticked, so the
 * usual ask is two presses and anyone may be added or picked instead; its confirm names whom it
 * asks. Once asked, the same press asks somebody else, with Take back beside it. Whoever was asked
 * has a quiet Not now under their own slide. A refusal is said under the press it refused.
 */
import {
  suggestedReleaser,
  type ReleaseAskChoice,
} from "@t3tools/client-runtime/zerops/work/mergedGate";
import { SearchIcon } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import type { ActView } from "~/zerops/act";
import {
  RELEASE_ASK_WORDS as WORDS,
  type ReleaseAskPick,
  type ReleaseAskPress,
} from "~/zerops/useReleaseAsk";

import { PersonAvatar } from "../primitives";

/** Past this many people the list is searched, not only scrolled. */
const SEARCHED_FROM = 9;

/** One act's press: its words, and its cue while HQ answers. */
function ActButton({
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
function ActSaid({ view }: { readonly view: ActView }) {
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

export function ReleaseAsk({ ask }: { readonly ask: ReleaseAskPress }) {
  const { pick, act } = ask;
  // The order the list opened with: nobody moves under the pointer while the reader picks.
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  if (pick !== undefined && order !== null)
    return (
      <PickReleasers
        // Opened anew it is ticked anew: a list left open never comes back with an old tick.
        key={order.join()}
        onClose={() => setOrder(null)}
        order={order}
        pick={pick}
      />
    );
  const alone = pick?.choices.length === 1 ? pick.choices[0] : undefined;
  const asking =
    pick === undefined
      ? undefined
      : alone === undefined
        ? pick.view([], openWords(pick))
        : pick.view([alone.id], oneWords(pick, alone));
  const quiet = ask.kind === "askedOf";
  return (
    <div className="grid gap-2" data-release-ask={ask.kind}>
      <div className="flex justify-center gap-2">
        {pick === undefined || asking === undefined ? null : (
          <ActButton
            className="min-w-0 flex-1"
            disabled={pick.held}
            onClick={() =>
              alone === undefined
                ? setOrder(pick.choices.map(({ id }) => id))
                : pick.onAsk([alone.id])
            }
            variant={ask.kind === "mayAsk" ? "primary" : "outline"}
            view={asking}
          />
        )}
        {act === undefined ? null : (
          <ActButton
            className={quiet || pick !== undefined ? undefined : "flex-1"}
            onClick={act.onPress}
            variant={quiet || pick !== undefined ? "ghost-muted" : "outline"}
            view={act.view}
          />
        )}
      </div>
      {asking === undefined ? null : <ActSaid view={asking} />}
      {act === undefined ? null : <ActSaid view={act.view} />}
    </div>
  );
}

const openWords = (pick: ReleaseAskPick): string =>
  pick.more ? WORDS.openMore : pick.asks === "putLive" ? WORDS.openFirst : WORDS.open;

const oneWords = (pick: ReleaseAskPick, { name, declined }: ReleaseAskChoice): string =>
  declined ? WORDS.oneAgain(name) : pick.more ? WORDS.oneMore(name) : WORDS.one(name, pick.asks);

/** Whom to ask: the suggested one ticked, the rest a tick away. */
function PickReleasers({
  pick,
  order,
  onClose,
}: {
  readonly pick: ReleaseAskPick;
  readonly order: ReadonlyArray<string>;
  readonly onClose: () => void;
}) {
  const [ticked, setTicked] = useState<ReadonlyArray<string>>(() => {
    // Adding to an ask starts from nobody: the first one is asked already.
    const first = pick.more ? undefined : suggestedReleaser(pick.choices);
    return first === undefined ? [] : [first.id];
  });
  const [sent, setSent] = useState<ReadonlyArray<string>>();
  const [query, setQuery] = useState("");
  const can = new Map(pick.choices.map((each) => [each.id, each]));
  const choices = order.flatMap((id) => can.get(id) ?? []);
  const people = choices.filter(({ id }) => ticked.includes(id));
  const ids = people.map(({ id }) => id);
  const view = pick.view(ids, WORDS.confirm(people.map(({ name }) => name)));
  // Everyone it asked now owes an answer: the ask is on the card's line, so the list goes.
  if (sent !== undefined && !sent.some((id) => can.has(id))) onClose();
  const wanted = query.trim().toLowerCase();
  // Whoever is ticked stays in sight: a search never hides whom the press would ask.
  const shown = choices.filter(
    ({ id, name }) => ticked.includes(id) || name.toLowerCase().includes(wanted),
  );
  return (
    <section
      aria-label={pick.asks === "putLive" ? WORDS.whoFirst : WORDS.who}
      className="flex shrink-0 flex-col gap-2"
      data-release-ask="picking"
    >
      <Text render={<h4 />} variant="heading">
        {pick.asks === "putLive" ? WORDS.whoFirst : WORDS.who}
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
                {person.declined ? WORDS.declined : WORDS.last}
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
        <Button disabled={view.busy} onClick={onClose} variant="ghost-muted">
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
