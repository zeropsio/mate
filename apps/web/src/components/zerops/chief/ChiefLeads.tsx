/**
 * The person's Chief over the Mates it gives work to, as a picture: its mark, a line down to each of
 * their own faces, and how many more there are. It keeps one size however many there are, so what
 * stands beside it never moves. With no Mate of theirs yet, the mark alone.
 */
import { MATE_MARK, type MateShapeId, type MateTintId } from "@t3tools/shared/brand";

import { MateMark } from "../../MateMark";
import { Text } from "../../ui/text";
import { MateFace } from "../primitives/MateFace";

export interface LedMate {
  readonly projectId: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

/** As many as stand under the mark; past them the last place counts the rest. */
const PLACES = 4;
const FACE = 32;
const STEP = FACE + 12;
/** From the mark down to the faces, the bar they hang from, and the turn at its ends. */
const DROP = 16;
const BAR = 7;
const TURN = 6;

/** The stem under the mark, the bar with its rounded ends, and a drop to each place between them. */
function lines(places: number): string {
  const at = (place: number) => FACE / 2 + place * STEP;
  const last = at(places - 1);
  const middle = (at(0) + last) / 2;
  if (places === 1) return `M${middle} 0V${DROP}`;
  const between = Array.from({ length: places - 2 }, (_, k) => `M${at(k + 1)} ${BAR}V${DROP}`);
  return [
    `M${middle} 0V${BAR}`,
    `M${at(0)} ${DROP}V${BAR + TURN}Q${at(0)} ${BAR} ${at(0) + TURN} ${BAR}H${last - TURN}Q${last} ${BAR} ${last} ${BAR + TURN}V${DROP}`,
    ...between,
  ].join("");
}

export function ChiefLeads({ mates }: { readonly mates: ReadonlyArray<LedMate> }) {
  const shown = mates.length > PLACES ? mates.slice(0, PLACES - 1) : mates;
  const more = mates.length - shown.length;
  const places = shown.length + (more > 0 ? 1 : 0);
  const width = places * STEP - (STEP - FACE);
  return (
    <span
      aria-hidden="true"
      className="grid h-28 w-41 flex-none items-center justify-items-start sm:justify-items-center"
    >
      {places === 0 ? (
        <MateMark awake className="h-22 w-18.5" playful />
      ) : (
        <span className="grid justify-items-center gap-1">
          <MateMark awake className="h-14 w-11.75" playful />
          <svg
            fill="none"
            height={DROP}
            stroke={MATE_MARK.color}
            strokeLinecap="round"
            strokeWidth="1.5"
            viewBox={`0 0 ${String(width)} ${String(DROP)}`}
            width={width}
          >
            <path d={lines(places)} />
          </svg>
          <span className="flex gap-3">
            {shown.map((mate) => (
              <MateFace
                key={mate.projectId}
                mark={false}
                shape={mate.shape}
                size={32}
                state="idle"
                tint={mate.tint}
              />
            ))}
            {more === 0 ? null : (
              <span className="grid size-8 place-items-center">
                <Text variant="label">+{more}</Text>
              </span>
            )}
          </span>
        </span>
      )}
    </span>
  );
}
