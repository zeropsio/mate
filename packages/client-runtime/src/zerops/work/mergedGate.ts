/**
 * The Merged gate (docs/architecture/project-board.md §3.9): one named state of an application's
 * way to Production, from HQ's release offer (`projectRelease`) and its Work answer's release
 * (`appWork`), and the one rule from that state to what the gate and the pill draw of it.
 *
 * @module zerops/work/mergedGate
 */
import { clockWords, type HourClock } from "@t3tools/shared/dateWords";
import type { HqReleaseAsk, ReleaseStep } from "@t3tools/shared/hqRelease";
import type { HqWork } from "@t3tools/shared/hqWork";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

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
  /** The ask that the releasers release this candidate. */
  readonly asked: HqReleaseAsk | null;
  /**
   * HQ records nothing some Production part runs, so its candidate counts that part from the root
   * and nobody can tell which merged changes Production already has (HQ's `fromRoot`).
   */
  readonly fromRoot: boolean;
  /** Production is a project Zerops does not list to the reader (HQ's `hiddenEnvironments`). */
  readonly hidden: boolean;
  /**
   * Before a first Production: HQ's Put it live verdict lets the reader make it now (navigation's
   * `putLive`), which the first release does. Absent: HQ said nothing of it.
   */
  readonly putLive?: boolean;
  /** That verdict refuses the reader on authority alone, so they may ask for the first release. */
  readonly putLiveAsks?: boolean;
  /** Nothing is merged for the first release to take (HQ's `nothing_merged`), whatever the count. */
  readonly putLiveEmpty?: boolean;
}

/** A person the gate names, by their Zerops user id and name; `you`: the reader. */
export interface GatePerson {
  readonly id: string;
  readonly name: string;
  readonly you: boolean;
}

/**
 * The reader of the gate: their Zerops user id, what each person is called, and whether they
 * develop in the application (its `merge_change` offer is theirs, or refused only by the limit on
 * who merges) — HQ takes an ask to release from a developer its release permission refuses.
 */
export interface MergedGateReader {
  readonly id: string | undefined;
  readonly nameOf: (userId: string) => string | undefined;
  readonly develops: boolean;
}

const NO_READER: MergedGateReader = { id: undefined, nameOf: () => undefined, develops: false };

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
  | {
      readonly g: "unknown";
      readonly next: string | null;
      readonly count: number;
      readonly runs: string | null;
      readonly halves: string | null;
      readonly asked: GatePerson | null;
    }
  /** Production is hidden from the reader: what it runs, and whether merged work went out. */
  | { readonly g: "hidden"; readonly count: number }
  /**
   * The reader may release `next` now; `halves`: HQ's words on each change it carries merged in
   * only some of its repositories; `asked`: who asked for this release.
   */
  | {
      readonly g: "ready";
      readonly next: string | null;
      readonly count: number;
      readonly runs: string | null;
      readonly halves: string | null;
      readonly asked: GatePerson | null;
    }
  /**
   * Merged work waits for a release that is not the reader's to make, nor theirs to ask for;
   * `says`: HQ's why; `releasers`: who may release it, where HQ names them.
   */
  | {
      readonly g: "noRelease";
      readonly count: number;
      readonly runs: string | null;
      readonly says: string | null;
      readonly releasers: ReadonlyArray<GatePerson> | null;
    }
  /** As `noRelease`, and the reader may ask the releasers to release it. */
  | {
      readonly g: "ask";
      readonly count: number;
      readonly runs: string | null;
      readonly says: string | null;
      readonly releasers: ReadonlyArray<GatePerson> | null;
    }
  /** `by` asked the releasers to release this candidate; every reader sees it. */
  | {
      readonly g: "asked";
      readonly count: number;
      readonly runs: string | null;
      readonly by: GatePerson;
      readonly releasers: ReadonlyArray<GatePerson> | null;
    }
  /** Merged work waits, and the limit on who releases names nobody who may release now. */
  | { readonly g: "noReleaser"; readonly count: number; readonly runs: string | null }
  /** `version` is on its way to Production, which runs `runs` until it's live. */
  | {
      readonly g: "releasing";
      readonly version: string;
      readonly count: number;
      readonly runs: string | null;
    }
  /** Production's last release, `version`, ended without landing; `next` where the reader may release again. */
  | {
      readonly g: "failed";
      readonly version: string;
      readonly runs: string | null;
      readonly next: string | null;
      readonly count: number;
    }
  /**
   * The application has no Production yet: its first release makes it. `putLive`: HQ's Put it
   * live verdict lets the reader make that release now.
   */
  | { readonly g: "noProduction"; readonly count: number; readonly first: FirstReleaser }
  /** Production is deployed outside Mate. */
  | { readonly g: "outside" };

/**
 * Who makes the first release, before Production exists, as HQ's Put it live verdict and its
 * offer's `releasers` and `asked` say: the reader (`yours`); someone else, whom the reader may ask
 * (`ask`), already asked (`asked`, the same to every reader), or nobody may now (`nobody`); or it
 * waits on nothing the reader can do (`waits`: nothing merged, or no role to ask with).
 */
export type FirstReleaser =
  | { readonly kind: "yours"; readonly asked: GatePerson | null }
  | { readonly kind: "ask"; readonly releasers: ReadonlyArray<GatePerson> | null }
  | {
      readonly kind: "asked";
      readonly by: GatePerson;
      readonly releasers: ReadonlyArray<GatePerson> | null;
    }
  | { readonly kind: "nobody" }
  | { readonly kind: "waits"; readonly empty: boolean };

/**
 * The gate's state from HQ's release offer for the reader and its Work answer's release: a release
 * on its way first, then a failed one, then where Production is, then whether the reader may go and,
 * where not, whom to ask and whether someone asked.
 */
export function mergedGateOf(
  release: MergedGateRelease,
  work: Pick<HqWork, "release" | "live" | "phases"> | undefined,
  reader: MergedGateReader = NO_READER,
): MergedGateState {
  const person = (id: string): GatePerson => ({
    id,
    name: reader.nameOf(id) ?? "Someone",
    you: id === reader.id,
  });
  const asked = release.asked === null ? null : person(release.asked.by);
  if (!release.known && work === undefined && release.failed === null) return { g: "unread" };
  const count = release.count;
  const runs = work?.live?.tag ?? null;
  const inFlight = release.inFlight ?? work?.release.inFlight ?? null;
  if (inFlight !== null) return { g: "releasing", version: inFlight, count, runs };
  if (release.failed !== null)
    return {
      g: "failed",
      version: release.failed,
      runs,
      next: release.offered ? release.suggestion : null,
      count,
    };
  if (release.hidden) return { g: "hidden", count };
  switch (work?.release.reason) {
    case "first-setup":
      return { g: "noProduction", count, first: firstReleaseOf(release, count, asked, person) };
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
    return { g: "unknown", next: release.suggestion, count, runs, halves: release.halves, asked };
  if (release.offered)
    return { g: "ready", next: release.suggestion, count, runs, halves: release.halves, asked };
  if (!release.refused || count === 0) return { g: "nothing", runs };
  const releasers = release.releasers?.map(person) ?? null;
  if (releasers?.length === 0) return { g: "noReleaser", count, runs };
  if (asked !== null) return { g: "asked", count, by: asked, releasers, runs };
  return { g: reader.develops ? "ask" : "noRelease", count, says: release.says, releasers, runs };
}

/** Who makes the first release (`FirstReleaser`): HQ's Put it live verdict first, then its ask. */
function firstReleaseOf(
  release: MergedGateRelease,
  count: number,
  asked: GatePerson | null,
  person: (id: string) => GatePerson,
): FirstReleaser {
  // HQ's start takes it: the count may leave out changes outside production's setup.
  if (release.putLive === true) return { kind: "yours", asked };
  // Refused, nothing merged comes before any can't (HQ answers permission first): there is no
  // first release to ask for.
  const empty = release.putLiveEmpty ?? count === 0;
  if (empty || release.putLiveAsks !== true) return { kind: "waits", empty };
  const releasers = release.releasers?.map(person) ?? null;
  if (releasers?.length === 0) return { kind: "nobody" };
  return asked === null ? { kind: "ask", releasers } : { kind: "asked", by: asked, releasers };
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
}

export function releaseCardLine(gate: MergedGateState, clock: HourClock): ReleaseCardLine | null {
  const said = (who: string, then: string | null = null): ReleaseCardLine => ({ who, then });
  const asker = (person: GatePerson): string => (person.you ? "You asked" : `${person.name} asked`);
  const canRelease = (people: ReadonlyArray<GatePerson> | null): string | null => {
    const names = named(people);
    return names === null ? null : `${names} can`;
  };
  switch (gate.g) {
    case "ready":
    case "unknown":
      return said(
        CAN,
        gate.asked !== null
          ? `${asker(gate.asked)} for it`
          : gate.g === "unknown"
            ? "it takes all of main"
            : gate.runs === null
              ? null
              : `Production runs ${gate.runs}`,
      );
    case "noRelease":
    case "ask":
      return said(CANNOT, canRelease(gate.releasers) ?? gate.says);
    case "asked": {
      const can = canRelease(gate.releasers);
      return said(CANNOT, can === null ? `${asker(gate.by)} for it` : `${asker(gate.by)} · ${can}`);
    }
    case "noReleaser":
      return said("Nobody can release now", "an Owner or Admin sets who releases");
    case "noProduction":
      switch (gate.first.kind) {
        case "yours":
          // The releaser hears the ask that waits on them, as on every release.
          return said(
            CAN,
            gate.first.asked === null ? FIRST_RELEASE : `${asker(gate.first.asked)} for it`,
          );
        case "ask":
          return said(CANNOT, canRelease(gate.first.releasers) ?? FIRST_RELEASE);
        case "asked": {
          const can = canRelease(gate.first.releasers);
          const by = asker(gate.first.by);
          return said(CANNOT, can === null ? `${by} for it` : `${by} · ${can}`);
        }
        case "nobody":
          return said("Nobody can release now", "an Owner or Admin sets who releases");
        case "waits":
          return gate.first.empty
            ? said("Merge a change into main first", FIRST_RELEASE)
            : said(CANNOT, FIRST_RELEASE);
      }
    case "releasing":
      return said(
        gate.version,
        gate.runs === null ? null : `Production runs ${gate.runs} until it's live`,
      );
    case "failed":
      return said(
        `${gate.version} didn't go live`,
        gate.runs === null ? null : `last full release ${gate.runs}`,
      );
    case "released": {
      const landed = gate.at === null ? Number.NaN : Date.parse(gate.at);
      return said(gate.version, Number.isNaN(landed) ? null : clockWords(landed, "dayTime", clock));
    }
    default:
      return null;
  }
}

const CAN = "You can release";
const CANNOT = "You can't release";

/** What the gate offers: the release's sheet, its log, setting up Production, or asking for a release. */
export type MergedGatePress = "release" | "log" | "setUp" | "ask";

/**
 * The pill's Release segment: the gate's word for its state, its ink, whether it breathes while a
 * release runs, and what pressing it opens (the release's review, its log). It stands only where
 * it does something; a gate with no press stands none, and the version chip ends the pill.
 */
export interface MergedGatePill {
  readonly word: string;
  readonly tone: "neutral" | "info" | "danger";
  readonly pulse: boolean;
  readonly press: Exclude<MergedGatePress, "setUp" | "ask">;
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

/** Who may release, by name: “Ben or Ana”; `null` where HQ names nobody. */
const named = (people: ReadonlyArray<GatePerson> | null): string | null =>
  people === null || people.length === 0
    ? null
    : listWords(
        people.map(({ name }) => name),
        "or",
      );

/** A gate's line with HQ's words on what merged in only some repositories after it, where it names any. */
const withHalves = (line: string, halves: string | null): string =>
  halves === null ? line : `${line} · ${halves}`;

/** What merged work waiting for someone else's release says. */
const waiting = (count: number): string => `${changes(count)} in main wait for a release`;

/** What the first release does, where Production is not made yet. */
const FIRST_RELEASE = "the first release creates Production";
const FIRST_SAID = "Your first release creates Production";
/** The first release's head, the same for every reader: the line says whether it is theirs to make. */
const FIRST_HEAD = "Ready for the first release";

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
  const who = (person: GatePerson, you: string): string => (person.you ? you : person.name);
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
        head: `You can release ${next} · it takes all of main`,
        detail: withHalves(
          gate.asked === null
            ? `Mate can't tell which of these ${changes(gate.count)} Production already has${gate.runs === null ? "" : ` · it runs ${gate.runs}`}`
            : `${who(gate.asked, "You")} asked for this release`,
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
        head: `You can release ${next} · ${changes(gate.count)}`,
        detail:
          gate.asked === null
            ? (gate.halves ?? toProduction(gate.runs))
            : withHalves(`${who(gate.asked, "You")} asked for this release`, gate.halves),
        tone: "neutral",
        pill: releasePill(next),
        presses: [{ press: "release", label: `Release ${next}…`, primary: true }],
      };
    }
    case "noRelease":
    case "ask": {
      const releasers = named(gate.releasers);
      return {
        head: waiting(gate.count),
        detail: releasers === null ? gate.says : `${releasers} can release`,
        tone: "neutral",
        pill: null,
        presses:
          gate.g === "ask"
            ? [
                {
                  press: "ask",
                  label: releasers === null ? "Ask to release" : `Ask ${releasers}`,
                  primary: false,
                },
              ]
            : [],
      };
    }
    case "asked": {
      const releasers = named(gate.releasers);
      return {
        head: waiting(gate.count),
        detail:
          releasers === null
            ? `${who(gate.by, "You")} asked for a release`
            : `${who(gate.by, "You")} asked ${releasers} to release`,
        tone: "neutral",
        pill: null,
        presses: [],
      };
    }
    case "noReleaser":
      return {
        head: waiting(gate.count),
        detail: "Nobody can release this now · an Owner or Admin can change who releases here",
        tone: "neutral",
        pill: null,
        presses: [],
      };
    case "releasing":
      return {
        head: `${gate.version} is going to Production · ${changes(gate.count)}`,
        detail: "Production keeps its version until every step passes",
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
          detail:
            gate.count === 0 ? FIRST_SAID : `${changes(gate.count)} in main · ${FIRST_RELEASE}`,
          tone: "neutral",
          pill: null,
          // One verb for every release: the first one also creates Production, which its sentence says.
          presses: [{ press: "setUp", label: "Release…", primary: true }],
        };
      const empty = gate.first.kind === "waits" && gate.first.empty;
      return {
        head: empty ? "Nothing to release yet" : FIRST_HEAD,
        detail: empty
          ? `Merge a change into main first · ${FIRST_RELEASE}`
          : gate.count === 0
            ? FIRST_SAID
            : `${changes(gate.count)} in main · ${FIRST_RELEASE}`,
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
