/**
 * A Draft's number wherever the conversation names it beside something else: on a turn's head,
 * as the sender of what woke a turn. It wears the ink of the stop its card stands at, as the work
 * door marks it (`draftMark`), and its title is its tooltip; pressed, the conversation goes to the
 * Draft's one card (`showAskInConversation`).
 */
import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";

import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { changeAnchor, rowCardAnchors } from "./conversationCards.logic";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/** A Draft's number in its stop's ink, with its title as its tooltip; pressed, it goes to its card. */
export function DraftChip({
  appId,
  draft,
}: {
  /** The application the Draft is a change of; none while the conversation's Mate is unread. */
  readonly appId: string | undefined;
  readonly draft: TurnDraft;
}) {
  const orgId = useAccountOrgId();
  const { repository: repo, number } = draft;
  const mark = useProjection(
    draftMark,
    orgId === null || appId === undefined ? null : { orgId, appId, repo, number },
    NO_MARK,
  );
  const said = `${WORK_CARD_WORDS.number(number)}${mark === undefined ? "" : ` ${mark.title}`}`;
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
              const anchor = changeAnchor(repo, number);
              showAskInConversation({
                askId: changeCardId({ groupId: appId, repository: repo, number }),
                holds: (row) => rowCardAnchors(row).includes(anchor),
                // Its card stands under the newest turn that changed it: never earlier than its number.
                known: true,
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
      <TooltipPopup>{said}</TooltipPopup>
    </Tooltip>
  );
}
