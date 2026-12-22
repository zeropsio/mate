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
import { numberInk } from "../ui/stops";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import type { TurnDraft } from "@t3tools/client-runtime/zerops/work/turnSubject";

const NO_MARK = Atom.make<DraftMark | undefined>(undefined);

/** What clears the aim: the press and its key. */
const COMPOSER_AIM_WORDS = {
  on: "On",
  clear: "Clear",
  clearKey: "Esc",
} as const;

interface ComposerAimProps {
  /** The Draft the composer is aimed at, in its application; none draws nothing. */
  readonly draft: TurnDraft | undefined;
  readonly onClear: () => void;
}

export function ComposerAim({ draft, onClear }: ComposerAimProps) {
  if (draft === undefined) return null;
  return <AimChip draft={draft} onClear={onClear} />;
}

function useAimMark(draft: TurnDraft): DraftMark | undefined {
  const orgId = useAccountOrgId();
  return useProjection(
    draftMark,
    orgId === null ? null : { orgId, appId: draft.appId, number: draft.number },
    NO_MARK,
  );
}

/** The aimed Draft's number: bare on the chip's own ground, in the secondary ink. */
function AimNumber({
  draft,
  mark,
}: {
  readonly draft: TurnDraft;
  readonly mark: DraftMark | undefined;
}) {
  return (
    <span
      className={cn(
        "shrink-0 font-medium tabular-nums",
        mark === undefined
          ? "text-foreground"
          : numberInk(mark.tone === "failed" ? "failed" : "own"),
      )}
    >
      {WORK_CARD_WORDS.number(draft.number)}
    </span>
  );
}

/** The aim on a phone's folded composer: "↩ #14" before its words, cleared once it is open. */
export function ComposerFoldedAim({ draft }: { readonly draft: TurnDraft }) {
  const mark = useAimMark(draft);
  return (
    <span className="me-1.5 inline-flex items-center gap-1" data-composer-aim="">
      <ReplyIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      <AimNumber draft={draft} mark={mark} />
    </span>
  );
}

/** What the folded composer's name says of its aim: "Expand composer, on #14". */
export const foldedAimName = (name: string, draft: TurnDraft | undefined): string =>
  draft === undefined
    ? name
    : `${name}, ${COMPOSER_AIM_WORDS.on.toLowerCase()} ${WORK_CARD_WORDS.number(draft.number)}`;

function AimChip({ draft, onClear }: ComposerAimProps & { readonly draft: TurnDraft }) {
  const mark = useAimMark(draft);
  return (
    <div className="mb-3 flex min-w-0" data-composer-aim="">
      {/* The look of everything else attached over the field (a review comment). */}
      <span className={cn(COMPOSER_INLINE_CHIP_CLASS_NAME, "min-w-0 pr-1")}>
        <ReplyIcon
          aria-hidden="true"
          className={cn(COMPOSER_INLINE_CHIP_ICON_CLASS_NAME, "size-3.5")}
        />
        <span className="shrink-0 text-muted-foreground">{COMPOSER_AIM_WORDS.on}</span>
        <AimNumber draft={draft} mark={mark} />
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
