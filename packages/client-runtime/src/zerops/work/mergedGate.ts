/**
 * The Merged gate (docs/architecture/project-board.md §3.9): one named state of an application's
 * way to Production, from HQ's release offer (`projectRelease`) and its Work answer's release
 * (`appWork`), and the one rule from that state to what the gate and the pill draw of it.
 *
 * @module zerops/work/mergedGate
 */
import { clockWords, sameDay, type HourClock } from "@t3tools/shared/dateWords";
import type { ReleaseStep } from "@t3tools/shared/hqRelease";
import type { HqReleaseRequest } from "@t3tools/shared/hqStream";
import type { HqWork } from "@t3tools/shared/hqWork";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

/** HQ's release offer for the reader, as `projectRelease` reads it. */
export interface MergedGateRelease {
  readonly known: boolean;
  readonly offered: boolean;
  readonly refused: boolean;
  readonly count: number;
  readonly inFlight: string | null;
  readonly suggestion: string | null;
  readonly failed: string | null;
  readonly says: string | null;
  /** HQ's open gate's words on each change it carries merged in only some of its repositories. */
  readonly halves: string | null;
  /** Who may release now under the application's limit, by Zerops user id; `null`: HQ names nobody. */
  readonly releasers: ReadonlyArray<string> | null;
  /**
   * Production runs a version HQ records no deploy of, so nobody can tell which merged changes it
   * already has (`projectRelease.fromRoot`).
   */
  readonly fromRoot: boolean;
  /** Production is a project Zerops does not list to the reader (HQ's `hiddenEnvironments`). */
  readonly hidden: boolean;
  /**
   * Before a first Production: HQ's Put it live verdict lets the reader make it now (navigation's
   * `putLive`), which the first release does. Absent: HQ said nothing of it.
   */
  readonly putLive?: boolean;
  /** That verdict refuses the reader on authority alone: the first release is someone else's to make. */
  readonly putLiveByOthers?: boolean;
  /** Nothing is merged for the first release to take (HQ's `nothing_merged`), whatever the count. */
  readonly putLiveEmpty?: boolean;
  /** A merged change waits, in a part Production runs or in one it leaves out, whatever the count. */
  readonly merged: boolean;
  /** Why that verdict waits for more than a merge or who releases, in HQ's words (`firstReleaseRefusal`). */
  readonly putLiveSays?: string | null;
  /** Who asked for this release, as HQ shows the reader. */
  readonly requests?: ReadonlyArray<HqReleaseRequest>;
  /** The reader may not release and may ask for it. */
  readonly mayRequest?: boolean;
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
}

/** One request as Not now answers it: whose, and when it was asked, so a newer one stays open. */
export interface ShownReleaseRequest {
  readonly by: string;
  readonly at: string;
}

/**
 * Where asking for this release stands for the reader. One who can't release may ask (`mayAsk`:
 * all `asks` of them at once, where HQ names who can), has asked (`asked`), or was told not now
 * (`declined`), and may ask again; one who can is asked by `people` (`askedOf`), the first of
 * them at `at`, together with everyone in `asked`, the reader first (`null`: HQ names nobody).
 */
export type GateRequest =
  | { readonly kind: "mayAsk"; readonly asks: number | null }
  | { readonly kind: "asked"; readonly at: string }
  | { readonly kind: "declined"; readonly at: string; readonly by: GatePerson }
  | {
      readonly kind: "askedOf";
      readonly at: string;
      readonly people: ReadonlyArray<GatePerson>;
      readonly asked: ReadonlyArray<GatePerson> | null;
      readonly requests: ReadonlyArray<ShownReleaseRequest>;
    };

/** A not now that ended `people`'s ask for everyone who can release: whose word it was, and when. */
export interface GateAnswer {
  readonly at: string;
  readonly by: GatePerson;
  readonly people: ReadonlyArray<GatePerson>;
}

/** On a gate somebody releases from: absent where nobody asked and the reader may not ask. */
interface GateAsks {
  readonly request?: GateRequest;
  /** For whoever can release, while nobody asks: the last ask one of them answered not now. */
  readonly answered?: GateAnswer;
}

const NO_READER: MergedGateReader = { id: undefined, nameOf: () => undefined };

/** The gate's one state. Facts only; no words. */
export type MergedGateState =
  /** HQ has not said of the application's next release. */
  | { readonly g: "unread" }
  /** Nothing merged that Production lacks. `runs`: Production's version, where HQ names it. */
  | { readonly g: "nothing"; readonly runs: string | null }
  /** HQ reads what the next release would carry (its gate's `pending`): nothing is known to wait or not. */
  | { readonly g: "reading"; readonly runs: string | null }
  /**
   * Nothing merged that Production lacks, and its last release, `version`, landed at `at` carrying
   * `count` changes.
   */
  | {
      readonly g: "released";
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
      readonly runs: string | null;
      readonly halves: string | null;
    } & GateAsks)
  /**
   * Merged work waits for a release that is not the reader's to make; `says`: HQ's why;
   * `releasers`: who may release it, where HQ names them.
   */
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
      readonly runs: string | null;
      readonly next: string | null;
      readonly count: number;
    } & GateAsks)
  /**
   * The application has no Production yet: its first release makes it. `putLive`: HQ's Put it
   * live verdict lets the reader make that release now.
   */
  | ({
      readonly g: "noProduction";
      readonly count: number;
      readonly first: FirstReleaser;
    } & GateAsks)
  /** Production is deployed outside Mate. */
  | { readonly g: "outside" };

/**
 * Who makes the first release, before Production exists, as HQ's Put it live verdict and its
 * offer's `releasers` say: the reader (`yours`; `empty`: only the application's own setup is
 * merged, so no change waits for it); someone else, named where HQ names them (`theirs`); nobody may now (`nobody`); or it waits (`waits`: nothing merged, or HQ refuses
 * the reader for more than who releases, `says` why where it does: its setup not merged yet, …).
 */
export type FirstReleaser =
  | { readonly kind: "yours"; readonly empty: boolean }
  | { readonly kind: "theirs"; readonly releasers: ReadonlyArray<GatePerson> | null }
  | { readonly kind: "nobody" }
  | { readonly kind: "waits"; readonly empty: boolean; readonly says?: string };

/**
 * The gate's state from HQ's release offer for the reader and its Work answer's release: a release
 * on its way first, then a failed one, then where Production is, then whether the reader may go and,
 * where not, who can.
 */
export function mergedGateOf(
  release: MergedGateRelease,
  /** `undefined` where HQ has none to give; `"reading"` while its answer is still coming. */
  work: Pick<HqWork, "release" | "live" | "phases"> | "reading" | undefined,
  reader: MergedGateReader = NO_READER,
): MergedGateState {
  // The offer's count is of everything merged; only the Work answer says what of it Production runs.
  // Said on the offer alone, a project with nothing to release opened on "9 changes wait".
  if (work === "reading") return { g: "unread" };
  const person = (id: string): GatePerson => ({
    id,
    name: reader.nameOf(id) ?? "Someone",
    you: id === reader.id,
  });
  if (!release.known && work === undefined && release.failed === null) return { g: "unread" };
  const count = release.count;
  const runs = work?.live?.tag ?? null;
  const asks = asksOf(release, reader.id, person);
  const inFlight = release.inFlight ?? work?.release.inFlight ?? null;
  if (inFlight !== null) return { g: "releasing", version: inFlight, count, runs };
  if (release.failed !== null)
    return {
      g: "failed",
      version: release.failed,
      runs,
      next: release.offered ? release.suggestion : null,
      count,
      ...asks,
    };
  if (release.hidden) return { g: "hidden", count };
  switch (work?.release.reason) {
    case "first-setup":
      return { g: "noProduction", count, first: firstReleaseOf(release, count, person), ...asks };
    case "outside-production":
      return { g: "outside" };
    case "pending":
      return { g: "reading", runs };
    case "nothing-merged":
    case "nothing-new":
      // Production runs its latest landed release: the gate says that release, and the changes it took.
      return work?.live == null
        ? { g: "nothing", runs }
        : {
            g: "released",
            version: work.live.tag,
            count: work.phases.live?.length ?? 0,
            at: work.live.at,
          };
    default:
      break;
  }
  if (release.offered && release.fromRoot)
    return { g: "unknown", next: release.suggestion, count, runs, halves: release.halves, ...asks };
  if (release.offered)
    return { g: "ready", next: release.suggestion, count, runs, halves: release.halves, ...asks };
  if (!release.refused || count === 0) return { g: "nothing", runs };
  const releasers = release.releasers?.map(person) ?? null;
  if (releasers?.length === 0) return { g: "noReleaser", count, runs, ...asks };
  return { g: "noRelease", count, says: release.says, releasers, runs, ...asks };
}

/**
 * Asking for this release, from the reader: whoever can release it sees who asked, never one they
 * have answered; whoever can't sees their own, else whether they may ask. Who asked and may release
 * by now has the press instead.
 */
function asksOf(
  release: MergedGateRelease,
  reader: string | undefined,
  person: (id: string) => GatePerson,
): GateAsks {
  const requests = release.requests ?? [];
  // A limit that names nobody able to release now asks the Owners and Admins, whom HQ doesn't name.
  const named = release.releasers?.length ? release.releasers.map(person) : null;
  if (release.offered || release.putLive === true) {
    const open = requests
      .filter(({ by, declined }) => declined === undefined && by !== reader)
      .toSorted((left, right) => left.at.localeCompare(right.at));
    const first = open[0];
    if (first === undefined) return answeredOf(requests, reader, person);
    return {
      request: {
        kind: "askedOf",
        at: first.at,
        people: open.map(({ by }) => person(by)),
        asked: named?.toSorted((left, right) => Number(right.you) - Number(left.you)) ?? null,
        requests: open.map(({ by, at }) => ({ by, at })),
      },
    };
  }
  const own = requests.find(({ by }) => by === reader);
  switch (releaseAskOf(release, reader)) {
    case "asked":
      return own === undefined ? {} : { request: { kind: "asked", at: own.at } };
    case "may":
      return own?.declined === undefined
        ? { request: { kind: "mayAsk", asks: named?.length ?? null } }
        : { request: { kind: "declined", at: own.declined.at, by: person(own.declined.by) } };
    default:
      return {};
  }
}

/** The last not now, which ended every ask it answered: one press answers all that stood then. */
function answeredOf(
  requests: ReadonlyArray<HqReleaseRequest>,
  reader: string | undefined,
  person: (id: string) => GatePerson,
): GateAsks {
  const told = requests.flatMap(({ by, declined }) =>
    declined === undefined || by === reader ? [] : [{ by, declined }],
  );
  const last = told.toSorted((left, right) => right.declined.at.localeCompare(left.declined.at))[0]
    ?.declined;
  if (last === undefined) return {};
  const ended = told.filter(({ declined }) => declined.by === last.by && declined.at === last.at);
  return {
    answered: {
      at: last.at,
      by: person(last.by),
      people: ended.map(({ by }) => person(by)),
    },
  };
}

/**
 * Where a reader who can't release stands with asking for it: their ask waits (`asked`), or they
 * `may` ask, also again after a not now; `undefined` where HQ takes no ask of theirs.
 */
export function releaseAskOf(
  release: Pick<MergedGateRelease, "requests" | "mayRequest">,
  reader: string | undefined,
): "asked" | "may" | undefined {
  const own = release.requests?.find(({ by }) => by === reader);
  if (own !== undefined && own.declined === undefined) return "asked";
  return release.mayRequest === true ? "may" : undefined;
}

/** Who makes the first release (`FirstReleaser`): HQ's Put it live verdict first, then its releasers. */
function firstReleaseOf(
  release: MergedGateRelease,
  count: number,
  person: (id: string) => GatePerson,
): FirstReleaser {
  // HQ's start takes it: the count may leave out changes outside production's setup.
  if (release.putLive === true) return { kind: "yours", empty: !release.merged };
  // Refused, nothing merged comes before any can't (HQ answers permission first): there is no
  // first release yet for anyone.
  const empty = release.putLiveEmpty ?? count === 0;
  if (empty || release.putLiveByOthers !== true) {
    const says = empty ? null : (release.putLiveSays ?? null);
    return says === null ? { kind: "waits", empty } : { kind: "waits", empty, says };
  }
  const releasers = release.releasers?.map(person) ?? null;
  if (releasers?.length === 0) return { kind: "nobody" };
  return { kind: "theirs", releasers };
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

/**
 * Whom an ask went to, by name, the reader as "you": up to three, else the first two and how many
 * others, with `everyone` named; where HQ names nobody, everyone who can.
 */
function whomAsked(
  people: ReadonlyArray<GatePerson> | null,
  act: string,
): { readonly words: string; readonly everyone?: ReadonlyArray<string> } {
  if (people === null || people.length === 0) return { words: `everyone who can ${act}` };
  const names = people.map(({ name, you }) => (you ? "you" : name));
  return names.length <= NAMED_AT_MOST
    ? { words: namesWords(names) }
    : { words: namesWords(names), everyone: people.map(({ name, you }) => (you ? "You" : name)) };
}

/** Asked together, nobody in particular owes the answer: the first one to give it answers for all. */
const anyAnswers = (people: ReadonlyArray<GatePerson> | null): string | null =>
  people?.length === 1
    ? null
    : people?.length === 2
      ? "either can answer"
      : "any of them can answer";

/**
 * The line of a gate somebody asked about: whom the reader asked, and that any of them can answer;
 * that they were told not now, by whom; or who asks the reader, and who else is asked. `null` while
 * nobody asked: the gate says its own line.
 */
function askedLine(
  request: GateRequest | undefined,
  reads: GateClock | undefined,
  about: {
    readonly releasers?: ReadonlyArray<GatePerson> | null;
    readonly act?: string;
  },
): ReleaseCardLine | null {
  const act = about.act ?? "release";
  switch (request?.kind) {
    case "asked": {
      const people = about.releasers ?? null;
      const { words, everyone } = whomAsked(people, act);
      return {
        who: `You asked ${words}`,
        then: joined(whenSaid(request.at, reads), anyAnswers(people)),
        ...(everyone === undefined ? {} : { everyone }),
      };
    }
    case "declined":
      return said(`${request.by.name} said not now`, whenSaid(request.at, reads));
    case "askedOf": {
      const { words, everyone } = whomAsked(request.asked, act);
      return {
        who: `${whoAsked(request.people)} asked ${words}`,
        then: whenSaid(request.at, reads),
        ...(everyone === undefined ? {} : { everyone }),
      };
    }
    default:
      return null;
  }
}

/** For everyone else who can release: the ask they had was answered, by whom, so none looks for it. */
const answeredLine = (
  answered: GateAnswer | undefined,
  reads: GateClock | undefined,
): ReleaseCardLine | null =>
  answered === undefined
    ? null
    : said(
        `${answered.by.you ? "You" : answered.by.name} said not now to ${whoAsked(answered.people)}`,
        whenSaid(answered.at, reads),
      );

/** The same request said beside a line that comes first: "you asked 10:12". */
const askedBeside = (
  request: GateRequest | undefined,
  reads: GateClock | undefined,
): string | null => {
  const at = (moment: string) => {
    const when = whenSaid(moment, reads);
    return when === null ? "" : ` ${when}`;
  };
  switch (request?.kind) {
    case "asked":
      return `you asked${at(request.at)}`;
    case "declined":
      return `${request.by.name} said not now${at(request.at)}`;
    case "askedOf":
      return `${whoAsked(request.people)} asked${at(request.at)}`;
    default:
      return null;
  }
};

/** Who asked, by name: up to three, else the first two and how many others. */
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
 * The Release card's line where it says only whether the reader may release, who can, and who asked
 * for it (`releaseCardLine`): a merged change's card says the same line (`releaseWayOf`), without a
 * time where it reads no clock. `null` for a gate whose line tells a release instead.
 */
export function releaserLine(gate: MergedGateState, reads?: GateClock): ReleaseCardLine | null {
  switch (gate.g) {
    case "ready":
    case "unknown":
      return (
        askedLine(gate.request, reads, {}) ??
        answeredLine(gate.answered, reads) ??
        ownReleaserLine(gate)
      );
    case "noRelease":
      return askedLine(gate.request, reads, { releasers: gate.releasers }) ?? ownReleaserLine(gate);
    case "noReleaser":
      return gate.request?.kind === "asked"
        ? said(
            "You asked every Owner and Admin",
            joined(whenSaid(gate.request.at, reads), anyAnswers(null)),
          )
        : ownReleaserLine(gate);
    case "noProduction":
      return (
        askedLine(gate.request, reads, {
          act: PUT_LIVE,
          releasers: gate.first.kind === "theirs" ? gate.first.releasers : null,
        }) ??
        answeredLine(gate.answered, reads) ??
        ownReleaserLine(gate)
      );
    default:
      return null;
  }
}

/** The line while nobody asked: whether the reader may release, and who can. */
function ownReleaserLine(gate: MergedGateState): ReleaseCardLine | null {
  switch (gate.g) {
    // The reader may release: the press beside the line says so, so the line says only what the
    // press does not (playbook 12-21: a state the control already shows gets no words).
    case "ready":
      return gate.runs === null ? null : said(`Production runs ${gate.runs}`);
    case "unknown":
      return said(EVERYTHING_GOES, `some of these ${changes(gate.count)} may be live already`);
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

export function releaseCardLine(gate: MergedGateState, reads: GateClock): ReleaseCardLine | null {
  switch (gate.g) {
    case "ready":
    case "unknown":
    case "noRelease":
    case "noReleaser":
    case "noProduction":
      return releaserLine(gate, reads);
    case "releasing":
      return said(
        gate.version,
        gate.runs === null ? null : `Your users stay on ${gate.runs} until it's live`,
      );
    case "failed": {
      // What stopped stays said first; an ask to release again stands beside it.
      const beside =
        askedBeside(gate.request, reads) ??
        (gate.runs === null ? null : `last full release ${gate.runs}`);
      return said(`${gate.version} didn't go live`, beside);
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
  readonly tone: "neutral" | "info" | "ok" | "danger";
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

const changes = (count: number): string => oneOrMany(count, "1 change", `${String(count)} changes`);

const toProduction = (runs: string | null): string | null =>
  runs === null ? null : `to Production, which runs ${runs}`;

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

/** A gate's line with HQ's words on what merged in only some repositories after it, where it names any. */
const withHalves = (line: string, halves: string | null): string =>
  halves === null ? line : `${line} · ${halves}`;

/** What merged work waiting for someone else's release says. */
const waiting = (count: number): string => `${changes(count)} merged, waiting for a release`;

/**
 * What a first release waits for while nothing is merged: the one thing the person can do then. What
 * putting it live creates is said only beside its press (Karel 12-21 17:41: "proč mi tady cpeš něco o
 * produkci, když … ani nemůže nic udělat").
 */
const MERGE_FIRST = "Merge a change into main first";
/** What a release takes where nobody can tell which merged changes Production already has. */
const EVERYTHING_GOES = "Everything merged goes live";
/** How much a first release takes, where the count names any. */
const firstTakes = (count: number): string | null =>
  count === 0 ? null : `${changes(count)} merged`;
/**
 * The first release's head, the same for every reader: the line says whether it is theirs to make.
 * It is its own step, since it creates Production: its head, line and press say Put live.
 */
const FIRST_HEAD = "Ready to put live";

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
  switch (gate.g) {
    case "unread":
      return null;
    case "nothing":
      return {
        head: "Nothing new to release",
        detail: gate.runs === null ? null : `Production runs ${gate.runs}`,
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "reading":
      return {
        head: "Reading what the next release carries…",
        detail: gate.runs === null ? null : `Production runs ${gate.runs}`,
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "released": {
      const landed = gate.at === null ? Number.NaN : Date.parse(gate.at);
      if (!(nowMs - landed <= RELEASED_FOR_MS))
        return mergedGateView({ g: "nothing", runs: gate.version }, nowMs, clock);
      return {
        head:
          gate.count === 0
            ? `${gate.version} is live`
            : `${gate.version} is live · ${changes(gate.count)}`,
        detail: `In Production since ${clockWords(landed, "dayTime", clock)}`,
        tone: "ok",
        // The pill names Production's version already: it stands no Release segment.
        pill: null,
        presses: [],
      };
    }
    case "unknown": {
      const next = gate.next ?? "the next version";
      return {
        head: `Ready to release ${next}`,
        detail: withHalves(
          `${EVERYTHING_GOES} · some of these ${changes(gate.count)} may be live already`,
          gate.halves,
        ),
        tone: "neutral",
        pill: releasePill(next),
        presses: [{ press: "release", label: `Release ${next}…`, primary: true }],
      };
    }
    case "hidden":
      return {
        head: "You can't see Production",
        detail:
          gate.count === 0
            ? "What it runs is hidden from you · an Owner can give you access"
            : `What it runs and whether these ${changes(gate.count)} went out are hidden from you · an Owner can give you access`,
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "ready": {
      const next = gate.next ?? "the next version";
      return {
        head: `Ready to release ${next} · ${changes(gate.count)}`,
        detail: gate.halves ?? toProduction(gate.runs),
        tone: "neutral",
        pill: releasePill(next),
        presses: [{ press: "release", label: `Release ${next}…`, primary: true }],
      };
    }
    case "noRelease": {
      const can = whoCan(gate.releasers);
      return {
        head: waiting(gate.count),
        detail: can === null ? gate.says : `${can.words} can release`,
        tone: "neutral",
        pill: null,
        presses: [],
      };
    }
    case "noReleaser":
      return {
        head: waiting(gate.count),
        detail: "An Owner or Admin can release",
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "releasing":
      return {
        head: `${gate.version} is going to Production · ${changes(gate.count)}`,
        detail:
          gate.runs === null
            ? "Production keeps its version until every step passes"
            : `Your users stay on ${gate.runs} until it's live`,
        tone: "info",
        pill: { word: `Releasing ${gate.version}`, tone: "info", pulse: true, press: "log" },
        presses: [{ press: "log", label: "Show the log", primary: false }],
      };
    case "failed":
      return {
        head:
          gate.runs === null
            ? `${gate.version} didn't go live`
            : `${gate.version} didn't go live · Production still runs ${gate.runs}`,
        detail:
          gate.next === null
            ? null
            : `You can release ${gate.next} once it's fixed · ${changes(gate.count)}`,
        tone: "danger",
        pill: { word: `${gate.version} failed`, tone: "danger", pulse: false, press: "log" },
        presses: [
          { press: "log", label: "See why", primary: false },
          ...(gate.next === null
            ? []
            : [{ press: "release" as const, label: `Release ${gate.next}…`, primary: true }]),
        ],
      };
    case "noProduction":
      // Production comes with the first release, which Put it live makes; nothing is released
      // before something is merged. The count may leave out changes outside production's setup,
      // so HQ's Put it live verdict, not the count, says whether the first release waits.
      if (gate.first.kind === "yours")
        return {
          head: FIRST_HEAD,
          detail: firstTakes(gate.count),
          tone: "neutral",
          pill: null,
          // The first release is its own step, Put live: it creates Production, which its sentence says.
          presses: [{ press: "setUp", label: FIRST_PRESS, primary: true }],
        };
      const empty = gate.first.kind === "waits" && gate.first.empty;
      // HQ's why, where the first release waits for more than a merge: the setup not merged, …
      const says = gate.first.kind === "waits" ? (gate.first.says ?? null) : null;
      return {
        head: empty
          ? "Nothing to release yet"
          : says === null
            ? FIRST_HEAD
            : "Not ready to put live",
        detail: empty ? MERGE_FIRST : (says ?? firstTakes(gate.count)),
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "outside":
      return {
        head: "Production runs outside Mate",
        detail: "These go live with your own deploy; the Board can't say what Production runs",
        tone: "neutral",
        pill: null,
        presses: [],
      };
  }
}
