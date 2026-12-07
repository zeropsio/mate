/**
 * What heads the Board's page (the navigation canvas's frame C): the project's pill standing on the
 * Board, with the project's current Mate where there is one (I2) and without a Mate's part where
 * there is none (I6), and a trail that holds only what the pill does not (I8): Overview, then the
 * Board. The pill's project part is the way up to the project's page, so the trail names no project.
 *
 * Pure: no React.
 */
import type { PillHere } from "@t3tools/client-runtime/zerops/pillParts";

/** The pill the Board mounts: a Mate's (`MateAppBar`) or the project's alone (`ProjectAppBar`). */
export type BoardBar<Mate> =
  | { readonly kind: "mate"; readonly here: PillHere; readonly mate: Mate }
  | { readonly kind: "project"; readonly here: PillHere };

/**
 * @param current the project's current Mate (`useCurrentMate`), undefined where there is none
 * @returns the pill to mount and the trail's input (`pageTrail`)
 */
export function boardHead<Mate>(current: Mate | undefined): {
  readonly bar: BoardBar<Mate>;
  readonly trail: { readonly here: string };
} {
  return {
    bar:
      current === undefined
        ? { kind: "project", here: "board" }
        : { kind: "mate", here: "board", mate: current },
    trail: { here: "Board" },
  };
}
