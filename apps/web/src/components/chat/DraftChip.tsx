/**
 * A Draft's number wherever the conversation names it beside something else: on a turn's head,
 * as the sender of what woke a turn. It wears the ink of the stop its card stands at, as the work
 * door marks it (`draftMark`), and its title is its tooltip; pressed, it goes where every press on
 * a Draft goes (`pressDraft`): its card where it draws one, else its sheet. Folded into another
 * Draft, it wears that Draft's mark and leads to its own card, which names the holder; carried by
 * another's landing, it leads to that change (`foldLead`).
 */
import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { foldLead } from "@t3tools/client-runtime/zerops/work/changeFold";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useOpenReview } from "../../zerops/review";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { pressDraft } from "./pressDraft";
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
            onClick={(press) => {
              if (appId === undefined) return;
              pressDraft({ appId, number: leads, openReview, from: press.currentTarget });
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
