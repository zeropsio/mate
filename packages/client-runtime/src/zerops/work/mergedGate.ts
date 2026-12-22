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
  /** Who may release now, by Zerops user id; `null`: HQ names nobody. */
  readonly releasers: ReadonlyArray<string> | null;
  /** When each of them last released to Production, for those who did. */
  readonly releasedBy?: ReadonlyArray<{ readonly id: string; readonly at: string }>;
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
  readonly pictureOf?: (userId: string) => string | null | undefined;
}

/** Somebody the reader may ask for the release, in the order the list offers them. */
export interface ReleaseAskChoice extends GatePerson {
  readonly picture: string | null;
  /** The last release here was theirs: they are offered first. */
  readonly last: boolean;
  /** They answered the reader's ask not now: asked only when picked again, never suggested. */
  readonly declined: boolean;
}

/** Somebody the reader asked: whether their answer is still out, was not now, or can't come. */
export interface AskedPerson extends GatePerson {
  readonly answer: "waits" | "declined" | "lost";
  /** When they were asked, or when they said not now. */
  readonly at: string;
}

/** One request as Not now answers it: whose, and when the reader was asked, so a newer one stays open. */
export interface ShownReleaseRequest {
  readonly by: string;
  readonly at: string;
}

/**
 * Where asking for this release stands for the reader. One who can't release picks whom to ask
 * (`mayAsk`), then has asked them (`asked`), each with their own answer, and may ask others or the
 * same again (`choices`: whoever can release and owes no answer). One who can is asked by `people`,
 * the first of them at `at`, together with `beside` where one person asks.
 */
export type GateRequest =
  | { readonly kind: "mayAsk"; readonly choices: ReadonlyArray<ReleaseAskChoice> }
  | {
      readonly kind: "asked";
      readonly asked: ReadonlyArray<AskedPerson>;
      readonly choices: ReadonlyArray<ReleaseAskChoice>;
    }
  | {
      readonly kind: "askedOf";
      readonly at: string;
      readonly people: ReadonlyArray<GatePerson>;
      readonly beside: ReadonlyArray<GatePerson>;
      readonly requests: ReadonlyArray<ShownReleaseRequest>;
    };

/**
 * What whoever can release reads of asks that want nothing of them: `others` were asked, or the
 * reader answered (`told`) and somebody else hasn't yet.
 */
export type GateHeard =
  | {
      readonly kind: "others";
      readonly at: string;
      readonly people: ReadonlyArray<GatePerson>;
      readonly asked: ReadonlyArray<GatePerson>;
    }
  | { readonly kind: "told"; readonly at: string; readonly people: ReadonlyArray<GatePerson> };

/** On a gate somebody releases from: absent where nobody asked and the reader may not ask. */
interface GateAsks {
  readonly request?: GateRequest;
  readonly heard?: GateHeard;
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
  const asks = asksOf(release, reader, person);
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
  const releasers = releasersOf(release)?.map(person) ?? null;
  if (releasers?.length === 0) return { g: "noReleaser", count, runs, ...asks };
  return { g: "noRelease", count, says: release.says, releasers, runs, ...asks };
}

/** Who may release, by id: whoever released here last first, then as HQ sorts them. */
function releasersOf(release: MergedGateRelease): ReadonlyArray<string> | null {
  if (release.releasers === null) return null;
  const at = new Map(release.releasedBy?.map((each) => [each.id, each.at]));
  return release.releasers.toSorted((left, right) =>
    (at.get(right) ?? "").localeCompare(at.get(left) ?? ""),
  );
}

type AskedOfRequest = HqReleaseRequest["asked"][number];
const owesAnswer = (asked: AskedOfRequest): boolean =>
  asked.declinedAt === undefined && asked.lost !== true;
const firstAsked = (requests: ReadonlyArray<ShownReleaseRequest>): string =>
  requests.reduce((first, { at }) => (at < first ? at : first), requests[0]?.at ?? "");

/**
 * Asking for this release, from the reader: whoever can release it sees the asks that wait for
 * them, else the ones that wait for somebody else, else their own not now; whoever can't sees their
 * own ask and whom else they may ask.
 */
function asksOf(
  release: MergedGateRelease,
  reader: MergedGateReader,
  person: (id: string) => GatePerson,
): GateAsks {
  const requests = release.requests ?? [];
  if (release.offered || release.putLive === true) {
    const others = requests.filter(({ by }) => by !== reader.id);
    const mine = others.flatMap(({ by, asked }) => {
      const me = asked.find(({ id }) => id === reader.id);
      return me === undefined ? [] : [{ by, me, asked }];
    });
    const open = mine
      .filter(({ me }) => owesAnswer(me))
      .toSorted((left, right) => left.me.at.localeCompare(right.me.at));
    if (open.length > 0) {
      const shown = open.map(({ by, me }) => ({ by, at: me.at }));
      const beside = open.length === 1 ? (open[0]?.asked ?? []) : [];
      return {
        request: {
          kind: "askedOf",
          at: firstAsked(shown),
          people: open.map(({ by }) => person(by)),
          beside: beside
            .filter((each) => each.id !== reader.id && owesAnswer(each))
            .map(({ id }) => person(id)),
          requests: shown,
        },
      };
    }
    const waiting = others.filter(({ asked }) => asked.some(owesAnswer));
    const told = mine.flatMap(({ by, me }) =>
      me.declinedAt === undefined ? [] : [{ by, at: me.declinedAt }],
    );
    const last = told.toSorted((left, right) => right.at.localeCompare(left.at))[0];
    if (last !== undefined)
      return {
        heard: {
          kind: "told",
          at: last.at,
          people: told.filter(({ at }) => at === last.at).map(({ by }) => person(by)),
        },
      };
    if (waiting.length === 0) return {};
    const asked = new Set(
      waiting.flatMap((each) => each.asked.filter(owesAnswer)).map(({ id }) => id),
    );
    return {
      heard: {
        kind: "others",
        at: firstAsked(waiting),
        people: waiting.map(({ by }) => person(by)),
        asked: [...asked].map(person),
      },
    };
  }
  const own = requests.find(({ by }) => by === reader.id);
  const choices = choicesOf(release, own, reader, person);
  if (own !== undefined)
    return {
      request: {
        kind: "asked",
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
): ReadonlyArray<ReleaseAskChoice> {
  const at = new Map(release.releasedBy?.map((each) => [each.id, each.at]));
  const last = releasersOf(release)?.find((id) => at.has(id));
  return (releasersOf(release) ?? [])
    .flatMap((id) => {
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

/** Whom the list has ticked as it opens: the first offered, never somebody who said not now. */
export const suggestedReleaser = (
  choices: ReadonlyArray<ReleaseAskChoice>,
): ReleaseAskChoice | undefined => choices.find(({ declined }) => !declined);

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
  return release.mayRequest === true || own !== undefined ? "may" : undefined;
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
  const releasers = releasersOf(release)?.map(person) ?? null;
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

/**
 * The line of a gate somebody asked about: the reader's own ask, or who asks the reader, and who
 * else was asked with them. `null` while nobody asked: the gate says its own line.
 */
function askedLine(
  request: GateRequest | undefined,
  reads: GateClock | undefined,
  act = "release",
): ReleaseCardLine | null {
  switch (request?.kind) {
    case "asked":
      return ownAskLine(request.asked, reads, act);
    case "askedOf": {
      const you = { id: "", name: "you", you: true };
      return said(
        `${whoAsked(request.people)} asked ${whoAsked([you, ...request.beside])}`,
        whenSaid(request.at, reads),
      );
    }
    default:
      return null;
  }
}

/** For whoever can release and owes no answer: who asked whom, or their own not now. */
function heardLine(
  heard: GateHeard | undefined,
  reads: GateClock | undefined,
): ReleaseCardLine | null {
  if (heard === undefined) return null;
  const who = whoAsked(heard.people);
  if (heard.kind === "told") return said(`You said not now to ${who}`, whenSaid(heard.at, reads));
  // Two askers may have picked different people: whom each asked is theirs to say, not a sum.
  const [, another] = heard.people;
  const whom = another === undefined ? whoAsked(heard.asked) : "others for a release";
  return said(`${who} asked ${whom}`, whenSaid(heard.at, reads));
}

/** The same request said beside a line that comes first: "you asked Ana 10:12". */
const askedBeside = (
  request: GateRequest | undefined,
  reads: GateClock | undefined,
): string | null => {
  switch (request?.kind) {
    case "asked": {
      const { who, then } = ownAskLine(request.asked, reads, "release");
      return joined(who.replace(/^You /u, "you "), then);
    }
    case "askedOf":
      return joined(`${whoAsked(request.people)} asked you`, whenSaid(request.at, reads));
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
        askedLine(gate.request, reads) ?? heardLine(gate.heard, reads) ?? ownReleaserLine(gate)
      );
    case "noRelease":
    case "noReleaser":
      return askedLine(gate.request, reads) ?? listedByPicker(gate.request, ownReleaserLine(gate));
    case "noProduction":
      return (
        askedLine(gate.request, reads, PUT_LIVE) ??
        heardLine(gate.heard, reads) ??
        listedByPicker(gate.request, ownReleaserLine(gate))
      );
    default:
      return null;
  }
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
