/** HQ supplies the headline and actions. Work identifies the changes in the last live release. */
import { clockWords, sameDay, type HourClock } from "@t3tools/shared/dateWords";
import type { ReleaseStep } from "@t3tools/shared/hqRelease";
import type { HqReleaseNext, HqReleaseRequest } from "@t3tools/shared/hqStream";
import type { HqWork } from "@t3tools/shared/hqWork";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import { releaseAct } from "../appOffers.ts";
import { PRODUCTION_MOVED_DETAIL, PRODUCTION_MOVED_HEAD } from "../movedAway.ts";
import {
  RELEASE_CHECKING,
  RELEASE_FROM_ROOT,
  RELEASE_STATUS_UNKNOWN,
  releaseMissedWords,
  releaseUnknownWords,
  type GitMiss,
} from "../release.ts";
import type { AskChoice } from "./mergeAsk.ts";
import { carriedWords, type ReleaseCarried, type ReleaseCommits } from "../carriedWords.ts";

export interface MergedGateRelease {
  readonly next?: HqReleaseNext | undefined;
  readonly suggestion: string | null;
  readonly fromRoot: boolean;
  readonly merged: boolean;
  /** Another organization has Production now (`projectRelease.moved`). */
  readonly moved?: true;
  /** Production is a Git repository: a release is a push, and what runs is that repository's. */
  readonly pushes?: true;
  /** Its last release to there, where not all of it is known pushed (`projectRelease.missed`). */
  readonly missed?: GitMiss;
  /** HQ has not read what waits, so `merged` says nothing yet. */
  readonly reading: boolean;
  /** Whether the reader may make releases, whatever holds this one. */
  readonly mayRelease: boolean;
  readonly requests?: ReadonlyArray<HqReleaseRequest>;
  readonly mayRequest?: boolean;
  readonly known: boolean;
}

/** A person the gate names, by their Zerops user id and name; `you`: the reader. */
export interface GatePerson {
  readonly id: string;
  readonly name: string;
  readonly you: boolean;
}

/** The reader of the gate: their Zerops user id, and what each person is called. */
export interface MergedGateReader {
  readonly id: string | undefined;
  readonly nameOf: (userId: string) => string | undefined;
  readonly pictureOf?: (userId: string) => string | null | undefined;
}

/** Somebody the reader asked: whether their answer is still out, was not now, or can't come. */
export interface AskedPerson extends GatePerson {
  readonly answer: "waits" | "declined" | "lost";
  /** When they were asked, or when they said not now. */
  readonly at: string;
}

/**
 * Where asking for this release stands for a reader who can't release: they pick whom to ask
 * (`mayAsk`), then have asked them (`asked`), each with their own answer, and may ask others or the
 * same again (`choices`: whoever can release and owes no answer).
 */
export type GateRequest =
  | { readonly kind: "mayAsk"; readonly choices: ReadonlyArray<AskChoice> }
  | {
      readonly kind: "asked";
      /** When the reader last asked. */
      readonly at: string;
      readonly asked: ReadonlyArray<AskedPerson>;
      readonly choices: ReadonlyArray<AskChoice>;
    };

/**
 * On a gate somebody releases from: absent where the reader may not ask, and for whoever can
 * release, whose card reads the same whether somebody asked or not: Needs you says who asks them.
 */
interface GateAsks {
  readonly request?: GateRequest;
}

const NO_READER: MergedGateReader = { id: undefined, nameOf: () => undefined };

type AfterMerge = "you" | ReadonlyArray<GatePerson> | null;

type Headline = Pick<HqReleaseNext, "label" | "line" | "tone" | "moving">;
export type MergedGateState = {
  readonly headline?: Headline;
  /** Production is a Git repository (`MergedGateRelease.pushes`), and what its last push missed. */
  readonly pushes?: true;
  readonly missed?: GitMiss;
} & GateCard;

type GateCard =
  /** HQ has not said of the application's next release. */
  | { readonly g: "unread" }
  /** No changes wait. If the gate is closed for another reason, HQ explains why in `says`. */
  | {
      readonly g: "nothing";
      readonly runs: string | null;
      readonly says?: string;
      readonly afterMerge?: AfterMerge;
    }
  /** No release can be made now, for the reason HQ `says`; what is merged waits. */
  | {
      readonly g: "held";
      readonly count: number;
      readonly commits?: ReleaseCommits;
      readonly runs: string | null;
      readonly says: string;
    } /**
     * HQ reads what the next release would carry (its gate's `pending`), as after every merge: nothing
     * is known to wait or not. `yours`: whatever it carries, the release is the reader's to make.
     */
  | { readonly g: "reading"; readonly runs: string | null; readonly yours: boolean }
  /**
   * Nothing merged that Production lacks, and its last release, `version`, landed at `at` carrying
   * `count` changes.
   */
  | {
      readonly g: "released";
      readonly afterMerge?: AfterMerge;
      readonly version: string;
      readonly count: number;
      readonly at: string | null;
    }
  /**
   * The reader may release `next` now, and nobody can tell which of the merged changes Production
   * already has: a release takes all of main. `halves`: HQ's words on each change it carries
   * merged in only some of its repositories.
   */
  | ({
      readonly g: "unknown";
      readonly next: string | null;
      readonly count: number;
      readonly commits?: ReleaseCommits;
      readonly runs: string | null;
      readonly halves: string | null;
    } & GateAsks)
  /** Production is hidden from the reader: what it runs, and whether merged work went out. */
  | { readonly g: "hidden"; readonly count: number }
  /**
   * The reader may release `next` now; `halves`: HQ's words on each change it carries merged in
   * only some of its repositories.
   */
  | ({
      readonly g: "ready";
      readonly next: string | null;
      readonly count: number;
      readonly commits?: ReleaseCommits;
      readonly runs: string | null;
      readonly halves: string | null;
    } & GateAsks)
  /** `releasers` names who may release; `says` is HQ's line where it names nobody. */
  | ({
      readonly g: "noRelease";
      readonly count: number;
      readonly runs: string | null;
      readonly says: string | null;
      readonly releasers: ReadonlyArray<GatePerson> | null;
    } & GateAsks)
  /** Merged work waits, and the limit on who releases names nobody who may release now. */
  | ({ readonly g: "noReleaser"; readonly count: number; readonly runs: string | null } & GateAsks)
  /** `version` is on its way to Production, which runs `runs` until it's live. */
  | {
      readonly g: "releasing";
      readonly version: string;
      readonly count: number;
      readonly runs: string | null;
    }
  /** Production's last release, `version`, ended without landing; `next` where the reader may release again. */
  | ({
      readonly g: "failed";
      readonly version: string;
      /** HQ cannot tell how it ended. */
      readonly unknown?: true;
      readonly runs: string | null;
      readonly next: string | null;
      readonly count: number;
      readonly commits?: ReleaseCommits;
    } & GateAsks)
  /**
   * The application has no Production yet: its first release makes it. `putLive`: HQ's Put
   * live verdict lets the reader make that release now.
   */
  | ({
      readonly g: "noProduction";
      readonly count: number;
      readonly first: FirstReleaser;
    } & GateAsks)
  /** Production is deployed outside Mate; `moved`: another organization has it now. */
  | { readonly g: "outside"; readonly moved?: true };

/**
 * Who makes the first release, before Production exists, as HQ's Put live verdict and its
 * offer's `releasers` say: the reader (`yours`; `empty`: only the application's own setup is
 * merged, so no change waits for it); someone else, named where HQ names them (`theirs`); nobody may now (`nobody`); or it waits (`waits`: nothing merged, or HQ refuses
 * the reader for more than who releases, `says` why where it does: its setup not merged yet, …).
 */
export type FirstReleaser =
  | { readonly kind: "yours"; readonly empty: boolean }
  | { readonly kind: "theirs"; readonly releasers: ReadonlyArray<GatePerson> | null }
  | { readonly kind: "nobody" }
  | {
      readonly kind: "waits";
      readonly empty: boolean;
      readonly says?: string;
      readonly releasers?: ReadonlyArray<GatePerson> | null;
      /** The first release runs (`making`) or stopped (`stopped`): its own sheet says how far it is, and holds its Continue. */
      readonly run?: "making" | "stopped";
    };

export function workForRelease(
  release: HqWork["release"] | undefined,
  suggestion: string | null | undefined,
  pending: boolean,
) {
  return !pending && suggestion != null && release?.tag === suggestion ? release : undefined;
}

export function mergedGateOf(
  release: MergedGateRelease,
  work: Pick<HqWork, "live" | "phases"> | undefined,
  reader: MergedGateReader = NO_READER,
): MergedGateState {
  const gate = gateOf(release, work, reader);
  return release.pushes === true
    ? { ...gate, pushes: true, ...(release.missed === undefined ? {} : { missed: release.missed }) }
    : gate;
}

function gateOf(
  release: MergedGateRelease,
  work: Pick<HqWork, "live" | "phases"> | undefined,
  reader: MergedGateReader,
): MergedGateState {
  if (release.moved === true)
    return {
      g: "outside",
      moved: true,
      headline: {
        label: PRODUCTION_MOVED_HEAD,
        line: PRODUCTION_MOVED_DETAIL,
        tone: "neutral",
        moving: false,
      },
    };
  const next = release.next;
  if (next === undefined)
    return release.known
      ? {
          g: "reading",
          runs: null,
          yours: release.mayRelease,
          headline: { label: RELEASE_CHECKING, line: "", tone: "info", moving: true },
        }
      : { g: "unread" };
  const person = (id: string): GatePerson => ({
    id,
    name: reader.nameOf(id) ?? "Someone",
    you: id === reader.id,
  });
  const review = releaseAct(next, "review_release").allowed;
  const putLive = releaseAct(next, "put_live").allowed;
  const count = next.summaryRead === "pending" ? 0 : next.changes;
  const carried =
    count === 0 && next.summaryRead === undefined && next.commits > 0
      ? { count, commits: { count: next.commits, atLeast: false } }
      : { count };
  const runs = next.wentLive?.tag ?? null;
  const people =
    next.people?.filter(({ id }) => reader.nameOf(id) !== undefined).map(({ id }) => person(id)) ??
    null;
  const afterMerge: AfterMerge = release.mayRelease === true ? "you" : people;
  const asks = review || putLive ? {} : asksOf(release, reader, person);
  const headline = { label: next.label, line: next.line, tone: next.tone, moving: next.moving };
  const base = { headline, runs, ...carried, ...asks };
  if ((next.word === "failed" || next.word === "unknown") && next.tag !== undefined)
    return {
      ...base,
      g: "failed",
      version: next.tag,
      next: review ? release.suggestion : null,
      ...(next.word === "unknown" ? { unknown: true as const } : {}),
    };
  if (next.word === "releasing" && next.tag !== undefined)
    return { ...base, g: "releasing", version: next.tag };
  if (review)
    return {
      ...base,
      g: release.fromRoot ? "unknown" : "ready",
      next: release.suggestion,
      halves: next.halves.join(" · ") || null,
    };
  if (next.word === "outside") return { g: "outside", headline };
  if (putLive || next.word.startsWith("first_")) {
    const first: FirstReleaser = putLive
      ? { kind: "yours", empty: !release.reading && !release.merged }
      : next.word !== "first_ready"
        ? {
            kind: "waits",
            empty: false,
            says: next.line,
            ...(next.word === "first_waits" ? { releasers: people } : {}),
            ...(next.word === "first_making"
              ? { run: "making" as const }
              : next.word === "first_stopped"
                ? { run: "stopped" as const }
                : {}),
          }
        : next.people?.length === 0
          ? { kind: "nobody" }
          : { kind: "theirs", releasers: people };
    return { ...base, g: "noProduction", first };
  }
  if (next.word === "ready") {
    if (next.people?.length === 0) return { ...base, g: "noReleaser" };
    return { ...base, g: "noRelease", says: next.line, releasers: people };
  }
  if (next.word === "hidden") return { g: "hidden", headline, count };
  if (next.word === "reading") return { ...base, g: "reading", yours: release.mayRelease };
  if (next.word === "nothing" && next.wentLive !== undefined && next.tag === next.wentLive.tag)
    return {
      g: "released",
      headline,
      afterMerge,
      version: next.wentLive.tag,
      at: next.wentLive.at,
      count: work?.live?.tag === next.wentLive.tag ? (work.phases.live?.length ?? 0) : 0,
    };
  if (next.word === "held" || next.word === "unreadable")
    return { ...base, g: "held", says: next.line };
  // A word this page does not know yet may hold it for another reason than nothing to release.
  const open = next.word === "nothing" || next.word === "nothing_here";
  return { ...base, g: "nothing", says: next.line, ...(open ? { afterMerge } : {}) };
}

type AskedOfRequest = HqReleaseRequest["asked"][number];
const owesAnswer = (asked: AskedOfRequest): boolean =>
  asked.declinedAt === undefined && asked.lost !== true;
/** The reader's own ask for this release and whom else they may ask; nothing for whoever can release it. */
function asksOf(
  release: MergedGateRelease,
  reader: MergedGateReader,
  person: (id: string) => GatePerson,
): GateAsks {
  const own = release.requests?.find(({ by }) => by === reader.id);
  const choices = release.mayRequest ? choicesOf(release, own, reader, person) : [];
  if (own !== undefined)
    return {
      request: {
        kind: "asked",
        at: own.at,
        asked: own.asked.map((each) => ({
          ...person(each.id),
          answer:
            each.lost === true ? "lost" : each.declinedAt === undefined ? "waits" : "declined",
          at: each.declinedAt ?? each.at,
        })),
        choices,
      },
    };
  return release.mayRequest === true && choices.length > 0
    ? { request: { kind: "mayAsk", choices } }
    : {};
}

/**
 * Whom the reader may ask: everyone who can release and owes them no answer, whoever released here
 * last first, then by name, those who said not now last. Somebody whose name isn't known is no
 * choice: nobody can tell whom they would ask.
 */
function choicesOf(
  release: MergedGateRelease,
  own: HqReleaseRequest | undefined,
  reader: MergedGateReader,
  person: (id: string) => GatePerson,
): ReadonlyArray<AskChoice> {
  const people = release.next?.people ?? [];
  const at = new Map(people.map(({ id, released }) => [id, released]));
  const last = people.find(({ released }) => released !== undefined)?.id;
  return people
    .flatMap(({ id }) => {
      const asked = own?.asked.find((each) => each.id === id);
      if (id === reader.id || reader.nameOf(id) === undefined) return [];
      if (asked !== undefined && owesAnswer(asked)) return [];
      return [
        {
          ...person(id),
          picture: reader.pictureOf?.(id) ?? null,
          last: id === last,
          declined: asked?.declinedAt !== undefined,
        },
      ];
    })
    .toSorted(
      (left, right) =>
        Number(left.declined) - Number(right.declined) ||
        (at.get(right.id) ?? "").localeCompare(at.get(left.id) ?? "") ||
        left.name.localeCompare(right.name),
    );
}

/**
 * Where a reader who can't release stands with asking for it: somebody still owes them an answer
 * (`asked`), or they `may` ask, also after every one said not now; `undefined` where HQ takes no
 * ask of theirs.
 */
export function releaseAskOf(
  release: Pick<MergedGateRelease, "requests" | "mayRequest">,
  reader: string | undefined,
): "asked" | "may" | undefined {
  const own = release.requests?.find(({ by }) => by === reader);
  if (own?.asked.some(owesAnswer) === true) return "asked";
  return release.mayRequest === true ? "may" : undefined;
}

/**
 * The version Production runs, as the gate says it: the last release that landed, so a release on
 * its way leaves it the one before until it's live, and the label that names it turns with the
 * Release button in one step. `null` where the gate names none: unread, nothing released yet,
 * Production hidden from the reader, outside Mate or not made.
 */
export function mergedGateRuns(gate: MergedGateState): string | null {
  switch (gate.g) {
    case "released":
      return gate.version;
    case "unread":
    case "hidden":
    case "noProduction":
    case "outside":
      return null;
    default:
      return gate.runs;
  }
}

/** A release's step as the gate draws it while the release runs: its word and where it stands. */
export interface GateStepView {
  readonly word: string;
  readonly state: ReleaseStep["state"];
}

const STEP_WORDS = { build: "Build", deploy: "Deploy", check: "Check", live: "Live" } as const;

/** The steps HQ names for the release on its way, in their words; none where HQ names none. */
export function gateStepsView(
  steps: ReadonlyArray<ReleaseStep> | undefined,
): ReadonlyArray<GateStepView> {
  return (steps ?? []).map(({ name, state }) => ({ word: STEP_WORDS[name], state }));
}

/**
 * The one line under the Release card's title, from the reader: `who` acts (drawn in the line's own
 * ink) and `then` what follows from it, muted. Before a release exists, whether the reader can
 * release ("You can release" / "You can't release"), never "yours", which names only what the
 * reader's Mate made; once one exists, its version and what Production last took whole.
 * `null` where the card's own words say it all.
 */
export interface ReleaseCardLine {
  readonly who: string;
  readonly then: string | null;
  /** Every name, where `then` names only the first few of the people who can release. */
  readonly everyone?: ReadonlyArray<string> | undefined;
}

const said = (who: string, then: string | null = null): ReleaseCardLine => ({ who, then });

/** The reader can't (`who`): who can, by name, else `otherwise`. */
function cannot(
  people: ReadonlyArray<GatePerson> | null,
  otherwise: string | null,
  who: string = CANNOT,
): ReleaseCardLine {
  const can = whoCan(people);
  return can === null
    ? said(who, otherwise)
    : { who, then: `${can.words} can`, everyone: can.everyone };
}

/** The reader's clock, by which a line says when: the time alone today, its day before that. */
export interface GateClock {
  readonly clock: HourClock;
  readonly nowMs: number;
}

const whenSaid = (at: string, reads: GateClock | undefined): string | null =>
  reads === undefined
    ? null
    : clockWords(at, sameDay(at, reads.nowMs) ? "time" : "dayTime", reads.clock) || null;

const joined = (...parts: ReadonlyArray<string | null>): string | null =>
  parts.filter((part) => part !== null).join(" · ") || null;

/** People by name, up to three, else the first two and how many others, with `everyone` named. */
function peopleNamed(people: ReadonlyArray<GatePerson>): {
  readonly words: string;
  readonly everyone?: ReadonlyArray<string>;
} {
  const names = people.map(({ name }) => name);
  return names.length <= NAMED_AT_MOST
    ? { words: namesWords(names) }
    : { words: namesWords(names), everyone: names };
}

/**
 * The line of a reader's own ask, person by person: who said not now comes first, since the next
 * step is the reader's, then whose answer is still out, then who can't give one any more.
 */
function ownAskLine(
  asked: ReadonlyArray<AskedPerson>,
  reads: GateClock | undefined,
  act: string,
): ReleaseCardLine {
  const those = (answer: AskedPerson["answer"]) => asked.filter((each) => each.answer === answer);
  const waits = those("waits");
  const declined = those("declined");
  const lost = those("lost");
  const latest = (people: ReadonlyArray<AskedPerson>) =>
    people.reduce((last, { at }) => (at > last ? at : last), "");
  const gone = lost.length === 0 ? null : `${whoAsked(lost)} can no longer ${act}`;
  if (declined.length > 0)
    return said(
      `${whoAsked(declined)} said not now`,
      joined(
        whenSaid(latest(declined), reads),
        waits.length === 0
          ? null
          : `${whoAsked(waits)} ${oneOrMany(waits.length, "hasn't", "haven't")} answered`,
        gone,
      ),
    );
  if (waits.length === 0) return said(gone ?? CANNOT);
  const { words, everyone } = peopleNamed(waits);
  return {
    who: `You asked ${words}`,
    then: joined(whenSaid(latest(waits), reads), gone),
    ...(everyone === undefined ? {} : { everyone }),
  };
}

/** The line of the reader's own ask; `null` while they asked nobody: the gate says its own line. */
const askedLine = (
  request: GateRequest | undefined,
  reads: GateClock | undefined,
  act = "release",
): ReleaseCardLine | null =>
  request?.kind === "asked" ? ownAskLine(request.asked, reads, act) : null;

/** The same as one run of words, where no line is drawn: "You asked Ana · 14:35". */
const askedWords = (
  request: GateRequest | undefined,
  reads: GateClock,
  act?: string,
): string | null => {
  const line = askedLine(request, reads, act);
  return line === null ? null : joined(line.who, line.then);
};

/** The same said beside a line that comes first: "you asked Ana · 14:35". */
const askedBeside = (request: GateRequest | undefined, reads: GateClock): string | null =>
  askedWords(request, reads)?.replace(/^You /u, "you ") ?? null;

/** People by name: up to three, else the first two and how many others. */
const whoAsked = (people: ReadonlyArray<GatePerson>): string =>
  namesWords(people.map(({ name }) => name));

const namesWords = (names: ReadonlyArray<string>): string =>
  listWords(
    names.length <= NAMED_AT_MOST
      ? names
      : [...names.slice(0, 2), countWords(names.length - 2, "other")],
  );

/** The act of a first release, which creates Production, in the lines about it. */
const PUT_LIVE = "put it live";

/**
 * The Release card's line where it says only whether the reader may release, who can, and whom they
 * asked (`releaseCardLine`): a merged change's card says the same line (`changeCard`), without a
 * time where it reads no clock. `null` for a gate whose line tells a release instead.
 */
export function releaserLine(gate: MergedGateState, reads?: GateClock): ReleaseCardLine | null {
  switch (gate.g) {
    case "ready":
    case "unknown":
      return ownReleaserLine(gate);
    case "noRelease":
    case "noReleaser":
      return askedLine(gate.request, reads) ?? listedByPicker(gate.request, ownReleaserLine(gate));
    case "noProduction":
      return (
        askedLine(gate.request, reads, PUT_LIVE) ??
        listedByPicker(gate.request, ownReleaserLine(gate))
      );
    default:
      return null;
  }
}

export function releaseAfterMerge(gate: MergedGateState | undefined): string | null {
  let releaser: AfterMerge = null;
  switch (gate?.g) {
    case "ready":
    case "unknown":
      releaser = "you";
      break;
    case "nothing":
    case "released":
      releaser = gate.afterMerge ?? null;
      break;
    case "noRelease":
      releaser = gate.releasers;
      break;
    case "noProduction":
      if (gate.first.kind === "yours") releaser = "you";
      if ("releasers" in gate.first) releaser = gate.first.releasers ?? null;
      break;
    default:
      return null;
  }
  const who = releaser === "you" ? "you" : whoCan(releaser)?.words;
  const act = gate.g === "noProduction" ? PUT_LIVE : "release it";
  return who === undefined ? null : `Once it’s merged, ${who} can ${act}.`;
}

/** `releaserLine` on a merged change's card: who can, never first that the reader cannot. */
export function releaserSaid(gate: MergedGateState): string | null {
  const line = releaserLine(gate);
  if (line === null) return null;
  const { who, then } = line;
  if (then === null) return who;
  if (who === CANNOT) return `${then} release`;
  return who === CANNOT_FIRST ? `${then} put it live` : `${who} · ${then}`;
}

/** Where the reader may ask, the list they pick from names everyone: the line opens no second one. */
const listedByPicker = (
  request: GateRequest | undefined,
  line: ReleaseCardLine | null,
): ReleaseCardLine | null =>
  request?.kind === "mayAsk" && line !== null ? said(line.who, line.then) : line;

/** The line while nobody asked: whether the reader may release, and who can. */
function ownReleaserLine(gate: MergedGateState): ReleaseCardLine | null {
  switch (gate.g) {
    // The reader may release: the press beside the line says so, so the line says only what the
    // press does not (playbook 12-21: a state the control already shows gets no words).
    case "ready":
      return gate.runs === null
        ? null
        : said(gate.pushes === true ? `Last pushed ${gate.runs}` : `Production runs ${gate.runs}`);
    case "unknown":
      return said(EVERYTHING_GOES, someLive(gate));
    case "noRelease":
      return cannot(gate.releasers, gate.says);
    case "noReleaser":
      return said(CANNOT, OWNER_CAN);
    case "noProduction":
      switch (gate.first.kind) {
        case "yours":
          // Its press, Put live…, says it is the reader's.
          return null;
        case "theirs":
          return cannot(gate.first.releasers, null, CANNOT_FIRST);
        case "nobody":
          return said(CANNOT_FIRST, OWNER_CAN);
        case "waits":
          return said(gate.first.empty ? MERGE_FIRST : (gate.first.says ?? CANNOT_FIRST), null);
      }
    default:
      return null;
  }
}

/** While a release of `version` runs: Production keeps `runs` until it is live. */
export const releasingLine = (
  version: string,
  runs: string | null,
  pushes?: true,
): ReleaseCardLine => said(version, runs === null || pushes === true ? null : staysOn(runs));

/** The same as a head and the line under it, for the gate and for a release just sent. */
export const releasingWords = (
  version: string,
  runs: string | null,
  pushes?: true,
): { readonly head: string; readonly detail?: string } => ({
  head: `Releasing ${version}`,
  ...(pushes === true
    ? {}
    : {
        detail:
          runs === null ? "Production keeps its version until every step passes" : staysOn(runs),
      }),
});

const staysOn = (runs: string): string => `Your users stay on ${runs} until it's live`;

/** How Production's last release ended, where it did not land. */
const didntLandWords = (gate: Extract<MergedGateState, { readonly g: "failed" }>): string =>
  gate.pushes === true
    ? releaseMissedWords(gate.version, gate.missed ?? (gate.unknown === true ? "unknown" : "none"))
    : gate.unknown === true
      ? releaseUnknownWords(gate.version)
      : releaseMissedWords(gate.version);

export function releaseCardLine(gate: MergedGateState, reads: GateClock): ReleaseCardLine | null {
  switch (gate.g) {
    case "ready":
    case "unknown":
    case "noRelease":
    case "noReleaser":
    case "noProduction":
      return releaserLine(gate, reads);
    case "releasing":
      return releasingLine(gate.version, gate.runs, gate.pushes);
    case "failed": {
      // What stopped stays said first; an ask to release again stands beside it.
      const beside =
        askedBeside(gate.request, reads) ??
        (gate.runs === null
          ? null
          : gate.pushes === true
            ? `last pushed ${gate.runs}`
            : `last full release ${gate.runs}`);
      return said(didntLandWords(gate), beside);
    }
    case "released": {
      const landed = gate.at === null ? Number.NaN : Date.parse(gate.at);
      return said(
        gate.version,
        Number.isNaN(landed) ? null : clockWords(landed, "dayTime", reads.clock),
      );
    }
    default:
      return null;
  }
}

/**
 * The Release card's line where it shows `shown`, a release HQ made, rather than the gate's own:
 * the gate's line tells its own release (the one going out, stopped or live) and who may release next, so a
 * past release's card says none of it (12-21: v0.2.0's sheet read "v0.2.2 · Today 12:48").
 */
export function releaseCardLineFor(
  gate: MergedGateState,
  shown: string | undefined,
  reads: GateClock,
): ReleaseCardLine | null {
  if (shown === undefined) return releaseCardLine(gate, reads);
  const own = "version" in gate ? gate.version : null;
  return own === shown ? releaseCardLine(gate, reads) : null;
}

/** A release sent from a card: its tag, and the version HQ offered as it was sent (one typed is its own). */
export interface SentFromCard {
  readonly tag: string;
  readonly offered: string | null | undefined;
}

/**
 * Whether the release sent from a card is still the card's own: from the press until HQ offers
 * another or the card is opened on another (`shown`), whatever the gate says between them. The offer
 * it was sent from is no other, whatever version was typed over it.
 */
export const sentStands = (
  gate: MergedGateState,
  sent: SentFromCard | undefined,
  shown: string | undefined,
): boolean =>
  sent !== undefined &&
  (shown === undefined || shown === sent.tag) &&
  !(gate.g === "ready" && gate.next !== sent.tag && gate.next !== sent.offered);

/** The line says permission only where it is missing: a reader who may release has the press. */
const CANNOT = "You can't release";
/** Nobody named may release now: the people who always may merge here can still be asked. */
const OWNER_CAN = "an Owner or Admin can";
/** Before Production, the first release is put live: the same line in its own verb. */
const CANNOT_FIRST = "You can't put it live";
/** The first release's press, wherever it is offered (the Release card, a merged change's card). */
export const FIRST_PRESS = "Put live…";

/** What the gate offers: the release's sheet, its log, or setting up Production. */
export type MergedGatePress = "release" | "log" | "setUp";

/**
 * The pill's Release segment: the gate's word for its state, its ink, whether it breathes while a
 * release runs, and what pressing it opens (the release's review, its log). It stands only where
 * it does something; a gate with no press stands none, and the version chip ends the pill.
 */
export interface MergedGatePill {
  readonly word: string;
  readonly tone: "neutral" | "info" | "danger";
  readonly pulse: boolean;
  readonly press: Exclude<MergedGatePress, "setUp">;
}

/**
 * How a gate state reads: one heading line, one detail line, its ink, its presses in order, and
 * its word in the pill.
 */
export interface MergedGateView {
  readonly head: string;
  readonly detail: string | null;
  /** With nothing new to release: Production itself, and the version it runs since when. */
  readonly production?: { readonly head: string; readonly detail: string };
  readonly tone: "neutral" | "info" | "ok" | "warning" | "danger";
  /** `null`: the gate offers no press from the pill, which then stands no Release segment. */
  readonly pill: MergedGatePill | null;
  readonly presses: ReadonlyArray<{
    readonly press: MergedGatePress;
    readonly label: string;
    readonly primary: boolean;
  }>;
}

/** The pill's Release segment where the reader may release `next`: it opens the release. */
const releasePill = (next: string): MergedGatePill => ({
  word: `Release ${next}`,
  tone: "neutral",
  pulse: false,
  press: "release",
});

/** What nobody can tell of a release that takes all of `main`. */
const someLive = ({ count, commits }: ReleaseCarried): string => {
  const words = carriedWords(count, commits);
  return words === null
    ? "some of it may be live already"
    : `${oneOrMany(count === 0 ? (commits?.count ?? 0) : count, words, `some of these ${words}`)} may be live already`;
};

/** How many people the words name whole; past it, the first two and how many others. */
const NAMED_AT_MOST = 3;

/**
 * Who may release, by name, for any number of them: “Ana”, “Ana, Bo or Cy”, past three “Ana, Bo
 * and 4 others” with `everyone` named; `null` where HQ names nobody.
 */
export function whoCan(
  people: ReadonlyArray<GatePerson> | null,
): { readonly words: string; readonly everyone?: ReadonlyArray<string> } | null {
  if (people === null || people.length === 0) return null;
  const names = people.map(({ name }) => name);
  if (names.length <= NAMED_AT_MOST) return { words: listWords(names, "or") };
  const others = names.length - 2;
  return {
    words: listWords([...names.slice(0, 2), countWords(others, "other")]),
    everyone: names,
  };
}

const MERGE_FIRST = "Merge a change into main first";
const EVERYTHING_GOES = "Everything merged goes live";

/** How long a landed release reads as just released: a day; after it, the gate says what Production runs. */
const RELEASED_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * A gate state as the Merged gate draws it, as of the reader's clock `nowMs` (a release reads as
 * just released for a day); `null` while HQ has said nothing of it.
 */
export function mergedGateView(
  gate: MergedGateState,
  nowMs: number,
  clock: HourClock,
): MergedGateView | null {
  if (gate.g === "unread") return null;
  const headline = gate.headline;
  if (headline === undefined) return null;
  const view: MergedGateView = {
    head: headline.label,
    detail: headline.line || null,
    tone: headline.tone === "success" ? "ok" : headline.tone,
    pill: null,
    presses: [],
  };
  const reads = { nowMs, clock };
  switch (gate.g) {
    case "released": {
      const landed = Date.parse(gate.at ?? "");
      if (Number.isNaN(landed)) return view;
      const since = clockWords(landed, "dayTime", clock);
      return {
        ...view,
        ...(nowMs - landed <= RELEASED_FOR_MS ? { tone: "ok" as const } : {}),
        detail: `${gate.version} ${gate.pushes === true ? "was pushed" : "went live"} ${since}, and nothing was merged since.`,
        production: {
          head: "Production",
          detail: `${gate.version} ${gate.pushes === true ? "pushed" : "live since"} ${since}`,
        },
      };
    }
    case "ready":
    case "unknown": {
      const next = gate.next ?? "the next version";
      return {
        ...view,
        detail:
          gate.g === "unknown"
            ? [RELEASE_FROM_ROOT, gate.halves].filter(Boolean).join(" · ")
            : view.detail,
        pill: releasePill(next),
        presses: [{ press: "release", label: `Release ${next}…`, primary: true }],
      };
    }
    case "noProduction":
    case "noRelease":
    case "noReleaser": {
      const first = gate.g === "noProduction";
      if (first && gate.first.kind === "yours")
        return { ...view, presses: [{ press: "setUp", label: FIRST_PRESS, primary: true }] };
      const people =
        gate.g === "noRelease"
          ? gate.releasers
          : first && gate.first.kind === "theirs"
            ? gate.first.releasers
            : null;
      const can = whoCan(people);
      const act = first ? PUT_LIVE : "release";
      return {
        ...view,
        detail:
          askedWords(gate.request, reads, act) ??
          (can === null ? view.detail : `${can.words} can ${act}.`),
      };
    }
    case "releasing":
      return {
        ...view,
        detail: gate.runs === null || gate.pushes === true ? view.detail : `${staysOn(gate.runs)}.`,
        pill: { word: headline.label, tone: "info", pulse: headline.moving, press: "log" },
        presses: [{ press: "log", label: "Show the log", primary: false }],
      };
    case "failed":
      return {
        ...view,
        detail: joined(
          gate.runs === null || gate.pushes === true ? null : `Production still runs ${gate.runs}.`,
          askedWords(gate.request, reads) ?? view.detail,
        ),
        pill: {
          word:
            gate.pushes === true
              ? view.head
              : gate.unknown
                ? RELEASE_STATUS_UNKNOWN
                : `${gate.version} failed`,
          tone: "danger",
          pulse: false,
          press: "log",
        },
        presses: [
          { press: "log", label: "See why", primary: false },
          ...(gate.next === null
            ? []
            : [{ press: "release" as const, label: `Release ${gate.next}…`, primary: true }]),
        ],
      };
    default:
      return view;
  }
}
