/**
 * The Draft the composer is aimed at (the draft store's `aimsByThreadKey`), over the field:
 * "↩ On #14 <title> ×", its number in its stop's ink as the work door marks it (`draftMark`). The
 * person's next message goes about it; × or Esc clears it, and a message sent without it stays
 * free. Nothing is written into the field: the person says what to change.
 */
import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { Atom } from "effect/reactivity";
import { ReplyIcon, XIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import {
  COMPOSER_INLINE_CHIP_CLASS_NAME,
  COMPOSER_INLINE_CHIP_ICON_CLASS_NAME,
} from "../composerInlineChip";
import { Button } from "../ui/button";
import { stopInk } from "../ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/** What clears the aim: the press and its key. */
export const COMPOSER_AIM_WORDS = {
  on: "On",
  clear: "Clear",
  clearKey: "Esc",
} as const;

interface ComposerAimProps {
  /** The Draft the composer is aimed at; none draws nothing. */
  readonly draft: TurnDraft | undefined;
  /** The application the Draft is a change of; none while the conversation's Mate is unread. */
  readonly appId: string | undefined;
  readonly onClear: () => void;
}

export function ComposerAim({ draft, appId, onClear }: ComposerAimProps) {
  if (draft === undefined) return null;
  return <AimChip appId={appId} draft={draft} onClear={onClear} />;
}

function AimChip({ draft, appId, onClear }: ComposerAimProps & { readonly draft: TurnDraft }) {
  const orgId = useAccountOrgId();
  const mark = useProjection(
    draftMark,
    orgId === null || appId === undefined
      ? null
      : { orgId, appId, repo: draft.repository, number: draft.number },
    NO_MARK,
  );
  return (
    <div className="mb-3 flex min-w-0" data-composer-aim="">
      {/* The look of everything else attached over the field (a review comment). */}
      <span className={cn(COMPOSER_INLINE_CHIP_CLASS_NAME, "min-w-0 pr-1")}>
        <ReplyIcon
          aria-hidden="true"
          className={cn(COMPOSER_INLINE_CHIP_ICON_CLASS_NAME, "size-3.5")}
        />
        <span className="shrink-0 text-muted-foreground">{COMPOSER_AIM_WORDS.on}</span>
        {/* On the chip's own ground the number stands bare, in its stop's ink. */}
        <span
          className={cn(
            "shrink-0 font-medium tabular-nums",
            mark === undefined
              ? "text-foreground"
              : stopInk(mark.stop, mark.tone === "failed" ? "failed" : "own"),
          )}
        >
          {WORK_CARD_WORDS.number(draft.number)}
        </span>
        {mark === undefined ? null : (
          <span className="min-w-0 truncate text-foreground">{mark.title}</span>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={COMPOSER_AIM_WORDS.clear}
                onClick={onClear}
                size="icon-2xs"
                variant="ghost-muted"
              />
            }
          >
            <XIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipPopup>{`${COMPOSER_AIM_WORDS.clear} · ${COMPOSER_AIM_WORDS.clearKey}`}</TooltipPopup>
        </Tooltip>
      </span>
    </div>
  );
}
