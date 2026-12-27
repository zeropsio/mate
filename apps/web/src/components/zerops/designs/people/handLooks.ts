/**
 * The values a person changes by hand (`RoomLook`), as the others see them while they do it: each
 * said value stands at its time on the hand's clock; between two of a drag, every number passes
 * through the ones between, so a size or a colour moves as evenly as the hand; pressed values
 * (arrows) step at the moment each was pressed. Values of two shapes (`auto` to `120px`) step.
 */
import type { RoomValues } from "~/zerops/designs/designRoom";

const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu;

/** A hex colour as `rgb()`, so it passes through the colours between as every other value does. */
function plain(value: string): string {
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.exec(value.trim())?.[1];
  if (hex === undefined) return value;
  const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
  const [r, g, b, a = 255] = (full.match(/../gu) ?? []).map((pair) => Number.parseInt(pair, 16));
  return a === 255
    ? `rgb(${r} ${g} ${b})`
    : `rgb(${r} ${g} ${b} / ${Math.round((a / 255) * 1000) / 1000})`;
}

/** One value a share of the way from `from` to `to`: number by number where both say the same shape. */
function between(from: string | null, to: string | null, share: number): string | null {
  if (share <= 0) return from;
  if (share >= 1 || from === null || to === null) return to;
  const a = plain(from);
  const b = plain(to);
  const ours = a.match(NUMBER) ?? [];
  const theirs = b.match(NUMBER) ?? [];
  if (
    ours.length === 0 ||
    ours.length !== theirs.length ||
    a.replace(NUMBER, "#") !== b.replace(NUMBER, "#")
  )
    return from;
  let index = 0;
  return a.replace(NUMBER, () => {
    const x = Number(ours[index]);
    const y = Number(theirs[index]);
    index += 1;
    return String(Math.round((x + (y - x) * share) * 100) / 100);
  });
}

/**
 * The values each element shows at `at`, a place among the said ones (`2.5`: halfway from the
 * third to the fourth). `eased`: passed through; else the one said last by then stands.
 */
export function valuesAt(
  said: ReadonlyArray<ReadonlyArray<RoomValues>>,
  at: number,
  eased: boolean,
): ReadonlyArray<RoomValues> {
  const last = said.length - 1;
  // A step stands from the moment it was said: a place a hair under it is still the one before.
  const index = Math.max(0, Math.min(last, Math.floor(at + 1e-6)));
  const share = at - index;
  const from = said[index]!;
  const to = said[index + 1];
  if (!eased || to === undefined || share <= 0) return from;
  return from.map((values, element) =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        name,
        between(value, to[element]?.[name] ?? value, share),
      ]),
    ),
  );
}
