/**
 * The Mates whose conversation the person may open now, and which of them they likely open next
 * (`likelyConversations`): what is read ahead of a press, and whose limits Usage reads.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  hqMateAddressAtom,
  mateAttentionAtom,
  shownHqPersonFactsAtom,
  shownMateVisibilityAtom,
} from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { Atom } from "effect/reactivity";

import { hqMainChatsAtom } from "../state/zerops";
import type { AheadConversation } from "./conversationsAhead.logic";

/** The Mates whose conversation the person may open now, asking nothing of any Mate. */
export const openableMates = Atom.family((opened: string) => {
  const lately = opened.split(",");
  return Atom.make((get): ReadonlyArray<AheadConversation> => {
    const facts = get(shownHqPersonFactsAtom);
    return Object.entries(get(hqMainChatsAtom)).flatMap(([projectId, { chat }]) => {
      const mine = facts[projectId]?.mine === true;
      if (chat === undefined || (!mine && !lately.includes(projectId))) return [];
      if (!mayRead(get, projectId)) return [];
      const { attention, unseen } = get(mateAttentionAtom(projectId));
      return [
        {
          key: scopedThreadKey(chat),
          projectId,
          mine,
          waits: (attention?.waiting ?? 0) > 0 || (unseen ?? 0) > 0,
          said: JSON.stringify([attention?.results[0] ?? null, attention?.questions[0] ?? null]),
        },
      ];
    });
  }).pipe(Atom.withEquality(sameValue), Atom.withLabel("zerops:conversations-ahead"));
});

/** Up and open to the person by HQ's word: a Mate asleep is never read ahead, so never woken. */
export const mayRead = (get: <A>(atom: Atom.Atom<A>) => A, projectId: string): boolean =>
  get(shownMateVisibilityAtom(projectId)) === "open" && get(hqMateAddressAtom(projectId)) !== null;
