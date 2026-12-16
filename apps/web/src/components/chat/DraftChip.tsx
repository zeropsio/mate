/**
 * A Draft's number wherever the conversation names it beside something else: on a turn's head,
 * as the sender of what woke a turn. It wears the ink of the stop its card stands at, as the work
 * door marks it (`draftMark`), and its title is its tooltip; pressed, the conversation goes to the
 * Draft's one card (`showAskInConversation`), and where no turn holds one (a Draft dropped before
 * its card stood), the press opens the Draft's sheet. Folded into another Draft, it wears that
 * Draft's mark and leads to its own card, which names the holder; carried by another's landing, it
 * leads to that change (`foldLead`).
 */
import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { foldLead } from "@t3tools/client-runtime/zerops/work/changeFold";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useOpenReview } from "../../zerops/review";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { changeAnchor } from "./conversationCards.logic";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/** A Draft's number in its stop's ink, with its title as its tooltip; pressed, it goes to its card. */
export function DraftChip({
  appId,
  draft,
  saved,
}: {
  /** The application the Draft is a change of; none while the conversation's Mate is unread. */
  readonly appId: string | undefined;
  readonly draft: TurnDraft;
  /** On a reply head: what the reply saved ("Saved in commit …"), said as its tooltip. */
  readonly saved?: string | undefined;
}) {
  const orgId = useAccountOrgId();
  const openReview = useOpenReview();
  const { number } = draft;
  const mark = useProjection(
    draftMark,
    orgId === null || appId === undefined ? null : { orgId, appId, number },
    NO_MARK,
  );
  // Its work gone into another change (folded, or carried by its landing), it wears that
  // change's mark and says so.
  const fold = mark?.fold;
  const titled = [
    `${WORK_CARD_WORDS.number(number)}${mark === undefined ? "" : ` ${mark.title}`}`,
    fold === undefined ? undefined : WORK_CARD_WORDS.foldedInto(fold),
  ]
    .filter(Boolean)
    .join(" · ");
  const said = saved === undefined ? titled : `${titled} · ${saved}`;
  const leads = foldLead(number, fold);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={said}
            className="shrink-0"
            disabled={appId === undefined}
            onClick={() => {
              if (appId === undefined) return;
              const anchor = changeAnchor(leads);
              showAskInConversation({
                askId: changeCardId({ groupId: appId, number: leads }),
                holds: (row, anchorsOf) => anchorsOf(row).includes(anchor),
                // Its card stands under the newest turn that changed it: never earlier than its number.
                known: true,
                elsewhere: () => openReview({ kind: "change", groupId: appId, number: leads }),
              });
            }}
            variant="bare"
          />
        }
      >
        <Chip
          form="change"
          ink={
            mark === undefined
              ? undefined
              : { stop: mark.stop, tone: mark.tone === "failed" ? "failed" : "own" }
          }
        >
          {WORK_CARD_WORDS.number(number)}
        </Chip>
      </TooltipTrigger>
      <TooltipPopup>{saved ?? said}</TooltipPopup>
    </Tooltip>
  );
}
