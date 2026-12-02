import type { CSSProperties } from "react";

export const FILM_DURATION = 79;

/** A track takes its offset and pause from the panel's shared clock. */
export function filmTrack(
  name: string,
  origin?: string,
  box: CSSProperties["transformBox"] = "fill-box",
): CSSProperties {
  return {
    animation: `lf-${name} ${FILM_DURATION}s linear var(--lf-delay) both var(--lf-play-state)`,
    transformOrigin: origin,
    transformBox: origin === undefined ? undefined : box,
  };
}

/** The timed highlights sit out an ordinary held frame. */
export function filmEmphasis(name: string, origin?: string): CSSProperties {
  const track = filmTrack(name, origin);
  return { ...track, animation: `var(--lf-emphasis, ${track.animation})` };
}
