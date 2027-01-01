/**
 * A press on a Draft's number where a conversation names it beside its work (a reply head's chip,
 * a carried change's ended row, a Needs you row, a crew card; a number in a Mate's words opens its
 * sheet, `ChangeToken`): one rule for all of them (`revealStep`). The conversation goes to the
 * Draft's card where a run of it left the Draft, waiting only while that Draft's own Work verdict
 * is read; else to the conversation HQ says holds its card; else its sheet opens at once. The
 * number to press is where the press leads (`foldLead`): the change that carried it once another's
 * landing did, else its own.
 */
import type { OpenReview } from "../../zerops/review";
import { showAskInConversation } from "../ask/askPress";
import { changeCardId } from "../ask/askReveal";
import { changeAnchor } from "./cardAnchors";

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
