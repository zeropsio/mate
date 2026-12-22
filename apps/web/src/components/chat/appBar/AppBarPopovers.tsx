/**
 * What the app bar's crews open, and the pieces of a work's row the tasks panel draws too.
 *
 * - The crews' card: the crew that stands whole in the bar (`crewInLight`), person by person. Its
 *   name and how far its run is; its task, the very row the Mate's work list draws for it and
 *   opening where that row does; what of it waits on the reader, with its one press; then every
 *   crewmate on a row of their own, always in the same place: who works on what, what they do this
 *   moment and for how long, who waits and for what, who rests and what is next for them. A row
 *   opens that crewmate's conversation in that crew (its page in the Crew tab where it has none
 *   there yet), and the open one's stands picked. Under a hairline the Mate's other crews, a line
 *   each; in a crewmate's conversation its own presses; the foot: the Crew tab.
 */
import { crewLights } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_PULSE_WORDS, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import {
  barSeatState,
  crewInLight,
  MATE_BAR_WORDS,
  type MateBarCrew,
  type MateBarRow,
  type MateBarSeat,
} from "@t3tools/client-runtime/zerops/mateBar";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronRightIcon,
  QuoteIcon,
  SquareKanbanIcon,
  UsersIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { PopoverClose } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Separator } from "~/components/ui/separator";
import { Badge } from "~/components/ui/badge";
import { Meter } from "~/components/ui/meter";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { PiecesMeter } from "~/components/ask/EndedRunRow";
import type { CrewRunMeter } from "~/components/ask/crewRunCard.logic";
import { CrewFar, CrewLight, CrewMark } from "~/components/zerops/crew/CrewLights";
import type { CrewWait } from "~/components/zerops/crew/crewPulseReads";
import { MateFace } from "~/components/zerops/primitives";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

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
    <PiecesMeter meter={meter} words={`${String(meter.done)} of ${String(meter.total)}`} />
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

/** The work list's three columns, every row's on one grid: its mark, its title, where it stands. */
const WORK_COLUMNS = "grid-cols-[auto_minmax(0,1fr)_fit-content(15rem)] gap-x-2.5";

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

/** A work's row: one press, what it is known by, its title and where it stands. */
function WorkRow({ row }: { readonly row: MatePopoverRow }) {
  const lead = <WorkLead row={row} />;
  return (
    <PopoverClose
      onClick={row.onOpen}
      render={
        <Button
          className="group/row col-span-full grid grid-cols-subgrid text-start"
          variant="bare"
        />
      }
    >
      <span className="col-span-full grid min-h-11 grid-cols-subgrid items-center rounded-control px-2.5 transition-colors duration-150 ease-out-strong pointer-fine:group-hover/row:bg-item-hover">
        {row.waits ? <WaitsOnYou>{lead}</WaitsOnYou> : lead}
        <Text render={<span />} truncate variant="heading">
          {row.title}
        </Text>
        {/* Every row's end stands on the list's end edge, whatever it holds. */}
        <span className="flex min-w-0 justify-end">
          <WorkRowEnd row={row} />
        </span>
      </span>
    </PopoverClose>
  );
}

/** The crewmate whose conversation is open, and its own presses in the crews' card. */
export interface CrewPopoverCrewmate {
  /** The crew whose conversation it is: its face stands marked there. */
  readonly crewId: string;
  readonly handle: string;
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

/** A piece of a crew's run under way, as its crew's pulse says it (`crewPulsePieces`). */
export interface CrewPopoverPiece {
  readonly taskId: string;
  readonly title: string;
  /** The crewmate on it, by handle: its face is its seat's in the crew. */
  readonly handle: string;
  /** Its crewmate has a turn running now. */
  readonly moves: boolean;
  /**
   * While it moves, what its crewmate does this moment in its conversation's words (its live step);
   * else why it does not move; `null` where nothing names it.
   */
  readonly words: string | null;
  /** When its crewmate's turn began, while it moves: its clock counts from it. */
  readonly since: string | null;
}

/** A crew's run as the crews card reads it: who does what now, what comes after, why it stands. */
export interface CrewPopoverRun {
  readonly pieces: ReadonlyArray<CrewPopoverPiece>;
  /** Everyone with a turn running now, by handle: what they do this moment and since when. */
  readonly now: Readonly<
    Record<string, { readonly words: string | null; readonly since: string | null }>
  >;
  /** Its pieces that wait their turn after those under way, in the plan's order. */
  readonly next: ReadonlyArray<{
    readonly taskId: string;
    readonly title: string;
    readonly handle: string;
  }>;
  /**
   * What it does by itself or waits for while no crewmate works, in its line's words; `null` while
   * someone does.
   */
  readonly why: string | null;
}

/** How long a crewmate's turn has run, by the second. */
function TurnClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  const ms = nowMs - Date.parse(since);
  return Number.isNaN(ms) ? null : formatRunClock(Math.max(0, ms));
}

/** A crewmate on its own row: what it does now, what it waits for, or what is next for it. */
function CrewmateRow({
  seat,
  face,
  run,
  picked,
  onOpen,
}: {
  readonly seat: MateBarSeat;
  /** Its light, as the bar draws it. */
  readonly face: ComponentProps<typeof CrewLight>["face"];
  readonly run: CrewPopoverRun | undefined;
  /** Its conversation is the one open. */
  readonly picked: boolean;
  readonly onOpen: (() => void) | null;
}) {
  const piece = run?.pieces.find(
    (each) => each.handle === seat.handle && each.moves === seat.working,
  );
  const now = seat.working ? run?.now[seat.handle] : undefined;
  const next = run?.next.find((each) => each.handle === seat.handle);
  const row = {
    "aria-current": picked ? ("page" as const) : undefined,
    holdLine: run !== undefined,
    lead: <CrewLight face={face} />,
    title: (
      <>
        {seat.name}
        <span className="font-normal text-muted-foreground">
          {` \u00b7 ${piece?.title ?? CREW_WORDS.seats[seat.kind]}`}
        </span>
      </>
    ),
    line:
      now?.words ??
      (piece === undefined
        ? !seat.working && next !== undefined
          ? CREW_PULSE_WORDS.next(next.title)
          : undefined
        : (piece.words ?? undefined)),
    meta: now?.since == null ? null : <TurnClock since={now.since} />,
    picked,
    size: "sm" as const,
  };
  return onOpen === null ? (
    <Row {...row} />
  ) : (
    <Row {...row} onClick={onOpen} pressable render={<PopoverClose />} />
  );
}

/** The crew that stands whole: its name and run, its task, what waits on the reader, its people. */
function CrewWhole({
  crew,
  run,
  row,
  wait,
  picked,
  onFace,
}: {
  readonly crew: MateBarCrew;
  readonly run: CrewPopoverRun | undefined;
  readonly row: MatePopoverRow | null;
  readonly wait: CrewWait | null;
  readonly picked: string | null;
  readonly onFace: (crew: MateBarCrew, handle: string) => (() => void) | null;
}) {
  const why = wait === null ? (run?.why ?? null) : null;
  const { faces } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: crew.doing.kind === "at-work", room: crew.seats.length },
  );
  return (
    <section aria-label={crew.name} className="grid min-w-0 px-4 pt-3 pb-2">
      <div className="flex min-h-5 min-w-0 items-center gap-3">
        <h4 className="min-w-0 flex-1 truncate text-body font-semibold text-foreground">
          {crew.name}
        </h4>
        {/* Its builders' copies are still being made. */}
        {crew.doing.kind === "setting-up" ? (
          <Text className="flex items-center gap-1.5" render={<span />} variant="remark">
            <Spinner aria-hidden="true" size="xs" tone="busy" />
            {CREW_WORDS.settingUp}
          </Text>
        ) : null}
        {crew.progress === undefined ? null : (
          <Meter
            className="w-18"
            tone={crew.paused === true ? "neutral" : "primary"}
            value={crew.progress.done / Math.max(1, crew.progress.total)}
          />
        )}
        <CrewFar crew={crew} />
      </div>
      {row === null ? null : (
        // On the work list's columns, its ground on the card's inset as the Mate card's rows.
        <div className={cn("-mx-2.5 mt-1 grid", WORK_COLUMNS)}>
          {/* How far it is stands beside the crew's name; before a plan its step is the row's. */}
          <WorkRow row={crew.progress === undefined ? row : { ...row, said: null }} />
        </div>
      )}
      {wait === null ? null : (
        <div className="mt-1.5 flex min-w-0 items-center gap-3">
          <Text className="min-w-0 flex-1" render={<p />} variant="remark">
            {wait.words}
          </Text>
          {wait.press === null ? null : (
            <PopoverClose
              disabled={wait.press.disabled}
              onClick={(event) => wait.press?.onPress(event.currentTarget)}
              render={<Button size="sm" variant="primary" />}
            >
              {wait.press.label}
            </PopoverClose>
          )}
        </div>
      )}
      {why === null ? null : (
        <Text className="mt-1" render={<p />} variant="meta">
          {why}
        </Text>
      )}
      <div className="-mx-3 mt-2 grid">
        {crew.seats.map((seat, index) => (
          <CrewmateRow
            face={faces[index]!}
            key={seat.handle}
            onOpen={onFace(crew, seat.handle)}
            picked={picked === seat.handle}
            run={run}
            seat={seat}
          />
        ))}
      </div>
    </section>
  );
}

/** Another crew of the Mate's on one line: its mark, its name, how far it is or why it stands. */
function OtherCrew({
  crew,
  why,
  onOpen,
}: {
  readonly crew: MateBarCrew;
  /** What it does by itself or waits for, in its line's words (`CrewPopoverRun.why`). */
  readonly why: string | null;
  readonly onOpen: (() => void) | null;
}) {
  const row = {
    lead: <CrewMark crew={crew} ground="popover" />,
    title: crew.name,
    meta:
      why ?? (crew.doing.kind === "setting-up" ? CREW_WORDS.settingUp : <CrewFar crew={crew} />),
    size: "sm" as const,
  };
  return onOpen === null ? (
    <Row {...row} />
  ) : (
    <Row {...row} onClick={onOpen} pressable render={<PopoverClose />} />
  );
}

export function CrewPopover({
  mateName,
  crews,
  crewmate = null,
  wait = null,
  runs,
  onFace,
  onCrew,
  onCrewTab,
  rowOf,
}: {
  readonly mateName: string;
  /** Each crew's run as its pulse says it, by crew; a crew with no pulse has none. */
  readonly runs?: Readonly<Record<string, CrewPopoverRun>> | undefined;
  /** What of the crew at work waits on the reader (`useCrewWait`); `null` for nothing. */
  readonly wait?: CrewWait | null;
  /** The Mate's crews in the order they were made (`mateBar`). */
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** In a crewmate's conversation, that crewmate. */
  readonly crewmate?: CrewPopoverCrewmate | null;
  /**
   * A crewmate's press (`useOpenCrewSeat`): where `crewSeatOpens` says, `null` where it opens
   * nothing here, and its row is no press.
   */
  readonly onFace: (crew: MateBarCrew, handle: string) => (() => void) | null;
  /** Opens one of the crews in the Crew tab; `null` where the panel shows no Crew tab. */
  readonly onCrew: ((crewId: string) => void) | null;
  /** Opens the Crew tab; `undefined` where this conversation's panel shows no Crew tab. */
  readonly onCrewTab: (() => void) | undefined;
  /** A crew's task as the Mate's work list draws it, and where its press goes. */
  readonly rowOf: (row: MateBarRow) => MatePopoverRow;
}) {
  const whole = crewInLight(crews, crewmate?.crewId);
  const others = crews.filter((crew) => crew !== whole);
  return (
    <div
      aria-label={MATE_BAR_WORDS.crews(mateName)}
      className="grid w-104 max-w-full [--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
      role="group"
    >
      {whole === undefined ? null : (
        <CrewWhole
          crew={whole}
          onFace={onFace}
          picked={crewmate?.crewId === whole.id ? crewmate.handle : null}
          row={whole.work === null ? null : rowOf(whole.work)}
          run={runs?.[whole.id]}
          wait={wait?.crewId === whole.id ? wait : null}
        />
      )}
      {others.length === 0 ? null : (
        <>
          <Separator />
          <div className="grid p-1">
            {others.map((crew) => (
              <OtherCrew
                crew={crew}
                key={crew.id}
                onOpen={onCrew === null ? null : () => onCrew(crew.id)}
                why={runs?.[crew.id]?.why ?? null}
              />
            ))}
          </div>
        </>
      )}
      {crewmate === null ? null : (
        <>
          <Separator />
          <div className="grid p-1.5">
            {crewmate.onSite === null ? null : (
              <PopoverClose
                onClick={crewmate.onSite}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.openItsSite}
                <ArrowUpRightIcon aria-hidden="true" className="ms-auto text-muted-foreground" />
              </PopoverClose>
            )}
            {crewmate.onPage === null ? null : (
              <PopoverClose
                onClick={crewmate.onPage}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.crewmatePage(crewmate.name)}
                <ChevronRightIcon aria-hidden="true" className="ms-auto text-muted-foreground" />
              </PopoverClose>
            )}
            {crewmate.onClear === null ? null : (
              <PopoverClose
                disabled={crewmate.busy}
                onClick={crewmate.onClear}
                render={<Button className="w-full justify-start" variant="ghost" />}
              >
                {MATE_BAR_WORDS.clearThisConversation}
              </PopoverClose>
            )}
          </div>
        </>
      )}
      {onCrewTab === undefined ? null : (
        <>
          <Separator />
          <div className="flex p-1.5">
            <PopoverClose onClick={onCrewTab} render={<Button size="sm" variant="ghost" />}>
              <UsersIcon aria-hidden="true" />
              {MATE_BAR_WORDS.crewTab}
            </PopoverClose>
          </div>
        </>
      )}
    </div>
  );
}
