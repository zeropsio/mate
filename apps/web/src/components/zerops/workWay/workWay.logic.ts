/**
 * The way work goes, as its drawing shows it over a Mate's work list and the Board: the steps of
 * the work itself (its Drafts, Pull requests, main with what is merged and not released) and the
 * places main and other branches build (each Stage, Production with its version), laid out on one
 * plan (`wayLayout`); and what the drawing shows of the row a person points at and of their
 * presses (`wayShown`).
 */
import type { PlaceRowRead, StateTone } from "@t3tools/client-runtime/data/projections/place";
import type { MateBarAct, MateTaskGroup } from "@t3tools/client-runtime/zerops/mateBar";
import type { StageLacks } from "@t3tools/client-runtime/zerops/stageLacks";

export type WayRoute = "accept" | "merge";

/** A step of the drawing a lane of work lights: Backlog its lead, then its three counts and Live. */
export type WayStep = MateTaskGroup["id"];

/** What the drawing shows beyond its counts. */
export interface WayShown {
  /** The step the row under the pointer stands at. */
  readonly step: WayStep | undefined;
  /** The ways its press would send it, drawn while the pointer is on the press. */
  readonly preview: ReadonlyArray<WayRoute>;
  /** Its press on its way to HQ; `settled`: sent before the pointer came back to it. */
  readonly pending: { readonly route: WayRoute; readonly settled: boolean } | undefined;
  /** A work that just arrived; `fromHalf`: it was shown waiting half way. */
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

/** Nothing pointed at, nothing pressed: the drawing at rest. */
export const WAY_AT_REST: WayShown = {
  step: undefined,
  preview: [],
  pending: undefined,
  flight: undefined,
};

/** The ways a press sends its work; a Check again leaves it where it stands. */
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
  if (point === undefined || found === undefined) return { ...WAY_AT_REST, flight };
  const { group, row } = found;
  const press = input.presses.get(row.key);
  const sent = press?.pending === true ? press : undefined;
  return {
    step: group,
    preview:
      point.press && sent === undefined && flight === undefined && row.act !== undefined
        ? routesOf(row.act)
        : [],
    pending: pendingOf(sent, point),
    flight,
  };
}

/**
 * The pressed works that moved on since: an accepted one once it stands at Pull request, a merged one
 * once it stands Merged or left the list. One HQ left where it stood is kept.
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
      if (act.press === "accept") return group === "review" ? [{ key, route: "accept" }] : [];
      return group === undefined || group === "merged" || group === "live"
        ? [{ key, route: "merge" }]
        : [];
    },
  );
}

/** A place main or another branch builds, as the drawing's last column shows it. */
export interface WayPlace {
  readonly id: string;
  readonly kind: "stage" | "production";
  readonly name: string;
  /** The branch it builds from: main's places hang off main, another branch's off its own tag. */
  readonly from: string;
  /** What it runs or how it stands, in its row's words (`placeRows`). */
  readonly word: string | undefined;
  /** `word` in one word, for the column a phone leaves a place; none where it is one already. */
  readonly brief?: string | undefined;
  readonly tone: StateTone | undefined;
  /** Work on it is under way: its mark breathes. */
  readonly moving: boolean;
  /** Its page's key (`PlaceRowRead.page`), which its step opens; none where it has no page. */
  readonly page: string | undefined;
  /** The values a Stage waits for (`PlaceRowRead.lacks`): its step says them, not what it runs. */
  readonly lacks?: StageLacks | undefined;
  /** The Stage's services that run another version than HQ last put there (`PlaceRowRead.byHand`), in words. */
  readonly byHand?: string | undefined;
}

/**
 * The places the drawing hangs after main, from the application's place rows: the Stages built
 * from main first, on main's own line, as they run what main holds; then Production, which a
 * release brings it to; then each other branch's Stages under its tag. Production says the version it runs, a Stage how it stands, or that it is behind its
 * branch; a failure says itself first. Dev and the row saying there is no Stage are none of them.
 */
export function wayPlacesOf(rows: ReadonlyArray<PlaceRowRead>): ReadonlyArray<WayPlace> {
  const places = rows.flatMap((row): ReadonlyArray<WayPlace> => {
    if (row.kind === "dev" || row.noStage === true) return [];
    const failed = row.state?.tone === "danger";
    const from = row.source?.branch ?? "main";
    // Behind its branch, a running Stage waits for someone to build it again: its mark says so too.
    const behind =
      !failed && row.lacks === undefined && row.kind === "stage" && row.source?.behind === true;
    // Live only where the state read says it serves: while it is read, stopped or restarted, its own word.
    const serves =
      row.state?.away !== true && (row.state?.tone === "success" || row.state?.tone === "info");
    const said: Pick<WayPlace, "word" | "brief"> = behind
      ? { word: WAY_WORDS.behind(from), brief: WAY_WORDS.behindBrief }
      : row.kind === "production" && row.version !== undefined && serves
        ? { word: WAY_WORDS.live(row.version), brief: WAY_WORDS.liveBrief }
        : { word: row.state?.word, brief: row.state?.brief };
    return [
      {
        id: row.id,
        kind: row.kind,
        name: row.name,
        from,
        ...said,
        tone: behind ? "warning" : row.state?.tone,
        moving: row.state?.moving === true,
        page: row.page,
        ...(row.lacks === undefined ? {} : { lacks: row.lacks }),
        ...(row.byHand === undefined ? {} : { byHand: row.byHand }),
      },
    ];
  });
  const onMain = (place: WayPlace) => place.kind === "production" || place.from === "main";
  return [
    ...places.filter((place) => place.kind === "stage" && onMain(place)),
    ...places.filter((place) => place.kind === "production"),
    ...places
      .filter((place) => !onMain(place))
      .sort((left, right) => left.from.localeCompare(right.from)),
  ];
}

/** What the drawing says of a place beyond its row's words. */
export const WAY_WORDS = {
  live: (version: string) => `${version} live`,
  behind: (branch: string) => `Behind ${branch}`,
  liveBrief: "Live",
  behindBrief: "Behind",
} as const;

/**
 * The drawing's lines and spacing, which hold at every width: the work's own line runs from the
 * lead (a Mate's face, or everyone's) up to its Drafts and Pull requests and down into main; main's
 * line runs on to its places, one row each, the first beside main and the rest under it on main's
 * trunk; each other branch's places stand under those, the first from its branch's tag and the rest
 * on that branch's own trunk.
 */
export const WAY = {
  /** The line main runs along, the lead and main's count on it. */
  main: 84,
  /** The line the work's own steps stand on, above main's. */
  work: 40,
  /** main's name, under its count. */
  names: 114,
  /** The tag of the first other branch stands clear of main's name. */
  firstTag: 138,
  /** Between two places' rows, and more between two branches. */
  pitch: 40,
  branchGap: 12,
  /** Under the last row, its words included. */
  foot: 32,
  /** The widest the drawing is planned for, and the narrowest. */
  widest: 720,
  narrowest: 300,
} as const;

/** Where each column stands at a width: the steps closer together where the room is short. */
export interface WayPlan {
  readonly width: number;
  /** The Backlog's count, left of the lead on main's line. */
  readonly backlog: number;
  readonly lead: number;
  readonly drafts: number;
  readonly review: number;
  readonly merged: number;
  /** Where main's line, and each branch's, fans out to its places. */
  readonly trunk: number;
  /** A place's mark, and where its words start. */
  readonly place: number;
  readonly words: number;
  /** Characters of a place's name its column holds. */
  readonly nameRoom: number;
  /**
   * How wide what it draws is, to its longest place's line: the drawing stands at this width,
   * centred in its room, never at the room's start with the names' spare column empty after it.
   */
  readonly extent: number;
}

const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * A character of a place's name, as the drawing's caption type sets it, on average: "Behind
 * release" measures 78 px over its 14.
 */
const NAME_LETTER = 5.6;
/** The least a place's longest line takes, however few its letters: "Moved away" measures 67 px over its 10. */
const NAME_LEAST = 68;

/**
 * The plan at a width (`WAY.narrowest`..`WAY.widest`) for places whose longest line (a name, or the
 * word under it) is `nameChars` long: the names get the column they need, and the steps spread over
 * the rest of the room, so the drawing fills its card rather than bunching at its start. `type`:
 * how large its words are drawn against 16 px (a phone's are larger).
 */
export function wayPlan(width: number, nameChars: number, type = 1): WayPlan {
  const letter = NAME_LETTER * type;
  const room = Math.min(WAY.widest, Math.max(WAY.narrowest, Math.round(width)));
  const narrow = room < 380;
  // Backlog's ground (60 wide) stands clear of the drawing's edge and of the lead's face beside it.
  const backlog = 30;
  const lead = backlog + clamp(Math.round(48 / type), Math.round(room / (10 * type)), 64);
  // Clear of main's name under its count, with air before the places: PRs and main stand back
  // from Stage and Production so the places' column reads apart from the work's steps.
  const trunkGap = clamp(Math.round(44 / type), Math.floor((room * 0.09) / type), 52);
  const toWords = narrow ? 25 : 32;
  const nameWidth = (chars: number) => Math.ceil(Math.max(NAME_LEAST * type, chars * letter));
  const names = nameWidth(Math.min(nameChars, 24));
  // Larger words take their room from every gap alike.
  const step = clamp(
    Math.round(36 / type),
    Math.floor((room - lead - trunkGap - toWords - names - 6) / 3),
    112,
  );
  const drafts = lead + step;
  const review = drafts + step;
  const merged = review + step;
  const trunk = merged + trunkGap;
  const place = trunk + (narrow ? 12 : 16);
  const words = place + (narrow ? 13 : 16);
  const nameRoom = Math.max(8, Math.floor((room - words - 6) / letter));
  return {
    width: room,
    backlog,
    lead,
    drafts,
    review,
    merged,
    trunk,
    place,
    words,
    nameRoom,
    extent: Math.min(room, words + nameWidth(Math.min(nameChars, nameRoom)) + 8),
  };
}

/** One place's row on the plan. */
export interface WayRow {
  readonly place: WayPlace;
  readonly y: number;
  /** The first row of its branch: main's beside main's count, another's from its tag. */
  readonly first: boolean;
  /** Its branch's tag, on the first row another branch builds. */
  readonly tag: string | undefined;
  /**
   * Production while main holds merged changes no release put there yet, or says no number of them:
   * its way from main is a release still to come.
   */
  readonly awaitsRelease: boolean;
  /** Where its way leaves its branch's trunk: its own line, or the row above it. */
  readonly joins: number;
}

export interface WayLayout {
  readonly rows: ReadonlyArray<WayRow>;
  /** Each branch's trunk, from its first row down to its last; none for a branch of one place. */
  readonly trunks: ReadonlyArray<{ readonly from: number; readonly to: number }>;
  readonly height: number;
}

/**
 * Where each place stands: main's in order from main's own line down its trunk, then each other
 * branch's, a little apart, the first clear of main's name and from its branch's one tag. A branch's
 * trunk runs down to its last row that runs what main holds: Production awaiting a release hangs
 * from the row above it by a way of its own. `merged` is the count of merged changes the next
 * release takes (`TasksPanelView.merged`).
 */
export function wayLayout(places: ReadonlyArray<WayPlace>, merged: number | null): WayLayout {
  const rows: WayRow[] = [];
  const trunks: Array<{ from: number; to: number }> = [];
  let start = 0;
  let reach = 0;
  const close = () => {
    if (reach > start) trunks.push({ from: start, to: reach });
  };
  for (const place of places) {
    const branch = place.kind === "production" ? "main" : place.from;
    const last = rows.at(-1);
    const lastBranch =
      last === undefined ? "main" : last.place.kind === "production" ? "main" : last.place.from;
    const first = last === undefined || branch !== lastBranch;
    const y =
      last === undefined
        ? branch === "main"
          ? WAY.main
          : WAY.firstTag
        : first
          ? Math.max(last.y + WAY.pitch + WAY.branchGap, WAY.firstTag)
          : last.y + WAY.pitch;
    const awaitsRelease = place.kind === "production" && merged !== 0;
    if (first) {
      if (last !== undefined) close();
      start = y;
      reach = y;
    } else if (!awaitsRelease) reach = y;
    rows.push({
      place,
      y,
      first,
      tag: first && branch !== "main" ? branch : undefined,
      awaitsRelease,
      joins: first || last === undefined ? y : last.y,
    });
  }
  if (rows.length > 0) close();
  const end = rows.at(-1)?.y;
  return {
    rows,
    trunks,
    height: Math.max(WAY.names + 14, (end ?? WAY.main) + WAY.foot),
  };
}
