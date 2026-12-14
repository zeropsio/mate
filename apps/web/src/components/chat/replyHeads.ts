/**
 * One draft (product.md, One draft): the Drafts a settled reply's head
 * carries, and what one head's Try and Accept ▾ read and press. Drawn from the same cached HQ read
 * as the Draft's card (`changeRows`): a head holds no state of its own, and once Accept is pressed
 * HQ's standing moves on and the card under the turn takes over.
 */
import { replyHeadActions, reviewAddresses } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { changePressSaid } from "@t3tools/client-runtime/zerops/work/changePress";
import { useMemo } from "react";

import { resultRows, type ReplyHead } from "./runResult.logic";
import { useRunResultFacts } from "./runResultFacts";
import { useApplicationAddresses } from "../zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../zerops/system/useApplicationPlaces";
import { useChangeReviewPress } from "../../zerops/changeActs";
import { openSiteInPanel } from "../../zerops/openInMatePanel";
import { useWorkChange } from "../../zerops/useAppWork";
import { useChangeReviewRead } from "../../zerops/useChangeSheet";

/** One Draft a settled reply's head carries, from the rows its card would be drawn from. */
export interface HeadedDraft {
  readonly appId: string;
  readonly number: number;
  readonly head: ReplyHead;
}

/** The Drafts a settled reply's head carries (`changeRows`); none while it runs. */
export function useReplyHeads(
  outcome: NonNullable<Parameters<typeof useRunResultFacts>[0]> | null,
): ReadonlyArray<HeadedDraft> {
  const facts = useRunResultFacts(outcome);
  return useMemo(
    () =>
      outcome === null
        ? []
        : resultRows(outcome, facts).flatMap((row) =>
            row.change?.head === undefined ? [] : [{ ...row.change.link, head: row.change.head }],
          ),
    [facts, outcome],
  );
}

/**
 * The Drafts a One draft reply's words name plainly (`appId#number`): every change its run handed
 * over, headed or not, since the head or the card under the turn is each one's control. None on a
 * Step by step Mate, whose words keep their tokens as on main.
 */
export function useReplyOwnDrafts(
  outcome: NonNullable<Parameters<typeof useRunResultFacts>[0]> | null,
): ReadonlySet<string> {
  const facts = useRunResultFacts(outcome);
  return useMemo(
    () =>
      new Set(
        outcome === null || facts.oneDraft !== true || facts.changes === undefined
          ? []
          : // What its run handed over, also where a later turn now carries that change's card.
            outcome.changes.map(
              (own) => `${own.appId ?? facts.changes!.groupId}#${String(own.number)}`,
            ),
      ),
    [facts, outcome],
  );
}

export type ReplyHeadChoice = "accept" | "accept-merge";

/** The conversation a reply stands in: Try opens its Draft beside it. */
export type ReplyConversation = Parameters<typeof openSiteInPanel>[0];

/** What one head draws and presses: Try's address, Accept's lead and choices, why it is held, what it said. */
export interface ReplyHeadDraftRead {
  /** Opens the Draft's dev copy beside the conversation; none while its address is unread. */
  readonly tryIt: (() => void) | undefined;
  readonly lead: ReplyHeadChoice | undefined;
  readonly choices: ReadonlyArray<ReplyHeadChoice>;
  readonly held: string | undefined;
  readonly said: string | undefined;
  /** A press sent and not yet answered: Accept and its menu wait for HQ. */
  readonly pending: boolean;
  /** Sends a choice HQ offers at this reply's revision; nothing for any other. */
  readonly press: (choice: ReplyHeadChoice) => void;
}

/** One head's read: Accept ▾ only while this reply's save is what HQ would take (`decides`). */
export function useReplyHeadDraft(
  input: HeadedDraft & { readonly conversation: ReplyConversation | null | undefined },
): ReplyHeadDraftRead {
  const { appId, number, head, conversation } = input;
  const link = useMemo(() => ({ appId, number }), [appId, number]);
  const review = useChangeReviewRead(link);
  const work = useWorkChange(appId, link);
  const operation = useChangeReviewPress(review.read);
  const places = useApplicationPlaces(appId);
  const { addresses } = useApplicationAddresses(appId, places);
  const detail = review.read.kind === "read" ? review.read.detail.change : undefined;
  const reviewed = useMemo(() => {
    if (detail === undefined) return undefined;
    const current = work === undefined ? detail : { ...detail, work };
    const look = changeReviewLook(current, undefined);
    return {
      site: reviewAddresses(addresses, current, look).draft,
      offers: replyHeadActions(current, look, head.revision),
    };
  }, [addresses, detail, head.revision, work]);
  const pinned = (choice: ReplyHeadChoice) => (head.decides ? reviewed?.offers[choice] : undefined);
  const choices = (["accept", "accept-merge"] as const).filter(
    (choice) => pinned(choice) !== undefined,
  );
  const first = head.offer === "merge" ? "accept-merge" : "accept";
  const ready = operation.stateOf(true);
  return {
    tryIt:
      conversation == null || reviewed?.site === undefined
        ? undefined
        : () => openSiteInPanel(conversation, reviewed.site!.url),
    lead: choices.includes(first) ? first : undefined,
    choices,
    held: ready.kind === "held" ? ready.why : undefined,
    pending: ready.kind === "on-its-way",
    said: operation.outcome === undefined ? undefined : changePressSaid(operation.outcome).line,
    press: (choice) => {
      const action = pinned(choice);
      if (action === undefined || operation.stateOf(true).kind !== "ready") return;
      void operation.press(action);
    },
  };
}
