/**
 * Production's row, the one door to *Put live*, the same on the overview card's Production and
 * the project page's: one line with one slot at its end (`productionSlotOf`). The slot holds, in
 * turn, *Put live*; who can; nothing to put live yet; the run — its step, a meter and its clock,
 * the row opening the sheet; the release's review; its maker's Continue; *Put live again*. It
 * adds nothing under the row, so the card never grows, but for HQ's reason why the reader may not: it
 * stands whole, on a line of its own where the row has no room. Live, outside Mate or made with nothing
 * deployed, production's own line stands instead (`slot.kind === "place"`).
 *
 * The run belongs to the project: it is drawn wherever its production is, never in a Mate's
 * conversation.
 */
import type { ReactNode } from "react";

import { PROJECT_BEING_DELETED } from "@t3tools/client-runtime/zerops";
import { MOVED_AWAY, PLACE_NO_ACCESS } from "@t3tools/client-runtime/zerops/movedAway";

import { useProductionSlot } from "~/zerops/putLive";
import {
  PRODUCTION_SLOT_WORDS as WORDS,
  waitsToContinue,
  type ProductionSlot,
} from "~/zerops/putLive.logic";
import { cn } from "~/lib/utils";

import type { OperationPresses } from "~/zerops/useOperationPresses";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Failure } from "../ui/failure";
import { TooltipWhole } from "../ui/tooltip";
import { Spinner } from "../ui/spinner";
import { RunMeter } from "./system/RunMeter";
import { Text } from "../ui/text";

/** Production's row on the overview card, its presses wired: each opens the sheet or the release's review. */
export function ProductionRow({
  slot,
  beside,
}: {
  readonly slot: ReturnType<typeof useProductionSlot>;
  /** It stands beside production's own line (`productionRowsOf`): it names the run. */
  readonly beside: boolean;
}) {
  return (
    <ProductionRowView
      beside={beside}
      onContinue={slot.onContinue}
      continuing={slot.continuing}
      elsewhere={slot.elsewhere}
      onOpen={slot.onOpen}
      onReview={slot.onReview}
      slot={slot.slot}
    />
  );
}

/** What draws Production's row, on the overview card and on the project page (`ProductionPageRow`). */
export interface ProductionRowViewProps {
  readonly slot: ProductionSlot;
  /**
   * It stands beside production's own line, which names Production: the row names the run, Put
   * live, on both doors, so two rows never read as two productions.
   */
  readonly beside?: boolean;
  /** Opens the sheet: Put live, again, or the run in it. */
  readonly onOpen: () => void;
  readonly onReview: (from: HTMLElement) => void;
  /** The maker's Continue of a run that waits for them; absent for anyone else. */
  readonly onContinue: (() => void) | undefined;
  /**
   * Its Continue as the press draws it (`useOperationPresses`): its working word and hold while
   * HQ takes it, and HQ's refusal beside it, where the row's words give way, never under the row.
   */
  readonly continuing?: Pick<OperationPresses, "continue" | "failure" | "line"> | undefined;
  /**
   * The reader may say production already runs elsewhere: where HQ refuses Put live or nothing
   * is merged, the row's *Put live…* still opens its dialog, whose first question offers that
   * way (`PutLiveWays`, Karel 12-20 15:01: one press in one seat in every state). Else the press is
   * held in its seat, its reason beside it; while HQ's verdict is not read, the dialog reads it.
   */
  readonly elsewhere?: "allowed" | "refused" | "unknown";
}

/**
 * Each slot's mark, words and press, wired: `page` names Production (the project page's row,
 * whose reasons wrap on a phone). `opens`: the whole row opens the sheet — under way, waiting on
 * its maker, or stopped where the reader may not put it live again.
 */
export function productionRowParts(
  { slot, onOpen, onReview, onContinue, continuing, elsewhere = "refused" }: ProductionRowViewProps,
  page: boolean,
) {
  const press = (
    label: string,
    onPress: (from: HTMLElement) => void,
    held = false,
    busy = false,
  ) => (
    // Outlined on the project page too: the dark press is production's own page's.
    <Button
      aria-busy={busy || undefined}
      disabled={held}
      onClick={(event) => onPress(event.currentTarget)}
      size="sm"
      variant="secondary"
    >
      {label}
    </Button>
  );
  // A note gives way before the row's words, which are never cut. Why it cannot go live yet reads whole
  // at any width (Karel 12-20 15:01): on a card under the row's words, on the page beside them, on a
  // phone under them, the words staying on their own first line.
  const held = slot.kind === "offer" || (slot.kind === "again" && slot.may) ? slot.held : undefined;
  // Held, or offered again after a late refusal: the one line beside the press.
  const said =
    held ??
    (slot.kind === "offer" || (slot.kind === "again" && slot.may) ? slot.refused : undefined);
  const why =
    said !== undefined ||
    slot.kind === "who-can" ||
    slot.kind === "nothing-yet" ||
    slot.kind === "review" ||
    (slot.kind === "again" && !slot.may);
  const wraps = why ? "whitespace-normal" : page ? "max-sm:whitespace-normal" : undefined;
  const quiet = (words: string) => (
    <TooltipWhole render={<span className={cn("min-w-0 truncate", wraps)} />}>
      <Text render={<span />} variant="note">
        {words}
      </Text>
    </TooltipWhole>
  );
  const view = rowParts(slot, page, {
    putLive: () =>
      said === undefined ? (
        press(WORDS.putLiveOpen, onOpen)
      ) : (
        <>
          {quiet(said)}
          {press(WORDS.putLiveOpen, onOpen, held !== undefined)}
        </>
      ),
    // Where it cannot put it live here, the press stays in its seat: it opens the dialog where its
    // other way, already live elsewhere, is open to the reader, and is held where neither is.
    putLiveHeld: () => press(WORDS.putLiveOpen, onOpen, elsewhere === "refused"),
    // Nothing to put live yet: the window holds the steps to it, so its press is never a dead one.
    putLiveAhead: () => press(WORDS.putLiveOpen, onOpen),
    again: () =>
      said === undefined ? (
        press(WORDS.againOpen, onOpen)
      ) : (
        <>
          {quiet(said)}
          {press(WORDS.againOpen, onOpen, held !== undefined)}
        </>
      ),
    review: () => press(WORDS.reviewPress, onReview),
    // The ask stands on the release's card; a reader with the other way keeps it in the seat.
    ask:
      elsewhere !== "refused" || slot.kind !== "who-can" || slot.ask === undefined
        ? undefined
        : slot.ask === "may"
          ? () => press(WORDS.askOpen, onReview)
          : () => (
              <>
                {quiet(WORDS.asked)}
                {press(WORDS.takeBackOpen, onReview)}
              </>
            ),
    proceed:
      onContinue === undefined || slot.kind !== "waiting" || slot.press === undefined
        ? undefined
        : () => (
            <>
              {continuing?.failure != null ? (
                <Failure cause={continuing.failure} role="alert" size="line" />
              ) : continuing?.line != null ? (
                quiet(continuing.line)
              ) : null}
              {press(
                continuing?.continue?.word ?? slot.press ?? "",
                onContinue,
                continuing?.continue?.held,
                continuing?.continue?.busy,
              )}
            </>
          ),
    quiet,
  });
  // A stop the reader may not put live again opens the sheet, to read where it stopped.
  const opens =
    slot.kind === "run" || slot.kind === "waiting" || (slot.kind === "again" && !slot.may);
  return { view, opens, why };
}

/**
 * The overview card's row as it is drawn: its mark, its words, and the slot at its end. Under
 * way, waiting on its maker, or stopped where the reader may not put it live again, the whole row
 * opens the sheet.
 */
export function ProductionRowView(props: ProductionRowViewProps) {
  const { slot, beside = false, onOpen } = props;
  const { view, opens, why } = productionRowParts(props, false);
  const reasoned = why;
  const lead = (
    <>
      {/* A dot's width: the spinner overhangs it, so the words stand on one edge in every state. */}
      <span className="flex w-2 shrink-0 items-center justify-center">{view.mark}</span>
      {beside ? (
        <span className="shrink-0 font-medium text-foreground" data-zerops-place-name="">
          {WORDS.putLive}
        </span>
      ) : null}
      <span
        className={cn(
          "min-w-0 truncate text-start",
          view.end === null ? "flex-1" : "flex-[1_0_auto]",
          slot.kind === "run" || slot.kind === "removing"
            ? "text-status-busy-text"
            : "text-muted-foreground",
        )}
      >
        {view.words}
      </span>
    </>
  );
  const end =
    view.end === null ? null : (
      <span
        className={cn(
          "relative flex min-w-0 items-center gap-2",
          // The press ends the row whether or not words stand before it, and alone overhangs the line:
          // a reason of two lines keeps its height.
          reasoned ? "grow [&>button]:-my-1 [&>button]:ml-auto" : "-my-1",
        )}
      >
        {view.end}
      </span>
    );
  const row = "flex min-h-5 min-w-0 items-center gap-x-1 text-body";
  // Wrapped, the reason stands under the words, past the mark's column, which the first line alone
  // takes back: beside the words it needs no more room than any note.
  const reasonedRow = reasoned && "flex-wrap gap-y-2 pl-3 [&>:first-child]:-ml-3";
  if (!opens) {
    return (
      <div
        className={cn(row, reasonedRow)}
        data-zerops-place="production"
        data-zerops-production-slot={slot.kind}
      >
        {lead}
        {end}
      </div>
    );
  }
  // The whole row opens the steps, yet a press at its end is its own button beside it, never
  // inside it: the row's button stretches over the row (its ::after) and the end stands above.
  return (
    <div className={cn(row, "relative w-full", reasonedRow)}>
      <Button
        aria-label={`${view.words}: open its steps`}
        className={cn(
          "static flex min-w-0 after:absolute after:inset-0 pointer-coarse:after:-inset-y-2.5",
          // Its words keep their width beside a note at the end, which gives way instead.
          end === null ? "flex-1" : "flex-[1_0_auto]",
        )}
        data-zerops-place="production"
        data-zerops-production-slot={slot.kind}
        onClick={onOpen}
        variant="bare"
      >
        <span className={cn(row, "w-full")}>{lead}</span>
      </Button>
      {end}
    </div>
  );
}

/** Each slot's mark, words and end, the same on both doors. */
function rowParts(
  slot: ProductionSlot,
  /** The row names Production itself (the page's). */
  named: boolean,
  presses: {
    readonly putLive: () => ReactNode;
    readonly putLiveHeld: () => ReactNode;
    readonly putLiveAhead: () => ReactNode;
    readonly again: () => ReactNode;
    readonly review: () => ReactNode;
    /** Asking for the first release, where it is the reader's to ask (`ProductionSlot.ask`). */
    readonly ask: (() => ReactNode) | undefined;
    readonly proceed: (() => ReactNode) | undefined;
    readonly quiet: (words: string) => ReactNode;
  },
): { readonly mark: ReactNode; readonly words: string; readonly end: ReactNode } {
  const hollow = <Badge aria-label={WORDS.notLive} dot hollow />;
  const waits = <Badge aria-label={WORDS.onHold} dot tone="warning" />;
  switch (slot.kind) {
    case "offer":
      return { mark: hollow, words: WORDS.notLive, end: presses.putLive() };
    case "who-can":
      return {
        mark: hollow,
        words: WORDS.notLive,
        end: presses.ask?.() ?? (
          <>
            {/* HQ's own words: its Put live verdict names who can, or why not. */}
            {presses.quiet(slot.reason)}
            {presses.putLiveHeld()}
          </>
        ),
      };
    case "nothing-yet":
      return {
        mark: hollow,
        words: WORDS.notLive,
        end: (
          <>
            {/* Nothing merged: the one thing to do, in the menu's words (HQ's verdict says the same). */}
            {presses.quiet(WORDS.mergeFirst)}
            {presses.putLiveAhead()}
          </>
        ),
      };
    case "place":
      return { mark: hollow, words: WORDS.notLive, end: null };
    case "removing":
      return {
        mark: <Spinner aria-hidden="true" size="xs" tone="busy" />,
        words: named ? WORDS.removingNamed : WORDS.removing,
        end: null,
      };
    case "deleting":
      return {
        mark: <Badge aria-label={PROJECT_BEING_DELETED} dot hollow />,
        words: PROJECT_BEING_DELETED,
        end: null,
      };
    case "hidden": {
      const words = slot.moved ? MOVED_AWAY : PLACE_NO_ACCESS;
      return { mark: <Badge aria-label={words} dot hollow />, words, end: null };
    }
    case "run":
      return {
        mark: <Spinner aria-hidden="true" size="xs" tone="busy" />,
        // One word from the press until its first release is live; the meter says how far.
        words: named ? WORDS.settingUpNamed : WORDS.settingUp,
        end: <RunMeter meter={slot.meter} since={slot.since} />,
      };
    case "review":
      // Whoever HQ lets decide it has the press beside what is decided; anyone else reads who may.
      return {
        mark: waits,
        words: slot.label,
        end: (
          <>
            {presses.quiet(slot.line)}
            {slot.may ? presses.review() : null}
          </>
        ),
      };
    case "waiting":
      // Only its maker continues it; anyone else reads whose Continue it waits for.
      return slot.press === undefined
        ? { mark: waits, words: waitsToContinue(slot.maker), end: null }
        : { mark: waits, words: WORDS.onHold, end: presses.proceed?.() ?? null };
    case "again":
      return {
        mark: waits,
        words: WORDS.failed,
        end: slot.may
          ? presses.again()
          : slot.reason === undefined
            ? null
            : presses.quiet(slot.reason),
      };
  }
}
