/**
 * Production's row, the one door to *Put it live*, the same on the overview card's Production and
 * the project page's: one line with one slot at its end (`productionSlotOf`). The slot holds, in
 * turn, *Put it live*; who can; nothing to put live yet; the run — its step, a meter and its clock,
 * the row opening the sheet; the release's review; the maker's Continue; *Put it live again*. It
 * adds nothing under the row, so the card never grows. Live, outside Mate or made with nothing
 * deployed, production's own line stands instead (`slot.kind === "place"`).
 *
 * The run belongs to the project: it is drawn wherever its production is, never in a Mate's
 * conversation.
 */
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useProductionSlot } from "~/zerops/putLive";
import { PRODUCTION_SLOT_WORDS as WORDS, type ProductionSlot } from "~/zerops/putLive.logic";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { cn } from "~/lib/utils";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Meter } from "../ui/meter";
import { formatElapsed } from "../ui/progress.logic";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";

/** Production's row on a door, its presses wired: each opens the sheet or the release's review. */
export function ProductionRow({
  slot,
  density,
  gone = false,
}: {
  readonly slot: ReturnType<typeof useProductionSlot>;
  readonly density: ProductionRowDensity;
  /** Its production was deleted in Zerops (the flow's `gone`): it says so where it would say not live yet. */
  readonly gone?: boolean;
}) {
  return (
    <ProductionRowView
      density={density}
      gone={gone}
      onContinue={slot.onContinue}
      onOpen={slot.onOpen}
      onReview={slot.onReview}
      slot={slot.slot}
    />
  );
}

/** `card`: the overview card's quiet line; `page`: the project page's row, named Production. */
export type ProductionRowDensity = "card" | "page";

/**
 * The row as it is drawn: its mark, its words, and the slot at its end. Under way or waiting on
 * its maker, the whole row opens the sheet, a chevron at its end on the page.
 */
export function ProductionRowView({
  slot,
  density,
  onOpen,
  onReview,
  onContinue,
  gone = false,
}: {
  readonly slot: ProductionSlot;
  readonly density: ProductionRowDensity;
  readonly gone?: boolean;
  /** Opens the sheet: Put it live, again, or the run in it. */
  readonly onOpen: () => void;
  readonly onReview: (from: HTMLElement) => void;
  /** The maker's Continue of a run that waits for them; absent for anyone else. */
  readonly onContinue: (() => void) | undefined;
}) {
  const page = density === "page";
  const press = (label: string, onPress: (from: HTMLElement) => void) => (
    <Button
      onClick={(event) => onPress(event.currentTarget)}
      size="sm"
      variant={page ? "primary" : "secondary"}
    >
      {label}
    </Button>
  );
  const quiet = (words: string) => (
    <Text render={<span />} variant="note">
      {words}
    </Text>
  );
  const view = rowParts(slot, page, gone, {
    putLive: () => press(WORDS.putLive, onOpen),
    again: () => press(WORDS.again, onOpen),
    review: () => press(WORDS.reviewPress, onReview),
    proceed:
      onContinue === undefined || slot.kind !== "waiting" || slot.press === undefined
        ? undefined
        : () => press(slot.press ?? "", onContinue),
    quiet,
  });
  const opens = slot.kind === "run" || slot.kind === "waiting";
  const line = (
    <>
      {/* A dot's width: the spinner overhangs it, so the words stand on one edge in every state. */}
      <span className="flex w-2 shrink-0 items-center justify-center">{view.mark}</span>
      {page ? (
        <span className="shrink-0 font-medium text-foreground" data-zerops-place-name="">
          Production
        </span>
      ) : null}
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-start",
          slot.kind === "run" ? "text-status-busy-text" : "text-muted-foreground",
        )}
      >
        {view.words}
      </span>
      {view.end === null ? null : (
        <span className="-my-1 flex shrink-0 items-center gap-2">{view.end}</span>
      )}
      {opens && page ? (
        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      ) : null}
    </>
  );
  const row = cn(
    "flex min-w-0 items-center text-body",
    // The gaps a place's own line keeps (`PlaceLine`), so its words stand where this row's do.
    page ? "min-h-8 gap-x-2" : "min-h-5 gap-x-1",
  );
  return opens ? (
    <Button
      aria-label={`${view.words}: open its steps`}
      className="flex w-full min-w-0"
      data-zerops-place="production"
      data-zerops-production-slot={slot.kind}
      onClick={onOpen}
      variant="bare"
    >
      <span className={cn(row, "w-full")}>{line}</span>
    </Button>
  ) : (
    <div className={row} data-zerops-place="production" data-zerops-production-slot={slot.kind}>
      {line}
    </div>
  );
}

/** Each slot's mark, words and end, the same on both doors. */
function rowParts(
  slot: ProductionSlot,
  /** The row names Production itself (the page's). */
  named: boolean,
  /** Its production was deleted in Zerops: gone, never not live yet. */
  gone: boolean,
  presses: {
    readonly putLive: () => ReactNode;
    readonly again: () => ReactNode;
    readonly review: () => ReactNode;
    readonly proceed: (() => ReactNode) | undefined;
    readonly quiet: (words: string) => ReactNode;
  },
): { readonly mark: ReactNode; readonly words: string; readonly end: ReactNode } {
  const hollow = gone ? (
    <Badge aria-label={WORDS.gone} dot tone="warning" />
  ) : (
    <Badge aria-label={WORDS.notLive} dot hollow />
  );
  const notLive = gone ? WORDS.gone : WORDS.notLive;
  const waits = <Badge aria-label={WORDS.onHold} dot tone="warning" />;
  switch (slot.kind) {
    case "offer":
      return { mark: hollow, words: notLive, end: presses.putLive() };
    case "who-can":
      return { mark: hollow, words: notLive, end: presses.quiet(WORDS.whoCan) };
    case "nothing-yet":
      return { mark: hollow, words: notLive, end: presses.quiet(WORDS.nothingYet) };
    case "place":
      return { mark: hollow, words: notLive, end: null };
    case "run":
      return {
        mark: <Spinner aria-hidden="true" size="xs" tone="busy" />,
        words:
          slot.step === "releasing"
            ? WORDS.releasing
            : named
              ? WORDS.settingUpNamed
              : WORDS.settingUp,
        end: <RunMeter meter={slot.meter} since={slot.since} />,
      };
    case "review":
      return { mark: waits, words: WORDS.review, end: presses.review() };
    case "waiting":
      return { mark: waits, words: WORDS.onHold, end: presses.proceed?.() ?? null };
    case "again":
      return { mark: waits, words: WORDS.failed, end: slot.may ? presses.again() : null };
  }
}

/** How far the run is: its meter of steps, then how long it has run, ticking here alone. */
function RunMeter({
  meter,
  since,
}: {
  readonly meter: { readonly done: number; readonly total: number };
  readonly since: number | undefined;
}) {
  return (
    <>
      <span className="flex w-11.5">
        <Meter
          label={`Step ${String(meter.done)} of ${String(meter.total)}`}
          tone="primary"
          value={meter.done / meter.total}
        />
      </span>
      {since === undefined ? null : <RunClock since={since} />}
    </>
  );
}

function RunClock({ since }: { readonly since: number }) {
  const nowMs = useSecondsNowMs(true);
  return (
    <Text render={<span />} variant="note">
      <span className="tabular-nums">{formatElapsed(nowMs - since)}</span>
    </Text>
  );
}
