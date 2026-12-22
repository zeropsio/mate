/**
 * A Mate's crews in its top bar, as lights. One crew stands whole, its crewmates side by side, each
 * always in its own place: whoever works now in colour inside the turning ring, the rest gone grey,
 * one that asks the reader with the amber dot. So a glance says how many work and who, and nothing
 * moves as one stops and another starts. Then how far its run is, after two bars while it is
 * paused. The Mate's other crews follow as one small mark each. On a bar with no room for the
 * lights the crew stands as its one mark, ringed while anyone works. Where two or more are at a task
 * at once, no one of them stands for the rest: they are one sign with their count (`CrewsSign`).
 *
 * In a crewmate's conversation its light stands raised in its own place, by name, its crew in sight
 * around it.
 */
import { crewLights } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  barCrewWorks,
  barSeatState,
  crewInLight,
  MATE_BAR_WORDS,
  type MateBarCrew,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { PauseIcon, UsersIcon } from "lucide-react";

import { cn } from "~/lib/utils";

import { Dot } from "../../ui/dot";
import { PlaceSwitchItem } from "../../ui/place-switch";
import { Text } from "../../ui/text";
import { FACE_GREY, FACE_PAINT_EASE } from "../menuFace";
import { FaceCluster, MateFace, WorkRing } from "../primitives";

/** How many crewmates stand whole, and how many other crews; the rest are counted. */
const FACES = 8;
const CREWS = 2;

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

/** A crew as its one small mark: three of its faces, the amber dot while one asks. */
export function CrewMark({
  crew,
  ground,
  quiet = false,
}: {
  readonly crew: MateBarCrew;
  readonly ground: "muted" | "popover";
  /** Another crew is at work beside it: it recedes, and one of its own that asks does not. */
  readonly quiet?: boolean;
}) {
  const { faces } = crewLights(
    crew.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on: quiet, room: 3 },
  );
  return (
    <FaceCluster
      asks={crew.seats.some((seat) => seat.asks)}
      faces={faces}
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

/**
 * Two or more crews at a task at once, as one sign: the crews' mark, in the turning ring while anyone
 * works, and how many are at it. A crewmate who asks the reader stands in the mark's place with the
 * amber dot. It is one size with two crews or ten; who works on what is its card's. In a
 * crewmate's conversation that crewmate stands raised after it.
 */
function CrewsSign({
  crews,
  atTask,
  open,
}: {
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** How many of them are at a task. */
  readonly atTask: number;
  readonly open: { readonly crewId: string; readonly handle: string } | null;
}) {
  const raised = crews
    .find((crew) => crew.id === open?.crewId)
    ?.seats.find((seat) => seat.handle === open?.handle);
  const asks = crews.flatMap((crew) => crew.seats).find((seat) => seat.asks && seat !== raised);
  const { count, said } = MATE_BAR_WORDS.crewsAtWork(atTask);
  return (
    <span
      className="flex items-center gap-2 [--mark-ground:var(--place-switch-ground)] [--menu-ground:var(--place-switch-ground)]"
      data-crews-sign=""
    >
      {asks === undefined ? (
        <span className="relative flex size-5 shrink-0 items-center justify-center">
          <UsersIcon aria-hidden="true" className="size-4" />
          <WorkRing on={crews.some(barCrewWorks)} />
        </span>
      ) : (
        <CrewLight face={{ ...asks, state: "needs" }} />
      )}
      <span className="hidden whitespace-nowrap @md/app-bar:inline">
        {count}
        {/* On a bar with little room its ring says it alone. */}
        <span className="hidden @2xl/app-bar:inline">{` ${said}`}</span>
      </span>
      {raised === undefined ? null : (
        <PlaceSwitchItem
          className="-me-1 ms-1 [--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
          raised
        >
          <CrewLight
            face={{ ...raised, state: raised.asks ? "needs" : raised.working ? "working" : "idle" }}
          />
          <span className="ms-0.5 max-w-32 truncate">{raised.name}</span>
        </PlaceSwitchItem>
      )}
    </span>
  );
}

export function CrewLights({
  crews,
  open = null,
}: {
  readonly crews: ReadonlyArray<MateBarCrew>;
  /** The crewmate whose conversation is open, raised in its place; `null` in the Mate's own. */
  readonly open?: { readonly crewId: string; readonly handle: string } | null;
}) {
  const lit = crewInLight(crews, open?.crewId);
  if (lit === undefined) return null;
  const atTask = crews.filter((crew) => crew.doing.kind === "at-work").length;
  if (atTask > 1) return <CrewsSign atTask={atTask} crews={crews} open={open} />;
  const others = crews.filter((crew) => crew !== lit);
  const on = lit.doing.kind === "at-work";
  const { faces, more, moreAsks } = crewLights(
    lit.seats.map((seat) => ({ ...seat, state: barSeatState(seat) })),
    { on, room: FACES },
  );
  const raised = lit.seats.find((seat) => seat.handle === open?.handle);
  return (
    <span className="flex items-center gap-3 [--mark-ground:var(--place-switch-ground)] [--menu-ground:var(--place-switch-ground)]">
      <span className="flex items-center @xl/app-bar:hidden">
        {raised === undefined ? (
          <CrewMark crew={lit} ground="muted" />
        ) : (
          <CrewLight
            face={{
              ...raised,
              state: faces.find(({ key }) => key === raised.handle)?.state ?? "idle",
            }}
          />
        )}
      </span>
      <span className="hidden items-center gap-2.5 px-1 @xl/app-bar:flex" data-crew-lights="">
        {faces.map((face) =>
          face.key === raised?.handle ? (
            <PlaceSwitchItem
              className="-mx-1 [--mark-ground:var(--color-popover)] [--menu-ground:var(--color-popover)]"
              key={face.key}
              raised
            >
              <CrewLight face={{ ...face, quiet: false }} />
              <span className="ms-0.5 max-w-32 truncate">{raised.name}</span>
            </PlaceSwitchItem>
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
      <CrewFar className="hidden @xl/app-bar:flex" crew={lit} />
      {others.length === 0 ? null : (
        <span className="hidden items-center gap-3 @xl/app-bar:flex">
          {others.slice(0, CREWS).map((crew) => (
            <CrewMark crew={crew} ground="muted" key={crew.id} quiet={on || barCrewWorks(lit)} />
          ))}
          {others.length > CREWS ? (
            <Text render={<span />} variant="meta">{`+${String(others.length - CREWS)}`}</Text>
          ) : null}
        </span>
      )}
    </span>
  );
}
