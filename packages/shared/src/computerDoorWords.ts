/**
 * Why a computer closed for a Mate, in the words of the question on the web, in the Mac's menu, in the
 * Windows sign and in a terminal: one source, so a person reads one sentence wherever they are asked.
 */
import type { ZeropsComputerDoorReason } from "@t3tools/contracts";

import { clockWords, type HourClock, sameDay } from "./dateWords.ts";
import { countWords } from "./listWords.ts";

type Reason = Pick<ZeropsComputerDoorReason, "kind" | "at"> & Partial<ZeropsComputerDoorReason>;

export interface DoorPlace {
  readonly mate: string;
  readonly now: number;
  readonly clock: HourClock;
  /** A person's name by their id at Zerops, where the surface knows people. */
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
}

const WAYS: Readonly<Record<string, string>> = {
  ssh: "over SSH",
  zerops: "from Zerops",
  code: "in VS Code",
};

const DAY = 86_400_000;
/** By what way somebody came in: "over SSH". */
export const wayWords = (way: string): string => WAYS[way] ?? "by a way we can't name";

const at = (time: number, { now, clock }: DoorPlace) => {
  const hour = clockWords(time, "time", clock);
  if (sameDay(time, now)) return `at ${hour}`;
  if (sameDay(time + DAY, now)) return `yesterday at ${hour}`;
  return `on ${clockWords(time, "dayTime", clock)}`;
};

const lasted = (from: number, to: number) => {
  const minutes = Math.round((to - from) / 60_000);
  if (!(minutes >= 1)) return undefined;
  if (minutes < 60) return `for ${countWords(minutes, "minute")}`;
  const hours = Math.round(minutes / 60);
  return `for ${hours < 48 ? countWords(hours, "hour") : countWords(Math.round(hours / 24), "day")}`;
};

/** What of one kind came, and when: each time it did, or the span it went on. */
interface Times {
  readonly from: number;
  readonly to: number;
  readonly way?: string | undefined;
}

const timesOf = (reason: Reason): ReadonlyArray<Times> => {
  const { way, visits = [] } = reason;
  if (visits.length > 0)
    return visits.map(({ began, seen }) => ({
      from: Date.parse(began),
      to: Date.parse(seen),
      way,
    }));
  const from = Date.parse(reason.at);
  return [{ from, to: reason.until == null ? from : Date.parse(reason.until), way }];
};

/** One thing with its time, way and length, or how many times and when last. */
const said = (what: string, reasons: ReadonlyArray<Reason>, place: DoorPlace) => {
  const times = reasons.flatMap(timesOf).sort((a, b) => a.from - b.from);
  const last = times.at(-1)!;
  const more = reasons.some(({ visitsMore }) => visitsMore === true);
  if (times.length > 1 || more)
    return `${what} ${more ? "more than " : ""}${String(times.length)} times, last ${at(last.from, place)}.`;
  const way = last.way == null ? undefined : wayWords(last.way);
  const rest = [way, lasted(last.from, last.to)].filter((part) => part !== undefined);
  return `${[`${what} ${at(last.from, place)}`, ...rest].join(", ")}.`;
};

type Telling = (reasons: ReadonlyArray<Reason>, place: DoorPlace) => string;

const who = (reasons: ReadonlyArray<Reason>, { nameOf }: DoorPlace) => {
  const ids = new Set(
    reasons.map(({ by }) => (by?.kind === "person" ? (by.userId ?? undefined) : undefined)),
  );
  const [only] = ids;
  return (ids.size === 1 && only !== undefined ? nameOf?.(only) : undefined) ?? "Somebody";
};

/** Each kind HQ names, what weighs most first. */
const TELLS: ReadonlyArray<readonly [is: (reason: Reason) => boolean, tell: Telling]> = [
  [
    ({ kind }) => kind === "mate_entered",
    (reasons, place) =>
      `${said(`Somebody connected to ${place.mate}'s server`, reasons, place)} We can't tell who, or what they changed.`,
  ],
  [
    ({ kind }) => kind === "mate_knocked",
    (reasons, place) =>
      `${said(`Somebody tried to connect to ${place.mate}'s server`, reasons, place)} We can't tell yet whether they got in.`,
  ],
  [
    ({ kind }) => kind === "browser",
    (reasons, place) => {
      const names = new Set(reasons.map(({ browser }) => browser?.name ?? ""));
      const [name] = names;
      const which = names.size === 1 && name ? `, ${name},` : "";
      return said(
        `A new browser${which} gave ${reasons.every(({ elsewhere }) => elsewhere === true) ? "another of your Mates" : place.mate} work`,
        reasons,
        place,
      );
    },
  ],
  [
    ({ kind }) => kind === "operator_entry",
    (reasons, place) => {
      const why = reasons.length === 1 ? reasons[0]!.why : undefined;
      return `${said(`Somebody from Mate's team came into ${place.mate}'s server`, reasons, place)}${why ? ` They gave this reason: “${why}”` : ""}`;
    },
  ],
  [
    ({ kind }) => kind === "mate_variables_changed",
    (reasons, place) =>
      said(`${who(reasons, place)} changed variables of ${place.mate}'s server`, reasons, place),
  ],
  [
    ({ kind }) => kind === "mate_deployed",
    (reasons, place) =>
      said(`${who(reasons, place)} deployed to ${place.mate}'s server`, reasons, place),
  ],
  [
    ({ kind }) => kind === "mate_unwatched",
    (reasons, place) => {
      const what = `Nobody watched who came into ${place.mate}'s server`;
      const [only] = reasons;
      if (reasons.length > 1 || only?.until == null) return said(what, reasons, place);
      const [from, to] = [Date.parse(only.at), Date.parse(only.until)];
      const end = sameDay(from, to)
        ? clockWords(to, "time", place.clock)
        : at(to, place).replace(/^(?:at|on) /u, "");
      return `${what} ${at(from, place).replace(/(^| )at |^on /u, "$1from ")} to ${end}.`;
    },
  ],
  [
    () => true,
    (reasons, place) => said(`Something changed at ${place.mate}'s server`, reasons, place),
  ],
];

/** The most a question tells; what is left is counted, and stands whole under See who came in. */
const TOLD = 2;

/** Why it closed, in at most two things told and the rest counted; "" for no reason. */
export function doorWhy(reasons: ReadonlyArray<Reason>, place: DoorPlace): string {
  const left = new Set(reasons);
  const told = TELLS.flatMap(([is, tell]) => {
    const of = [...left].filter(is);
    for (const one of of) left.delete(one);
    return of.length === 0 ? [] : [{ count: of.length, words: () => tell(of, place) }];
  });
  const rest = told.slice(TOLD).reduce((sum, { count }) => sum + count, 0);
  return [
    ...told.slice(0, TOLD).map(({ words }) => words()),
    ...(rest === 0 ? [] : [`${countWords(rest, "more thing")} happened there.`]),
  ].join(" ");
}
