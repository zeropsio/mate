/**
 * Asking for a release where others have the slide. One person can release: one press asks them.
 * Several can: the press opens a list in the card with whoever released here last ticked, so the
 * usual ask is two presses and anyone may be added or picked instead; its confirm names whom it
 * asks. Once asked, the same press asks somebody else, with Take back beside it. A refusal is said under the press it refused.
 */
import type { AskChoice } from "@t3tools/client-runtime/zerops/work/mergeAsk";
import { useState } from "react";

import {
  RELEASE_ASK_WORDS as WORDS,
  type ReleaseAskPick,
  type ReleaseAskPress,
} from "~/zerops/useReleaseAsk";

import { ActButton, ActSaid, AskPeople, type AskPeopleWords } from "../AskPeople";

export function ReleaseAsk({ ask }: { readonly ask: ReleaseAskPress }) {
  const { pick, act } = ask;
  // The order the list opened with: nobody moves under the pointer while the reader picks.
  const [order, setOrder] = useState<ReadonlyArray<string> | null>(null);
  if (pick !== undefined && order !== null)
    return (
      <AskPeople
        // Opened anew it is ticked anew: a list left open never comes back with an old tick.
        key={order.join()}
        onClose={() => setOrder(null)}
        order={order}
        pick={pick}
        words={LIST_WORDS[pick.asks]}
      />
    );
  const alone = pick?.choices.length === 1 ? pick.choices[0] : undefined;
  const asking =
    pick === undefined
      ? undefined
      : alone === undefined
        ? pick.view([], openWords(pick))
        : pick.view([alone.id], oneWords(pick, alone));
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
            variant={ask.kind === "mayAsk" ? "primary" : "secondary"}
            view={asking}
          />
        )}
        {act === undefined ? null : (
          <ActButton
            className={pick !== undefined ? undefined : "flex-1"}
            onClick={act.onPress}
            variant="outline"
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

const oneWords = (pick: ReleaseAskPick, { name, declined }: AskChoice): string =>
  declined ? WORDS.oneAgain(name) : pick.more ? WORDS.oneMore(name) : WORDS.one(name, pick.asks);

const LIST_WORDS: Readonly<Record<ReleaseAskPick["asks"], AskPeopleWords>> = {
  release: { who: WORDS.who, last: WORDS.last, confirm: WORDS.confirm },
  putLive: { who: WORDS.whoFirst, last: WORDS.last, confirm: WORDS.confirm },
};
