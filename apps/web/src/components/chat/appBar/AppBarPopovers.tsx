/**
 * The pieces of a work's row the tasks panel and the crews' card (`CrewsCard`) both draw, and the
 * menu of a crewmate's place on the bar.
 */
import { MATE_BAR_WORDS, type MateBarRow } from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { EraserIcon, GlobeIcon, QuoteIcon, SquareKanbanIcon, UserRoundIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Chip } from "~/components/ui/chip";
import { MenuItem } from "~/components/ui/menu";
import { Row } from "~/components/ui/row";
import { Badge } from "~/components/ui/badge";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { PiecesMeter } from "~/components/ask/EndedRunRow";
import type { CrewRunMeter } from "~/components/ask/crewRunCard.logic";
import { MateFace } from "~/components/zerops/primitives";

/** One work in the Mate's work list: `mateBar`'s row, what its card alone says and where it goes. */
export type MatePopoverRow = MateBarRow & {
  /**
   * What only its card says of where it stands: a Draft's word, read while the list is open
   * (`WorkRowWords`), a crew's run on its task (`CrewRunSaid`); nothing where it says none.
   */
  readonly said: ReactNode;
  /** Goes where the row opens (`MateBarOpen`): a Draft's side panel, the task, the crew's run. */
  readonly onOpen: () => void;
};

/** A row's words at its end, muted; nothing where its card says none. */
export function WorkRowWords({ words }: { readonly words: string | null }) {
  return words === null || words === "" ? null : (
    <Text className="min-w-0" render={<span />} truncate variant="meta">
      {words}
    </Text>
  );
}

/**
 * A row's word while work runs at its stop (its Mate at it, its Preview building): it stands out as
 * work under way, the Badge's info pill with a spinner in its ink leading it.
 */
export function WorkRowBusy({ words }: { readonly words: string }) {
  return (
    <Badge className="min-w-0" tone="info">
      <Spinner aria-hidden="true" size="xs" />
      <span className="min-w-0 truncate">{words}</span>
    </Badge>
  );
}

/** Beside a row's press: the work that goes on with it meanwhile, the title giving way first. */
export function WorkRowMoving({ words }: { readonly words: string }) {
  return (
    <span className="flex max-w-36 min-w-0">
      <WorkRowBusy words={words} />
    </span>
  );
}

/**
 * A crew's run at its task's row's end, as its card's folded row says it in the chat: its pieces
 * done of planned, the card's own meter, and before a plan its step in a word (Planning).
 */
export function CrewRunSaid({
  meter,
  word,
}: {
  readonly meter: CrewRunMeter | null;
  readonly word: string | null;
}) {
  return meter === null ? (
    <WorkRowWords words={word} />
  ) : (
    <PiecesMeter barGoes="max-sm:hidden" meter={meter} reviewGoes="hidden" />
  );
}

/** Where a row stands, at its end: the first of these it has. */
export function WorkRowEnd({ row }: { readonly row: MatePopoverRow }) {
  // The list says what holds it once (the tasks panel's `hold`): its row keeps its mark alone.
  if (row.held === true) return null;
  if (row.word !== undefined) return <WorkRowWords words={row.word} />;
  if (row.builder !== undefined)
    return (
      <Text className="flex min-w-0 items-center gap-1.5" render={<span />} variant="meta">
        <MateFace
          size={16}
          state={row.builder.working ? "working" : "idle"}
          tint={row.builder.tint}
        />
        <span className="min-w-0 truncate">{row.builder.name}</span>
      </Text>
    );
  return row.said;
}

/** What a work is known by: its Draft's number, else the Board's mark or a quote of the request. */
export function WorkLead({ row }: { readonly row: MateBarRow }) {
  const tone = row.failed === true ? "failed" : "own";
  return row.number !== undefined ? (
    <Chip form="change" ink={tone}>
      {WORK_CARD_WORDS.number(row.number)}
    </Chip>
  ) : (
    <Chip form="mark" muted>
      {row.knownBy === "task" ? (
        <SquareKanbanIcon aria-hidden="true" />
      ) : (
        <QuoteIcon aria-hidden="true" />
      )}
    </Chip>
  );
}

/** A crewmate's own presses, in its conversation: the items of its place on the bar. */
interface CrewmatePresses {
  readonly name: string;
  /** Opens the site it runs; `null` while it runs none. */
  readonly onSite: (() => void) | null;
  /** Its page in the Crew tab; `null` where this conversation's panel shows no Crew tab. */
  readonly onPage: (() => void) | null;
  /** Starts this conversation fresh; `null` where the reader may not. */
  readonly onClear: (() => void) | null;
  /** A press would act on a crew not read yet, or one is on its way. */
  readonly busy: boolean;
}

const crewmateItems = ({ name, onSite, onPage, onClear, busy }: CrewmatePresses) =>
  [
    { label: MATE_BAR_WORDS.openItsSite, icon: GlobeIcon, press: onSite, held: false },
    { label: MATE_BAR_WORDS.crewmatePage(name), icon: UserRoundIcon, press: onPage, held: false },
    { label: MATE_BAR_WORDS.clearThisConversation, icon: EraserIcon, press: onClear, held: busy },
  ].flatMap(({ press, ...item }) => (press === null ? [] : [{ ...item, press }]));

export function CrewmateMenuItems(presses: CrewmatePresses) {
  return crewmateItems(presses).map(({ label, icon: Icon, press, held }) => (
    <MenuItem density="roomy" disabled={held} key={label} onClick={press}>
      <Icon />
      {label}
    </MenuItem>
  ));
}

/** The same on a phone, as a sheet's rows; `close` shuts it as one is pressed. */
export function CrewmateSheetRows({
  close,
  ...presses
}: CrewmatePresses & { readonly close: () => void }) {
  return crewmateItems(presses).map(({ label, icon: Icon, press, held }) => (
    <Row
      aria-disabled={held || undefined}
      key={label}
      lead={<Icon />}
      onClick={() => {
        if (held) return;
        close();
        press();
      }}
      pressable
      render={<button type="button" />}
      size="touch"
      title={label}
    />
  ));
}
