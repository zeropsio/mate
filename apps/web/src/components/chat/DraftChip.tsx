/**
 * A Draft's number wherever the conversation names it beside something else: on a turn's head,
 * as the sender of what woke a turn. It wears the ink of the stop its card stands at, as the work
 * door marks it (`draftMark`), and its title is its tooltip; pressed, it goes where every press on
 * a Draft goes (`pressDraft`): its card where it draws one, else its sheet. Folded into another
 * Draft, it wears that Draft's mark and leads to its own card, which names the holder; carried by
 * another's landing, it leads to that change (`foldLead`). Ended off the ladder (dropped), it wears
 * the ended face its token wears (`changeTokenFace`) and says so.
 */
import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { foldLead } from "@t3tools/client-runtime/zerops/work/changeFold";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useChangeTokenFace } from "../../zerops/useChangeTokenFace";
import { useOpenReview } from "../../zerops/review";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { pressDraft } from "./pressDraft";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/** A Draft's number in its stop's ink, with its title as its tooltip; pressed, it goes to its card. */
export function DraftChip({
  draft,
}: {
  /** The Draft, in its application. */
  readonly draft: TurnDraft;
}) {
  const orgId = useAccountOrgId();
  const openReview = useOpenReview();
  const { appId, number } = draft;
  const mark = useProjection(draftMark, orgId === null ? null : { orgId, appId, number }, NO_MARK);
  const face = useChangeTokenFace(appId, draft);
  const ended = face.state === "ended";
  // Its work gone into another change (folded, or carried by its landing), it wears that
  // change's mark and says so.
  const fold = mark?.fold;
  const title = mark?.title ?? face.title;
  const titled = [
    `${WORK_CARD_WORDS.number(number)}${title === undefined ? "" : ` ${title}`}`,
    fold === undefined ? undefined : WORK_CARD_WORDS.foldedInto(fold),
    ended ? face.said : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const leads = foldLead(number, fold);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={titled}
            className="flex shrink-0"
            onClick={(press) =>
              pressDraft({ appId, number: leads, openReview, from: press.currentTarget })
            }
            variant="bare"
          />
        }
      >
        <Chip
          form="change"
          ink={
            mark === undefined
              ? ended
                ? "muted"
                : undefined
              : mark.tone === "failed"
                ? "failed"
                : "own"
          }
        >
          {WORK_CARD_WORDS.number(number)}
        </Chip>
      </TooltipTrigger>
      <TooltipPopup>{titled}</TooltipPopup>
    </Tooltip>
  );
}
