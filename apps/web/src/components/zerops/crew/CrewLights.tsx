/**
 * A Mate's crews in its top bar. A crew stands open, person by person, only where it stands for all
 * of them: the one at work, or the Mate's only crew. Each crewmate keeps its own place: whoever
 * works now in colour inside the turning ring, the rest gone grey, one that asks the reader with the
 * amber dot. So a glance says how many work and who, and nothing moves as one stops and another
 * starts. Then how far its run is, after two bars while it is paused.
 *
 * Every other crew is one mark, its first three people together (`CrewMark`): each of several at work
 * in the ring with its own count, and all alike while none works. Beside a crew at work the free
 * ones are only counted, after a line, so none of them reads as its crewmate.
 *
 * In a crewmate's conversation its light stands raised, by name: in its own place where its crew
 * stands open, else after the crews. On a bar with no room the crews stand as their marks alone.
 */
import { crewLights } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  barCrewWorks,
  barSeatState,
  MATE_BAR_WORDS,
  type MateBarCrew,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { PauseIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { Dot } from "../../ui/dot";
import { PlaceSwitchItem } from "../../ui/place-switch";
import { Separator } from "../../ui/separator";
import { Text } from "../../ui/text";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { FaceCluster, MateFace, WorkRing } from "../primitives";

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
          shape={face.shape}
          size={20}
          state={face.state}
          tint={face.tint}
        />
      </span>
      <WorkRing on={face.state === "working"} />
      {face.state === "needs" ? <Dot corner="top-end" tone="warning" /> : null}
    </span>
  );
}

/**
 * A crew as its one small mark: its first three people in their own colours, whoever of them works, in
 * the turning ring while anyone of the crew does, the amber dot while one asks.
 */
export function CrewMark({
  crew,
  ground,
}: {
  readonly crew: MateBarCrew;
  readonly ground: "muted" | "popover";
}) {
  const { faces } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: false, room: 3 },
  );
  return (
    <FaceCluster
      asks={crew.seats.some((seat) => seat.asks)}
      faces={faces.map((face) => ({ ...face, quiet: false }))}
      ground={ground}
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
          <span className="text-foreground">{crew.progress.done}</span>
          {` of ${String(crew.progress.total)}`}
        </Text>
      )}
    </span>
  );
}

/** A crew is at work while its run is on, or while anyone of it works for the reader. */
const atWork = (crew: MateBarCrew): boolean => crew.doing.kind === "at-work" || barCrewWorks(crew);

const seatLook = (seat: MateBarCrew["seats"][number]): MateMarkState =>
  seat.asks ? "needs" : seat.working ? "working" : "idle";

/** One crewmate raised by name: whose conversation is open. */
function RaisedLight({ seat }: { readonly seat: MateBarCrew["seats"][number] }) {
  return (
    <PlaceSwitchItem
      className="-mx-1 [--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
      raised
    >
      <CrewLight face={{ ...seat, state: seatLook(seat) }} />
      <span className="ms-0.5 max-w-32 truncate">{seat.name}</span>
    </PlaceSwitchItem>
  );
}

/** The crew that stands for all: its people side by side, then how far its run is. */
function OpenCrew({
  crew,
  raised,
}: {
  readonly crew: MateBarCrew;
  readonly raised: MateBarCrew["seats"][number] | undefined;
}) {
  const { faces, more, moreAsks } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: crew.doing.kind === "at-work", room: FACES },
  );
  return (
    <>
      <span className="flex items-center gap-2.5 px-1" data-crew-lights="">
        {faces.map((face) =>
          raised !== undefined && face.key === raised.handle ? (
            <RaisedLight key={face.key} seat={raised} />
          ) : (
            <CrewLight face={face} key={face.key} />
          ),
        )}
        {more === 0 ? null : (
          <Text className="relative" render={<span />} variant="meta">
            {`+${String(more)}`}
            {moreAsks ? <Dot corner="top-end" tone="warning" /> : null}
          </Text>
        )}
      </span>
      <CrewFar crew={crew} />
    </>
  );
}

export function CrewLights({
  crews,
  open = null,
}: {
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** The crewmate whose conversation is open, raised; `null` in the Mate's own. */
  readonly open?: { readonly crewId: string; readonly handle: string } | null;
}) {
  const working = crews.filter(atWork);
  const opened = crews.length === 1 ? crews[0] : working.length === 1 ? working[0] : undefined;
  const raised = crews
    .find((crew) => crew.id === open?.crewId)
    ?.seats.find((seat) => seat.handle === open?.handle);
  const inPlace = opened !== undefined && opened.id === open?.crewId;
  const marks = (opened !== undefined ? [opened] : working.length > 0 ? working : crews).slice(
    0,
    MARKS,
  );
  const rest = crews.filter((crew) => !marks.includes(crew));
  const restAsks = rest.some((crew) => crew.seats.some((seat) => seat.asks));
  return (
    <span className="flex items-center gap-3 [--mark-ground:var(--place-switch-ground)] [--menu-ground:var(--place-switch-ground)]">
      {/* With no room, whoever's conversation is open, else the crews as their marks alone. */}
      <span className="flex items-center gap-3 @xl/app-bar:hidden">
        {raised === undefined ? (
          marks.map((crew, index) => (
            <span className={index === 0 ? "flex" : "hidden @md/app-bar:flex"} key={crew.id}>
              <CrewMark crew={crew} ground="muted" />
            </span>
          ))
        ) : (
          <CrewLight face={{ ...raised, state: seatLook(raised) }} />
        )}
      </span>
      <span className="hidden items-center gap-3 @xl/app-bar:flex">
        {opened !== undefined ? (
          <OpenCrew crew={opened} raised={inPlace ? raised : undefined} />
        ) : (
          marks.map((crew) => (
            <span className="flex items-center gap-2 px-0.5" key={crew.id}>
              <CrewMark crew={crew} ground="muted" />
              <CrewFar crew={crew} />
            </span>
          ))
        )}
        {rest.length === 0 ? null : (
          // On a bar with less room the Mate's name keeps it, unless someone of them asks.
          <span
            className={cn("items-center gap-3", restAsks ? "flex" : "hidden @4xl/app-bar:flex")}
          >
            <Separator className="h-4" orientation="vertical" />
            <Text className="relative" render={<span />} variant="meta">
              {MATE_BAR_WORDS.moreCrews(rest.length)}
              {restAsks ? <Dot corner="top-end" tone="warning" /> : null}
            </Text>
          </span>
        )}
        {raised === undefined || inPlace ? null : (
          <span className="ms-1.5 flex">
            <RaisedLight seat={raised} />
          </span>
        )}
      </span>
    </span>
  );
}
