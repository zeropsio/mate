/**
 * A press on a Draft's number, wherever a conversation names it (a reply head's chip, a word token
 * in its Mate's answer, a Needs you row, a crew card): one rule for all of them. The conversation
 * goes to the Draft's card where its own reading draws one, reading earlier turns back to it, and
 * opens its sheet at once where it draws none (`useDraftDraws`, read by the reveal). The number to
 * show is where the press leads (`foldLead`): the change that carried it once another's landing
 * did, else its own.
 */
import type { OpenReview } from "../../zerops/review";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { changeAnchor } from "./conversationCards.logic";

export function pressDraft(input: {
  readonly appId: string;
  readonly number: number;
  readonly openReview: OpenReview;
  /** The conversation that holds the card (`scopedThreadKey`), where the press opens it first. */
  readonly conversation?: string | undefined;
  /** What was pressed: a sheet opened instead opens from it. */
  readonly from?: HTMLElement | null | undefined;
}): void {
  const { appId, number, openReview, conversation, from } = input;
  const anchor = changeAnchor({ appId, number });
  showAskInConversation({
    askId: changeCardId({ groupId: appId, number }),
    holds: (row, anchorsOf) => anchorsOf(row).includes(anchor),
    conversation,
    draft: { appId, number },
    elsewhere: () => openReview({ kind: "change", groupId: appId, number }, { from }),
  });
}
