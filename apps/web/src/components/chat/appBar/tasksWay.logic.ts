/** What the drawing over the tasks list shows of the row a person points at and of their presses. */
import type { MateBarAct, MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";

export type WayRoute = "accept" | "merge";

/** What the drawing shows beyond its counts. */
export interface WayShown {
  /** The step the row under the pointer stands at. */
  readonly step: "draft" | "ready" | undefined;
  /** That row's number, on the branch. */
  readonly number: number | undefined;
  /** The ways its press would send it, drawn while the pointer is on the press. */
  readonly preview: ReadonlyArray<WayRoute>;
  /** Its press on its way to HQ; `settled`: sent before the pointer came back to it. */
  readonly pending: { readonly route: WayRoute; readonly settled: boolean } | undefined;
  /** A task that just arrived; `fromHalf`: it was shown waiting half way. */
  readonly flight: WayFlight | undefined;
}

export interface WayFlight {
  readonly id: number;
  readonly route: WayRoute;
  readonly fromHalf: boolean;
}

/** A press the person made here, until its row moves on or HQ's answer leaves it where it stood. */
export interface WayPress {
  readonly act: MateBarAct;
  readonly at: number;
  /** HQ has not answered it yet. */
  readonly pending: boolean;
}

/** The row under the pointer. */
export interface WayPoint {
  readonly key: string;
  readonly at: number;
  /** The pointer is on its press. */
  readonly press: boolean;
}

/** The ways a press sends its task; an Update Preview leaves it where it stands. */
const ROUTES_OF: Readonly<Partial<Record<MateBarAct["press"], ReadonlyArray<WayRoute>>>> = {
  accept: ["accept"],
  "accept-merge": ["accept", "merge"],
  merge: ["merge"],
};
const routesOf = (act: MateBarAct): ReadonlyArray<WayRoute> => ROUTES_OF[act.press] ?? [];

const rowsOf = (groups: ReadonlyArray<MateTaskGroup>) =>
  groups.flatMap((group) => group.rows.map((row) => ({ group: group.id, row })));

const pendingOf = (sent: WayPress | undefined, point: WayPoint): WayShown["pending"] => {
  const route = sent === undefined ? undefined : routesOf(sent.act)[0];
  return sent === undefined || route === undefined
    ? undefined
    : { route, settled: sent.at < point.at };
};

export function wayShown(input: {
  readonly groups: ReadonlyArray<MateTaskGroup>;
  readonly point: WayPoint | undefined;
  readonly presses: ReadonlyMap<string, WayPress>;
  readonly flight: WayFlight | undefined;
}): WayShown {
  const { point, flight } = input;
  const found =
    point === undefined ? undefined : rowsOf(input.groups).find(({ row }) => row.key === point.key);
  if (point === undefined || found === undefined)
    return { step: undefined, number: undefined, preview: [], pending: undefined, flight };
  const { group, row } = found;
  const press = input.presses.get(row.key);
  const sent = press?.pending === true ? press : undefined;
  return {
    step: group === "accept" ? "draft" : group === "merge" ? "ready" : undefined,
    number: row.number,
    preview:
      point.press && sent === undefined && flight === undefined && row.act !== undefined
        ? routesOf(row.act)
        : [],
    pending: pendingOf(sent, point),
    flight,
  };
}

/**
 * The pressed tasks that moved on since: an accepted one once it stands ready to merge, a merged
 * one once it left the list. One whose checks still run has not arrived and is kept; so is one HQ
 * left where it stood.
 */
export function wayArrived(
  groups: ReadonlyArray<MateTaskGroup>,
  presses: ReadonlyMap<string, WayPress>,
): ReadonlyArray<{ readonly key: string; readonly route: WayRoute }> {
  const standing = new Map(rowsOf(groups).map(({ group, row }) => [row.key, group]));
  return [...presses].flatMap<{ readonly key: string; readonly route: WayRoute }>(
    ([key, { act }]) => {
      const group = standing.get(key);
      const routes = routesOf(act);
      if (routes.length === 0) return [];
      if (act.press === "accept") return group === "merge" ? [{ key, route: "accept" }] : [];
      return group === undefined ? [{ key, route: "merge" }] : [];
    },
  );
}

/** Characters of a name that fit centred under its face, and from the drawing's edge. */
const CENTRED = 8;
const LONGEST = 30;

/** The Mate's name under its face: centred while it fits there, else from the drawing's edge. */
export function wayNameOf(name: string): { readonly words: string; readonly centred: boolean } {
  const letters = [...name];
  return {
    words: letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join("")}…` : name,
    centred: letters.length <= CENTRED,
  };
}
