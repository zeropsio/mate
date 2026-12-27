/**
 * A Mate's crews in its top bar. A crew stands open, person by person, where it is the one the
 * reader is in (a crewmate's conversation), else the one at work, else the Mate's only crew. Each
 * crewmate keeps its own place: whoever works now in colour inside the turning ring, the rest gone
 * grey, one that asks the reader with the amber dot. So a glance says how many work and who, and
 * nothing moves as one stops and another starts. Then how far its run is, after two bars while it is
 * paused.
 *
 * Every other crew is one mark, its first three people together (`CrewMark`): one at work in the ring
 * with its own count, and all alike while none works. The free ones beside a crew that stands open
 * are only counted, after a line, so none of them reads as its crewmate.
 *
 * In a crewmate's conversation that crewmate is the place the reader stands on: raised by name in its
 * own seat among its crew, a press of its own (`raise`); everything around it is the crews' card's
 * (`card`). On a bar with no room the crews stand as their marks alone.
 */
import { crewLights } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewFar } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  barCrewWorks,
  barSeatState,
  MATE_BAR_WORDS,
  type MateBarCrew,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { PauseIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Dot } from "../../ui/dot";
import { Separator } from "../../ui/separator";
import { Text } from "../../ui/text";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { FaceCluster, MateFace } from "../primitives";

/** How many crewmates stand whole, and how many crews as their marks; the rest are counted. */
const FACES = 8;
const MARKS = 3;

/** One crewmate's light: its face in the ring while it works, the amber dot while it asks. */
export function CrewLight({
  face,
}: {
  readonly face: {
    readonly tint: MateTintId;
    readonly shape?: MateShapeId | undefined;
    readonly state: MateMarkState;
    readonly quiet?: boolean | undefined;
  };
}) {
  return (
    <span className="relative flex size-5 shrink-0">
      <span className={cn("flex", FACE_PAINT_EASE, face.quiet === true && FACE_GREY)}>
        <MateFace
          className="size-5"
          greets
          ring={face.state === "working"}
          shape={face.shape}
          size={20}
          state={face.state}
          tint={face.tint}
        />
      </span>
      {face.state === "needs" ? <Dot corner="top-end" tone="warning" /> : null}
    </span>
  );
}

const crewAsks = (crew: MateBarCrew): boolean => crew.seats.some((seat) => seat.asks);

/**
 * A crew as its one small mark: its first three people in their own colours, whoever of them works, in
 * the turning ring while anyone of the crew does, the amber dot while one `asks`.
 */
function CrewMark({
  crew,
  asks = crewAsks(crew),
}: {
  readonly crew: MateBarCrew;
  readonly asks?: boolean;
}) {
  const { faces } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: false, room: 3 },
  );
  return (
    <FaceCluster
      asks={asks}
      faces={faces.map((face) => ({ ...face, quiet: false }))}
      ground="muted"
      size={20}
      works={barCrewWorks(crew)}
    />
  );
}

/** How far a crew's run is, after two bars while it is paused. */
export function CrewFar({
  crew,
  className,
}: {
  readonly crew: Pick<MateBarCrew, "progress" | "paused">;
  readonly className?: string | undefined;
}) {
  if (crew.progress === undefined && crew.paused !== true) return null;
  return (
    <span className={cn("flex shrink-0 items-center gap-1.5", className)}>
      {crew.paused === true ? (
        <PauseIcon
          aria-label="Paused"
          className="size-3 fill-current text-muted-foreground"
          role="img"
        />
      ) : null}
      {crew.progress === undefined ? null : (
        <Text className="tabular-nums" render={<span />} variant="meta">
          <span className="text-foreground">{crewFar(crew.progress).count}</span>
          {` of ${String(crew.progress.total)} ${crewFar(crew.progress).what}`}
        </Text>
      )}
    </span>
  );
}

/** A crew is at work while its run is on, or while anyone of it works for the reader. */
const atWork = (crew: MateBarCrew): boolean => crew.doing.kind === "at-work" || barCrewWorks(crew);

const seatLook = (seat: MateBarCrew["seats"][number]): MateMarkState =>
  seat.asks ? "needs" : seat.working ? "working" : "idle";

/** The crewmate whose conversation is open, as its raised place draws it: its light and its name. */
function CrewmateLook({ seat }: { readonly seat: MateBarCrew["seats"][number] }) {
  return (
    <>
      <CrewLight face={{ ...seat, state: seatLook(seat) }} />
      <span className="ms-0.5 hidden max-w-32 truncate @md/app-bar:inline">{seat.name}</span>
    </>
  );
}

/**
 * Crews drawn as their marks alone, where the bar has no room for more: the first below a phone, one
 * that asks before the others. What a crew the bar has no room for (`beyond`) asks is the first
 * mark's dot.
 */
function NarrowMarks({
  crews,
  beyond,
}: {
  readonly crews: ReadonlyArray<MateBarCrew>;
  readonly beyond: ReadonlyArray<MateBarCrew>;
}) {
  const asking = crews.toSorted((a, b) => Number(crewAsks(b)) - Number(crewAsks(a)));
  return (
    <span className="flex items-center gap-3 @2xl/app-bar:hidden">
      {asking.map((crew, index) => (
        <span
          className={cn("items-center gap-2", index === 0 ? "flex" : "hidden @md/app-bar:flex")}
          key={crew.id}
        >
          <CrewMark asks={crewAsks(crew) || (index === 0 && beyond.some(crewAsks))} crew={crew} />
          <CrewFar className="hidden @md/app-bar:flex" crew={crew} />
        </span>
      ))}
    </span>
  );
}

/** The crews that do not stand open: those at work, or all while none is, then how many are free. */
function OtherCrews({
  marks,
  counted,
  lined,
}: {
  readonly marks: ReadonlyArray<MateBarCrew>;
  readonly counted: ReadonlyArray<MateBarCrew>;
  /** One crew stands open before them: a line parts them from its people. */
  readonly lined: boolean;
}) {
  if (marks.length + counted.length === 0) return null;
  const asks = [...marks, ...counted].some(crewAsks);
  const line = <Separator className="h-4" orientation="vertical" />;
  return (
    // Beside an open crew they give way first, so the Mate's own name keeps its room; never while
    // one of them asks.
    <span
      className={cn(
        "items-center gap-3",
        !lined || asks
          ? "flex"
          : marks.length > 0
            ? "hidden @5xl/app-bar:flex"
            : "hidden @4xl/app-bar:flex",
      )}
    >
      {lined ? line : null}
      {marks.map((crew) => (
        <span className="flex items-center gap-2 px-0.5" key={crew.id}>
          <CrewMark crew={crew} />
          <CrewFar crew={crew} />
        </span>
      ))}
      {counted.length === 0 ? null : (
        <>
          {lined ? null : line}
          <Text className="relative" render={<span />} variant="meta">
            {MATE_BAR_WORDS.moreCrews(counted.length)}
            {counted.some(crewAsks) ? <Dot corner="top-end" tone="warning" /> : null}
          </Text>
        </>
      )}
    </span>
  );
}

/**
 * Where a part of them stands: all of them; before or after the crewmate the reader is with; or
 * before it only on a bar with no room, where that crewmate is the first of its crew.
 */
export type CrewsPart = "all" | "before" | "narrow-before" | "after";

export function CrewLights({
  crews,
  open = null,
  card,
  raise,
}: {
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** The crewmate whose conversation is open, by its crew and handle; `null` in the Mate's own. */
  readonly open?: { readonly crewId: string; readonly handle: string } | null;
  /** Makes a part of them the press that opens the crews' card (`CrewsPart`). */
  readonly card: (part: ReactNode, place: CrewsPart) => ReactNode;
  /** Makes the open crewmate its own raised place. */
  readonly raise: (look: ReactNode) => ReactNode;
}) {
  const working = crews.filter(atWork);
  const home = crews.find((crew) => crew.id === open?.crewId);
  const here = home?.seats.find((seat) => seat.handle === open?.handle);
  const opened =
    (here === undefined ? undefined : home) ??
    (crews.length === 1 ? crews[0] : working.length === 1 ? working[0] : undefined);
  const others = crews.filter((crew) => crew !== opened);
  const marks = (opened !== undefined || working.length > 0 ? others.filter(atWork) : others).slice(
    0,
    opened === undefined ? MARKS : MARKS - 1,
  );
  const counted = others.filter((crew) => !marks.includes(crew));
  const after = <OtherCrews counted={counted} lined={opened !== undefined} marks={marks} />;
  if (opened === undefined)
    return card(
      <>
        <NarrowMarks beyond={counted} crews={marks} />
        <span className="hidden @2xl/app-bar:flex">{after}</span>
      </>,
      "all",
    );
  const { faces, more, moreAsks } = crewLights(
    opened.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: opened.doing.kind === "at-work", room: FACES },
  );
  const lights = (drawn: typeof faces) =>
    drawn.map((face) => <CrewLight face={face} key={face.key} />);
  const tail = (
    <>
      {more === 0 ? null : (
        <Text className="relative" render={<span />} variant="meta">
          {`+${String(more)}`}
          {moreAsks ? <Dot corner="top-end" tone="warning" /> : null}
        </Text>
      )}
    </>
  );
  if (here === undefined)
    return card(
      <>
        <NarrowMarks beyond={others} crews={[opened]} />
        <span className="hidden items-center gap-3 @2xl/app-bar:flex">
          <span className="flex items-center gap-2.5 px-1" data-crew-lights="">
            {lights(faces)}
            {tail}
          </span>
          <CrewFar crew={opened} />
          {after}
        </span>
      </>,
      "all",
    );
  const seat = faces.findIndex((face) => face.key === here.handle);
  const before = seat === -1 ? faces : faces.slice(0, seat);
  const beyond = seat === -1 ? [] : faces.slice(seat + 1);
  return (
    <>
      {card(
        <>
          <NarrowMarks beyond={others} crews={[opened]} />
          <span className="hidden items-center gap-2.5 ps-1 @2xl/app-bar:flex">
            {lights(before)}
          </span>
        </>,
        before.length === 0 ? "narrow-before" : "before",
      )}
      {raise(<CrewmateLook seat={here} />)}
      {card(
        <span className="flex items-center gap-3">
          {beyond.length === 0 && more === 0 ? null : (
            <span className="flex items-center gap-2.5 pe-1">
              {lights(beyond)}
              {tail}
            </span>
          )}
          <CrewFar crew={opened} />
          {after}
        </span>,
        "after",
      )}
    </>
  );
}
