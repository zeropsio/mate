/**
 * The project's designs as this Mate holds them: the folder agents and the canvas write in, kept in
 * step with the designs' branches of the project's setup repository at HQ.
 *
 * Every Mate of the project saves a design to that design's one branch (`design/<name>`), so all of
 * them show the same one. A change here is saved by itself once it settles; what another Mate saved
 * comes in while somebody looks. HQ takes no rewrite of a branch, so a save another Mate got in
 * first for is made again on top of theirs, file by file (`designMerge`): nothing is lost, and a
 * screen both drew stands twice, side by side.
 *
 * The folder is work that may not be saved yet; the repository (`designGit`) holds nothing else that
 * HQ does not. Container gone, both are made again from HQ.
 *
 * @module ProjectDesigns
 */
import {
  type DesignAside,
  DesignBy,
  type DesignCarried,
  type DesignClash,
  type DesignFileEdit,
  type DesignHistory,
  DesignError,
  type DesignPlace,
  type DesignSaved,
  type DesignMade,
  type DesignStamp,
} from "@t3tools/contracts";
import {
  COPIES_FOLDER,
  copyFolderName,
  designFileKind,
  DESIGNS_FOLDER,
  MANIFEST_FILE,
  readManifest,
  withNotesOf,
} from "@t3tools/shared/design/format";
import {
  joinFile,
  mergeManifest,
  mergeTheme,
  type DesignMet,
  type Joined,
} from "@t3tools/shared/design/join";
import {
  fileNow,
  pageMade,
  type IdText,
  needsMadeBy,
  insertedIds,
  type Op,
  type OpStep,
} from "@t3tools/shared/design/ops";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import type { DesignChangeDown } from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import type { AgentDraw } from "./agentDraws.ts";
import type { DesignDisk, DiskEdit, Told } from "./designDisk.ts";
import {
  contentId,
  DESIGN_FILE_COUNT,
  DESIGN_FOLDER_DEPTH,
  isDesignAssetFile,
  isDesignFileName,
  isDesignTextFile,
  revisionOf,
} from "./designFiles.ts";
import { holdsSaid, type HoldsSaid } from "@t3tools/shared/design/holds";
import {
  type FileIdentity,
  type FileSeen,
  changedAtOf,
  identityOf,
  READ_CONCURRENCY,
  readSettled,
  seenAt,
  stillAsSeen,
} from "./designRead.ts";
import {
  type DesignCommit,
  type DesignGitError,
  type DesignRemote,
  type DesignTip,
  makeDesignGit,
} from "./designGit.ts";
import type { DesignFrame, DesignLink } from "./designLink.ts";
import { heardSteps, isLiveName, liveFiles, type LiveWrite } from "./designLive.ts";
import type { DesignChanges, DesignDraft, DesignHq } from "./designHq.ts";
import {
  againstMain,
  calledAnew,
  type DesignFiles,
  mergeFiles,
  newNames,
  versionFile,
} from "./designMerge.ts";
import {
  DESIGN_BRANCHES,
  designBranch,
  isDesignName,
  packSteps,
  readSave,
  refusedWords,
  sameSaved,
  saveMessage,
  drawersOf,
  type DesignSaveRecord,
  saveHolds,
  stretchesOf,
  unpackSteps,
} from "./designSave.ts";
import { changedBy, type Standing, withSave } from "./designOneSave.ts";
import {
  nextInPass,
  nextPass,
  type Waiting,
  waitedFor,
  withWrite,
  type Writing,
} from "./designPace.ts";
import {
  announcedWrite,
  type DesignRecord,
  droppedNow,
  EMPTY_RECORD,
  firstSight,
  folderFile,
  folderFiles,
  type Held,
  type Logged,
  idListOf,
  idMapOf,
  makeDesignRecords,
  type Mine,
  prunedLog,
  laidOf,
  clearedInWork,
  lastSaw,
  shownWholeBefore,
  withLooks,
  type NamedFiles,
  readFrom,
  type Reads,
  readsAfter,
  readSeen,
  readsFor,
  writtenOn,
  readsOf,
  readVersions,
  sameTextNamed,
  sameTextOtherIds,
  stepsKept,
  type Theirs,
  toldNow,
  unfinishedWrite,
  writesAnew,
} from "./designRecord.ts";
import {
  bookOf,
  drawnOn,
  emptiedAgain,
  fewestChanges,
  idsAfter,
  namedApart,
  type PageMoved,
  putTogether,
  type CameStep,
  AFTER_MS,
  changedAfter,
  HOLDS_SAID_MS,
  logBook,
  savedUpTo,
  lossKey,
  type LastSteps,
  type LostHere,
  lostName,
  lostNotes,
  lossesToTellNow,
  untoldLost,
  type ThingName,
  stepFileKey,
  staleWrite,
  takenBy,
  theirsStand,
  unjudged,
  type StaleChange,
  onTheirPages,
  takeSave,
  undoneAgain,
  versionWithOwn,
  keptLeftOut,
  writtenAgain,
} from "./designSteps.ts";
import { makeDesignHistory } from "./designHistory.ts";
import type { CallWorks, DesignLooks } from "./designLooks.ts";

/**
 * What a call works on in a design where it stands (`CallWorks`), and the files of it its own
 * command names other than to show them: it writes them (`cat > f`, a write tool), as `cat f`
 * only reads.
 */
export interface CallBegun extends CallWorks {
  readonly written: ReadonlyArray<string>;
}

/** The files a call's command names other than to show them (`DesignLooks.named`, a design's `""` aside). */
export const writtenOf = ({
  named,
  whole,
  part,
}: Pick<DesignLooks, "named" | "whole" | "part">): ReadonlyArray<string> =>
  named.filter((file) => file !== "" && !whole.includes(file) && !part.includes(file));
import { makeDesignTexts, screensOf } from "./designTexts.ts";
import { makeWatches } from "./designWatch.ts";

/**
 * How long another Mate's live change stands here without that Mate's own save. A Mate never saves
 * what only another drew: past this it goes back to what the project holds, and comes again with
 * that Mate's save, if that Mate still has it.
 */
const OTHERS_SAVE_WITHIN_MS = 45_000;
/** How many nameless steps' workers are kept (`namelessAt`): a page's writing, many times over. */
const NAMELESS_KEPT = 4096;
/** A design that says saving this long with no save is said in the log, with what waits for what. */
const SAVING_TOO_LONG_MS = 45_000;
/**
 * How long a design waits for a file that is there but does not read, as a write would end: one
 * that still does not read then is left as the project holds it, and the rest saved.
 */
const UNREAD_WAITED_MS = 20_000;
/** Another Mate's frames a design keeps before its first settle here. */
const EARLY_KEPT = 64;
/** How long a save HQ did not take waits to be tried again, doubling while it does not. */
const RETRY_FIRST_MS = 30_000;
const RETRY_LONGEST_MS = 5 * 60_000;
/** A save another Mate got in first for is made again on theirs, this often before it waits. */
const MERGE_TRIES = 4;
/**
 * How many of the branches that moved a look brings in at once after those somebody waits for: one
 * waited for meanwhile waits for one such group, not for all of them.
 */
const REST_GROUP = 25;
/** How many designs new here are brought in side by side: their git reads overlap their folds. */
const SIDE_BY_SIDE = 4;
/** A screen two people drew stands as one while no more than this of it is only one of theirs. */
const FEW_CLASHES = 3;
/** HQ takes no larger object. */
const LARGEST_FILE_BYTES = 100 * 1024 * 1024;

/** Where a design's own changes into main stand: a branch made for each, since a merged one is closed. */
const LANDING_BRANCHES = "design-merge/";
/** How long a press waits to see main hold the design: HQ merges such a change within seconds. */
const LANDS_WITHIN_MS = 40_000;
const LANDING_LOOK = Duration.seconds(2);

/** The project's repository, or why there is none to save to now. */
export type DesignRemoteRead =
  | { readonly _tag: "remote"; readonly remote: DesignRemote }
  | { readonly _tag: "none"; readonly why: "no-project" | "no-answer" };

/** What a live change left in a design: told under the folder's lock. */
export type Landed = (
  name: string,
  edits: ReadonlyArray<DiskEdit>,
  /** Whose hand each file was, where another Mate's write says it. */
  who?: ReadonlyMap<string, ReadonlyArray<DesignBy>>,
) => Effect.Effect<void>;

/**
 * Whose ask a turn has: the person's own (the turn's start is the work's start), or the crew run she
 * asked for (`at`: when she asked it, by the press or by the run that pressed it).
 */
export type DesignAsk = { readonly by: "person" } | { readonly by: "crew"; readonly at: number };

export interface ProjectDesignsOptions {
  /** The folder holding `design/<name>`; absolute, canonical, its parent there. */
  readonly home: string;
  /** The server's own folder for the repository: outside every folder an agent works in. */
  readonly state: string;
  readonly disk: DesignDisk;
  /** The repository at HQ; `again`: HQ refused the last one, so nothing remembered of it is used. */
  readonly remote: (again: boolean) => Effect.Effect<DesignRemoteRead>;
  /** This Mate, as the one who drew what no person's hand edit did. */
  readonly mate: Effect.Effect<DesignBy>;
  /** HQ's side of a design's way into main: the Mate's Drafts, and the changes opened for designs. */
  readonly hq: Pick<DesignHq, "changes" | "standing" | "open" | "close" | "handOverAgain">;
  /** The branch a conversation works on now; null for none. */
  readonly branchOf: (conversation: string) => Effect.Effect<string | null>;
  /**
   * Whose ask the run a provider turn belongs to has (`DesignAsk`); undefined where that is not
   * known.
   */
  readonly askOf: (
    providerTurn: string,
    conversation: string,
  ) => Effect.Effect<DesignAsk | undefined>;
  /** The other Mates that have a design open, through HQ. */
  readonly link: Pick<DesignLink["Service"], "hearing" | "tell" | "live">;
  /** Told what this Mate's own agents drew, as a pass finds it. */
  readonly agentDrew: (draws: ReadonlyArray<AgentDraw>) => Effect.Effect<void>;
}

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

const sameFiles = (a: DesignFiles, b: DesignFiles): boolean =>
  a.size === b.size && [...a].every(([file, id]) => b.get(file) === id);

const NO_ANSWER = "No answer yet: try again in a moment";
const listed = new Intl.ListFormat("en", { type: "conjunction" });
const NO_FILES: DesignFiles = new Map();
/** A project's page, where only whether there is one counts (`pageMade`). */
const NO_PAGE = { text: "", ids: new Map<number, string>() };
const NO_CONTENTS: ReadonlySet<string> = new Set();
const NO_NAMES: ReadonlySet<string> = new Set();
/** No contents: what a file joined from two hands is to either. */
const TITLE = /<title>([\s\S]*?)<\/title>/iu;
const decoder = new TextDecoder();
const encoder = new TextEncoder();
/** A design the project held before a Mate saved it. */
/** A commit as HQ names it in `designs-moved`. */
const COMMIT = /^[0-9a-f]{40}$/u;
const NEVER_SAVED: DesignSaved = { _tag: "saved", at: null, by: [] };

/**
 * Whose each file put down is, by the saves it came with (newest first): what came with a save is
 * told as its; anything else here is this Mate's, or live.
 */
const toldOf = (
  saves: ReadonlyArray<Pick<DesignSaveRecord, "by" | "files" | "back">>,
  edits: ReadonlyArray<DiskEdit>,
  see: DesignFiles,
  theirs: DesignFiles,
  moved: ReadonlyMap<string, Told>,
): ReadonlyMap<string, Told> => {
  const told = new Map<string, Told>(
    edits.flatMap(({ file }) => {
      const save = saves.find(({ by, files }) => by.length > 0 && files.includes(file));
      if (save === undefined || see.get(file) !== theirs.get(file)) return [];
      const { by: who, back } = save;
      return [[file, { who, ...(back === undefined ? {} : { back }) }] as const];
    }),
  );
  for (const [file, was] of moved) told.set(file, was);
  return told;
};

/** When and by whom a design was last drawn: a note written, or a screen moved, drew nothing. */
const lastDrawn = (saves: ReadonlyArray<DesignCommit & DesignSaveRecord>): DesignSaved => {
  const last = saves.find((save) => drawersOf(save).length > 0);
  return last === undefined ? NEVER_SAVED : { _tag: "saved", at: last.at, by: drawersOf(last) };
};

/** Whether HQ said the same of the Mate's changes twice. */
const sameChanges = (a: DesignChanges | null, b: DesignChanges): boolean =>
  a !== null &&
  a.drafts.length === b.drafts.length &&
  a.landings.length === b.landings.length &&
  a.drafts.every((draft, index) => {
    const other = b.drafts[index]!;
    return (
      draft.number === other.number &&
      draft.head === other.head &&
      draft.updatedAt === other.updatedAt
    );
  }) &&
  a.landings.every((landing, index) => landing.number === b.landings[index]!.number);

/** What a Mate from before records left: by design, the commit its folder was last brought to. */
const readOldShared = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

/** What came of one look at one design. */
type Outcome =
  | { readonly _tag: "settled"; readonly saved: DesignSaved | null }
  /** Somebody still draws it: what HQ holds is in, and it is saved once they pause. */
  | { readonly _tag: "drawing" }
  /** The folder or the branch moved meanwhile: looked at again at once. */
  | { readonly _tag: "again"; readonly look: boolean };

/** How many of a person's steps this Mate remembers the arrival of (`madeAt`). */
const MADE_KEPT = 4096;
/**
 * How many changes of a design's folder are kept with their time (`stood`): where a call that began
 * before the oldest stood is not known.
 */
const STOOD_KEPT = 256;

/**
 * How long after a file's change a call may be told begun and still be its writer: most drivers
 * stamp a call's start as the server receives it (`AgentCall.at`), a moment after its tool began.
 */
const CALL_TOLD_LATE_MS = 1000;

/** How far a file's change time may lie before the moment it was written: a tick of its clock. */
const CTIME_EARLY_MS = 2;

/**
 * How many ended calls that can write are kept, whatever they named (`endedLately`): a write heard
 * after its call ended is found by its own change time among them.
 */
const ENDED_KEPT = 64;

/** An open call's end, not come yet: nothing it named there. */
const NO_ENDS: ReadonlyMap<string, ReadonlySet<string>> = new Map();

/** An agent's event told without its own time (`AgentCall.at`): its caller's mistake, never guessed. */
const untimed = Effect.die(new Error("An agent's event came without the time it happened"));

/**
 * A turn's ask: when it was asked (-Infinity: not known), and its provider turn until the engine
 * was asked whose ask it is. Changed in place once that is known, for every call of the turn.
 */
interface Ask {
  at: number;
  turn: string | undefined;
}

export const make = Effect.fn("ProjectDesigns.make")(function* (options: ProjectDesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* makeDesignGit({ state: options.state });
  const texts = makeDesignTexts(git);
  const { remember, pastContents, learnTitles, namedThen, bytesOf, textOf } = texts;
  const { historyOf, stateOf } = makeDesignHistory(git, texts);
  const { disk } = options;
  const designs = path.join(options.home, "design");
  const folderOf = (name: string) => path.join(designs, name);
  /** A conversation's own copy of a design, where its agent draws. */
  const copyFolderOf = (conversation: string, name: string) =>
    path.join(options.home, COPIES_FOLDER, copyFolderName(conversation), DESIGNS_FOLDER, name);

  const standings = new Map<string, DesignSaved>();
  const told = yield* PubSub.sliding<void>(1);
  const scope = yield* Effect.scope;
  /** By design, since when it says saving without a save between: said in the log when too long. */
  const savingSince = new Map<string, number>();
  const setStanding = (name: string, saved: DesignSaved | null) =>
    Effect.gen(function* () {
      if (saved?._tag !== "saving") savingSince.delete(name);
      else if (!savingSince.has(name)) {
        const since = yield* Clock.currentTimeMillis;
        savingSince.set(name, since);
        yield* Effect.forkIn(
          Effect.sleep(SAVING_TOO_LONG_MS).pipe(
            Effect.andThen(
              Effect.suspend(() =>
                savingSince.get(name) === since ? sayStillSaving(name, since) : Effect.void,
              ),
            ),
          ),
          scope,
        );
      }
      const place = places.get(name);
      if (saved?._tag === "saved" && place !== undefined) saved = { ...saved, place };
      // Files waited for past their bound stand as the project holds them: said, never silent.
      const now = yield* Clock.currentTimeMillis;
      const unread = [...(unreadSince.get(name) ?? [])].flatMap(([file, at]) =>
        at + UNREAD_WAITED_MS <= now ? [file] : [],
      );
      if (saved?._tag === "saved" && unread.length > 0) saved = { ...saved, unread };
      if (sameSaved(standings.get(name), saved ?? undefined)) return;
      if (saved === null) standings.delete(name);
      else standings.set(name, saved);
      yield* PubSub.publish(told, undefined);
    });

  /**
   * Hands known by name in what is not saved yet, a person's here or whoever wrote it at another
   * Mate: by file, what it held when they last wrote it. Other contents are this Mate's agent's.
   */
  type Drawn = ReadonlyMap<
    string,
    { readonly id: string | null; readonly by: ReadonlyMap<string, DesignBy> }
  >;
  const drawn = new Map<string, Drawn>();
  const drew = (name: string, by: DesignBy, files: ReadonlyMap<string, string | null>) => {
    const next = new Map(drawn.get(name));
    for (const [file, id] of files) {
      // The latest hand last.
      const others = [...(next.get(file)?.by ?? [])].filter(([one]) => one !== by.id);
      next.set(file, { id, by: new Map([...others, [by.id, by]]) });
    }
    drawn.set(name, next);
  };

  const records = yield* makeDesignRecords(options.state);
  /** When this start began: what stood in a design before it is not known here. */
  const begunAt = yield* Clock.currentTimeMillis;
  /** This Mate's seat, the prefix of its canvases' seats: its project's id. */
  const seat = (yield* options.mate).id;
  /** Each design's record as it stands, read from disk the first time; changed under its folder's lock. */
  const recorded = new Map<string, DesignRecord>();
  /**
   * Designs whose record was read from disk and not put down since: whether the last write it
   * announced reached the folder, only the folder can say (`before`). Once put down here, it did.
   */
  const fromDisk = new Set<string>();
  /** Designs whose record this start could not read: whose their folder's work is, nobody knows. */
  const unknown = new Set<string>();
  const recordOf = (name: string) =>
    Effect.gen(function* () {
      const held = recorded.get(name);
      if (held !== undefined) return held;
      const read = yield* records.read(name);
      if (read._tag === "unknown") unknown.add(name);
      if (read._tag === "record") fromDisk.add(name);
      const record = read._tag === "record" ? read.record : EMPTY_RECORD;
      recorded.set(name, record);
      return record;
    });
  /**
   * Agents' tool calls running now, by call: whose they are, when they began and the ask of their
   * turn then, and the designs an agent's write was taken in meanwhile, whose call it may have been.
   */
  const calls = new Map<
    string,
    {
      readonly conversation: string;
      /** When it began, as its driver stamped it: what stood in a design then is `stoodAt`'s. */
      readonly startedAt: number;
      /**
       * Its turn's ask (`asks` as it began; at -Infinity: not known): its write, taken after the turn
       * is over, is still work of that ask.
       */
      readonly asked: Ask;
      /**
       * By each design its start names, what it works on there (`CallWorks`), from what it was
       * given: the designs it has business in as it runs.
       */
      readonly works: ReadonlyMap<string, CallBegun>;
      readonly wrote: Set<string>;
      /** It can write: a command or a file change. */
      readonly write: boolean;
      /** Which of its conversation's agents made it (`AgentCall.agent`); none: not told. */
      readonly agent: string | undefined;
    }
  >();
  /** Pages whose agent writes could judge nothing of a person's, said once each (`unjudged`). */
  const unjudgedSaid = new Set<string>();
  /**
   * The ask of each conversation's turn running now (`turnStarted`): when it was asked, as its
   * driver stamped it (told only after a call of the turn began: not known, -Infinity), and the
   * provider turn it came with, until the engine was asked whose it is (`askOf`): a person's ask is
   * the work's start; a crewmate's, the start of the crew run the person asked for; a wake's,
   * another Mate's or a task's, or one the engine cannot say, is not known. One cell, shared with
   * every call of the turn, so the answer holds for a write taken after the turn is over.
   */
  const asks = new Map<string, Ask>();
  /** Conversations with a call begun since their turn last ended. */
  const calling = new Set<string>();
  /**
   * When each of a person's steps came to this Mate (`stepFileKey`), by the clock: a saved step's
   * `at` says when it was saved, not made. The newest `MADE_KEPT`.
   */
  const madeAt = new Map<string, number>();
  /**
   * By design, what its reads' version and the record's counter were until each of the newest
   * `STOOD_KEPT` changes of its folder, and when that change was kept: where a call stood as it
   * began, however late its start was heard.
   */
  const stood = new Map<
    string,
    ReadonlyArray<{ readonly until: number; readonly at: number; readonly clock: number }>
  >();
  /** By design, since when `stood` holds every change: this start, or the newest change let go. */
  const stoodSince = new Map<string, number>();
  /**
   * The version and counter design `name` stood at, at `time`: none where it is unchanged since;
   * null where that is not known (before this start, or before the oldest change kept): a look then
   * shows nothing, and what a call read is the page as it stands, so hers stands.
   */
  const stoodAt = (name: string, time: number) =>
    time < (stoodSince.get(name) ?? begunAt)
      ? null
      : (stood.get(name) ?? []).find(({ until }) => until >= time);
  /** The version a call began at in design `name`, for its reading: not known, the page now. */
  const startOf = (name: string, startedAt: number, reads: Reads) =>
    stoodAt(name, startedAt)?.at ?? reads.at;
  /** Calls that can write begun or ended: whether one was open since a design's last look. */
  let writeActs = 0;
  /** By design, `writeActs` at its last look. */
  const lookedAtWrites = new Map<string, number>();
  /** Whether an agent's call that can write was open at some moment since the design's last look. */
  const writerSince = (name: string) =>
    [...calls.values()].some((one) => one.write) || (lookedAtWrites.get(name) ?? 0) !== writeActs;
  /**
   * By design, the calls that can write that ended since its last agent's write was taken: that
   * write may be theirs, made on what stood as they began.
   */
  const endedSince = new Map<
    string,
    ReadonlyArray<{
      readonly conversation: string;
      readonly startedAt: number;
      readonly asked: Ask;
      readonly works: ReadonlyMap<string, CallBegun>;
      readonly agent: string | undefined;
      /** When it ended, as its driver stamped it. */
      readonly endedAt: number;
      /** The designs its end named or showed, beside those its start named (`works`). */
      readonly named: ReadonlySet<string>;
      /** By design, the files its end named other than to show them, or edited: it wrote them. */
      readonly ends: ReadonlyMap<string, ReadonlySet<string>>;
    }>
  >();
  /**
   * By conversation, when it last named, looked at or changed each design (by its name) and each
   * page (`pageKey`), by its calls' own times: whose business a design or a page is, among calls
   * that may each have written there.
   */
  const lastNamed = new Map<string, Map<string, number>>();
  const noteNamed = (conversations: Iterable<string>, names: Iterable<string>, at: number) => {
    for (const conversation of conversations) {
      const of = lastNamed.get(conversation) ?? new Map<string, number>();
      for (const name of names) of.set(name, Math.max(of.get(name) ?? -Infinity, at));
      lastNamed.set(conversation, of);
    }
  };
  /**
   * By design, when the last take that took an agent's writes there began: a call ended before it
   * wrote nothing there that waits untaken.
   */
  const takenFrom = new Map<string, number>();
  const pageKey = (name: string, file: string) => `${name}\n${file}`;
  /** The calls that can write ended lately, the newest `ENDED_KEPT`, whatever they named. */
  let endedLately: NonNullable<ReturnType<typeof endedSince.get>> = [];
  /**
   * By call, when it ended, noted the moment its end or its turn's end was heard: its slow work
   * (what it read, what it left written) comes after, in order, and a take meanwhile knows it over.
   */
  const endsNoted = new Map<string, number>();
  /**
   * By conversation, for each turn end noted and not yet worked, the calls it found open: what its
   * `turnEnded` lets go, and no other, in their order.
   */
  const turnLetsGo = new Map<string, Array<ReadonlyArray<string>>>();
  /** By design, the files those calls' ends found written and not taken yet. */
  const untaken = new Map<string, Set<string>>();
  /**
  /**
   * By step (`stepFileKey`), the conversations whose calls held the change time of the file of an
   * agent's step no writer was chosen for: it is no other's against a writer when none of them is
   * another. The newest `NAMELESS_KEPT`.
   */
  const namelessAt = new Map<string, ReadonlySet<string>>();
  /**
   * Whether a step of this Mate's agent that names no conversation is `writers`' own: where it was
   * taken here, when they were at work then and nobody else (with nobody at work it may be a
   * person's own hand outside the canvas, and stands); taken before this start, when `writers`
   * wrote in the design and no other conversation of this Mate did.
   */
  const namelessOwn = (
    step: OpStep,
    writers: ReadonlySet<string>,
    record: DesignRecord,
    me: string,
  ) => {
    const at = namelessAt.get(stepFileKey(step));
    if (at !== undefined)
      return at.size > 0 && [...at].every((conversation) => writers.has(conversation));
    const agents = [...record.log, ...record.mine].filter(
      (one) => one.step.seat === me && one.by?.kind !== "person" && one.conversation !== undefined,
    );
    return (
      agents.some((one) => writers.has(one.conversation!)) &&
      agents.every((one) => writers.has(one.conversation!))
    );
  };
  /**
   * Conversations whose agent began a call that can write since this start: it may have read any
   * design, in a folder it named nowhere, so each design's next change counts its reading as begun.
   */
  const opening = new Set<string>();
  /**
   * Where the open calls began in a design, and those whose write there waits untaken: the versions
   * their writing may be made on are kept.
   */
  const openStarts = (name: string, reads: Reads) =>
    [...calls.values(), ...(endedSince.get(name) ?? [])].map((call) =>
      startOf(name, call.startedAt, reads),
    );
  /** The record as it stands now, on disk before anything is written of what it says. */
  const keepRecord = (
    name: string,
    wanted: DesignRecord,
    readsNow?: Reads,
    /** What is told now (`tellLost`'s alone): every other write keeps what was. */
    saidNow?: DesignRecord["told"],
    /** Steps let go on purpose (`stepFileKey`): the others' past their while, a design gone. */
    letGo: ReadonlySet<string> = NO_NAMES,
    /** Pages this change named apart: by the name each had, the name it went to. */
    renamed?: ReadonlyMap<string, string>,
    /** Steps let go that the record does not hold: those the save that took the design carries. */
    gone: ReadonlyArray<OpStep> = [],
  ) =>
    Effect.gen(function* () {
      const last = recorded.get(name) ?? wanted;
      // One rule for every writer: no step vanishes from what this Mate holds unsaved. One that
      // would is kept where it was, and said aloud; a save that holds it takes it as ever.
      const steady = stepsKept(last, wanted, letGo);
      const at = yield* Clock.currentTimeMillis;
      const dropped = droppedNow(last, steady.record, letGo, at, gone);
      for (const { step, from } of steady.vanished)
        yield* Effect.logWarning("A step was about to vanish from a design's record: kept", {
          design: name,
          step,
          from,
          brought: { was: last.brought, now: wanted.brought },
        });
      const { dropped: _, ...rest } = steady.record;
      const record = dropped.length === 0 ? rest : { ...rest, dropped };
      // What agents may have read is the record's own: every change of the folder passes here.
      const was = readsNow ?? readsOf(last);
      const reads = readsAfter({
        reads: was,
        before: last.folder,
        after: record.folder,
        opening,
        open: openStarts(name, was),
        clocks: [last.clock, record.clock],
        ...(renamed === undefined ? {} : { renamed }),
      });
      if (reads.at !== was.at) {
        const all = [
          ...(stood.get(name) ?? []),
          { until: yield* Clock.currentTimeMillis, at: was.at, clock: last.clock },
        ];
        const gone = all.length - STOOD_KEPT;
        if (gone > 0) stoodSince.set(name, all[gone - 1]!.until + 1);
        stood.set(name, gone > 0 ? all.slice(gone) : all);
      }
      const withReads =
        readsNow === undefined && last.reads === undefined && reads === was
          ? record
          : { ...record, reads };
      // What was told is the record's own too: only `tellLost` changes it.
      const told = saidNow ?? last.told;
      const kept = prunedLog(
        told === undefined || told === withReads.told ? withReads : { ...withReads, told },
        yield* Clock.currentTimeMillis,
      );
      recorded.set(name, kept);
      yield* records.write(name, kept);
      const again = new Set([
        ...sameTextOtherIds(last.folder, kept.folder),
        ...sameTextNamed(last.folder, kept.folder),
      ]);
      if (again.size > 0) yield* PubSub.publish(madeAgain, { name, files: again });
      if (settledHere(name) === undefined) return;
      const first = firstSettles.get(name);
      if (first !== undefined) {
        firstSettles.delete(name);
        yield* Deferred.succeed(first, undefined);
      }
    });
  /** Who waits for a design's first settle here: its first read, which needs its order. */
  const firstSettles = new Map<string, Deferred.Deferred<void>>();
  /**
   * Done once the designs are known here since the start: a look at HQ ended holding none, the
   * Mate is in no project, or the first design is settled; at the latest when a pass ends with HQ
   * answering. While HQ is silent they are not known: never told as none.
   */
  const firstKnown = yield* Deferred.make<void>();
  /**
   * A design's record once its first settle here put it down; undefined before. A record only
   * read, its settle still waiting for the folder, says nothing of the folder yet: a write then
   * is taken by that settle, with the hand known on it.
   */
  const settledHere = (name: string) => {
    const record = recorded.get(name);
    return record !== undefined &&
      (record.brought !== null || Object.keys(record.folder).length > 0)
      ? record
      : undefined;
  };
  /**
   * The make of this Mate's own whose page `step` is taken on here: the make of an earlier step of
   * the same write on that file, else the page as this Mate holds it: that make's text as made, or
   * an element of it a step of this Mate's put there that knows its make. A fact of the take, kept
   * with the step (`Mine.on`): the order alone cannot tell a page made here from another's of the
   * same name it had not heard of. Undefined where the page is none of this Mate's makes.
   */
  const pageMadeBy = (
    record: DesignRecord,
    step: OpStep,
    before: ReadonlyArray<{ readonly step: OpStep; readonly on?: Mine["on"] }>,
  ): Mine["on"] => {
    const makeOf = (one: OpStep) => (one.ops.some((op) => op.op === "make") ? one : undefined);
    const stampOf = (one: OpStep) => ({ seat: one.seat, clock: one.clock });
    for (const one of before.toReversed())
      if (one.step.file === step.file) {
        const make = makeOf(one.step);
        return make === undefined ? one.on : stampOf(make);
      }
    const held = record.folder[step.file];
    if (held === undefined) return undefined;
    const known = record.mine.filter((one) => one.step.file === step.file);
    for (const one of known.toReversed()) {
      const made = one.step.ops.flatMap((op) => (op.op === "make" ? [op.text] : []))[0];
      if (made !== undefined && contentId(encoder.encode(made)) === held.id)
        return stampOf(one.step);
    }
    for (const id of held.ids) {
      if (!id.startsWith("s:")) continue;
      const stamp = id.slice(2, id.lastIndexOf(":"));
      const one = known.find((each) => `${each.step.seat}:${String(each.step.clock)}` === stamp);
      if (one === undefined) continue;
      const make = makeOf(one.step);
      return make === undefined ? one.on : stampOf(make);
    }
    return undefined;
  };
  const filesOf = (held: Readonly<Record<string, Held>>): DesignFiles =>
    new Map(
      Object.entries(held).flatMap(([file, { id }]) => (id === null ? [] : [[file, id] as const])),
    );
  /**
   * A commit's author: named for whoever it is by, addressed as this Mate, so no person's address
   * travels with a drawing to wherever the project's repository is mirrored.
   */
  const authorFor = (one: DesignBy) =>
    Effect.map(options.mate, (mate) => ({ name: one.name, email: `${mate.id}@mate.invalid` }));
  /** What a design's folder holds as its record says: what it was last settled as. */
  const recordedFiles = (name: string): DesignFiles => filesOf(recorded.get(name)?.folder ?? {});
  /** This Mate's own steps not told to the others yet, by design: the next change they hear carries them. */
  const untold = new Map<string, ReadonlyArray<OpStep>>();
  /** By design, what this Mate's agent put away of a person's without having read it, not told yet. */
  const untoldOver = new Map<string, ReadonlyArray<LostHere>>();
  /** By design and file: the last take there put aside some of an agent's write under the law. */
  const refused = new Set<string>();
  /** The last change taken from each run of another Mate. */
  const heardFrom = new Map<string, number>();
  /** When another Mate's live step no save of theirs holds is due to go back here; null for none. */
  let theirsDue: number | null = null;

  /** Designs made again what they were, and of when, until the save that says so stands at HQ. */
  const broughtBack = new Map<string, string>();
  /** Designs deleted: by whom, and the state that brings each back whole, until it stands again. */
  const deletions = new Map<
    string,
    { readonly by: ReadonlyArray<DesignBy>; readonly back: string }
  >();
  /** Saves that did not stand beside another's, held until the next push carries them along. */
  const besides = new Map<string, ReadonlyArray<string>>();
  /** What only one of two people could keep, told as it happens. */
  const clashed = yield* PubSub.unbounded<{
    readonly name: string;
    readonly clashes: ReadonlyArray<DesignClash>;
    readonly asides: ReadonlyArray<DesignAside>;
  }>();

  /**
   * Designs a file of which is told again as its text stands: a page made again as it was (its
   * elements are others), or a file whose holds name steps since, held or let go (`sameTextNamed`).
   */
  const madeAgain = yield* PubSub.unbounded<{
    readonly name: string;
    readonly files: ReadonlySet<string>;
  }>();

  /** What the project's other Mates are called, as their saves say. */
  const matesCalled = new Map<string, string>();
  /** A design's saves up to a commit, newest first, each with whose it was. */
  const savesOf = (commit: string, name: string, limit: number) =>
    Effect.map(git.history(commit, name, limit), (saves) =>
      saves.map((save) => {
        const record = readSave(save.message);
        for (const by of record.by) if (by.kind === "mate") matesCalled.set(by.id, by.name);
        return { ...save, ...record };
      }),
    );

  /** How far each saved design is on its way into main, as the last pass read it. */
  const places = new Map<string, DesignPlace>();
  /** By design, what it was last placed on (`placeAll`): placed again only once that moved. */
  const placedBy = new Map<string, string>();
  /** By design, the files there that do not read, and since when (`UNREAD_WAITED_MS`). */
  const unreadSince = new Map<string, ReadonlyMap<string, number>>();
  /**
   * By branch, the save this Mate is pushing there: HQ tells every Mate of a branch moved once it
   * took it, this one too, before the push here may have returned; that word is no news to look for.
   */
  const pushing = new Map<string, string>();
  /** The conversation that last drew each design: its Draft takes the design along. */
  const drawnIn = new Map<string, string>();
  /** The Mate's Drafts and landings as HQ last said them; null before it did. */
  let changes: DesignChanges | null = null;

  // What wakes the loop, and what it was woken for. Told synchronously, read when it runs: only
  // through `owe`, so nothing is marked owed while the loop sleeps without a time.
  const woken = yield* Queue.sliding<void>(1);
  let lookWanted = false;
  /** A look is asked for other than by branches HQ named as moved: every branch is asked for. */
  let lookAll = true;
  /** The branches HQ said moved since the last look, and to which commit. */
  const movesHeard = new Map<string, string>();
  /** The writes since the last save looked at them; null for none. */
  let writing: Writing | null = null;
  /** The passes saving now: what was drawn here is being saved. */
  let passing = 0;
  /** Told as what is drawn here and not saved yet may have changed (`saving`). */
  const savingChanged = yield* PubSub.sliding<void>(1);
  /** When the latest step was taken here, of any design: whether the designs held still before one. */
  let actedAt: number | null = null;
  /** When the pass now running was decided: a design drawn on since is not saved by it. */
  let passDecided = 0;
  /** By design, when a person's or the agent's write was last taken as a step as it came. */
  const drawnAt = new Map<string, number>();
  /**
   * What a pass is owed, marked and the loop woken in one act, from wherever it is learnt: a write
   * at `wrote` (`act`: a step taken), a look at once, another Mate's live steps gone back by
   * `theirsBy`, or only a fact that changes when the loop's next pass is due (HQ hears or not,
   * somebody looks).
   */
  const owe = (owed: {
    readonly wrote?: number;
    readonly act?: boolean;
    readonly begins?: boolean;
    readonly look?: boolean;
    readonly moved?: { readonly branch: string; readonly head: string };
    readonly theirsBy?: number;
  }) => {
    if (owed.wrote !== undefined) {
      writing = withWrite(
        writing,
        owed.wrote,
        owed.act === true ? { before: actedAt, begins: owed.begins === true } : null,
      );
      if (owed.act === true) actedAt = owed.wrote;
      PubSub.publishUnsafe(savingChanged, undefined);
    }
    if (owed.look === true) lookWanted = lookAll = true;
    if (owed.moved !== undefined) {
      movesHeard.set(owed.moved.branch, owed.moved.head);
      lookWanted = true;
    }
    if (owed.theirsBy !== undefined) theirsDue = Math.min(theirsDue ?? Infinity, owed.theirsBy);
    Queue.offerUnsafe(woken, undefined);
  };
  /** Designs saved as they stand, though somebody still draws: a press, or a file read only from git. */
  const hurried = new Set<string>();
  /** The designs written in since the last pass; `all` for the folder that holds them. */
  const touchedNames = new Set<string>();
  /**
   * A design was drawn in here and its steps taken: it is due at the next pass by this, never only
   * by the folder's watch, which may not watch its folder yet (a start, a folder new to it), may
   * miss the write, or sees none (a step that leaves the folder as it was: an undo where another's
   * same value stands); and from now on it is not said saved until a save holds them.
   */
  const drawnNow = (name: string, at: number, begins = false) =>
    Effect.suspend(() => {
      drawnAt.set(name, at);
      touchedNames.add(name);
      owe({ wrote: at, act: true, begins });
      // A design that said saved has steps of its own that are not, from now on.
      return standings.get(name)?._tag === "saved"
        ? setStanding(name, { _tag: "saving" })
        : Effect.void;
    });
  let touchedAll = true;
  /**
   * The designs a pass took and has not settled yet: one that gave way to whoever waits leaves
   * the rest here, due at once.
   */
  const left = new Set<string>();
  /** Designs opened since they were last settled on what HQ holds: brought in and settled first. */
  const inView = new Set<string>();
  /** The designs a pass holds back until their branch, which moved at HQ, is brought in. */
  const heldBack = new Set<string>();
  /** Presses waiting for the pass now running: it gives way to them. */
  let pressing = 0;
  /** The designs' own folder changed: a design's folder came or went, that design is due. */
  let touchedRoot = false;
  let lookers = 0;
  let unsaved = false;
  let retryMs = RETRY_FIRST_MS;
  /** HQ was last asked in vain: it is asked at the even pace until it answers. */
  let unanswered = false;
  /** A look at HQ answered since the start (or the Mate is in no project). */
  let lookedOnce = false;
  /**
   * Every design the project holds is in the folder since the start: a pass after a look that
   * answered ended with none left to take and no branch left to bring in.
   */
  let whole = false;
  const clock = yield* Clock.Clock;
  /** Designs whose folder the watch saw change, each at most once: taken next (`takeWatched`). */
  const watched = yield* Queue.unbounded<string>();
  /** Why the designs' folders could not be watched, said once each. */
  const watchRefused = new Set<string>();
  /**
   * The designs in `watched`: a write that comes while its design's take runs owes one take more,
   * however many writes come, so a burst is two takes and no timer.
   */
  const owedTakes = new Set<string>();
  const watches = makeWatches((folder) => {
    const [name] = path.relative(designs, folder).split(path.sep);
    if (name === undefined || name === "") {
      touchedRoot = true;
      return owe({ wrote: clock.currentTimeMillisUnsafe() });
    }
    touchedNames.add(name);
    takeAgain(name);
  });
  /** A take of the design owed: one after the one running, however often it is owed meanwhile. */
  const takeAgain = (name: string) => {
    if (owedTakes.has(name)) return;
    owedTakes.add(name);
    Queue.offerUnsafe(watched, name);
  };
  /**
   * Designs whose take left a write untaken (a file being written, a write no known call has
   * business with yet): owed again at the next start or end of a call, and taken by the save.
   */
  const leftUntaken = new Set<string>();
  const takeLeft = () => {
    for (const name of leftUntaken) takeAgain(name);
    leftUntaken.clear();
  };
  /** The folders no watch tells of that the log has said so of. */
  const saidBlind = new Set<string>();
  /** Every folder was watched once since the start (`watchAll`). */
  let watchedOnce = false;
  yield* Effect.addFinalizer(() => Effect.sync(watches.close));

  /**
   * Each file's name in git as last read here, its time (what dates an agent's draw), and how the
   * disk showed it then (`seen`; null: not known, so never trusted).
   */
  const contentsById = new Map<
    string,
    { readonly mtime: number; readonly id: string; readonly seen: FileSeen | null }
  >();
  /** The memory's name of a file the disk shows as it was when last read here; else null. */
  const idAsSeen = (absolute: string, now: FileIdentity | null) => {
    const known = contentsById.get(absolute);
    return known?.seen != null && stillAsSeen(known.seen, now) ? known.id : null;
  };

  /** Whose saves of a file a text's holds say: the seats with a step on it logged here lately. */
  const saidLately = (log: ReadonlyArray<Logged>, now: number) => {
    const lately = new Set(
      log.flatMap(({ step, at }) =>
        at + HOLDS_SAID_MS > now ? [`${step.seat}\n${step.file}`] : [],
      ),
    );
    return (seat: string, file: string) => lately.has(`${seat}\n${file}`);
  };

  /** A file as a canvas is shown it: its ids, and what its text holds where that is known. */
  interface Shown {
    readonly ids: ReadonlyArray<string>;
    readonly holds?: ReadonlyArray<readonly [string, string]>;
    readonly letGo?: ReadonlyArray<readonly [string, string]>;
  }
  /** What a text holds, as a canvas is told it: the held per seat, and apart, the let go. */
  const toldHolds = (said: NonNullable<Held["holds"]>): Pick<Shown, "holds" | "letGo"> => {
    const letGo = said.flatMap(([seat, , gone]) =>
      gone === undefined ? [] : [[seat, gone] as const],
    );
    return {
      holds: said.map(([seat, clocks]) => [seat, clocks] as const),
      ...(letGo.length === 0 ? {} : { letGo }),
    };
  };

  interface FolderRead {
    readonly files: DesignFiles;
    readonly folders: ReadonlyArray<string>;
    /** Files that are there but did not read (being written, or not answering): never gone. */
    readonly unread: ReadonlySet<string>;
  }
  /** A file's bytes once they hold still (`readSettled`); null for none there, `unread` for no answer. */
  const settledBytes = (absolute: string) =>
    readSettled(absolute).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.map((bytes) => (Option.isSome(bytes) ? bytes.value : ("unread" as const))),
      Effect.catchTags({
        PlatformError: (error) => Effect.succeed(isNotFound(error) ? null : ("unread" as const)),
      }),
    );
  /** A design's files as they stand on disk, by their contents; null for no such folder. */
  const readFolder = (
    folder: string,
  ): Effect.Effect<FolderRead | null, PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const lookedAt = yield* Clock.currentTimeMillis;
      const files = new Map<string, string>();
      const folders: Array<string> = [];
      const unread = new Set<string>();
      const visit = (
        dir: string,
        prefix: string,
        depth: number,
      ): Effect.Effect<boolean, PlatformError.PlatformError> =>
        Effect.gen(function* () {
          const entries = yield* fs.readDirectory(dir).pipe(
            Effect.map(Option.some),
            Effect.catchTags({
              PlatformError: (error) =>
                isNotFound(error) ? Effect.succeedNone : Effect.fail(error),
            }),
          );
          if (Option.isNone(entries)) return false;
          folders.push(dir);
          // A folder's files are asked side by side, then taken in their order.
          const named = entries.value
            .toSorted()
            .map((entry) => ({ entry, file: prefix === "" ? entry : `${prefix}/${entry}` }))
            .filter(({ entry, file }) => isDesignFileName(file) && entry !== "node_modules");
          const infos = yield* Effect.forEach(
            named,
            ({ entry }) =>
              Effect.all([
                fs.stat(path.join(dir, entry)).pipe(Effect.result),
                identityOf(path.join(dir, entry)),
              ]),
            { concurrency: READ_CONCURRENCY },
          );
          for (const [index, { entry, file }] of named.entries()) {
            const absolute = path.join(dir, entry);
            const [info, identity] = infos[index]!;
            if (info._tag === "Failure") {
              if (!isNotFound(info.failure)) unread.add(file);
              continue;
            }
            if (info.success.type === "Directory") {
              if (depth < DESIGN_FOLDER_DEPTH) yield* visit(absolute, file, depth + 1);
              continue;
            }
            const size = Number(info.success.size);
            if (
              info.success.type !== "File" ||
              files.size >= DESIGN_FILE_COUNT ||
              size > LARGEST_FILE_BYTES ||
              !(isDesignTextFile(file) || isDesignAssetFile(file))
            )
              continue;
            const mtime = Option.match(info.success.mtime, {
              onNone: () => 0,
              onSome: (date) => date.getTime(),
            });
            const known = idAsSeen(absolute, identity);
            if (known !== null) {
              files.set(file, known);
              continue;
            }
            const bytes = yield* settledBytes(absolute);
            if (bytes === null) continue;
            if (bytes === "unread") {
              unread.add(file);
              continue;
            }
            const id = contentId(bytes);
            // A file still being written keeps its time out of the memory: it is read again.
            if (bytes.length === size)
              contentsById.set(absolute, {
                mtime,
                id,
                seen: identity === null ? null : seenAt(identity, lookedAt),
              });
            files.set(file, id);
          }
          return true;
        });
      return (yield* visit(folder, "", 0)) ? { files, folders, unread } : null;
    });
  /**
   * The folder's files as read, one that is there but did not read as the record says the folder
   * holds it: what is being written is neither taken away nor written over.
   */
  const heldIn = (read: FolderRead | null, record: DesignRecord): DesignFiles => {
    if (read === null || read.unread.size === 0) return read?.files ?? NO_FILES;
    const files = new Map(read.files);
    for (const file of read.unread) {
      const held = record.folder[file]?.id;
      if (held != null) files.set(file, held);
    }
    return files;
  };

  /**
   * Both sides wrote `file`: what stands there, by what kind of file it is, what of it only the
   * saved side could have, and how to bring back the other's. Two pages too far apart to be one
   * stand side by side.
   */
  const settleBoth = (
    clash: Extract<ReturnType<typeof mergeFiles>[number], { readonly take: "both" }>,
    taken: ReadonlySet<string>,
    ours: string,
  ): Effect.Effect<
    {
      readonly files: ReadonlyArray<readonly [string, string]>;
      readonly met: ReadonlyArray<DesignMet>;
      readonly asides: ReadonlyArray<DesignAside>;
    },
    DesignGitError | PlatformError.PlatformError
  > =>
    Effect.gen(function* () {
      const { file } = clash;
      const met = [{ file, of: "all", label: "" } as const];
      if (!isDesignTextFile(file)) return { files: [[file, clash.theirs]], met, asides: [] };
      const [base, mine, saved] = yield* Effect.all([
        clash.base === null ? Effect.succeed("") : textOf(clash.base),
        textOf(clash.ours),
        textOf(clash.theirs),
      ]);
      const theirsStands = {
        files: [[file, clash.theirs] as const],
        met,
        asides: [{ file, theirs: saved, mine }],
      };
      const joined = (both: Joined) =>
        Effect.map(git.keepText(both.text), (id) => ({
          files: [[file, id] as const],
          met: both.met,
          asides:
            both.met.length === 0
              ? []
              : [
                  {
                    file,
                    theirs: both.text,
                    mine: joinFile(file, base, saved, mine, "stand")?.text ?? mine,
                  },
                ],
        }));
      const kind = designFileKind(file);
      if (kind === "manifest") {
        const both = mergeManifest(clash.base === null ? null : base, mine, saved);
        return both === null ? theirsStands : yield* joined(both);
      }
      if (kind === "theme") {
        const lines =
          (yield* git.joinText(base, mine, saved, "none")) ??
          (yield* git.joinText(base, saved, mine, "ours")) ??
          saved;
        return yield* joined(mergeTheme(base, mine, saved, lines));
      }
      if ((kind === "screen" || kind === "part") && clash.base !== null) {
        const page = joinFile(file, base, mine, saved);
        if (page !== null && page.met.filter(({ removal }) => !removal).length <= FEW_CLASHES)
          return yield* joined(page);
      }
      if (kind !== "screen") {
        const lines = clash.base === null ? null : yield* git.joinText(base, mine, saved, "none");
        return lines === null ? theirsStands : yield* joined({ text: lines, met: [] });
      }
      const title = TITLE.exec(mine)?.[1]?.trim() ?? "";
      const version = mine.replace(TITLE, () => `<title>${title} · ${ours}</title>`);
      return {
        files: [
          [file, clash.theirs],
          [versionFile(file, taken), yield* git.keepText(version)],
        ],
        met: [],
        asides: [],
      };
    });

  /** When a file that is gone was taken away: the last change of what the folder around it holds. */
  const takenAt = (folder: string, file: string) =>
    Effect.gen(function* () {
      let around = path.dirname(path.join(folder, file));
      for (;;) {
        const info = yield* fs.stat(around).pipe(Effect.option);
        const at = Option.flatMap(info, ({ mtime }) => mtime);
        if (Option.isSome(at)) return at.value.getTime();
        if (around === options.home) return yield* Clock.currentTimeMillis;
        around = path.dirname(around);
      }
    });

  /**
   * Tells what the agents drew since the last pass: contents this server neither wrote nor holds
   * from HQ, and files it did not take away. `design.json` says where screens stand, which is no
   * drawing.
   */
  const tellDraws = (name: string, ours: DesignFiles, before: DesignFiles, theirs: DesignFiles) =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const draws: Array<AgentDraw> = [];
      // What a write known here left, also past a restart, when what wrote each file is not.
      const written = recordedFiles(name);
      for (const [file, id] of ours) {
        if (file === MANIFEST_FILE || before.get(file) === id || theirs.get(file) === id) continue;
        if (written.get(file) === id) continue;
        if (disk.originOf(folder, file, revisionOf(yield* bytesOf(id))) !== undefined) continue;
        const at = contentsById.get(path.join(folder, file))?.mtime;
        const how = before.has(file) ? "changed" : "added";
        draws.push({ design: name, file, how, at: at ?? (yield* Clock.currentTimeMillis) });
      }
      for (const file of before.keys()) {
        if (file === MANIFEST_FILE || ours.has(file)) continue;
        if (disk.originOf(folder, file, null) !== undefined) continue;
        draws.push({ design: name, file, how: "removed", at: yield* takenAt(folder, file) });
      }
      if (draws.length > 0) yield* options.agentDrew(draws);
    });

  /** The hands known by name in what is not saved of these files: now, or as a save found them. */
  const handsOn = (name: string, files: ReadonlyArray<string>, found = drawn.get(name)) => [
    ...new Map(files.flatMap((file) => [...(found?.get(file)?.by ?? [])])).values(),
  ];

  /** What a hand last left under one name is what stands under another now: it is theirs still. */
  const stillDrawn = (
    name: string,
    [was, left]: readonly [file: string, id: string],
    [file, id]: readonly [file: string, id: string],
  ) => {
    const hand = drawn.get(name)?.get(was);
    if (hand?.id === left) drawn.set(name, new Map(drawn.get(name)).set(file, { ...hand, id }));
  };

  /** Our side with those screens under their new names, and all it changed since that names them. */
  const namedAnew = (
    input: { readonly name: string; readonly ours: DesignFiles; readonly base: DesignFiles },
    names: ReadonlyMap<string, string>,
  ) =>
    Effect.gen(function* () {
      const ours = new Map<string, string>();
      for (const [was, left] of input.ours) {
        const file = names.get(was) ?? was;
        const id =
          input.base.get(was) === left || !isDesignTextFile(was)
            ? left
            : yield* git.keepText(calledAnew(was, yield* textOf(left), names));
        if (file !== was || id !== left) stillDrawn(input.name, [was, left], [file, id]);
        ours.set(file, id);
      }
      return ours as DesignFiles;
    });

  /**
   * Two sides of a design put together: what stands then, and what only one side could have.
   */
  const fold = (input: {
    readonly name: string;
    readonly ours: DesignFiles;
    readonly base: DesignFiles;
    readonly theirs: DesignFiles;
    /** Contents known to be older than `theirs`. */
    readonly older: ReadonlySet<string>;
  }) =>
    Effect.gen(function* () {
      const { name, theirs } = input;
      const names = newNames(input);
      const ours = names.size === 0 ? input.ours : yield* namedAnew(input, names);
      const next = new Map<string, string>();
      const met: Array<DesignMet> = [];
      const asides: Array<DesignAside> = [];
      const taken = new Set([...ours.keys(), ...theirs.keys()]);
      for (const one of mergeFiles({ ...input, ours })) {
        if (one.take !== "both") {
          if (one.id !== null) next.set(one.file, one.id);
          continue;
        }
        if (input.older.has(one.ours)) {
          next.set(one.file, one.theirs);
          continue;
        }
        const [hand] = handsOn(name, [one.file]);
        const both = yield* settleBoth(one, taken, hand?.name ?? (yield* options.mate).name);
        // Put together of both, it is still drawn by whoever drew this side of it.
        for (const [file, id] of both.files) stillDrawn(name, [one.file, one.ours], [file, id]);
        met.push(...both.met);
        asides.push(...both.asides);
        for (const [file, id] of both.files) {
          next.set(file, id);
          taken.add(file);
        }
      }
      return { files: next as DesignFiles, met, asides };
    });

  /** What turns a folder holding `ours` into `next`; null where it no longer holds that. */
  const editsTo = (folder: string, ours: DesignFiles, next: DesignFiles) =>
    Effect.gen(function* () {
      const edits: Array<DiskEdit> = [];
      // The texts in one call; a picture is read as it comes to it.
      yield* pastContents(
        [...next].flatMap(([file, id]) =>
          ours.get(file) !== id && isDesignTextFile(file) && !texts.atHand(id) ? [id] : [],
        ),
      );
      for (const file of new Set([...ours.keys(), ...next.keys()])) {
        const id = next.get(file) ?? null;
        const before = ours.get(file) ?? null;
        if (id === before) continue;
        let revision: string | null = null;
        if (before !== null) {
          const bytes = yield* fs.readFile(path.join(folder, file));
          if (contentId(bytes) !== before) return null;
          revision = revisionOf(bytes);
        }
        edits.push({ file, base: revision, bytes: id === null ? null : yield* bytesOf(id) });
      }
      return edits;
    });

  /**
   * What did not stand becomes a save of its own beside the one that does, to look up or bring back,
   * and is told to whoever has the design open. `stands`: the commit whose side stands.
   */
  const keepBeside = (input: {
    readonly name: string;
    readonly met: ReadonlyArray<DesignMet>;
    readonly asides: ReadonlyArray<DesignAside>;
    readonly ours: DesignFiles;
    readonly from: string;
    readonly stands: string;
  }) =>
    Effect.gen(function* () {
      const { name, met, asides } = input;
      if (met.length === 0) return;
      const files = [...new Set(met.map(({ file }) => file))];
      const hands = handsOn(name, files);
      const lost = hands.length > 0 ? hands : [yield* options.mate];
      // Saved already as it stood, it is in the history as it is.
      if (!sameFiles(input.ours, yield* git.filesAt(input.from, name))) {
        const beside = yield* git.commit({
          name,
          files: input.ours,
          parents: [input.from],
          message: saveMessage({ design: name, name, screens: [], record: { by: lost, files } }),
          author: yield* authorFor(lost[0]!),
        });
        besides.set(name, [...(besides.get(name) ?? []), beside]);
      }
      const saves = yield* savesOf(input.stands, name, 50);
      yield* PubSub.publish(clashed, {
        name,
        clashes: met.map(({ removal, ...one }) => ({
          ...one,
          // This Mate's side took it away and theirs changed it, so it stands; else both changed it.
          kind: removal === true ? ("kept" as const) : ("both" as const),
          who: saves.find((save) => save.files.includes(one.file))?.by ?? [],
          lost,
        })),
        asides,
      });
    });

  /**
   * A design another Mate's save deleted goes here too, whoever has it open and whatever was drawn
   * in it meanwhile: that is kept as the state that brings it back whole. False where somebody
   * wrote in the folder meanwhile.
   */
  const deleteToo = (input: {
    readonly name: string;
    readonly held: FolderRead;
    readonly last: string;
    readonly lastFiles: DesignFiles;
    readonly tip: string;
  }) =>
    Effect.gen(function* () {
      const { name, held, last, lastFiles, tip } = input;
      const { files } = held;
      const edits = yield* editsTo(folderOf(name), files, NO_FILES);
      if (edits === null) return false;
      const drew = [...files].flatMap(([file, id]) => (lastFiles.get(file) === id ? [] : [file]));
      let back = last;
      if (!sameFiles(files, lastFiles)) {
        const hands = handsOn(name, drew);
        const by = hands.length > 0 ? hands : [yield* options.mate];
        back = yield* git.commit({
          name,
          files,
          parents: [last],
          message: saveMessage({ design: name, name, screens: [], record: { by, files: drew } }),
          author: yield* authorFor(by[0]!),
        });
        besides.set(name, [...(besides.get(name) ?? []), back]);
      }
      const [save] = yield* savesOf(tip, name, 1);
      deletions.set(name, { by: save?.by ?? [], back });
      // Every step the design had, and those its taking away carries, are named let go: a canvas
      // that heard one before the design was made anew never folds it again.
      const carried =
        save?.steps === undefined ? [] : (unpackSteps(save.steps) ?? []).map(({ step }) => step);
      if (edits.length > 0) {
        const written = yield* disk.write(folderOf(name), edits, "project");
        if (written._tag === "conflict") return false;
      }
      yield* removeEmpty(held.folders);
      // Nothing of it is this Mate's to carry now: brought where the project is.
      // The design is gone: what this Mate held of it goes with it.
      const was = recorded.get(name);
      yield* keepRecord(
        name,
        { ...EMPTY_RECORD, brought: tip },
        undefined,
        undefined,
        new Set(
          [...(was?.mine ?? []), ...(was?.theirs ?? []), ...(was?.log ?? [])].map(({ step }) =>
            stepFileKey(step),
          ),
        ),
        undefined,
        carried,
      );
      return true;
    });

  /** A file's contents as the ops read them: a text, or for a picture its name in git. */
  const contentOf = (file: string, id: string | null) =>
    id === null || !isDesignTextFile(file) ? Effect.succeed(id) : textOf(id);
  /** And back: a text kept in git, by the name git gives it, and at hand. */
  const idOf = (file: string, content: string | null) =>
    content === null || !isDesignTextFile(file)
      ? Effect.succeed(content)
      : Effect.suspend(() => {
          remember(content);
          return git.keepText(content);
        });
  /** A file as a record holds it, as the ops read it; null: none. */
  const idTextOf = (file: string, held: Held | undefined) =>
    Effect.map(contentOf(file, held?.id ?? null), (text): IdText | null =>
      text === null ? null : { text, ids: idMapOf(held!.ids) },
    );
  const heldOf = (file: string, it: IdText) =>
    Effect.map(idOf(file, it.text), (id): Held => ({ id, ids: idListOf(it.ids) }));
  /** The project's files a record holds, as the ops read them. */
  const projectOf = (record: DesignRecord) =>
    Effect.map(
      Effect.forEach(Object.entries(record.project), ([file, held]) =>
        Effect.map(idTextOf(file, held), (it) => [file, it!] as const),
      ),
      (pairs): ReadonlyMap<string, IdText> => new Map(pairs),
    );
  /**
   * A folder's file as it stands now: its text (a picture: its name in git) and its name in git;
   * null for a file that is there but did not read, which is no removal.
   */
  const readNow = (folder: string, file: string) =>
    Effect.gen(function* () {
      const bytes = yield* settledBytes(path.join(folder, file));
      if (bytes === "unread") return null;
      if (bytes === null) return { id: null, text: null };
      const id = contentId(bytes);
      return { id, text: isDesignTextFile(file) ? decoder.decode(bytes) : id };
    });

  /**
   * What the folder holds that its record does not say is a step of this Mate's own (SAVES-OPS.md
   * §5b), taken once: a person's here (`by`, or the hand known on the file), else its agent's,
   * made on the version its reading may have seen that explains it with the fewest changes, so
   * what a person drew or deleted since stands on whatever it wrote.
   * `files`: the files to look at.
   */
  const takeOwn = (
    name: string,
    record: DesignRecord,
    files: Iterable<string>,
    by?: DesignBy,
  ): Effect.Effect<DesignRecord, DesignGitError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const me = (yield* options.mate).id;
      const stamp = { seat: me, clock: record.clock + 1 };
      const mine: Array<Mine> = [...record.mine];
      const kept = { ...record.folder };
      const before = { ...record.before };
      const made: Array<OpStep> = [];
      let agents = false;
      const takeBegan = yield* Clock.currentTimeMillis;
      /** Files of the folder settled by this take: taken as an agent's, or not written since. */
      const looked: Array<string> = [];
      const looking = [...new Set(files)];
      // Each file is looked at before it is read: whether it may have been written since it was read
      // here, and when. Looked at together; once a file was read whole, each later one is looked at
      // again at its turn, as a write and its call's end may come while one is taken.
      const firstLooks = yield* Effect.forEach(
        looking,
        (file) => identityOf(path.join(folder, file)),
        { concurrency: READ_CONCURRENCY },
      );
      let readOne = false;
      for (const [index, file] of looking.entries()) {
        refused.delete(`${name}\n${file}`);
        const lookNow = readOne ? yield* identityOf(path.join(folder, file)) : firstLooks[index]!;
        // The disk shows it as it was read here: that read's contents, and only the record's answer
        // for them is asked.
        const readAs = idAsSeen(path.join(folder, file), lookNow);
        if (
          readAs !== null &&
          folderFile(againstFolder(name, record), file, readAs)._tag !== "written"
        ) {
          looked.push(file);
          continue;
        }
        readOne = true;
        // When it was written, by the kernel, asked before its bytes under the lock: what names its
        // writer, never when the watch woke. A write landing between the two is seen at the next look.
        const changed = changedAtOf(lookNow);
        const now = yield* readNow(folder, file);
        // Being written: no step, and the record holds what it held.
        if (now === null) continue;
        const found = folderFile(againstFolder(name, record), file, now.id);
        if (found._tag !== "written") {
          looked.push(file);
          continue;
        }
        const hand = drawn.get(name)?.get(file);
        const person =
          by ??
          (hand?.id === now.id
            ? [...hand.by.values()].findLast((one) => one.kind === "person")
            : undefined);
        // An agent's write is made on a version its reading may have seen, whose texts are at hand.
        // What it wrote itself it knows: each version with that agent's own steps on it, so only
        // what people and other agents did since is in doubt.
        // A writer nobody knows (no call told, a restart in its midst): every agent's step here is
        // its own, as a doubled page is met daily and two agents rewriting one page from old copies hardly.
        // Who can have written it: the calls that can write whose own start (told at most
        // `CALL_TOLD_LATE_MS` late) and end hold the file's change time, asked by page (`rungs`);
        // a change no call held is nobody's.
        // One possible writer: its steps are its own. Several: none, so another agent's piece
        // stands, at worst doubled.
        // A deliberate limit: a conversation that never looked and writes the page by an unnamed
        // script while one that did look runs something is taken for the looker; what goes is then
        // what the looker was shown, and she is told, with the way back.
        const open = [...calls].flatMap(([key, one]) =>
          one.write
            ? [
                {
                  ...one,
                  endedAt: endsNoted.get(key) ?? Number.POSITIVE_INFINITY,
                  named: new Set(one.works.keys()),
                  ends: NO_ENDS,
                },
              ]
            : [],
        );
        const endedCalls = endedSince.get(name) ?? [];
        const candidates = [...open, ...new Set([...endedLately, ...endedCalls])];
        /** Its own command writes this page: names it other than to show it, or edits it. */
        const writes = (call: (typeof candidates)[number]) => {
          const works = call.works.get(name);
          return (
            works?.written.includes(file) === true ||
            works?.inPlace.includes(file) === true ||
            call.ends.get(name)?.has(file) === true
          );
        };
        /** Its own command takes this page, or a folder it is in, away by name. */
        const removes = (call: (typeof candidates)[number]) =>
          (call.works.get(name)?.removed ?? []).some(
            (gone) => gone === "" || gone === file || file.startsWith(`${gone}/`),
          );
        /** Its conversation named, looked at or changed `key` since this call's ask. */
        const seenBy = (call: (typeof candidates)[number], key: string) => {
          const at = lastNamed.get(call.conversation)?.get(key);
          return at !== undefined && at >= call.asked.at;
        };
        // A file taken away has no change time of its own: the call that takes it away by name;
        // else the change time of the folder it stood in, unless this Mate's own put-down was that
        // folder's last change (then not known).
        // Calls that may have written since the last take here: open, or ended since it began.
        const since = takenFrom.get(name) ?? -Infinity;
        const takers =
          now.text === null
            ? candidates.filter((call) => call.endedAt >= since && removes(call))
            : [];
        let at = changed;
        if (now.text === null && takers.length === 0) {
          let dir = path.dirname(path.join(folder, file));
          let dirAt = changedAtOf(yield* identityOf(dir));
          while (dirAt === null && dir.length > folder.length) {
            dir = path.dirname(dir);
            dirAt = changedAtOf(yield* identityOf(dir));
          }
          at = dirAt === null || disk.putHere(dir, dirAt) ? null : dirAt;
        }
        const spanning = (slack: number) =>
          candidates.filter(
            ({ startedAt, endedAt }) => at !== null && startedAt - slack <= at && at <= endedAt,
          );
        const late = spanning(CALL_TOLD_LATE_MS);
        const strict = spanning(CTIME_EARLY_MS);
        // The first of these that finds anybody names the writer; more than one conversation there
        // names nobody, and hers stands.
        const rungs = [
          takers,
          // A call whose own command writes this very page, its start told up to the slack late.
          late.filter(writes),
          // Calls whose own times hold the change: those whose conversation was shown or changed
          // this page since their ask; else all of them.
          strict.filter((call) => seenBy(call, pageKey(name, file))),
          strict,
          // Within the slack, those with business in the design: named by their command, or by
          // their conversation since their ask.
          late.filter((call) => call.named.has(name) || call.works.has(name) || seenBy(call, name)),
          // A change no call held is nobody's (a person's hand outside the canvas, which must
          // stand; a background process writing after its call ended stays nameless too). Only a
          // page taken away with no time at all asks every call that may have.
          at === null ? [...open, ...endedCalls] : [],
        ];
        const chosen = rungs.find((one) => one.length > 0) ?? [];
        const possible =
          person !== undefined
            ? new Set<string>()
            : new Set(chosen.map(({ conversation }) => conversation));
        const writers = possible.size <= 1 ? possible : null;
        if (writers !== null && at !== null) noteNamed(writers, [name, pageKey(name, file)], at);
        // What its readers saw: what its own conversation read, in any turn; where it read nothing
        // of this file, any.
        const reads = readsOf(recorded.get(name) ?? record);
        const its = readsFor(reads, writers);
        // Where its calls began: those of its own conversation, where that is known.
        const starts =
          writers === null || writers.size === 0
            ? openStarts(name, reads)
            : [...calls.values(), ...(endedSince.get(name) ?? [])].flatMap((call) =>
                writers.has(call.conversation) ? [startOf(name, call.startedAt, reads)] : [],
              );
        // A write of a name whose page was named apart after its reading of it ended belongs to
        // the page where it went (`drawnOn`); one never read, or read after, to the page the name
        // has now. The name's own page is then written back as the steps leave it.
        const target = person === undefined && now.text !== null ? writtenOn(its, file) : file;
        let on = target === file ? found.on : [record.folder[target] ?? { id: null, ids: [] }];
        // A page an agent left with nothing in it is an unfinished write: while calls that can
        // write run and none has ended since (its write may be between its open and its write),
        // nothing is taken; once one has ended or none runs, no step either, and the page is put
        // down again as the steps leave it.
        if (
          person === undefined &&
          now.text !== null &&
          unfinishedWrite(target, now.text, record.folder[target])
        ) {
          const ended = (endedSince.get(name) ?? []).length > 0;
          if (!ended && [...calls.values()].some((call) => call.write)) continue;
          yield* Effect.logWarning("An agent's write left a page empty: it is put down again", {
            design: name,
            file: target,
          });
          looked.push(file);
          delete before[file];
          kept[file] = { id: now.id, ids: [] };
          continue;
        }
        // Its agents' steps are this Mate's seat's with no person's hand (logged under its Mate):
        // another Mate's agent's steps come with no hand here either, carried in that Mate's save.
        // Where its writer is known, a step of no known conversation (a shell write while two calls
        // ran) is nobody's own.
        const own = [...record.log, ...record.mine].filter(
          (one) =>
            writers !== null &&
            one.step.seat === me &&
            one.by?.kind !== "person" &&
            one.step.file === target &&
            (writers.size === 0 ||
              (one.conversation === undefined
                ? namelessOwn(one.step, writers, record, me)
                : writers.has(one.conversation))),
        );
        const read: Array<IdText | null> = [];
        /** Of each of `read`, the version of the design it was held from. */
        const readAt: Array<number> = [];
        /** What each text the write may have been made on holds, where that is known. */
        const holdsOn = new Map<IdText, HoldsSaid>();
        /** A version's text with its own steps it does not hold yet; none where it has no text. */
        const versionText = (held: Held & { readonly clock?: number | undefined }) =>
          Effect.gen(function* () {
            const text = yield* Effect.option(idTextOf(file, held));
            if (Option.isNone(text) || text.value === null) return undefined;
            // Its own steps the version does not hold yet: made after the record's counter then.
            const later = own.flatMap(({ step }) =>
              held.clock !== undefined && step.clock > held.clock ? [step] : [],
            );
            // A version its own later steps took the page away from holds no page.
            const version = versionWithOwn(file, text.value, later);
            if (version !== null && held.holds !== undefined)
              holdsOn.set(version, holdsSaid(later, new Map(), held.holds));
            return version;
          });
        if (person === undefined)
          for (const held of readVersions(
            its,
            file,
            starts,
            own.length === 0 ? undefined : Math.max(...own.map(({ step }) => step.clock)),
          ).filter(({ id }, _, all) => id !== null || all.every((one) => one.id === null))) {
            const version = yield* versionText(held);
            if (version === undefined) continue;
            read.push(version);
            readAt.push(held.at);
          }
        // A file the folder should not hold, written: a page made anew only where nothing of
        // that name is known; else a change of what is known of it (the project's, or as somebody
        // took it away), so a deletion stands against it rather than a copy being made.
        const known: Array<Held> = [];
        // Gone as the steps here have it, whatever the disk still holds (a drop taken here and
        // not yet put down, or heard): what is written there now is a page made anew.
        let droppedHere =
          now.text !== null &&
          ["screen", "part"].includes(designFileKind(target)) &&
          fileNow(
            target,
            yield* idTextOf(target, record.project[target]),
            [
              ...laidOf(record.log),
              ...[...record.mine, ...record.theirs].map(({ step }) => step),
            ].filter((step) => step.file === target),
          ).file === null;
        // When the work this write is part of began: the ask of the call that can have made it, a
        // turn's last write taken after the next turn began being its own turn's; of several, the
        // earliest. None, or one without an ask known: not known (-Infinity). Whose each ask is
        // (the person's, or the crew run she asked for) is asked of the engine once, when first
        // needed: by then the engine holds the turn's run.
        const asked: Array<number> = [];
        for (const call of chosen) {
          const ask = call.asked;
          if (ask.turn !== undefined) {
            const turn = ask.turn;
            ask.turn = undefined;
            const whose = yield* options.askOf(turn, call.conversation);
            if (whose?.by !== "person") ask.at = whose === undefined ? -Infinity : whose.at;
          }
          asked.push(ask.at);
        }
        const began = asked.length === 0 ? -Infinity : Math.min(...asked);
        // A page its agent took away during this work and makes again, as a generator clears
        // first: a whole write over the page as it stood before the removal, the removal taken
        // back in the same step, as one call's rm and write is. Not where she took the page away
        // herself, nor where the work's ask is not known: then the page is simply new.
        const cleared =
          person === undefined &&
          now.text !== null &&
          (droppedHere || on.every(({ id }) => id === null)) &&
          Number.isFinite(began)
            ? clearedInWork(record, target, me, began)
            : undefined;
        if (cleared !== undefined)
          on = [{ id: yield* idOf(target, cleared.was), ids: cleared.ids }];
        if (cleared !== undefined) droppedHere = false;
        const gone = droppedHere || on.every(({ id }) => id === null);
        // A page this Mate took away itself and is written again is made again.
        const ownDrop = record.mine.some(
          ({ step }) => step.file === target && step.ops.some((op) => op.op === "drop"),
        );
        if (!ownDrop && gone) {
          const held = record.project[target];
          if (held !== undefined) known.push(held);
          // Taken away by somebody else: a page this Mate took away and makes again is new.
          const [dropped] = [...record.theirs, ...record.log]
            .flatMap(({ step }) =>
              step.file === target && step.seat !== me && !step.seat.startsWith(`${me}.`)
                ? step.ops.flatMap((op) => (op.op === "drop" ? [{ op, clock: step.clock }] : []))
                : [],
            )
            .toSorted((a, b) => b.clock - a.clock);
          if (dropped !== undefined && dropped.op.op === "drop")
            known.push({ id: yield* idOf(target, dropped.op.was), ids: dropped.op.ids ?? [] });
        }
        // What the folder held then: the record's, or where a write it announced may not have
        // reached the folder before a stop, what it held before (only the first look after a start).
        // A file it did not hold then is no base where one it did is: a page is never made twice.
        const bases = (fromDisk.has(name) ? on : on.slice(0, 1)).filter(
          ({ id }, _, all) => id !== null || all.every((one) => one.id === null),
        );
        // A cleared page is written over as it stood before its removal, never over its reading of
        // it gone.
        const onWhat =
          cleared !== undefined
            ? [yield* idTextOf(target, on[0]!)]
            : read.length > 0
              ? read
              : yield* Effect.forEach(known.length > 0 ? known : bases, (held) =>
                  Effect.map(idTextOf(target, held), (it) => {
                    if (it !== null && held.holds !== undefined) holdsOn.set(it, held.holds);
                    return it;
                  }),
                );
        // A page somebody took away, written by an agent whose call began after (nothing changed
        // here since it began, or it began where no page stood): made anew, never a change of
        // what was taken away, which that deletion would take too. One that began while the page
        // stood is a change of what it saw, and the deletion stands against it.
        // The calls that can write and are running, and those ended whose write waits untaken.
        const writing = [
          ...[...calls.values()].filter((call) => call.write),
          ...(endedSince.get(name) ?? []),
        ].filter(
          (call) => writers === null || writers.size === 0 || writers.has(call.conversation),
        );
        const anew =
          person === undefined &&
          cleared === undefined &&
          // One whose start is not known wrote over the page as it stands: her taking it away stands.
          writing.every((call) => stoodAt(name, call.startedAt) !== null) &&
          writesAnew(
            reads,
            target,
            gone,
            writing.map((call) => stoodAt(name, call.startedAt)?.at),
          );
        // What the write was made on: a call that takes the page as it stands and writes it back (an
        // edit, sed -i, a script that reads it) edits it as the folder held it when the call began,
        // whatever it read, unless that would take away a thing its agent was never shown whole (a
        // script may put back more than it read). Else the version that explains the write with the
        // fewest changes, of those from the newest its agent was shown whole by a look that ended
        // before the call began on: that look proves it wrote from nothing older, never from it.
        const versions = reads.files[file] ?? [];
        const inPlaceCalls = chosen.filter(
          (call) => call.works.get(name)?.inPlace.includes(file) === true,
        );
        // The one agent that made it, where its driver tells its helpers apart: only its own look
        // shows it anything; any agent's of the conversation proves nothing.
        const agentOf =
          writers?.size === 1 &&
          chosen.length > 0 &&
          chosen.every(({ agent }) => agent !== undefined && agent === chosen[0]!.agent)
            ? { conversation: [...writers][0]!, agent: chosen[0]!.agent! }
            : undefined;
        const firstStart = Math.min(...chosen.map(({ startedAt }) => startedAt));
        const shownBefore =
          agentOf === undefined
            ? -1
            : shownWholeBefore(reads, agentOf.conversation, agentOf.agent, file, firstStart);
        const inPlaceBase =
          person !== undefined ||
          cleared !== undefined ||
          anew ||
          now.text === null ||
          inPlaceCalls.length === 0
            ? undefined
            : (versions.findLast(
                ({ at }) =>
                  at <=
                  (stoodAt(name, Math.min(...inPlaceCalls.map(({ startedAt }) => startedAt)))?.at ??
                    reads.at),
              ) ?? versions[0]);
        const inPlaceText = inPlaceBase === undefined ? undefined : yield* versionText(inPlaceBase);
        // The version its agent was last shown whole: the floor of what it wrote from.
        const floor =
          shownBefore < 0
            ? undefined
            : versions.findLast(({ clock }) => clock !== undefined && clock <= shownBefore);
        const shownIds = new Set(floor?.ids ?? []);
        const ownThing = (id: string) =>
          own.some(({ step }) => id.startsWith(`s:${me}:${String(step.clock)}:`));
        const takesUnshown =
          inPlaceText != null &&
          now.text !== null &&
          fewestChanges(target, [inPlaceText], now.text, stamp).ops.some(
            (op) =>
              op.op === "delete" &&
              [op.id, ...op.ids].some((id) => !shownIds.has(id) && !ownThing(id)),
          );
        // Of what it read, nothing older than the floor; the floor itself where no reading kept it.
        const floored = floor !== undefined && cleared === undefined && read.length > 0;
        const floorText =
          !floored || readAt.includes(floor.at) ? undefined : yield* versionText(floor);
        const fromFloor = floored
          ? [
              ...(floorText === undefined ? [] : [floorText]),
              ...read.filter((_, place) => readAt[place]! >= floor.at),
            ]
          : onWhat;
        const texts = anew
          ? [null]
          : inPlaceText !== undefined && !takesUnshown
            ? [inPlaceText]
            : fromFloor;
        const seen = read.length > 0 ? readSeen(its, file, starts) : undefined;
        // A file removed whole goes as the folder held it then: an rm reads nothing, so its drop
        // names every thing that stood there, never only what a reading once saw (SAVES-OPS §3).
        const removed =
          now.text === null ? yield* Effect.forEach(bases, (held) => idTextOf(file, held)) : null;
        // What stands of the file as the record holds it: the fold of the steps.
        const folded = yield* idTextOf(target, on[0]!);
        const diffOn = (from: ReadonlyArray<IdText | null>) =>
          fewestChanges(
            target,
            from,
            now.text,
            stamp,
            seen === undefined
              ? undefined
              : { has: (id) => seen.has(id) || id.startsWith(`s:${me}:`) },
            // Its own things: what its agent's steps here made, never a person's through this Mate.
            ownThing,
            // What stands of the page as the record holds it, which every change is laid on.
            ["screen", "part"].includes(designFileKind(target))
              ? {
                  page: on[0]!.id !== null && !droppedHere,
                  has: (id) => on[0]!.ids.includes(id),
                  text: folded,
                }
              : undefined,
          );
        const first = diffOn(removed ?? texts);
        // No difference against what it was made on, while the bytes are not what the steps hold
        // (it wrote again a text of its own the law put aside, or one the folder held untaken, or
        // the page as it read it): a take never ends without a step there. The difference against
        // what the steps hold is the write, and the law judges it whoever wrote it: a write that
        // changed nothing of what it was made on wished nothing, so what a person made since
        // stands.
        const fromFold =
          first.ops.length === 0 &&
          now.text !== null &&
          folded !== null &&
          folded.text !== now.text;
        // What a person changed after its agent last saw the page stands against the write: of all
        // that could have written it (one running call or not), the least any had read.
        // A page its agent cleared said "all of it away": only what she made during the work stands.
        const { part: saw, whole: sawWhole } =
          cleared === undefined
            ? lastSaw(reads, possible, file)
            : { part: record.clock, whole: record.clock };
        const diffs = fromFold ? diffOn([folded]) : first;
        // A thing the last take kept of what this writer left out, which it now writes again: on
        // the page as the writer was given it, the steps up to its base folded, a person's only
        // where it saw them.
        const leftOut = keptLeftOut(target, diffs.on, folded, now.text);
        const again =
          leftOut === null || diffs.on === null || now.text === null
            ? null
            : writtenAgain(
                target,
                diffs.on,
                fileNow(
                  target,
                  yield* idTextOf(target, record.project[target]),
                  [
                    ...record.log.filter(({ aside }) => aside !== true),
                    ...record.mine,
                    ...record.theirs,
                  ]
                    .filter(
                      ({ step, by }) =>
                        step.file === target &&
                        step.clock <= leftOut.until &&
                        (by?.kind !== "person" || step.clock <= saw),
                    )
                    .map(({ step }) => step),
                ).file,
                leftOut.ids,
                now.text,
                stamp,
              );
        const { on: base, ops: diffed } = again ?? diffs;
        // Her things the writer was last shown whole (the floor) and its write leaves out go with
        // it, though it was diffed on an older page of its own that never held them: diffed on the
        // floor, their deletions join the write, as do hers inside a thing it takes away whole.
        // Nothing else of that diff does: what another agent did since that older page stands as the
        // base has it.
        const lookedText =
          person !== undefined ||
          now.text === null ||
          cleared !== undefined ||
          floor === undefined ||
          floor.id === null
            ? null
            : Option.getOrNull(yield* Effect.option(idTextOf(file, floor)));
        const herThings = new Set(
          [...record.log, ...record.theirs, ...record.mine].flatMap(({ step, by }) =>
            by?.kind === "person" && step.file === target
              ? step.ops.flatMap((op) => (op.op === "insert" ? insertedIds(op) : []))
              : [],
          ),
        );
        const takes = (one: Op, id: string) =>
          one.op === "delete" && (one.id === id || one.ids.includes(id));
        const shownOps =
          lookedText === null || now.text === null || lookedText.text === base?.text
            ? []
            : fewestChanges(target, [lookedText], now.text, stamp).ops;
        // A thing it takes away whole that held hers on the page it was shown: it takes hers too.
        const holding = new Map(
          shownOps.flatMap((op) =>
            op.op === "delete" ? [[op.id, op.ids.filter((id) => herThings.has(id))] as const] : [],
          ),
        );
        const written: ReadonlyArray<Op> =
          shownOps.length === 0
            ? diffed
            : [
                ...diffed.map((op) => {
                  const more = op.op === "delete" ? (holding.get(op.id) ?? []) : [];
                  return op.op !== "delete" || more.every((id) => op.ids.includes(id))
                    ? op
                    : { ...op, ids: [...new Set([...op.ids, ...more])] };
                }),
                ...shownOps.filter(
                  (op) =>
                    op.op === "delete" &&
                    herThings.has(op.id) &&
                    !diffed.some((one) => takes(one, op.id)) &&
                    !diffed.some(
                      (one) => one.op === "delete" && holding.get(one.id)?.includes(op.id),
                    ),
                ),
              ];
        // What a person made or changed while the work ran: since it was asked, or heard live from
        // another Mate or with no ask known (when is not known: then too).
        // The write was a call's own edit of this page in place, by one that can have written it:
        // an asked taking. Any other write (a page put down whole, made anew after a removal): not
        // known. A page removed whole is no write judged here.
        const inPlace = [...calls.values(), ...(endedSince.get(name) ?? [])].some(
          (call) =>
            possible.has(call.conversation) &&
            call.works.get(name)?.inPlace.includes(target) === true,
        );
        // Made after the writer's KNOWN ask (true): nothing of that work takes it or sets it
        // otherwise. Counted as made during it for want of knowing (false: the ask not known, a step
        // heard live from another Mate): nothing takes it, and setting it is judged by the looks.
        // Made before a known ask: the looks judge it, on any page, whoever made the page.
        const askKnown = began > -Infinity;
        // When she made it: as it came here, else (a saved step from before) when it was saved.
        const madeWhen = (step: OpStep, saved?: number) => madeAt.get(stepFileKey(step)) ?? saved;
        const hers = (step: OpStep, made: number | undefined): ReadonlyArray<[string, boolean]> =>
          askKnown && made !== undefined && made >= began
            ? [[stepFileKey(step), true]]
            : !askKnown || made === undefined
              ? [[stepFileKey(step), false]]
              : [];
        const during = new Map<string, boolean>([
          ...record.log.flatMap(({ step, by, at }) =>
            by?.kind === "person" && step.file === target ? hers(step, madeWhen(step, at)) : [],
          ),
          ...record.mine.flatMap(({ step, by }) =>
            by?.kind === "person" && step.file === target ? hers(step, madeWhen(step)) : [],
          ),
          ...record.theirs.flatMap(({ step, by }): ReadonlyArray<[string, boolean]> =>
            by?.kind === "person" && step.file === target ? [[stepFileKey(step), false]] : [],
          ),
        ]);
        // The law judges an agent's write: one that no call of a running turn can have made (a
        // hand in the shell, a command left running past its turn's end) is an outside write,
        // taken whole as it stands, nothing of it refused, unless it changed nothing of what it
        // was made on (`fromFold`).
        const judged =
          person === undefined &&
          (writers?.size !== 0 || fromFold) &&
          folded !== null &&
          now.text !== null
            ? {
                file: target,
                saw,
                sawWhole,
                during,
                inPlace,
                page: folded,
                steps: [...record.log, ...record.theirs, ...record.mine],
                after: now.text,
                said: written,
              }
            : null;
        if (judged !== null && unjudged(judged) && !unjudgedSaid.has(`${name}/${target}`)) {
          unjudgedSaid.add(`${name}/${target}`);
          yield* Effect.logWarning(
            "Nothing of a person's could be judged against an agent's write",
            {
              design: name,
              file: target,
              steps: judged.steps.filter(({ step }) => step.file === target).length,
            },
          );
        }
        const stood = judged === null ? written : theirsStand(judged);
        const ops: ReadonlyArray<Op> =
          cleared === undefined ? stood : [{ op: "undo", of: cleared.step }, ...stood];
        // A write of an agent's conversation put aside, wholly or in part, was taken: the folder is
        // put down from the record at the next pass, at once, never left showing the agent's bytes
        // over hers until another; a take that tells it puts it right at once (`refused`). Bytes of
        // no known writer (a page the settle moved apart) wait for their pass as ever.
        if (stood !== written) refused.add(`${name}\n${file}`);
        if (ops !== written && writers !== null && writers.size > 0) owe({ look: true });
        // The calls that may have made it wrote here; one whose end was noted before the file was
        // written did not, though its end's work is still to come.
        if (person === undefined && ops.length > 0)
          for (const [key, call] of calls) {
            const ended = endsNoted.get(key);
            if (ended === undefined || at === null || ended >= at) call.wrote.add(name);
          }
        // Written, yet the same as a version it may have been made on: nothing of it is a step, and
        // the folder is put down as the steps leave it. Said, as that sets the bytes written back.
        if (ops.length === 0)
          yield* Effect.logWarning("A write changed nothing of what it was made on", {
            design: name,
            file,
            on: base === null ? null : contentId(encoder.encode(base.text)),
            hand: person === undefined ? "agent" : "person",
          });
        if (ops.length > 0) {
          const step = { ...stamp, file: target, ops };
          made.push(step);
          const page = yield* idTextOf(target, on[0]);
          if (
            person === undefined &&
            page !== null &&
            now.text !== null &&
            isDesignTextFile(file)
          ) {
            // A take whose record was not kept (a frame told again) is made again with the same
            // stamp: what it took of hers is waiting to be told already, and is told once.
            const overKey = ({ mine: hers, op, by }: LostHere) =>
              `${stepFileKey(hers.step)}\n${String(hers.step.ops.indexOf(op))}\n${by?.seat}:${String(by?.clock)}`;
            const waiting = new Set((untoldOver.get(name) ?? []).map(overKey));
            untoldOver.set(name, [
              ...(untoldOver.get(name) ?? []),
              ...takenBy({
                file: target,
                page,
                steps: [...record.log, ...record.theirs, ...record.mine],
                after: now.text,
                said: ops,
                saw,
                sawWhole,
                during,
              })
                .flatMap(({ mine: hers, op, gone }): ReadonlyArray<LostHere> =>
                  // A person at another Mate is told there, by this step's coming (`changedAfter`).
                  hers.by?.mate === me
                    ? [{ mine: hers, op, by: stamp, after: gone ? "gone" : "both" }]
                    : [],
                )
                .filter((one) => !waiting.has(overKey(one))),
            ]);
          }
          // Whose agent's it is, where that is one conversation alone.
          const [writer] = writers?.size === 1 ? writers : [];
          if (person === undefined && writer === undefined) {
            namelessAt.set(
              stepFileKey(step),
              new Set(late.map(({ conversation }) => conversation)),
            );
            if (namelessAt.size > NAMELESS_KEPT) namelessAt.delete(namelessAt.keys().next().value!);
          }
          mine.push({
            step,
            ...(person === undefined ? {} : { by: { ...person, mate: me } }),
            ...(writer === undefined ? {} : { conversation: writer }),
            at: yield* Clock.currentTimeMillis,
          });
        }
        if (person === undefined) {
          agents = true;
          looked.push(file);
        }
        delete before[file];
        if (now.id === null || now.text === null) {
          delete kept[file];
          continue;
        }
        // What these bytes hold: the version they were made on and this step, where folding the
        // step on it gives them exactly; else they are no fold of steps, and say nothing.
        const asStep = ops.length === 0 ? [] : [{ ...stamp, file: target, ops }];
        const madeOn = base === null ? [] : holdsOn.get(base);
        const holds =
          target === file &&
          madeOn !== undefined &&
          fileNow(target, base, asStep).file?.text === now.text
            ? holdsSaid(asStep, new Map(), madeOn)
            : undefined;
        kept[file] = {
          id: now.id,
          ids: idListOf(idsAfter(file, base, written, now.text, stamp)),
          ...(holds === undefined ? {} : { holds }),
        };
        if (now.text !== null && isDesignTextFile(file)) remember(now.text);
      }
      if (made.length > 0) untold.set(name, [...(untold.get(name) ?? []), ...made]);
      // The calls whose write waited untaken are done with once every file it left untaken is
      // taken: one call writes several (a page and its entry in design.json), which a watch may
      // tell, and this take, one by one, each read against those calls.
      const left = untaken.get(name);
      for (const file of looked) left?.delete(file);
      if (left === undefined ? agents : left.size === 0) {
        endedSince.delete(name);
        untaken.delete(name);
        takenFrom.set(name, takeBegan);
      }
      return {
        ...record,
        mine,
        folder: kept,
        before,
        clock: made.length > 0 ? stamp.clock : record.clock,
      };
    });
  /**
   * A design this Mate has just begun, as far as it knows: no record of it, nothing of that name in
   * the project's branches as last read, and every file its folder holds written by this one write.
   * Its record stands at once, its files this Mate's own steps, so its first read waits for no pass
   * and no HQ. Should the project hold that name unseen, the first settle meets it as any design
   * made here before HQ answered.
   */
  const begunHere = (name: string, files: Iterable<string>) =>
    Effect.gen(function* () {
      if (!opened) return undefined;
      const record = yield* recordOf(name);
      if (
        record.brought !== null ||
        Object.keys(record.folder).length > 0 ||
        record.mine.length > 0 ||
        record.log.length > 0
      )
        return undefined;
      const tracked = yield* git.tracked;
      if (tracked.has(designBranch(name))) return undefined;
      const main = tracked.get("main");
      if (main !== undefined && (yield* git.namesAt(main)).includes(name)) return undefined;
      const held = yield* readFolder(folderOf(name));
      const written = new Set(files);
      if (
        held === null ||
        held.unread.size > 0 ||
        [...held.files.keys()].some((file) => !written.has(file))
      )
        return undefined;
      // Every byte of it is this write's: whose it is, is known.
      unknown.delete(name);
      fromDisk.delete(name);
      return record;
    });
  /**
   * A record as the folder is read against it. What it held before a write the record announced
   * (`before`) tells only of a write announced before this start, which the folder may not have
   * got: this run's own writes landed, or were taken back unwritten.
   */
  const againstFolder = (name: string, record: DesignRecord): DesignRecord =>
    fromDisk.has(name) || Object.keys(record.before).length === 0
      ? record
      : { ...record, before: {} };
  /** Every file the folder or its record names. */
  const namedIn = (record: DesignRecord, files: DesignFiles) =>
    new Set([...files.keys(), ...Object.keys(record.folder)]);

  /**
   * The commit a Mate from before records last brought a design's folder to (its `shared.json`):
   * null where it left none, or the repository no longer holds it.
   */
  const oldShared = (name: string) =>
    Effect.gen(function* () {
      const text = yield* fs
        .readFileString(path.join(options.state, "shared.json"))
        .pipe(Effect.option);
      if (Option.isNone(text)) return null;
      const shared = yield* readOldShared(text.value).pipe(Effect.option);
      const sha = Option.isSome(shared) ? shared.value[name] : undefined;
      return sha !== undefined && (yield* git.holds(sha)) ? sha : null;
    });

  /** How many saves back a design is read whose record knows no commit of it. */
  const FIRST_SIGHT_SAVES = 200;

  /**
   * The record brought to the project's commit `tip`: each save since read (`takeSave`), oldest
   * first; the steps they hold leave this Mate's own and the others', into the day's log. A design
   * whose record knows no commit of it is read from its last saves, which name their ids.
   */
  const bringUp = (name: string, record: DesignRecord, tip: string | null) =>
    Effect.gen(function* () {
      if (record.brought === tip) return record;
      if (tip === null) return { ...record, brought: null, project: {} };
      const known =
        record.brought !== null &&
        (yield* git.holds(record.brought)) &&
        (yield* git.mergeBase(record.brought, tip)) === record.brought;
      let project = new Map(known ? yield* projectOf(record) : []);
      const first = known ? [] : yield* git.lastSaves(tip, name, FIRST_SIGHT_SAVES);
      const [oldest] = first;
      if (oldest !== undefined && first.length === FIRST_SIGHT_SAVES) {
        // Older than what is read: what stood before the first read has the ids the last saves
        // before it name, else is named by that commit.
        const from = yield* git
          .filesAt(`${oldest}^`, name)
          .pipe(Effect.catchTags({ DesignGitError: () => Effect.succeed(NO_FILES) }));
        yield* pastContents(
          [...from].flatMap(([file, id]) => (isDesignTextFile(file) ? [id] : [])),
        );
        for (const [file, id] of from) project.set(file, (yield* idTextOf(file, { id, ids: [] }))!);
        const took = takeSave({
          project: new Map(),
          save: {
            sha: oldest,
            ids: from.size === 0 ? {} : yield* git.idsAt(`${oldest}^`, name, from),
            changed: new Map([...project].map(([file, it]) => [file, it.text])),
          },
          steps: [],
          log: [],
          clock: 0,
        });
        project = new Map(took.project);
      }
      const now = yield* Clock.currentTimeMillis;
      // Read at first sight, the saves are the design's past, not news: taken in longer than any
      // while ago (`AFTER_MS`), so an undo finds what it names and nothing of it is told. A step
      // that stood here unsaved is no past, whichever save took it.
      const pastAt = known ? now : now - AFTER_MS - 1;
      let standing: Standing = { ...record, project };
      const take = (saves: Effect.Success<ReturnType<typeof git.lineSince>>) =>
        Effect.gen(function* () {
          yield* pastContents(
            saves.flatMap(({ changes }) =>
              changes.flatMap(({ file, after }) =>
                after !== null && isDesignTextFile(file) ? [after] : [],
              ),
            ),
          );
          for (const { sha, message, changes } of saves) {
            const changed = new Map<string, string | null>();
            for (const { file, after } of changes) changed.set(file, yield* contentOf(file, after));
            const { unlike, ...took } = withSave(
              standing,
              { sha, message, changed },
              { now, pastAt },
            );
            standing = took;
            for (const { file, steps } of unlike)
              yield* Effect.logWarning("A save's steps do not give its text: the text stands", {
                design: name,
                file,
                save: sha,
                steps: steps.map((step) => `${step.seat} ${String(step.clock)}`),
              });
          }
        });
      // Every save from there on, those that change its elements alone too: known by what its line
      // went by since the last read, or since before the oldest read at first sight.
      const from = known ? record.brought! : oldest === undefined ? null : `${oldest}^@`;
      if (from !== null)
        for (const { since, to } of stretchesOf(from, yield* git.commitsSince(tip, from)))
          yield* take(yield* git.lineSince(to, since, name));
      const { mine, theirs, log, clock } = standing;
      // A text of the project holds what its saves hold of it.
      const { book, above } = logBook(
        laidOf(log),
        [...mine, ...theirs].map(({ step }) => step),
      );
      const said = saidLately(log, yield* Clock.currentTimeMillis);
      const files: Record<string, Held> = {};
      for (const [file, it] of standing.project)
        files[file] = {
          ...(yield* heldOf(file, it)),
          holds: holdsSaid(
            above.filter((step) => step.file === file),
            savedUpTo(book, file, (seat) => said(seat, file)),
            [],
            (record.dropped ?? []).flatMap(({ step }) => (step.file === file ? [step] : [])),
          ),
        };
      return { ...record, brought: tip, project: files, mine, theirs, log, clock };
    });

  /**
   * A canvas's undo step made again on all this Mate knows of its file (`undoOf`): the canvas knows
   * only its own steps, so only here is it seen that somebody changed inside what the undone step
   * added, which then stays and is told. Its stamp stays the canvas's.
   */
  const undoneHere = (record: DesignRecord, step: OpStep, earlier: ReadonlyArray<OpStep>) =>
    Effect.gen(function* () {
      if (!step.ops.some((op) => op.op === "undo")) return { step, told: [] };
      const known = [
        ...laidOf(record.log),
        ...[...record.mine, ...record.theirs].map((one) => one.step),
        ...earlier,
      ];
      // What the same write put down before it (a deletion taken back) stands for it already.
      const before = earlier.filter((one) => one.file === step.file);
      const ids =
        before.length === 0
          ? idMapOf(record.folder[step.file]?.ids ?? [])
          : (fileNow(
              step.file,
              yield* idTextOf(step.file, record.project[step.file]),
              known.filter((one) => one.file === step.file),
            ).file?.ids ?? idMapOf(record.folder[step.file]?.ids ?? []));
      return undoneAgain(step, known, ids);
    });

  /** By design and seat, what the saves below one commit say they hold of that seat's steps. */
  const heldOfSeat = new Map<
    string,
    { readonly tip: string; readonly saves: ReadonlyArray<DesignSaveRecord> }
  >();
  /**
   * Whether a save of the design holds a canvas's step its record says nothing of: the log keeps a
   * saved step for a day, and a tab opened again later sends again what it never heard was taken.
   */
  const savedLongAgo = (
    name: string,
    record: DesignRecord,
    step: { readonly seat: string; readonly clock: number; readonly file: string },
  ) =>
    Effect.map(savesOfSeat(name, record, step), (saves) =>
      saves.some((save) => saveHolds(save, step)),
    );
  /** The saves holding steps of a canvas's seat; none for a counter not come to here yet: a new step. */
  const savesOfSeat = (
    name: string,
    record: DesignRecord,
    step: { readonly seat: string; readonly clock: number },
  ) =>
    Effect.gen(function* () {
      if (step.clock > record.clock) return [];
      const tip = (yield* git.tracked).get(designBranch(name)) ?? record.brought;
      if (tip === null) return [];
      const key = `${name}\n${step.seat}`;
      let held = heldOfSeat.get(key);
      if (held?.tip !== tip) {
        held = { tip, saves: (yield* git.savesHolding(tip, step.seat)).map(readSave) };
        heldOfSeat.set(key, held);
      }
      return held.saves;
    });
  /** A canvas's steps on the pages they stand on here (`onTheirPages`). */
  const onPagesHere = (name: string, record: DesignRecord, sent: ReadonlyArray<OpStep>) =>
    Effect.gen(function* () {
      const known = [...record.mine, ...record.log].map(({ step }) => step);
      // Asked only of the sent steps: keys made only for steps of their counters.
      const asked = new Set(sent.map(({ clock }) => clock));
      const taken = new Set(
        known.flatMap((step) => (asked.has(step.clock) ? [stepFileKey(step)] : [])),
      );
      const saves = yield* Effect.forEach(
        sent.filter((step) => !taken.has(stepFileKey(step))),
        (step) => savesOfSeat(name, record, step),
      );
      return onTheirPages(
        sent,
        known,
        [...new Set(saves.flat())].flatMap(({ ids }) => (ids === undefined ? [] : [ids])),
      );
    });

  /**
   * The design put together (`putTogether`) and put down: the record first, then the folder. A
   * write somebody beat sets the record back to what the folder holds. Null then. A page made
   * here under a name another's took first (a save, or an earlier make heard) goes to a free one
   * first (`namedApart`); `moved` tells each such file where it was.
   */
  /**
   * The design as its steps leave it put into a conversation's copy: its text files, the pictures
   * staying in the design's folder, which the copy's pages load them from. The record says what
   * comes before the files are written and what is there once they are, so a stop between finds
   * one or the other. Under the design's lock. False where the copy holds what its record does not
   * say: a write of its conversation not taken yet, which is taken first.
   */
  const putIn = (name: string, conversation: string) =>
    Effect.gen(function* () {
      const record = settledHere(name) ?? (yield* recordOf(name));
      const folder = copyFolderOf(conversation, name);
      const was = record.copies?.[conversation];
      const there = yield* readFolder(folder);
      const ours = new Map(
        [...(there?.files ?? NO_FILES)].filter(([file]) => isDesignTextFile(file)),
      );
      const { shown } = yield* foldOf(record, Object.keys(record.folder));
      const texts = Object.fromEntries(
        Object.entries(shown).flatMap(([file, held]) =>
          isDesignTextFile(file) ? [[file, { id: held.id, ids: held.ids }] as const] : [],
        ),
      );
      const edits = yield* editsTo(folder, ours, filesOf(texts));
      if (edits === null) return false;
      // A new copy's conversation was shown none of it whole yet.
      const copy = (files: Record<string, Held>, coming?: Record<string, Held>) => ({
        files,
        read: was?.read ?? {},
        at: record.clock,
        ...(coming === undefined ? {} : { coming }),
      });
      const noted = {
        ...record,
        copies: { ...record.copies, [conversation]: copy(was?.files ?? {}, texts) },
      };
      yield* keepRecord(name, noted);
      if (edits.length > 0 && (yield* disk.write(folder, edits, "server"))._tag === "conflict") {
        yield* keepRecord(name, record);
        return false;
      }
      yield* keepRecord(name, {
        ...noted,
        copies: { ...noted.copies, [conversation]: copy(texts) },
      });
      return true;
    });
  /**
   * The design as its steps leave it: what its folder is put down as, and what a conversation's
   * copy is given. `files`: those the folder holds, which a page named apart keeps clear of.
   */
  const foldOf = (held: DesignRecord, files: Iterable<string>) =>
    Effect.gen(function* () {
      const project = yield* projectOf(held);
      const apart = namedApart(
        project,
        held.mine,
        new Set([...files, ...Object.keys(held.project)]),
        held.theirs.map(({ step }) => step),
        laidOf(held.log),
      );
      const record = { ...held, mine: apart.mine };
      const now = yield* Clock.currentTimeMillis;
      const put = putTogether({
        seat: (yield* options.mate).id,
        project,
        mine: record.mine,
        theirs: record.theirs,
        log: laidOf(record.log),
        letGo: (record.dropped ?? []).map(({ step }) => step),
        now,
        within: OTHERS_SAVE_WITHIN_MS,
        saidOf: saidLately(record.log, now),
      });
      const shown: Record<string, Held> = {};
      for (const [file, it] of put.see) {
        const holds = put.holds.get(file);
        shown[file] = { ...(yield* heldOf(file, it)), ...(holds === undefined ? {} : { holds }) };
      }
      return { record, apart, put, shown };
    });
  const putDown = (
    name: string,
    ours: DesignFiles,
    held: DesignRecord,
    /**
     * `unread`: files there that do not read: the folder is never written there, the record keeps
     * them. `refill`: the folder went with everything around it, so what it lacks was not taken
     * away and is written again.
     */
    folder: { readonly unread: ReadonlySet<string>; readonly refill?: boolean },
    write: (
      edits: ReadonlyArray<DiskEdit>,
      see: DesignFiles,
      moved: ReadonlyMap<string, Told>,
    ) => Effect.Effect<boolean, DesignGitError | DesignError | PlatformError.PlatformError>,
  ) =>
    Effect.gen(function* () {
      const { unread, refill = false } = folder;
      const { record, apart, put, shown } = yield* foldOf(held, ours.keys());
      const moved = new Map<string, Told>(
        [...apart.renamed].map(([was, file]) => [file, { was }] as const),
      );
      /**
       * What the folder holds of a file now, as the record knows it, with its ids; null for bytes
       * nobody took (written since the take read the folder): no entry is ever made of those.
       */
      const heldNow = (file: string): Held | null => {
        const id = ours.get(file) ?? null;
        for (const one of [record.folder[file], againstFolder(name, record).before[file]])
          if (one !== undefined && one.id === id) return one;
        // Not there: nothing, where the record says it is not there (never known, or taken away
        // by the write it announced), or the folder went with all around it.
        return id === null && (refill || record.folder[file] === undefined)
          ? { id: null, ids: [] }
          : null;
      };
      // Files there that do not read, and bytes nobody took, are left out of the put whatever kind
      // of file: never written over, deleted, announced or entered as held; the record keeps what
      // it knew of them.
      const strangers = new Set(
        [...new Set([...ours.keys(), ...put.see.keys(), ...Object.keys(record.folder)])].filter(
          (file) => !unread.has(file) && heldNow(file) === null,
        ),
      );
      for (const file of [...unread, ...strangers]) {
        const kept = record.folder[file];
        if (kept === undefined) delete shown[file];
        else shown[file] = kept;
      }
      const see = filesOf(shown);
      const before: Record<string, Held> = {};
      for (const file of new Set([...ours.keys(), ...see.keys()])) {
        const now = heldNow(file);
        if (now !== null && ours.get(file) !== see.get(file)) before[file] = now;
      }
      const next = {
        ...record,
        mine: put.mine,
        theirs: put.theirs,
        folder: shown,
        before,
      };
      // The others' steps past their while go on purpose (`dropped`).
      const letGo = new Set(put.dropped.map(({ step }) => stepFileKey(step)));
      const announced = Effect.gen(function* () {
        yield* keepRecord(name, next, undefined, undefined, letGo, apart.renamed);
        // What is no longer this Mate's own unsaved work is not told as such; a step on a page that
        // moved is told where it stands now.
        const telling = (untold.get(name) ?? []).flatMap((step) =>
          next.mine.flatMap(({ step: one }) =>
            one.seat === step.seat &&
            one.clock === step.clock &&
            (one.file === step.file || moved.get(one.file)?.was === step.file)
              ? [one]
              : [],
          ),
        );
        if (telling.length === 0) untold.delete(name);
        else untold.set(name, telling);
        const edits = yield* editsTo(
          folderOf(name),
          new Map([...ours].filter(([file]) => !strangers.has(file))),
          new Map([...see].filter(([file]) => !strangers.has(file))),
        );
        // What nobody took is taken by the next pass, which the folder's watch may not tell again.
        if (strangers.size > 0) {
          touchedNames.add(name);
          owe({ wrote: yield* Clock.currentTimeMillis });
        }
        return edits !== null && (edits.length === 0 || (yield* write(edits, see, moved)));
      });
      // Not written: the folder holds what it held.
      const folderNow = { ...shown };
      for (const [file, held] of Object.entries(before))
        if (held.id === null) delete folderNow[file];
        else folderNow[file] = held;
      const wrote = yield* announcedWrite(
        announced,
        keepRecord(name, { ...next, folder: folderNow, before: {} }, undefined, undefined, letGo),
      );
      if (!wrote) return null;
      fromDisk.delete(name);
      return { put, record: next, see, moved };
    });

  /** By design, this Mate's own steps the last settle found ready to save. */
  const readyThen = new Map<string, ReadonlySet<string>>();
  /**
   * A design said saving for too long without a save: which own step waits for what (the unsaved
   * steps of others its ops name, by stamp) and when the loop would pass next, once.
   */
  const sayStillSaving = (name: string, since: number) =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const record = recorded.get(name);
      // What the project holds stands; any other id carries the stamp of the step that made it.
      const standing = new Set(Object.values(record?.project ?? {}).flatMap(({ ids }) => ids));
      const madeBy = (id: string) => /^s:(.+):(\d+):\d+$/.exec(id);
      const ready = readyThen.get(name);
      yield* Effect.logWarning("A design says saving and no save comes", {
        design: name,
        seconds: Math.round((now - since) / 1000),
        steps: (record?.mine ?? []).map(({ step }) => ({
          step: `${step.seat}:${step.clock}`,
          file: step.file,
          ready: ready === undefined ? "not settled" : ready.has(stepFileKey(step)),
          waitsFor: [
            ...new Set(
              (JSON.stringify(step.ops).match(/"s:[^"]+"/g) ?? []).flatMap((quoted) => {
                const id = quoted.slice(1, -1);
                const made = madeBy(id);
                return made === null || made[1] === seat || standing.has(id)
                  ? []
                  : [`${made[1]}:${made[2]}`];
              }),
            ),
          ],
        })),
        theirs: (record?.theirs ?? []).map(({ step, at }) => ({
          step: `${step.seat}:${step.clock}`,
          file: step.file,
          heardSecondsAgo: Math.round((now - at) / 1000),
        })),
        pass: {
          decidedSecondsAgo: Math.round((now - passDecided) / 1000),
          writing: writing !== null,
          look: lookWanted,
          theirsDue: theirsDue === null ? null : Math.round((theirsDue - now) / 1000),
          retry: unsaved,
        },
      });
    });

  /** By design, the last step on each thing, and what of the record was put in order already. */
  const lastSteps = new Map<
    string,
    { readonly last: LastSteps; readonly live: Set<string>; logged: string | null }
  >();
  /**
   * What of a person's another changed or deleted after her (`changedAfter`), of the steps new
   * since the last look: the log's steps after the one it last ended on, and the live ones not
   * seen yet. After a start what was told before it is in the record (`told`), and what came
   * longer than its while before tells nobody (`changedAfter`).
   */
  const cameAfter = (
    name: string,
    record: DesignRecord,
    now: number,
    mate: string,
    told: Set<string>,
  ) => {
    // The first look since a start at a design whose every step is older than its while: none of
    // them can tell anybody now (`changedAfter`), so their fold waits for the next look, which
    // takes them all the same, with whatever came by then.
    if (
      !lastSteps.has(name) &&
      record.mine.length === 0 &&
      [...record.log, ...record.theirs].every((one) => one.at + AFTER_MS <= now)
    )
      return [];
    const seen = lastSteps.get(name) ?? {
      last: new Map(),
      live: new Set<string>(),
      logged: null,
    };
    lastSteps.set(name, seen);
    const came: Array<CameStep> = [];
    // The log's steps taken since the last look: back to the last it ended on.
    for (let at = record.log.length - 1; at >= 0; at -= 1) {
      const one = record.log[at]!;
      const key = stepFileKey(one.step);
      if (key === seen.logged) break;
      // A live step put in order already is taken now.
      if (seen.live.delete(key)) continue;
      came.push({
        step: one.step,
        ...(one.by === undefined ? {} : { by: one.by }),
        at: one.at,
      });
    }
    const end = record.log.at(-1);
    if (end !== undefined) seen.logged = stepFileKey(end.step);
    for (const one of [...record.mine, ...record.theirs]) {
      const key = stepFileKey(one.step);
      if (seen.live.has(key)) continue;
      seen.live.add(key);
      came.push({
        step: one.step,
        ...(one.by === undefined ? {} : { by: one.by }),
        at: "at" in one ? one.at : now,
      });
    }
    return changedAfter(seen.last, came, mate, told, now);
  };
  /**
   * What of this Mate's steps found no place is told to whoever made it, once, and what of a
   * person's another changed or deleted after her. What was told is kept in the record (`told`,
   * `lossKey` and the like) once it is said, so a start says nothing twice; asked under the
   * folder's lock.
   */
  const tellLost = (
    name: string,
    record: DesignRecord,
    put: Pick<ReturnType<typeof putTogether>, "lost" | "dropped">,
    builtOn: ReadonlyArray<LostHere> = [],
  ) =>
    Effect.gen(function* () {
      const handOf = (stamp: { readonly seat: string; readonly clock: number }) =>
        [...record.log, ...record.mine, ...record.theirs].find(
          ({ step }) => step.seat === stamp.seat && step.clock === stamp.clock,
        )?.by;
      const mate = yield* options.mate;
      // What each thing is called where it last stood here: in what took it away, else the page now.
      // A colleague's unsaved step let go now still says what it made.
      const steps = [...record.log, ...record.mine, ...record.theirs, ...put.dropped].map(
        ({ step }) => step,
      );
      const at = yield* Clock.currentTimeMillis;
      const kept = yield* recordOf(name);
      const toldBefore = kept.told ?? {};
      const told = new Set(Object.keys(toldBefore));
      // An undo told at its take as not taken back is not told again when a fold finds it so.
      for (const { mine } of builtOn)
        mine.step.ops.forEach((op, place) => {
          if (op.op === "undo") told.add(lossKey(mine.step, place, false));
        });
      // Each lost op is told once: the step keeps it until a save holds it, and every fold sees it.
      // Asked only for what a lost op needs, mostly never: its keys made at the first ask.
      let heard: ReadonlySet<string> | undefined;
      const wasHeard = (stamp: { readonly seat: string; readonly clock: number }) =>
        (heard ??= new Set(steps.map((step) => `${step.seat}:${String(step.clock)}`))).has(
          `${stamp.seat}:${String(stamp.clock)}`,
        );
      const over = untoldOver.get(name) ?? [];
      untoldOver.delete(name);
      const takenAt = new Map(record.log.map(({ step, at }) => [stepFileKey(step), at]));
      const fresh = [
        ...untoldLost(lossesToTellNow(put.lost, takenAt, at), told, wasHeard),
        ...cameAfter(name, record, at, mate.id, told),
        ...over,
      ];
      const names = new Map<LostHere, ThingName | null>();
      for (const one of [...fresh, ...builtOn]) {
        const now = yield* idTextOf(one.mine.step.file, record.folder[one.mine.step.file]);
        names.set(one, lostName(one, steps, now));
      }
      const nameOf = (one: LostHere) => names.get(one) ?? null;
      // Taken away by an undo (its maker took the making back), not by a deletion.
      const tookBack = ({ by }: LostHere) => {
        if (by === undefined) return false;
        const took = steps.find((step) => step.seat === by.seat && step.clock === by.clock);
        return took !== undefined && took.ops.some((op) => op.op === "undo");
      };
      const clashes = [
        ...lostNotes(fresh, handOf, nameOf, tookBack, mate),
        ...lostNotes(builtOn, handOf, nameOf, tookBack, mate, true),
      ];
      // Said and kept as said in one go: a stop (an update's restart) waits for both, so a start
      // after it says nothing twice, however slow the disk. Said first on purpose: a process
      // killed between the two (a crash, no finalizer) says that note once more after its start,
      // where kept first it would never say it at all.
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          if (clashes.length > 0) yield* PubSub.publish(clashed, { name, clashes, asides: [] });
          if (told.size === Object.keys(toldBefore).length) return;
          yield* keepRecord(name, kept, undefined, toldNow(told, toldBefore, kept.mine, at));
        }),
      );
    });

  /**
   * One design brought together: its folder's own work taken as steps, the project's saves since
   * read, and the two put down, then this Mate's steps that may go saved on top. The folder's lock
   * is held only while its files and its record are read and written.
   */
  const settle = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    remote: DesignRemoteRead,
    midway: boolean,
  ): Effect.Effect<Outcome, DesignGitError | DesignError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const tip = tracked.get(designBranch(name)) ?? null;
      const main = tracked.get("main") ?? null;
      // The design's own branch is the newest; one that has none yet starts from main.
      const source =
        tip ?? (main !== null && (yield* git.filesAt(main, name)).size > 0 ? main : null);
      const theirs = source === null ? NO_FILES : yield* git.filesAt(source, name);
      const mate = yield* options.mate;

      const lastFiles = filesOf((yield* recordOf(name)).project);
      // What this folder holds that no save does is kept before anything is decided on it.
      const keep = (files: DesignFiles) =>
        git.keepFiles(
          [...files]
            .filter(([file, id]) => lastFiles.get(file) !== id && theirs.get(file) !== id)
            .map(([file, id]) => [path.join(folder, file), id] as const),
        );
      const found = yield* readFolder(folder);
      // A file that is there but did not read is being written: nothing is decided on the folder
      // (no step, no save, nothing put down) until it reads, which its watch tells. One that does
      // not read for longer is no write: the rest is saved, and it stands as the project holds it.
      const now = yield* Clock.currentTimeMillis;
      const since = new Map(
        [...(found?.unread ?? NO_NAMES)].map(
          (file) => [file, unreadSince.get(name)?.get(file) ?? now] as const,
        ),
      );
      if (since.size === 0) unreadSince.delete(name);
      else unreadSince.set(name, since);
      if ([...since.values()].some((at) => at + UNREAD_WAITED_MS > now))
        return { _tag: "drawing" } as const;
      const before = found?.files ?? NO_FILES;
      yield* keep(before);

      // Whoever writes in the folder waits for this: git was asked what it can be before.
      const settled = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          let record = yield* recordOf(name);
          const held = yield* readFolder(folder);
          if ([...(held?.unread ?? NO_NAMES)].some((file) => !since.has(file)))
            return "unread" as const;
          const ours = heldIn(held, record);
          yield* keep(
            new Map([...ours].filter(([file, id]) => before.get(file) !== id && !since.has(file))),
          );
          // A folder none of whose known files is there went whole (a stop, a restore, a remount, a
          // checkout): no deletion, it is filled again, unless an agent's call that can write was
          // open since the last look at it, whose `rm` it then is, an act like any other.
          const known = Object.keys(record.folder);
          const refill =
            known.length > 0 &&
            (held === null ||
              known.every((file) => !held.files.has(file) && !held.unread.has(file))) &&
            !writerSince(name);
          lookedAtWrites.set(name, writeActs);
          if (!refill) yield* tellDraws(name, ours, recordedFiles(name), theirs);
          if (
            tip !== null &&
            record.brought !== null &&
            theirs.size === 0 &&
            Object.keys(record.project).length > 0 &&
            held
          )
            return (yield* deleteToo({
              name,
              held,
              last: record.brought,
              lastFiles: filesOf(record.project),
              tip,
            }))
              ? "deleted"
              : null;
          const stoodOn = unknown.has(name) && source !== null ? yield* oldShared(name) : null;
          if (stoodOn !== null) {
            unknown.delete(name);
            // A Mate from before records left the commit its folder was last brought to: what the
            // folder holds beyond it is this Mate's own unsaved work (written, answered, not yet
            // saved when it was replaced). It becomes this Mate's steps on that commit, laid on
            // what the project holds now: what others saved since comes later in the order, and
            // a deletion of what they changed since is no step of this Mate's.
            record = yield* bringUp(name, EMPTY_RECORD, stoodOn);
            record = { ...record, folder: record.project };
            const was = record.mine.length;
            record = yield* takeOwn(name, record, namedIn(record, ours));
            record = yield* bringUp(name, record, source);
            const changedSince = new Set(
              record.log.flatMap(({ step }) =>
                step.ops.flatMap((op) => ("id" in op && typeof op.id === "string" ? [op.id] : [])),
              ),
            );
            record = {
              ...record,
              mine: record.mine.flatMap((one, at) => {
                if (at < was) return [one];
                const ops = one.step.ops.filter(
                  (op) => !(op.op === "delete" && changedSince.has(op.id)) && op.op !== "drop",
                );
                return ops.length === 0 ? [] : [{ ...one, step: { ...one.step, ops } }];
              }),
            };
          } else if (unknown.delete(name) && source !== null) {
            // Whose the folder's work is, nobody knows: what the project holds stands, and the
            // folder's own is kept aside and said once.
            const asides: Array<DesignAside> = [];
            for (const [file, id] of ours) {
              const project = theirs.get(file) ?? null;
              if (project === id || !isDesignTextFile(file)) continue;
              asides.push({
                file,
                theirs: (yield* contentOf(file, project)) ?? "",
                mine: (yield* readNow(folder, file))?.text ?? "",
              });
            }
            if (asides.length > 0)
              yield* PubSub.publish(clashed, {
                name,
                clashes: asides.map(({ file }) => ({
                  file,
                  of: "all" as const,
                  label: "",
                  kind: "both" as const,
                  who: [],
                  lost: [mate],
                })),
                asides,
              });
            record = {
              ...EMPTY_RECORD,
              folder: Object.fromEntries([...ours].map(([file, id]) => [file, { id, ids: [] }])),
            };
          } else if (
            record.brought === null &&
            Object.keys(record.folder).length === 0 &&
            source !== null
          ) {
            // First sight: what differs from the project is one step of this Mate's own (an
            // agent's here before the first look), diffed against it.
            record = firstSight(
              yield* bringUp(name, record, source),
              (file) => ours.has(file) || held?.unread.has(file) === true,
            );
            if (!refill) {
              const was = record.mine.length;
              record = yield* takeOwn(name, record, namedIn(record, ours));
              // With no record of it, nothing says the folder is newer than the project: only
              // what it adds is taken; what it would take away or set back is kept aside.
              const aside = new Set<string>();
              const mine = record.mine.flatMap((one, at) => {
                if (at < was) return [one];
                const ops = one.step.ops.filter((op) => op.op === "insert" || op.op === "make");
                if (ops.length < one.step.ops.length) aside.add(one.step.file);
                return ops.length === 0 ? [] : [{ ...one, step: { ...one.step, ops } }];
              });
              record = { ...record, mine };
              if (aside.size > 0)
                yield* PubSub.publish(clashed, {
                  name,
                  clashes: [...aside].map((file) => ({
                    file,
                    of: "all" as const,
                    label: "",
                    kind: "both" as const,
                    who: [],
                    lost: [mate],
                  })),
                  asides: yield* Effect.forEach([...aside], (file) =>
                    Effect.gen(function* () {
                      return {
                        file,
                        theirs: (yield* contentOf(file, theirs.get(file) ?? null)) ?? "",
                        mine: (yield* readNow(folder, file))?.text ?? "",
                      };
                    }),
                  ),
                });
            }
          } else if (!refill) record = yield* takeOwn(name, record, namedIn(record, ours));
          record = yield* bringUp(name, record, source);
          const put = yield* putDown(
            name,
            ours,
            record,
            { unread: held?.unread ?? NO_NAMES, refill },
            (edits, see, moved) =>
              Effect.gen(function* () {
                yield* fs.makeDirectory(folder, { recursive: true });
                const saves = source === null ? [] : yield* savesOf(source, name, 20);
                const told = toldOf(saves, edits, see, theirs, moved);
                return (yield* disk.write(folder, edits, "project", told))._tag !== "conflict";
              }),
          );
          if (put === null) return null;
          if (put.see.size === 0 && held !== null) yield* removeEmpty(held.folders);
          return {
            ...put,
            ours,
            // As the folder was found: a hand that writes on from here belongs to the next save.
            drawnHere: drawn.get(name),
          };
        }),
      );
      if (settled === null) return { _tag: "again", look: false } as const;
      if (settled === "unread") return { _tag: "drawing" } as const;
      if (settled === "deleted") {
        drawn.delete(name);
        return { _tag: "settled", saved: null } as const;
      }
      const { put, ours, drawnHere, record: kept } = settled;
      if (put.save.size > 0) deletions.delete(name);
      yield* disk.lockOf(folder).withPermits(1)(tellLost(name, kept, put));
      const committed = new Map<string, string>();
      for (const [file, it] of put.save) committed.set(file, (yield* idOf(file, it.text))!);
      if (committed.size === 0 && theirs.size === 0)
        return { _tag: "settled", saved: null } as const;
      const { ready } = put;
      readyThen.set(name, new Set(ready.map(({ step }) => stepFileKey(step))));
      /** Hands known by name go with the save that held what they drew. */
      const leaveHands = (hands: typeof drawnHere) => {
        if (drawn.get(name) === hands) drawn.delete(name);
      };
      /**
       * This Mate's own save taken in as every other Mate takes it: read from its commit and put on
       * the record as it stands now (`bringUp`), never worked out here a second way.
       */
      const done = (sha: string) =>
        disk.lockOf(folder).withPermits(1)(
          Effect.gen(function* () {
            yield* keepRecord(name, yield* bringUp(name, yield* recordOf(name), sha));
          }),
        );
      // A save carries this Mate's own steps and nothing else: with none ready, whatever else the
      // fold made of the project is no work of this Mate's to sign.
      // Ready steps that change nothing of the project stay this Mate's, saved by no save of their
      // own: whether a save is owed is asked of the fold, so once another's save makes them count
      // (it took back the same value), the next pass finds the project otherwise and saves them.
      // Unless another Mate's live step needs what they made (drawn and taken back while somebody
      // worked in it): that step waits for a save holding them, so one is made, its files as they
      // were, and the thing stands by that step's save (SAVES-OPS §6c).
      const needed =
        ready.length > 0 &&
        kept.theirs.some(({ step }) =>
          needsMadeBy(
            step,
            ready.map((one) => one.step),
          ),
        );
      const { touched, ids, any } = changedBy({
        saved: put.save,
        files: committed,
        projectFiles: theirs,
        project: kept.project,
      });
      if (ready.length === 0 || (!any && !needed)) {
        leaveHands(drawn.get(name));
        yield* tellAgain(name, ready, put.see);
        // Steps of this Mate's own still wait (on another's save): never said as saved.
        if (put.mine.length > ready.length)
          return { _tag: "settled", saved: { _tag: "saving" } } as const;
        if (committed.size === 0) return { _tag: "settled", saved: null } as const;
        const lastSave = tip === null ? NEVER_SAVED : lastDrawn(yield* savesOf(tip, name, 20));
        return { _tag: "settled", saved: lastSave } as const;
      }
      if (remote._tag === "none")
        return { _tag: "settled", saved: { _tag: "waiting", why: remote.why } } as const;

      // Drawn on since this pass was decided: it is saved once they pause.
      if ((midway || (drawnAt.get(name) ?? -Infinity) >= passDecided) && !hurried.has(name))
        return { _tag: "drawing" } as const;
      hurried.delete(name);

      yield* setStanding(name, { _tag: "saving" });
      // Whose steps it holds, and no one else: a person's here by name, the agent's as the Mate.
      // `design.json` alone is where screens stand: the server places new ones, which is no drawing.
      const people = [
        ...new Map(
          ready.flatMap(({ by }) => (by === undefined ? [] : [[by.id, by] as const])),
        ).values(),
      ];
      const byMate =
        people.length === 0 ||
        ready.some(({ step, by }) => by === undefined && step.file !== MANIFEST_FILE);
      const by = [...people, ...(byMate ? [mate] : [])];
      const manifest = committed.get(MANIFEST_FILE);
      const called = manifest === undefined ? null : readManifest(yield* textOf(manifest)).name;
      // The save says its screens as every surface calls them (`screenNames`): each by what tells
      // it from the design's others, which takes every screen's title, not only the touched ones'.
      const screensTouched = touched.filter((file) => designFileKind(file) === "screen");
      const listed: DesignFiles =
        screensTouched.length === 0
          ? NO_FILES
          : new Map([
              ...[...theirs].filter(([file]) => screensTouched.includes(file)),
              ...committed,
            ]);
      yield* learnTitles(screensOf(listed));
      const names = namedThen(listed);
      const screens = screensTouched.map((file) => names.get(file) ?? file);
      const back = broughtBack.get(name);
      // By seat and file, the latest of the steps the save holds: the others know them in it by that.
      const holds = bookOf(ready, put.mine);
      // It carries every step it holds, whole.
      const record: DesignSaveRecord = {
        by,
        files: touched,
        mate: mate.id,
        steps: packSteps(ready),
        ...(Object.keys(holds).length === 0 ? {} : { holds }),
        ...(Object.keys(ids).length === 0 ? {} : { ids }),
        ...(back === undefined ? {} : { back }),
      };
      // Named for the last person whose step it holds; Design-By names every one.
      const last =
        ready.toSorted((a, b) => a.step.clock - b.step.clock).findLast(({ by }) => by !== undefined)
          ?.by ?? mate;
      // HQ keeps one history: a branch that shares no commit with main is refused. A design's starts
      // from main, and one begun before the project had a main takes main in with its next save.
      const alone = tip !== null && main !== null && (yield* git.mergeBase(tip, main)) === null;
      const sha = yield* git.commit({
        name,
        files: committed,
        parents: [...(tip === null ? [] : [tip]), ...(tip === null || alone ? [main] : [])].filter(
          (one) => one !== null,
        ),
        ...(alone ? { over: main } : {}),
        message: saveMessage({ design: called ?? name, name, screens, record }),
        author: yield* authorFor(last),
      });
      const branch = designBranch(name);
      pushing.set(branch, sha);
      const pushed = yield* git
        .push(remote.remote, sha, branch)
        .pipe(Effect.ensuring(Effect.sync(() => pushing.delete(branch))));
      // Somebody saved first: that branch alone is taken in at once, and the save made again on it.
      if (pushed._tag === "behind") {
        yield* git.fetch(remote.remote, [branch]);
        return { _tag: "again", look: false } as const;
      }
      // The project's main came to be since it was last read: the save starts from it.
      if (pushed._tag === "refused" && main === null && pushed.reason === "unrelated_history")
        return { _tag: "again", look: true } as const;
      if (pushed._tag === "refused") {
        yield* Effect.logWarning("HQ refused a design's save", {
          design: name,
          reason: pushed.reason,
        });
        return {
          _tag: "settled",
          saved: { _tag: "waiting", why: "refused", answer: pushed.reason },
        } as const;
      }
      besides.delete(name);
      broughtBack.delete(name);
      yield* done(sha);
      yield* Effect.logInfo("design saved", {
        design: name,
        files: touched,
        steps: ready.length,
        by: by.map(({ id }) => id),
        onto: source,
        asDrawn: sameFiles(committed, ours),
      });
      // Edits made while it was sent belong to the next save.
      leaveHands(drawnHere);
      // Steps of this Mate's own that wait (behind another's unsaved step) are in no save yet.
      if (put.mine.length > ready.length)
        return { _tag: "settled", saved: { _tag: "saving" } } as const;
      return {
        _tag: "settled",
        saved: lastDrawn(yield* savesOf(sha, name, 20)),
      } as const;
    });

  /**
   * Whether this Mate holds nothing of a design: no record, no folder. A record that is not there
   * is not taken as read (`recordOf`): what that means (new here, or lost) is decided when the
   * design is taken.
   */
  const newHere = (name: string) =>
    Effect.gen(function* () {
      const held = recorded.get(name);
      const read = held === undefined ? yield* records.read(name) : null;
      if (read?._tag === "record") {
        fromDisk.add(name);
        recorded.set(name, read.record);
        return false;
      }
      const record = held ?? EMPTY_RECORD;
      return (
        record.brought === null &&
        Object.keys(record.folder).length === 0 &&
        record.mine.length === 0 &&
        record.theirs.length === 0 &&
        record.log.length === 0 &&
        (yield* readFolder(folderOf(name))) === null &&
        ((read?._tag !== "unknown" && !unknown.has(name)) || (yield* oldShared(name)) === null)
      );
    });

  /**
   * A design new here brought in straight: with no folder and no record nothing of this Mate's can
   * be in it, so nothing is taken or kept aside. Its record is begun from its saves as at any first
   * sight (`bringUp`) and put down as the project holds it; whose its files are and its standing
   * come from its branch's tip as its group read it (`tip`) where that says it all (it changed the
   * design, has one parent at most, names who drew), else from its last saves, as `settle` reads
   * them. Null: not new here by the time its folder is held (a shell made it meanwhile), its
   * branch not its own, or its tip holding none of it: `settle` takes it.
   */
  const bringNew = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    tip: DesignTip | undefined,
  ): Effect.Effect<Outcome | null, DesignGitError | DesignError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const source = tracked.get(designBranch(name));
      if (source === undefined) return null;
      const said = tip === undefined || tip.parents > 1 ? undefined : readSave(tip.message);
      if (said !== undefined)
        for (const by of said.by) if (by.kind === "mate") matesCalled.set(by.id, by.name);
      /** Its last saves, read once where the tip does not say it all. */
      let last: ReadonlyArray<DesignCommit & DesignSaveRecord> | undefined;
      const lastSaves = Effect.suspend(() =>
        last === undefined
          ? Effect.map(savesOf(source, name, 20), (saves) => (last = saves))
          : Effect.succeed(last),
      );
      const settled = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          if (!(yield* newHere(name))) return null;
          const record = firstSight(
            yield* bringUp(name, yield* recordOf(name), source),
            () => false,
          );
          const theirs = filesOf(record.project);
          if (theirs.size === 0) return null;
          unknown.delete(name);
          lookedAtWrites.set(name, writeActs);
          const down = yield* putDown(
            name,
            NO_FILES,
            record,
            { unread: NO_NAMES },
            (edits, see, moved) =>
              Effect.gen(function* () {
                yield* fs.makeDirectory(folder, { recursive: true });
                const fromTip =
                  said !== undefined &&
                  said.by.length > 0 &&
                  edits.every(
                    ({ file }) => said.files.includes(file) || see.get(file) !== theirs.get(file),
                  );
                const told = toldOf(fromTip ? [said] : yield* lastSaves, edits, see, theirs, moved);
                return (yield* disk.write(folder, edits, "project", told))._tag !== "conflict";
              }),
          );
          return down === null ? ("again" as const) : { down, theirs };
        }),
      );
      if (settled === null) return null;
      if (settled === "again") return { _tag: "again", look: false } as const;
      const { put, record } = settled.down;
      if (put.save.size > 0) deletions.delete(name);
      yield* disk.lockOf(folder).withPermits(1)(tellLost(name, record, put));
      const committed = new Map<string, string>();
      for (const [file, it] of put.save) committed.set(file, (yield* idOf(file, it.text))!);
      if (committed.size === 0 && settled.theirs.size === 0)
        return { _tag: "settled", saved: null } as const;
      const { ready } = put;
      readyThen.set(name, new Set(ready.map(({ step }) => stepFileKey(step))));
      // Its own steps to save are `settle`'s to save.
      if (ready.length > 0) return null;
      drawn.delete(name);
      yield* tellAgain(name, ready, put.see);
      if (put.mine.length > 0) return { _tag: "settled", saved: { _tag: "saving" } } as const;
      if (committed.size === 0) return { _tag: "settled", saved: null } as const;
      return {
        _tag: "settled",
        saved:
          said !== undefined && drawersOf(said).length > 0
            ? { _tag: "saved", at: tip?.at ?? null, by: drawersOf(said) }
            : lastDrawn(yield* lastSaves),
      } as const;
    });

  /** A design whose last file went: its folders go too, while they hold nothing else. */
  const removeEmpty = (folders: ReadonlyArray<string>) =>
    Effect.forEach(
      folders.toReversed(),
      (folder) =>
        fs.readDirectory(folder).pipe(
          Effect.flatMap((left) =>
            left.length === 0 ? fs.remove(folder, { recursive: true }) : Effect.void,
          ),
          Effect.ignore,
        ),
      { discard: true },
    );

  /** Marks the designs whose saves moved: of `moved`, brought in, from `before` to `now`. */
  const marked = (
    before: ReadonlyMap<string, string>,
    moved: ReadonlyArray<string>,
    now: ReadonlyMap<string, string>,
  ) =>
    Effect.gen(function* () {
      for (const branch of moved)
        if (branch !== "main") touchedNames.add(branch.slice(DESIGN_BRANCHES.length));
      if (!moved.includes("main")) return;
      // Main moved: the designs it changed are due; every one where main came or first holds files.
      const was = before.get("main");
      const head = now.get("main");
      if (was === undefined || head === undefined || !(yield* git.holdsFiles(was)))
        touchedAll = true;
      else for (const name of yield* git.namesChanged(was, head)) touchedNames.add(name);
    });
  /**
   * Brings in what HQ's branches hold now, and marks the designs whose saves moved. `first`: only
   * the branches it names now; the rest is answered, with what brings some of it in.
   */
  const look = (remote: DesignRemote, first?: (branch: string) => boolean) =>
    Effect.gen(function* () {
      const heads = yield* git.heads(remote);
      const before = yield* git.tracked;
      const moved = [...heads].flatMap(([branch, sha]) =>
        before.get(branch) === sha ? [] : [branch],
      );
      const now = first === undefined ? moved : moved.filter(first);
      yield* git.fetch(remote, now);
      yield* marked(before, now, heads);
      return {
        rest: moved.filter((branch) => !now.includes(branch)),
        bring: (some: ReadonlyArray<string>) =>
          git.fetch(remote, some).pipe(Effect.andThen(marked(before, some, heads))),
      };
    });
  /**
   * Brings in the branches HQ said moved, and to which commit, without asking it for every
   * branch first; a fetch that fails or does not bring one in is the whole look.
   */
  const lookMoved = (remote: DesignRemote, moves: ReadonlyMap<string, string>) =>
    Effect.gen(function* () {
      const before = yield* git.tracked;
      const moved = [...moves].flatMap(([branch, head]) =>
        before.get(branch) === head ? [] : [branch],
      );
      const fetched = yield* git.fetch(remote, moved).pipe(
        Effect.as(true),
        Effect.catchTags({
          DesignGitError: (error) =>
            error.kind === "broken" ? Effect.fail(error) : Effect.succeed(false),
        }),
      );
      const after = yield* git.tracked;
      if (!fetched || moved.some((branch) => !after.has(branch))) return yield* look(remote);
      yield* marked(before, moved, after);
    });

  /**
   * The files of a design a Draft carries, where it carries it: they differ from what it began on.
   * `mainMoved`: main took another state of the design since, which the Draft would clash with.
   */
  /** By a Draft's head and main: the designs it holds, what it changed since main (`heldBy`). */
  const holdsByHead = new Map<string, ReadonlySet<string>>();
  const draftHolds = (draft: DesignDraft, main: string | null) =>
    Effect.gen(function* () {
      if (draft.head === null) return NO_NAMES;
      const key = `${draft.head} ${main ?? ""}`;
      const known = holdsByHead.get(key);
      if (known !== undefined) return known;
      const from = main === null ? null : yield* git.mergeBase(draft.head, main);
      const names =
        from === null
          ? new Set(yield* git.namesAt(draft.head))
          : yield* git.namesChanged(from, draft.head);
      holdsByHead.set(key, names);
      return names;
    });
  const heldBy = (draft: DesignDraft, name: string, main: string | null) =>
    Effect.gen(function* () {
      if (draft.head === null) return null;
      const files = yield* git.filesAt(draft.head, name);
      const from = main === null ? null : yield* git.mergeBase(draft.head, main);
      const before = from === null ? NO_FILES : yield* git.filesAt(from, name);
      if (sameFiles(files, before)) return null;
      const onMain = main === null ? NO_FILES : yield* git.filesAt(main, name);
      return { files, mainMoved: !sameFiles(before, onMain) };
    });

  /**
   * The Draft a design goes in with: the one that holds it, whoever draws now; else the one of the
   * conversation that last drew it.
   */
  const draftOf = (name: string, drafts: ReadonlyArray<DesignDraft>, main: string | null) =>
    Effect.gen(function* () {
      for (const draft of drafts) {
        const held = yield* heldBy(draft, name, main);
        if (held !== null) return { draft, held };
      }
      const conversation = drawnIn.get(name);
      const branch = conversation === undefined ? null : yield* options.branchOf(conversation);
      const draft = drafts.find((one) => one.branch === branch);
      return draft === undefined ? null : { draft, held: null };
    });

  /** A commit's words for a design carried whole: whose its last save was, never what changed. */
  const carried = (name: string, tip: string) =>
    Effect.gen(function* () {
      const [last] = yield* savesOf(tip, name, 1);
      const by = last?.by ?? [];
      const mate = yield* options.mate;
      const files = yield* git.filesAt(tip, name);
      const manifest = files.get(MANIFEST_FILE);
      const called =
        (manifest === undefined ? null : readManifest(yield* textOf(manifest)).name) ?? name;
      return {
        called,
        files,
        message: saveMessage({ design: called, name, screens: "all", record: { by, files: [] } }),
        author: yield* authorFor(by.at(-1) ?? mate),
      };
    });

  /**
   * Puts a design's save in a Draft: joined to its change first, so nothing is pushed for none.
   * Answers why it is not in, in words for a press; null once it is.
   */
  const putInDraft = (
    name: string,
    tip: string,
    main: string,
    draft: DesignDraft,
    remote: DesignRemote,
  ) =>
    Effect.gen(function* () {
      if (draft.head === null) {
        const joined = yield* options.hq.open({ branch: draft.branch, title: draft.title });
        if (joined._tag === "refused") return refusedWords(joined.reason);
        if (joined._tag === "silent") return NO_ANSWER;
        if (!joined.joined) {
          // The Draft closed meanwhile and HQ made a change of its own: nothing is put in it.
          yield* options.hq.close(joined.number);
          return `Draft #${String(draft.number)} is no longer open`;
        }
      }
      const { files, message, author } = yield* carried(name, tip);
      const sha = yield* git.commit({
        name,
        files,
        parents: [draft.head ?? main],
        taking: draft.head === null ? null : main,
        message,
        author,
      });
      const pushed = yield* git.push(remote, sha, draft.branch);
      if (pushed._tag === "refused")
        yield* Effect.logWarning("HQ refused a design in a Draft", {
          design: name,
          draft: draft.number,
          reason: pushed.reason,
        });
      return pushed._tag === "pushed"
        ? null
        : pushed._tag === "refused"
          ? refusedWords(pushed.reason)
          : `Draft #${String(draft.number)} moved on meanwhile: add it again`;
    });

  /**
   * Where one saved design stands to main and to its Draft. A Draft still being worked on takes the
   * newest save here; one handed over or being checked is never touched.
   */
  const place = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    remote: DesignRemote,
    now: DesignChanges,
  ): Effect.Effect<DesignPlace | null, DesignGitError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const tip = tracked.get(designBranch(name)) ?? null;
      const main = tracked.get("main") ?? null;
      if (tip === null) return main === null ? null : ({ main: "same" } as const);
      if (main === null || !(yield* git.holdsFiles(main))) return { main: "none" } as const;
      const saved = yield* git.filesAt(tip, name);
      const onMain = yield* git.filesAt(main, name);
      const against = againstMain({
        saved,
        main: onMain,
        everSaved: yield* git.everHeld(tip, name),
        everOnMain: onMain.size === 0 ? NO_CONTENTS : yield* git.everHeld(main, name),
      });
      const landing = now.landings.find(({ branch }) =>
        branch.startsWith(`${LANDING_BRANCHES}${name}-`),
      );
      const found = against === "same" ? null : yield* draftOf(name, now.drafts, main);
      const at = { main: against, ...(landing === undefined ? {} : { landing: landing.number }) };
      if (found === null) return at;
      const { draft, held } = found;
      const told = (holds: boolean, newer: boolean): DesignPlace => ({
        ...at,
        draft: { number: draft.number, title: draft.title, holds, newer },
      });
      if (held !== null && !held.mainMoved && sameFiles(held.files, saved))
        return told(true, false);
      const standing = yield* options.hq.standing(draft);
      if (standing === "working" && (yield* putInDraft(name, tip, main, draft, remote)) === null)
        return told(true, false);
      return told(held !== null, true);
    });

  /** Reads the Mate's changes at HQ and brings in the branches of Drafts that hold setup files. */
  const readChanges = (remote: DesignRemote) =>
    Effect.gen(function* () {
      const now = yield* options.hq.changes;
      if (now === null) return null;
      const known = yield* git.tracked;
      const moved = now.drafts.filter(
        ({ branch, head }) => head !== null && known.get(branch) !== head,
      );
      yield* git.fetch(
        remote,
        moved.map(({ branch }) => branch),
      );
      // A push HQ heard after it answered is taken as it stands here.
      const heads = yield* git.tracked;
      return {
        ...now,
        drafts: now.drafts.map((draft) =>
          draft.head === null ? draft : { ...draft, head: heads.get(draft.branch) ?? draft.head },
        ),
      };
    });

  /** Whether the repository has been opened since this server started. */
  let opened = false;

  /** Places the designs a pass touched, and all of them where main or the Mate's changes moved. */
  const placeAll = (remote: DesignRemote, due: ReadonlyArray<string>, looking: boolean) => {
    const before = changes;
    return Effect.gen(function* () {
      if (looking || due.length > 0) {
        const read = yield* readChanges(remote);
        if (looking && read === null) unanswered = true;
        changes = read ?? changes;
      }
      if (changes === null) return;
      const moved = sameChanges(before, changes) ? due : [...standings.keys()];
      const tracked = yield* git.tracked;
      const main = tracked.get("main") ?? null;
      // What each Draft holds, read once a head: a Draft moving places only the designs it holds.
      const held = new Map<number, ReadonlySet<string>>();
      for (const draft of changes.drafts) held.set(draft.number, yield* draftHolds(draft, main));
      for (const name of new Set(moved)) {
        const saved = standings.get(name);
        if (saved?._tag !== "saved") continue;
        // Placed again only where what places it moved: its branch, main, its landing, the Drafts,
        // or the conversation that draws it. A Draft moving elsewhere leaves the others as they are.
        const key = [
          tracked.get(designBranch(name)) ?? "",
          main ?? "",
          changes.landings.find(({ branch }) => branch.startsWith(`${LANDING_BRANCHES}${name}-`))
            ?.number ?? "",
          changes.drafts
            .flatMap(({ number, head, updatedAt, branch }) =>
              held.get(number)?.has(name) === true
                ? [`${number} ${head ?? ""} ${updatedAt ?? ""} ${branch}`]
                : [],
            )
            .join(","),
          drawnIn.get(name) ?? "",
          drawnIn.has(name) ? changes.drafts.map(({ branch }) => branch).join(",") : "",
        ].join("\n");
        if (placedBy.get(name) === key && places.has(name)) continue;
        placedBy.set(name, key);
        const now = yield* place(name, tracked, remote, changes);
        if (now === null) places.delete(name);
        else places.set(name, now);
        const { place: _before, ...plain } = saved;
        yield* setStanding(name, plain);
      }
    }).pipe(
      Effect.catchTags({
        // Where it stands is asked again soon; the save itself is done.
        DesignGitError: (error) => {
          if (error.kind === "broken") return Effect.fail(error);
          if (looking) unanswered = true;
          // Taken as not read, so every design is placed once it can be.
          changes = before;
          return Effect.logWarning("Where the project's designs stand could not be read", {
            cause: error,
          });
        },
      }),
    );
  };

  /**
   * `midway`: a look while somebody draws, which brings in and saves nothing of theirs yet.
   * `asked`: a press waits on this pass, which takes what it waits for and gives way.
   */
  const pass = (looking: boolean, midway = false, asked = false) =>
    Effect.gen(function* () {
      if (!opened) {
        yield* git.open;
        opened = true;
      }
      yield* fs.makeDirectory(designs, { recursive: true });
      let remote = yield* options.remote(false);
      // Only what HQ said moved, by branch and commit, asked for this look: those branches alone.
      const named = looking && !lookAll && movesHeard.size > 0 ? new Map(movesHeard) : null;
      if (looking) {
        movesHeard.clear();
        lookAll = false;
      }
      // A design somebody waits for (its page open, a press) is not kept waiting for every other
      // branch that moved: a whole look brings its branch in first, the rest a group at a time
      // before the first design nobody waits for is settled; one waited for meanwhile goes before
      // the next group.
      type Bring = (some: ReadonlyArray<string>) => Effect.Effect<void, DesignGitError>;
      /** The branches that moved, still to be brought in, and what brings some of them in. */
      const fetching: { rest: { rest: ReadonlyArray<string>; bring: Bring } | null } = {
        rest: null,
      };
      /** Somebody acted on these since the last pass: a step to save, another's save come in. */
      let acted: ReadonlySet<string> = NO_NAMES;
      /** Whoever waits for a design: its first read, a press, its page open, an act on it. */
      const waiters: Waiting = {
        firstRead: firstSettles,
        pressed: hurried,
        open: inView,
        heard: early,
        acted: { has: (name) => acted.has(name) || touchedNames.has(name) },
      };
      const waitedFirst = (branch: string) =>
        branch.startsWith(DESIGN_BRANCHES) &&
        waitedFor(waiters, branch.slice(DESIGN_BRANCHES.length));
      const looked = (at: DesignRemoteRead) =>
        at._tag === "none"
          ? Effect.succeed(at)
          : (named === null
              ? Effect.map(look(at.remote, waitedFirst), (later) => {
                  fetching.rest = later.rest.length === 0 ? null : later;
                })
              : lookMoved(at.remote, named)
            ).pipe(
              Effect.as(at),
              Effect.catchTags({
                DesignGitError: (error) =>
                  error.kind === "broken"
                    ? Effect.fail(error)
                    : error.kind === "denied"
                      ? Effect.succeed("denied" as const)
                      : Effect.succeed({ _tag: "none", why: "no-answer" } as const),
              }),
            );
      if (looking) {
        let answer = yield* looked(remote);
        // The key or the project may have changed: read again, once.
        if (answer === "denied") answer = yield* looked(yield* options.remote(true));
        remote = answer === "denied" ? { _tag: "none", why: "no-answer" } : answer;
        unanswered = remote._tag === "none" && remote.why === "no-answer";
        lookedOnce ||= !unanswered;
      }

      const names = Effect.gen(function* () {
        const tracked = yield* git.tracked;
        const main = tracked.get("main");
        return {
          tracked,
          names: new Set(
            [
              ...[...tracked.keys()].flatMap((branch) =>
                branch.startsWith(DESIGN_BRANCHES) ? [branch.slice(DESIGN_BRANCHES.length)] : [],
              ),
              ...(main === undefined ? [] : yield* git.namesAt(main)),
              ...(yield* fs.readDirectory(designs)),
            ].filter(isDesignName),
          ),
        };
      });
      let found = yield* names;
      if (
        looking &&
        (remote._tag === "none"
          ? remote.why === "no-project"
          : fetching.rest === null && found.names.size === 0)
      )
        yield* Deferred.succeed(firstKnown, undefined);
      // A read waiting for a design the project, as HQ just told it (or a Mate of no project),
      // holds nowhere: it is not there.
      if (looking && (remote._tag === "remote" || remote.why === "no-project"))
        for (const [name, first] of firstSettles)
          if (!found.names.has(name)) {
            firstSettles.delete(name);
            yield* Deferred.succeed(first, undefined);
          }
      if (touchedRoot) {
        touchedRoot = false;
        const here = new Set((yield* fs.readDirectory(designs)).filter(isDesignName));
        for (const name of new Set([...here, ...recorded.keys()]))
          if (here.has(name) !== recorded.has(name)) touchedNames.add(name);
      }
      acted = new Set(touchedNames);
      const due = [...found.names].filter(
        (name) =>
          touchedAll ||
          acted.has(name) ||
          left.has(name) ||
          (recorded.get(name)?.theirs.length ?? 0) > 0 ||
          standings.get(name)?._tag === "waiting",
      );
      touchedAll = false;
      touchedNames.clear();
      theirsDue = null;
      left.clear();
      for (const name of due) left.add(name);
      // A design whose branch is still to be brought in waits for it: never settled on what HQ held
      // before.
      const unbrought = (branches: ReadonlyArray<string>) =>
        branches.flatMap((branch) =>
          branch.startsWith(DESIGN_BRANCHES) ? [branch.slice(DESIGN_BRANCHES.length)] : [],
        );
      heldBack.clear();
      for (const name of unbrought(fetching.rest?.rest ?? [])) {
        heldBack.add(name);
        left.delete(name);
      }
      /** Whether something else is owed now: a press, a look, a save whose pause is over. */
      const owedElsewhere = (now: number) =>
        asked ||
        pressing > 0 ||
        (nextPass(
          { writing, lookWanted, watched: false, hears: true, lookedAt: now, againAt: null },
          now,
        )?.at ?? Infinity) <= now;
      const settledNow: Array<string> = [];
      let restTaken = false;
      let waiting = false;
      /** Whether a design's settle came to its end here: told, or due again once its drawing pauses. */
      const ended = (name: string, outcome: Outcome) =>
        Effect.gen(function* () {
          // A settle that read the design before a step drawn since this pass was decided says
          // nothing of that step: never "saved" over the saving its drawing said (a waiting step
          // is not saved). Like a drawing, it is settled again once the drawing pauses.
          const unseen =
            outcome._tag === "settled" &&
            outcome.saved?._tag === "saved" &&
            (drawnAt.get(name) ?? -Infinity) >= passDecided;
          if (outcome._tag === "drawing" || unseen) {
            touchedNames.add(name);
            // Drawn in the very moment this pass was decided: saved once they pause all the same.
            if (writing === null) owe({ wrote: drawnAt.get(name) ?? passDecided });
            return true;
          }
          if (outcome._tag === "settled") {
            yield* setStanding(name, outcome.saved);
            yield* Deferred.succeed(firstKnown, undefined);
            waiting ||= outcome.saved?._tag === "waiting";
            return true;
          }
          return false;
        });
      /** Designs this pass tried to bring in straight: what that left goes by `settle`. */
      const tried = new Set<string>();
      // A pass gives way to whoever waits; what it leaves is due for the next, which comes at once.
      for (;;) {
        const now = yield* Clock.currentTimeMillis;
        const next = nextInPass(
          left,
          (name) => waitedFor(waiters, name),
          restTaken,
          () => owedElsewhere(now),
        );
        const toBring: ReadonlyArray<string> = fetching.rest?.rest ?? [];
        const waitedNow = toBring.filter(waitedFirst);
        // The next group once the designs brought in are settled, or at once for one waited for.
        if (
          fetching.rest !== null &&
          (waitedNow.length > 0 || (next === null && left.size === 0))
        ) {
          const group = waitedNow.length > 0 ? waitedNow : toBring.slice(0, REST_GROUP);
          const bring: Bring = fetching.rest.bring;
          const after = toBring.filter((branch) => !group.includes(branch));
          fetching.rest = after.length === 0 ? null : { rest: after, bring };
          const answered = yield* bring(group).pipe(
            Effect.as(true),
            Effect.catchTags({
              DesignGitError: (error) =>
                error.kind === "broken" ? Effect.fail(error) : Effect.succeed(false),
            }),
          );
          if (!answered) {
            remote = { _tag: "none", why: "no-answer" };
            unanswered = true;
            fetching.rest = null;
            // HQ did not answer: each stands as it is known here, waiting for HQ.
            for (const name of heldBack) left.add(name);
            heldBack.clear();
          }
          for (const name of unbrought(group)) heldBack.delete(name);
          // What it marked is due in this pass, with the designs HQ holds now.
          found = yield* names;
          for (const name of touchedNames)
            if (found.names.has(name)) {
              left.add(name);
              touchedNames.delete(name);
            }
          continue;
        }
        if (next === null) break;
        // A design new here goes straight, and while nobody else waits, with it the next ones new
        // here, their tips read at once.
        if (!tried.has(next.name) && (yield* newHere(next.name))) {
          const group = [next.name];
          if (next.rest)
            for (const name of left) {
              if (group.length === REST_GROUP) break;
              if (
                name !== next.name &&
                !waitedFor(waiters, name) &&
                !tried.has(name) &&
                (yield* newHere(name))
              )
                group.push(name);
            }
          restTaken ||= next.rest;
          for (const name of group) {
            left.delete(name);
            // Settled while HQ is silent, an open design still waits for what HQ holds.
            if (remote._tag === "remote") inView.delete(name);
            tried.add(name);
          }
          const tips = new Map(
            group.flatMap((name) => {
              const tip = found.tracked.get(designBranch(name));
              return tip === undefined ? [] : [[name, tip] as const];
            }),
          );
          const read = yield* git.tipsOf(tips).pipe(
            Effect.catchTags({
              DesignGitError: (error) =>
                error.kind === "broken"
                  ? Effect.fail(error)
                  : Effect.succeed<ReadonlyMap<string, DesignTip>>(new Map()),
            }),
          );
          yield* pastContents(
            [...read.values()].flatMap(({ changes }) =>
              changes.flatMap(({ after }) => (after === null ? [] : [after])),
            ),
          );
          for (let at = 0; at < group.length; at += SIDE_BY_SIDE) {
            // Whoever comes to wait meanwhile goes before the rest of the group.
            if (
              at > 0 &&
              ([...left].some((name) => waitedFor(waiters, name)) ||
                owedElsewhere(yield* Clock.currentTimeMillis))
            ) {
              const after = [...group.slice(at), ...left];
              left.clear();
              for (const name of after) left.add(name);
              for (const name of group.slice(at)) tried.delete(name);
              break;
            }
            const some = group.slice(at, at + SIDE_BY_SIDE);
            const outcomes = yield* Effect.forEach(
              some,
              (name) =>
                bringNew(name, found.tracked, read.get(name)).pipe(
                  Effect.catchTags({
                    DesignGitError: (error) =>
                      error.kind === "broken"
                        ? Effect.fail(error)
                        : Effect.succeed<Outcome>({
                            _tag: "settled",
                            saved: { _tag: "waiting", why: "no-answer" },
                          }),
                  }),
                ),
              { concurrency: "unbounded" },
            );
            for (const [place, name] of some.entries()) {
              const outcome = outcomes[place]!;
              if (outcome === null || !(yield* ended(name, outcome))) {
                left.add(name);
                continue;
              }
              settledNow.push(name);
              yield* takeEarly(name);
            }
          }
          continue;
        }
        const { name } = next;
        restTaken ||= next.rest;
        left.delete(name);
        // Settled while HQ is silent, an open design still waits for what HQ holds.
        if (remote._tag === "remote") inView.delete(name);
        settledNow.push(name);
        let { tracked } = found;
        for (let tries = 0; ; tries++) {
          const outcome: Outcome = yield* settle(name, tracked, remote, midway).pipe(
            Effect.catchTags({
              DesignGitError: (error) =>
                error.kind === "broken"
                  ? Effect.fail(error)
                  : Effect.succeed<Outcome>({
                      _tag: "settled",
                      saved: { _tag: "waiting", why: "no-answer" },
                    }),
            }),
          );
          if (yield* ended(name, outcome)) break;
          if (tries === MERGE_TRIES) {
            // Drawn on without a pause, here or elsewhere: the next look takes it up.
            touchedNames.add(name);
            waiting = true;
            break;
          }
          if (outcome._tag === "again" && outcome.look && remote._tag === "remote")
            yield* look(remote.remote).pipe(
              Effect.catchTags({
                DesignGitError: (error) =>
                  error.kind === "broken" ? Effect.fail(error) : Effect.void,
              }),
            );
          tracked = yield* git.tracked;
        }
        // What others drew before its first settle here, now that it settled.
        yield* takeEarly(name);
      }
      for (const name of early.keys()) yield* takeEarly(name);
      // Given way with branches still to bring in: the look that brings them comes at once.
      if (fetching.rest !== null) owe({ look: true });
      const passed = yield* Clock.currentTimeMillis;
      // Another Mate's live steps in a file go back together, past the last of them.
      for (const { theirs } of recorded.values()) {
        const last = new Map<string, number>();
        for (const { step, at } of theirs)
          last.set(
            `${step.seat}\n${step.file}`,
            Math.max(last.get(`${step.seat}\n${step.file}`) ?? 0, at),
          );
        for (const at of last.values())
          if (at + OTHERS_SAVE_WITHIN_MS > passed) owe({ theirsBy: at + OTHERS_SAVE_WITHIN_MS });
      }
      if (remote._tag === "remote") yield* placeAll(remote.remote, settledNow, looking);
      for (const name of standings.keys())
        if (!found.names.has(name)) yield* setStanding(name, null);
      // Every folder is watched once the pass that gave way is done: at the start every one, then
      // a design no watch stands for yet, and each folder no watch tells of.
      if (left.size === 0) yield* watchedOnce ? watchNew : watchAll;
      if (!whole && lookedOnce && left.size === 0 && fetching.rest === null && !unanswered) {
        whole = true;
        yield* PubSub.publish(told, undefined);
      }
      unsaved = waiting;
      retryMs = waiting ? Math.min(retryMs * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS;
      // Given way: the loop takes up the rest once whoever waited had their turn.
      if (left.size > 0) owe({});
    });

  /**
   * Watches the designs' folder and every folder in it: an agent writes while nobody looks. What
   * was written before a watch stood fires none, so each folder is then compared with what it was
   * settled as, and one that moved on is settled again.
   */
  const watchAll = Effect.gen(function* () {
    const folders: Array<string> = [designs];
    const names = (yield* fs.readDirectory(designs)).filter(isDesignName);
    for (const name of names) {
      const held = yield* readFolder(folderOf(name));
      if (held !== null) folders.push(...held.folders);
    }
    watches.set(folders);
    for (const code of watches.refusals()) {
      if (watchRefused.has(code)) continue;
      watchRefused.add(code);
      yield* Effect.logWarning(
        "A design's folder could not be watched: what an agent writes there waits for the next pass",
        { code },
      );
    }
    watchedOnce = true;
    for (const name of new Set([...names, ...recorded.keys()])) {
      if (!(yield* movedOn(name))) continue;
      touchedNames.add(name);
      owe(writing === null ? { wrote: yield* Clock.currentTimeMillis } : {});
    }
  });
  /**
   * After the start, only what no watch tells of is looked at: a design whose folder has no watch
   * yet (new, or its watch closed), and every design with a folder whose watch closed by its own
   * error or could not be armed, at each pass, said once in the log. What it holds that the
   * record does not is a write, settled as `watchAll` settles it.
   */
  const watchNew = Effect.gen(function* () {
    const blind = watches.blind();
    for (const folder of blind)
      if (!saidBlind.has(folder)) {
        saidBlind.add(folder);
        yield* Effect.logWarning("A design's folder is not watched: it is looked at each pass", {
          folder,
        });
      }
    const names = (yield* fs.readDirectory(designs)).filter(isDesignName);
    for (const name of new Set([...names, ...recorded.keys()])) {
      const folder = folderOf(name);
      if (
        watches.watching(folder) &&
        ![...blind].some((one) => one === folder || one.startsWith(`${folder}${path.sep}`))
      )
        continue;
      const held = yield* readFolder(folder);
      if (held !== null) watches.add(held.folders);
      if (!(yield* movedOn(name))) continue;
      touchedNames.add(name);
      owe(writing === null ? { wrote: yield* Clock.currentTimeMillis } : {});
    }
  });
  /**
   * Whether a design's folder holds other than what its record says it holds: a write somebody
   * made. The Mate's own put-down (another's save or live step brought in) is in the record before
   * it is on disk, so its watch event is no write and holds back no save.
   */
  const movedOn = (name: string) =>
    Effect.gen(function* () {
      const held = yield* readFolder(folderOf(name));
      const record = recorded.get(name);
      // A file that does not read is no change of the folder's: settle waits for it, or leaves it.
      const files = record === undefined ? (held?.files ?? NO_FILES) : heldIn(held, record);
      return !sameFiles(files, recordedFiles(name));
    });

  const one = yield* Semaphore.make(1);
  /** A press's turn after the pass now running, which knows it waits and gives way. */
  const inLine = <A, E, R>(press: Effect.Effect<A, E, R>) =>
    Effect.suspend(() => {
      let waits = true;
      pressing++;
      const turn = Effect.sync(() => {
        if (waits) pressing--;
        waits = false;
      });
      return one.withPermits(1)(Effect.andThen(turn, press)).pipe(Effect.ensuring(turn));
    });
  /**
   * One pass at a time. A repository git no longer reads is made again, and the pass with it.
   * `asked`: a press waits on it.
   */
  const run = (looking: boolean, midway = false, asked = false) =>
    (asked ? inLine : one.withPermits(1))(
      pass(looking, midway, asked).pipe(
        Effect.catchTags({
          DesignGitError: (error) =>
            Effect.logWarning("The project's designs are read from HQ again", {
              cause: error,
            }).pipe(
              Effect.andThen(git.remake),
              // What the repository held alone went with it: the folder has what stands.
              Effect.andThen(Effect.sync(() => besides.clear())),
              Effect.andThen(pass(true, false, asked)),
            ),
        }),
      ),
    );
  const guarded = (looking: boolean, midway = false, asked = false) =>
    Effect.sync(() => {
      passing++;
    }).pipe(
      Effect.andThen(run(looking, midway, asked)),
      Effect.ensuring(
        Effect.suspend(() => (unanswered ? Effect.void : Deferred.succeed(firstKnown, undefined))),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          passing--;
          PubSub.publishUnsafe(savingChanged, undefined);
        }),
      ),
      Effect.catchCause((cause) =>
        Effect.logWarning("The project's designs could not be kept in step", { cause }).pipe(
          Effect.andThen(
            Effect.sync(() => {
              touchedAll = true;
              // Every design is due again: none is left behind to be taken at once.
              left.clear();
              unsaved = true;
              retryMs = Math.min(retryMs * 2, RETRY_LONGEST_MS);
            }),
          ),
        ),
      ),
    );

  const notNow = (message: string) => new DesignError({ failure: "not_now", message });
  /** A press needs HQ now: its repository, its branches and the Mate's changes read afresh. */
  const ready = (name: string) =>
    Effect.gen(function* () {
      touchedNames.add(name);
      hurried.add(name);
      yield* pass(true, false, true);
      const read = yield* options.remote(false);
      const saved = standings.get(name);
      const now = changes;
      const tracked = yield* git.tracked;
      const tip = tracked.get(designBranch(name));
      const main = tracked.get("main");
      if (saved?._tag === "waiting" && saved.answer !== undefined)
        return yield* notNow(refusedWords(saved.answer));
      if (read._tag === "none" || saved?._tag !== "saved" || tip === undefined || now === null)
        return yield* notNow(NO_ANSWER);
      // What the canvas shows of another's that the project does not hold yet is not taken along
      // unsaid: it reaches the project with that Mate's save, or goes back within a minute.
      const waiting = recorded.get(name)?.theirs ?? [];
      if (waiting.length > 0) {
        const who = [...new Set(waiting.map(({ by }) => by.name))];
        return yield* notNow(
          `${who.length === 0 ? "Another Mate" : listed.format(who)}'s newest change has not reached the project yet: try again in a moment`,
        );
      }
      if (main === undefined || !(yield* git.holdsFiles(main)))
        return yield* notNow("The project is not set up yet: the design merges once it is");
      return { remote: read.remote, tip, main, now, place: saved.place };
    });
  const pressed = <A>(
    press: Effect.Effect<A, DesignError | DesignGitError | PlatformError.PlatformError>,
  ) =>
    press.pipe(
      Effect.catchTags({
        DesignGitError: (cause) =>
          Effect.logWarning("A design could not be taken further", { cause }).pipe(
            Effect.andThen(Effect.fail(notNow(NO_ANSWER))),
          ),
        PlatformError: (cause) =>
          Effect.logWarning("A design could not be taken further", { cause }).pipe(
            Effect.andThen(Effect.fail(notNow("The design could not be read"))),
          ),
      }),
    );

  /** A design's change opened at HQ: where it went, or what main will hold once HQ merged it. */
  type Opened =
    | DesignCarried
    | {
        readonly _tag: "opened";
        readonly number: number;
        readonly files: DesignFiles;
        readonly remote: DesignRemote;
      };
  const openLanding = (name: string): Effect.Effect<Opened, DesignError> =>
    pressed(
      Effect.gen(function* (): Effect.fn.Return<
        Opened,
        DesignError | DesignGitError | PlatformError.PlatformError
      > {
        const { remote, tip, main, now, place: at } = yield* ready(name);
        if (at?.draft?.holds === true)
          return yield* notNow(`It merges with Draft #${String(at.draft.number)}`);
        if (at?.main === "same") return { _tag: "in-main" };
        if (at?.main === "behind" || at?.main === "apart")
          return yield* notNow("The merged one is newer: bring it in first");
        const { called, files, message, author } = yield* carried(name, tip);
        const branch = `${LANDING_BRANCHES}${name}-${tip.slice(0, 10)}`;
        // Pressed again for the same save: its branch stands, and HQ answers its open change.
        if (!now.landings.some((landing) => landing.branch === branch)) {
          const sha = yield* git.commit({ name, files, parents: [main], message, author });
          const pushed = yield* git.push(remote, sha, branch);
          if (pushed._tag === "refused") return yield* notNow(refusedWords(pushed.reason));
        }
        const opened = yield* options.hq.open({ branch, title: `${DESIGN_CHANGE_TITLE}${called}` });
        if (opened._tag !== "opened") {
          yield* Effect.logWarning("HQ opened no change for a design", { design: name, opened });
          return yield* notNow(opened._tag === "refused" ? refusedWords(opened.reason) : NO_ANSWER);
        }
        if (opened.joined) {
          // On a task HQ keeps every opening on the task's Draft: the design goes in with it.
          const draft = (yield* readChanges(remote))?.drafts.find(
            ({ number }) => number === opened.number,
          );
          if (draft === undefined) return yield* notNow(NO_ANSWER);
          const why = yield* putInDraft(name, tip, main, draft, remote);
          if (why !== null) return yield* notNow(why);
          touchedNames.add(name);
          yield* pass(true, false, true);
          return { _tag: "in-draft", number: opened.number };
        }
        return { _tag: "opened", number: opened.number, files, remote };
      }),
    );

  /** HQ merges such a change within seconds: a press waits for it, holding up no other save. */
  const merge = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    Effect.gen(function* () {
      const opened = yield* inLine(openLanding(name));
      if (opened._tag !== "opened") return opened;
      const { number, files, remote } = opened;
      const until = (yield* Clock.currentTimeMillis) + LANDS_WITHIN_MS;
      const lands = pressed(
        Effect.gen(function* () {
          yield* look(remote);
          const head = (yield* git.tracked).get("main");
          const landed = head !== undefined && sameFiles(yield* git.filesAt(head, name), files);
          if (landed) yield* pass(true, false, true);
          return landed;
        }),
      );
      while ((yield* Clock.currentTimeMillis) < until) {
        yield* Effect.sleep(LANDING_LOOK);
        if (yield* inLine(lands)) return { _tag: "in-main" } as const;
      }
      touchedNames.add(name);
      yield* guarded(true, false, true);
      return { _tag: "landing", number } as const;
    });

  /** A state of the design its history holds, by file; a name it does not hold is no state of it. */
  const stateAt = (name: string, id: string) =>
    pressed(
      Effect.gen(function* () {
        const files =
          stateOf(name, id) ?? ((yield* git.holds(id)) ? yield* git.filesAt(id, name) : NO_FILES);
        if (files.size === 0)
          return yield* new DesignError({
            failure: "not_found",
            message: "The design's history does not hold that",
          });
        return files;
      }),
    );

  /** An earlier state with the notes the design has now. */
  const withNotes = (then: DesignFiles, now: DesignFiles) =>
    Effect.gen(function* () {
      const [past, present] = yield* Effect.all(
        [then, now].map((files) => {
          const id = files.get(MANIFEST_FILE);
          return id === undefined ? Effect.succeed(null) : textOf(id);
        }),
      );
      const manifest = withNotesOf(past ?? null, present ?? null);
      const next = new Map(then);
      if (manifest !== null) next.set(MANIFEST_FILE, yield* git.keepText(manifest));
      for (const { picture } of readManifest(manifest).notes) {
        const content = picture === null || next.has(picture) ? undefined : now.get(picture);
        if (picture !== null && content !== undefined) next.set(picture, content);
      }
      return next as DesignFiles;
    });

  /**
   * Makes a design again what it was, saved first as it stands: nothing is lost to it. Its notes
   * stay today's, with the pictures in them. `landed` is told under the folder's lock.
   */
  const bringBack = (
    name: string,
    id: string,
    by: DesignBy | null,
    landed: Landed,
  ): Effect.Effect<void, DesignError> =>
    pressed(
      Effect.gen(function* () {
        const then = yield* stateAt(name, id);
        const at = yield* git.madeAt(id);
        touchedNames.add(name);
        hurried.add(name);
        yield* pass(true, false, true);
        const saved = standings.get(name);
        const tip = (yield* git.tracked).get(designBranch(name));
        const deleted =
          saved === undefined && tip !== undefined && (yield* git.filesAt(tip, name)).size === 0;
        if (saved?._tag !== "saved" && !deleted)
          return yield* notNow(
            saved?._tag === "waiting" && saved.answer !== undefined
              ? refusedWords(saved.answer)
              : NO_ANSWER,
          );
        const folder = folderOf(name);
        const wrote = yield* disk.lockOf(folder).withPermits(1)(
          Effect.gen(function* () {
            const ours = (yield* readFolder(folder))?.files ?? NO_FILES;
            // Drawn on in this very moment: what was drawn is not saved yet.
            if (!sameFiles(ours, recordedFiles(name))) return false;
            const next = yield* withNotes(then, ours);
            const edits = yield* editsTo(folder, ours, next);
            if (edits === null) return false;
            if (edits.length === 0) return true;
            yield* fs.makeDirectory(folder, { recursive: true });
            if ((yield* disk.write(folder, edits, "person"))._tag === "conflict") return false;
            broughtBack.set(name, at);
            deletions.delete(name);
            if (by !== null)
              drew(
                name,
                by,
                new Map(edits.map(({ file }) => [file, next.get(file) ?? null] as const)),
              );
            yield* landed(name, edits);
            return true;
          }),
        );
        if (!wrote) return yield* notNow("It is being drawn on: bring it back once it rests");
        // What stands again is saved like any change.
        hurried.add(name);
        touchedNames.add(name);
        yield* pass(true, false, true);
      }),
    );

  /** What each side of a design last had in common with the other, where main took it without its saves. */
  const commonWithMain = (tip: string, main: string, name: string) =>
    Effect.gen(function* () {
      const [ours, theirs] = [yield* git.filesAt(tip, name), yield* git.filesAt(main, name)];
      const [everSaved, everOnMain] = [
        yield* git.everHeld(tip, name),
        yield* git.everHeld(main, name),
      ];
      const common = new Map<string, string>();
      for (const file of new Set([...ours.keys(), ...theirs.keys()])) {
        const [mine, saved] = [ours.get(file), theirs.get(file)];
        // One side is an older state of the other, or was removed there: that is where they parted.
        const shared =
          saved !== undefined && everSaved.has(saved)
            ? saved
            : mine !== undefined && everOnMain.has(mine)
              ? mine
              : (yield* git.contentsOf(tip, name, file)).find((id) => everOnMain.has(id));
        if (shared !== undefined) common.set(file, shared);
      }
      return { common, theirs };
    });

  /** Brings what main holds newer into the design, with what was drawn here since, and saves that. */
  const bringIn = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    pressed(
      Effect.gen(function* () {
        const { remote, tip, main, place: at } = yield* ready(name);
        if (at?.main !== "behind" && at?.main !== "apart") return { _tag: "brought-in" } as const;
        const { common, theirs } = yield* commonWithMain(tip, main, name);
        // The saved design and main's, put together; what is drawn here and not saved yet stays
        // this Mate's steps, which go on top of it with the next save.
        const ours = yield* git.filesAt(tip, name);
        const folded = yield* fold({ name, ours, base: common, theirs, older: NO_CONTENTS });
        yield* keepBeside({ name, ...folded, ours, from: tip, stands: main });
        const mate = yield* options.mate;
        const kept = besides.get(name) ?? [];
        // Main is in this design's history from here on, so what it holds now is no news again.
        const sha = yield* git.commit({
          name,
          files: folded.files,
          parents: [tip, main, ...kept],
          over: main,
          message: saveMessage({
            design: name,
            name,
            screens: "all",
            record: { by: [], files: [] },
          }),
          author: yield* authorFor(mate),
        });
        const pushed = yield* git.push(remote, sha, designBranch(name));
        if (pushed._tag === "refused") return yield* notNow(refusedWords(pushed.reason));
        if (pushed._tag === "pushed") besides.delete(name);
        // Another Mate saved in the same moment: what came in stands in the folder and is saved on top.
        touchedNames.add(name);
        hurried.add(name);
        yield* pass(true, false, true);
        return { _tag: "brought-in" } as const;
      }),
    );

  const addToDraft = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    pressed(
      Effect.gen(function* (): Effect.fn.Return<
        DesignCarried,
        DesignError | DesignGitError | PlatformError.PlatformError
      > {
        const { remote, tip, main, now } = yield* ready(name);
        const found = yield* draftOf(name, now.drafts, main);
        if (found === null) return yield* notNow("Its Draft is no longer open");
        const { draft } = found;
        const standing = yield* options.hq.standing(draft);
        if (standing === null) return yield* notNow(NO_ANSWER);
        if (standing === "checking")
          return yield* notNow(`Draft #${String(draft.number)} is being checked: add it after`);
        const why = yield* putInDraft(name, tip, main, draft, remote);
        if (why !== null) return yield* notNow(why);
        // A Draft handed over stays the person's to review; one still worked on is its Mate's.
        if (standing === "handed" && !(yield* options.hq.handOverAgain(draft)))
          yield* Effect.logWarning("A Draft that took a design was not handed over again", {
            draft: draft.number,
          });
        touchedNames.add(name);
        yield* pass(true, false, true);
        return { _tag: "in-draft", number: draft.number };
      }),
    );

  /** Asks HQ for a design's branches now, and saves what stands without waiting for it to settle. */
  const lookNow = (name: string | null) => {
    if (name !== null) {
      touchedNames.add(name);
      hurried.add(name);
    }
    owe({ look: true });
  };

  /** One design's unsaved steps of this Mate's own, told once more; its record read from disk where this start has not yet. */
  const tellUnsavedOf = (name: string) =>
    Effect.gen(function* () {
      const record = yield* disk.lockOf(folderOf(name)).withPermits(1)(recordOf(name));
      if (record.mine.length === 0) return;
      const see = new Map<string, IdText>();
      for (const file of new Set(record.mine.map(({ step }) => step.file))) {
        const it = yield* idTextOf(file, record.folder[file]);
        if (it !== null) see.set(file, it);
      }
      yield* tellSteps(name, record.mine, see);
    });
  /**
   * Every design's unsaved steps of this Mate's own, told once more as a link relays again: what
   * was told while no link did, or into one that closed before it delivered, or before a stop,
   * the others otherwise learn only at the save. Right after a start no design has settled yet:
   * each one in the folder is read. A Mate that heard one knows it by its stamp.
   */
  const tellUnsaved = Effect.gen(function* () {
    const here = (yield* fs.exists(designs)) ? yield* fs.readDirectory(designs) : [];
    for (const name of new Set([...here.filter(isDesignName), ...recorded.keys()]))
      yield* tellUnsavedOf(name);
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("Unsaved steps were not told again over a new link", { cause }),
    ),
  );
  /** By another Mate and design, the run its last frame came from. */
  const runsOf = new Map<string, string>();
  /** By design, this Mate's own steps already told once more by `tellAgain`. */
  const toldAgain = new Map<string, ReadonlySet<string>>();
  /**
   * This Mate's own ready steps that no save carries (together they change nothing of the
   * project), told live once more: the others know them only by their frames, and a lost one
   * (an undo) would show there until its time runs out. Each is told again once; a Mate that heard
   * it knows it by its stamp.
   */
  const tellAgain = (name: string, ready: ReadonlyArray<Mine>, see: ReadonlyMap<string, IdText>) =>
    Effect.gen(function* () {
      const said = toldAgain.get(name);
      const again = ready.filter(({ step }) => said?.has(stepFileKey(step)) !== true);
      toldAgain.set(name, new Set(ready.map(({ step }) => stepFileKey(step))));
      yield* tellSteps(name, again, see);
    });
  /** `steps` of this Mate's own told live as one change, with the files as `see` holds them. */
  const tellSteps = (name: string, again: ReadonlyArray<Mine>, see: ReadonlyMap<string, IdText>) =>
    Effect.gen(function* () {
      if (again.length === 0 || !isLiveName(name)) return;
      const writes = yield* Effect.forEach(
        [...new Set(again.map(({ step }) => step.file))],
        (file) =>
          Effect.gen(function* () {
            const text = see.get(file)?.text ?? null;
            const blob = yield* idOf(file, text);
            const of = again.filter(({ step }) => step.file === file);
            const by = of.at(-1)?.by;
            return {
              path: file,
              before: blob,
              was: text,
              text,
              blob,
              by: by?.kind === "person" ? { userId: by.id, name: by.name } : null,
              steps: of.map(({ step }) => step),
            };
          }),
      );
      const { files } = liveFiles(writes);
      if (files.some(({ ops }) => ops !== undefined))
        yield* options.link.tell({
          type: "design-change",
          design: name,
          seq: Math.max(...again.map(({ step }) => step.clock)),
          files,
        });
    });

  /**
   * What one write left in a design taken as this Mate's own steps, where the person's hand did
   * not already, and told to the other Mates that have it open while HQ carries it (`live`): its
   * steps, with the texts where they fit. Asked under the folder's lock, by whoever wrote, before
   * any canvas is told the write: a text goes out only with the ids its steps gave it.
   */
  /** What `files` of a design hold now against its record: a write to take and tell (`tell`). */
  const writesOf = (name: string, record: DesignRecord, files: Iterable<string>) =>
    Effect.gen(function* () {
      const writes: Array<Omit<LiveWrite, "steps">> = [];
      for (const file of files) {
        const now = yield* readNow(folderOf(name), file);
        if (now === null) continue;
        const held = record.folder[file];
        const was =
          held === undefined
            ? null
            : (Option.getOrNull(yield* Effect.option(idTextOf(file, held)))?.text ?? null);
        writes.push({
          path: file,
          before: held?.id ?? null,
          was,
          text: now.text,
          blob: now.id,
          by: null,
        });
      }
      return writes;
    });
  /**
   * What the watch saw written in a design, taken now under its lock, as the canvas's own watch
   * takes it (`tell`): its step says whose call wrote it, as it lands, and the save keeps its own
   * rest (`drawnNow`). A design not settled here, or whose folder went, a picture, and what does
   * not read as the record holds it are the pass's, as before.
   */
  const takeWatched = (name: string) =>
    disk
      .lockOf(folderOf(name))
      .withPermits(1)(
        Effect.gen(function* () {
          const record = settledHere(name);
          const held = yield* readFolder(folderOf(name));
          if (held !== null) watches.add(held.folders);
          if (record === undefined || held === null) {
            if (yield* movedOn(name)) owe({ wrote: yield* Clock.currentTimeMillis });
            return;
          }
          const files = heldIn(held, record);
          const was = recordedFiles(name);
          const changed = [...new Set([...files.keys(), ...was.keys()])].filter(
            (file) => files.get(file) !== was.get(file),
          );
          if (changed.length === 0) return;
          const texts = changed.filter(isDesignTextFile);
          if (texts.length < changed.length) owe({ wrote: yield* Clock.currentTimeMillis });
          if (texts.length === 0) return;
          yield* tell(name, yield* writesOf(name, record, texts), false, yield* options.link.live);
          // What the take left as it was (being written, or waiting for its call to be heard) is
          // taken at the next call's start or end, else by the save.
          const after = settledHere(name);
          if (
            after !== undefined &&
            texts.some((file) => (files.get(file) ?? null) !== (after.folder[file]?.id ?? null))
          ) {
            leftUntaken.add(name);
            touchedNames.add(name);
          }
        }),
      )
      .pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A design's write was not taken as the watch saw it", {
            design: name,
            cause,
          }).pipe(
            Effect.andThen(Effect.sync(() => owe({ wrote: clock.currentTimeMillisUnsafe() }))),
          ),
        ),
      );

  const tell = (
    name: string,
    writes: ReadonlyArray<Omit<LiveWrite, "steps">>,
    pictures: boolean,
    live: boolean,
  ) =>
    Effect.gen(function* () {
      for (const { was, text } of writes)
        for (const one of [was, text]) if (one !== null) remember(one);
      // The design's list goes with the design alone: a deletion is saved at once for the others.
      if (writes.some(({ path: file, text }) => file === MANIFEST_FILE && text === null))
        lookNow(name);
      const record =
        settledHere(name) ??
        (yield* begunHere(
          name,
          writes.map(({ path: file }) => file),
        ));
      // Not settled here yet: what it wrote goes to the others with the first save.
      if (record === undefined) return lookNow(name);
      const taken = yield* takeOwn(
        name,
        record,
        writes.map(({ path: file }) => file),
      );
      if (taken !== record) yield* keepRecord(name, taken);
      // Only a step made here is an act: a canvas's write its steps already took is none again.
      const took = taken.clock !== record.clock;
      if (took) yield* drawnNow(name, yield* Clock.currentTimeMillis);
      // A page this write left empty that the take settled as unfinished (no step) is put down too.
      const unfinished = writes.some(
        ({ path: file, text }) =>
          text !== null &&
          unfinishedWrite(file, text, record.folder[file]) &&
          taken.folder[file]?.id !== record.folder[file]?.id,
      );
      // What the law put aside of an agent's write, in part or whole.
      const putAside = writes.filter(({ path: file }) => refused.delete(`${name}\n${file}`));
      // What a canvas is told is the fold of the steps, never the bytes as written: where they
      // leave out what the steps keep (a box drawn since the agent's read, her thing the law keeps
      // against a named writer's write, a page an unfinished write left empty), the folder is put
      // right now, under the lock the caller holds, before anybody reads it. Its agent, reading the
      // page again while its command runs, finds the page as the steps leave it. Nothing else is
      // put right: a write no step was made of for any other reason stands as written.
      if (took || unfinished || putAside.length > 0) {
        const folder = folderOf(name);
        const held = yield* readFolder(folder);
        const ours = held?.files ?? NO_FILES;
        const put = yield* putDown(
          name,
          ours,
          taken,
          { unread: held?.unread ?? NO_NAMES },
          (edits, _, moved) =>
            Effect.map(
              disk.write(folder, edits, "project", moved),
              (wrote) => wrote._tag === "written",
            ),
        );
        if (put !== null) yield* tellLost(name, put.record, put.put);
      }
      // Taken as this Mate's own either way; told live only where HQ carries it.
      if (!live || !isLiveName(name)) return;
      // The steps of the files this write left; those of a file it did not change (a put not
      // written, a step that waits on another's) go with the write that changes it.
      const paths = new Set(writes.map(({ path: file }) => file));
      const steps = (untold.get(name) ?? []).filter(({ file }) => paths.has(file));
      const rest = (untold.get(name) ?? []).filter(({ file }) => !paths.has(file));
      if (rest.length === 0) untold.delete(name);
      else untold.set(name, rest);
      if (steps.length === 0) return;
      const seq = Math.max(...steps.map(({ clock }) => clock));
      const { files, whole } = liveFiles(
        writes.map((write) => ({
          ...write,
          steps: steps.filter((step) => step.file === write.path),
        })),
      );
      if (files.length > 0)
        yield* options.link.tell({ type: "design-change", design: name, seq, files });
      // What a change does not carry, a picture or a large screen, the others read from git.
      if (!whole || pictures) lookNow(name);
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("A write was not told to the other Mates", {
          design: name,
          files: writes.map(({ path: file }) => file),
          cause,
        }).pipe(Effect.andThen(Effect.sync(() => lookNow(name)))),
      ),
    );

  /**
   * Another Mate's frames heard before a design's first settle here (just started, or just
   * opened): kept, at most the last `EARLY_KEPT` and none past the time their steps would go back
   * anyway, and taken in the order they came right after that settle, then whatever came during
   * it. Dropped, its steps would show here only at their maker's save.
   */
  const early = new Map<
    string,
    ReadonlyArray<{
      readonly change: DesignChangeDown;
      readonly landed: Landed;
      readonly at: number;
    }>
  >();
  const take = (change: DesignChangeDown, landed: Landed) =>
    Effect.gen(function* () {
      const { design: name } = change;
      if (!isDesignName(name)) return;
      if (!opened || settledHere(name) === undefined || early.has(name)) {
        const at = yield* Clock.currentTimeMillis;
        const kept = (early.get(name) ?? []).filter((one) => one.at + OTHERS_SAVE_WITHIN_MS > at);
        early.set(name, [...kept, { change, landed, at }].slice(-EARLY_KEPT));
        // The first settle comes at once; what HQ holds comes with it.
        return lookNow(name);
      }
      yield* takeNow(change, landed);
    });
  /** What came before a design's first settle, taken once it settled, in the order it came. */
  const takeEarly = (name: string) =>
    Effect.gen(function* () {
      if (!opened || settledHere(name) === undefined) return;
      for (;;) {
        const [first, ...rest] = early.get(name) ?? [];
        if (first === undefined) return early.delete(name);
        early.set(name, rest);
        if (first.at + OTHERS_SAVE_WITHIN_MS > (yield* Clock.currentTimeMillis))
          yield* takeNow(first.change, first.landed).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("Another Mate's change of a design was not taken live", { cause }),
            ),
          );
      }
    });
  /**
   * Another Mate's write, into this folder at once: its steps; a file it sent without them waits
   * for the next save. `landed` is told what stands then, before anybody else writes or reads the
   * folder.
   */
  const takeNow = (change: DesignChangeDown, landed: Landed) =>
    Effect.gen(function* () {
      const { design: name } = change;
      const sender = [change.mate, change.run, name].join("\n");
      // Another Mate started again: what it was told of this design before may be gone with its
      // run, so this Mate's own unsaved steps of it are told once more (one of them may need what
      // that Mate holds unsaved, and only hearing it makes that Mate save it).
      const peer = `${change.mate}\n${name}`;
      const run = runsOf.get(peer);
      runsOf.set(peer, change.run);
      if (run !== undefined && run !== change.run)
        yield* tellUnsavedOf(name).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Unsaved steps were not told again to a Mate started again", {
              design: name,
              cause,
            }),
          ),
        );
      // A frame with steps is known by their stamps whatever its seq (a step heard before is known
      // once below): told again after its first frame was lost, it is taken.
      if (
        change.seq <= (heardFrom.get(sender) ?? 0) &&
        change.files.every(({ ops }) => ops === undefined)
      )
        return;
      // Deleted whole: its save says so, and by whom, and the folder goes by it. Its steps are
      // heard as any other's: every canvas is told of each, held or let go.
      const whole = change.files.some(
        ({ path: file, content }) => file === MANIFEST_FILE && content === null,
      );
      const folder = folderOf(name);
      const hand = (by: DesignChangeDown["files"][number]["by"]): DesignBy =>
        by === undefined
          ? { kind: "mate", id: change.mate, name: matesCalled.get(change.mate) ?? "Another Mate" }
          : { kind: "person", id: by.userId, name: by.name, mate: change.mate };
      const now = yield* Clock.currentTimeMillis;
      let behind = false;
      const written = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          const read = yield* readFolder(folder);
          let record = yield* recordOf(name);
          const ours = heldIn(read, record);
          record = yield* takeOwn(name, record, namedIn(record, ours));
          const whose = new Map<string, ReadonlyArray<DesignBy>>();
          const steps: Array<Theirs> = [];
          for (const { path: file, content, by, ops } of change.files) {
            if (!isDesignFileName(file) || !isDesignTextFile(file)) continue;
            if (content !== undefined && content !== null) remember(content);
            // Without its steps (too large for a frame, or no step of the sender's): its text is no
            // step, the next save brings it.
            if (ops === undefined) {
              behind = true;
              continue;
            }
            const made = heardSteps(change, file, ops);
            if (made.length === 0) continue;
            whose.set(file, [hand(by)]);
            for (const step of made) steps.push({ step, at: now, from: sender, by: hand(by) });
          }
          // A step heard before (a frame doubled, or told again) is known once.
          const known = new Set(
            [...record.theirs, ...record.log].map(({ step }) => stepFileKey(step)),
          );
          const fresh = steps.filter(({ step }) => !known.has(stepFileKey(step)));
          if (fresh.length === 0) return true;
          record = {
            ...record,
            theirs: [...record.theirs, ...fresh],
            clock: Math.max(record.clock, change.seq),
          };
          if (whole) {
            yield* keepRecord(name, record);
            return true;
          }
          const put = yield* putDown(
            name,
            ours,
            record,
            { unread: read?.unread ?? NO_NAMES },
            (edits, _, moved) =>
              Effect.gen(function* () {
                yield* fs.makeDirectory(folder, { recursive: true });
                if ((yield* disk.write(folder, edits, "project", moved))._tag !== "written")
                  return false;
                yield* landed(name, edits, whose);
                return true;
              }),
          );
          if (put !== null) yield* tellLost(name, put.record, put.put);
          // Gone back unless their save comes: a pass is due by then, whether one runs or not.
          if (put !== null) owe({ theirsBy: now + OTHERS_SAVE_WITHIN_MS });
          // A page of this Mate's gave way to another's earlier make heard now: saved soon.
          if (put !== null && put.moved.size > 0) lookNow(name);
          return put !== null;
        }),
      );
      // Written over meanwhile: the next save brings it.
      if (!written) return;
      heardFrom.set(sender, Math.max(change.seq, heardFrom.get(sender) ?? 0));
      if (behind || whole) lookNow(name);
    });

  const relook = Effect.sync(() => {
    if (lookers > 0) lookNow(null);
  });

  /** Whether HQ says by itself what moved. */
  let hears = false;
  const started = yield* Deferred.make<void>();
  const loop = Effect.gen(function* () {
    yield* Deferred.await(started);
    lookWanted = true;
    let lookedAt = 0;
    let passedAt = 0;
    while (true) {
      const now = yield* Clock.currentTimeMillis;
      const again = [
        ...(unsaved ? [passedAt + retryMs] : []),
        ...(theirsDue === null ? [] : [theirsDue]),
      ];
      const next = nextPass(
        {
          writing,
          lookWanted,
          watched: lookers > 0,
          hears: hears && !unanswered,
          lookedAt,
          againAt: again.length === 0 ? null : Math.min(...again),
        },
        now,
      );
      // What a pass that gave way left goes on at once, asking HQ nothing; what is drawn here
      // meanwhile still waits for its pause.
      if (left.size > 0 && (next === null || next.at > now)) {
        passDecided = now;
        yield* guarded(false, writing !== null);
        passedAt = yield* Clock.currentTimeMillis;
        continue;
      }
      // Written in, asked to look or watched meanwhile: what is due is told anew.
      if (next === null || next.at > now) {
        yield* Queue.take(woken).pipe(
          Effect.timeoutOption(next === null ? Duration.infinity : Duration.millis(next.at - now)),
        );
        continue;
      }
      lookWanted = false;
      theirsDue = null;
      if (!next.midway) writing = null;
      passDecided = now;
      yield* guarded(next.looking, next.midway);
      passedAt = yield* Clock.currentTimeMillis;
      if (next.looking) lookedAt = passedAt;
    }
  });
  yield* Effect.forkScoped(loop);
  yield* options.link.hearing.pipe(
    Stream.runForEach((says) =>
      Effect.sync(() => {
        hears = says;
        // Heard again (a start, a link back): what moved while nobody heard is asked for once,
        // and what waited for HQ is saved now that it answers.
        owe(says ? { look: true } : {});
      }).pipe(Effect.andThen(says ? tellUnsaved : Effect.void)),
    ),
    Effect.forkScoped,
  );
  // Work a restart left unsaved is saved without waiting for somebody to open the designs.
  if (yield* fs.exists(designs)) yield* Deferred.succeed(started, undefined);

  /** The design and its page or part a path in the designs' folder names; undefined for any other. */
  const pageAt = (at: string) => {
    const [name, ...rest] = path.relative(designs, at).split(path.sep);
    const file = rest.join("/");
    if (name === undefined || !isDesignName(name) || file === "") return undefined;
    return ["screen", "part"].includes(designFileKind(file)) ? { name, file } : undefined;
  };
  // Each design the watch saw change is taken in turn; one seen again during its take, once more.
  yield* Queue.take(watched).pipe(
    Effect.flatMap((name) =>
      Effect.suspend(() => {
        owedTakes.delete(name);
        return takeWatched(name);
      }),
    ),
    Effect.forever,
    Effect.forkScoped,
  );

  return {
    /**
     * Whether what was drawn here is not saved yet: written since the last pass looked at it, or a
     * pass saving it now; bounded by the pace (`nextPass`). A save that failed and waits to be tried
     * again is not counted: it may wait as long as HQ does, and the folder holds it meanwhile.
     */
    saving: {
      unsaved: Effect.sync(() => writing !== null || passing > 0),
      changes: Stream.fromPubSub(savingChanged),
    },
    /** The designs' folder made and kept in step from now on. */
    ready: Effect.gen(function* () {
      yield* fs.makeDirectory(designs, { recursive: true });
      yield* Deferred.succeed(started, undefined);
    }),
    /**
     * Done once what the designs' folder holds is the project's designs as known here: at once
     * where it holds a design, else once a look at HQ said so (`firstKnown`), however long HQ is
     * silent.
     */
    known: Effect.gen(function* () {
      const here = (yield* fs.readDirectory(designs)).filter(isDesignName);
      if (here.length === 0) yield* Deferred.await(firstKnown);
    }),
    /** HQ is asked again, where somebody looks: the Mate's Drafts may have moved. */
    relook,
    /** While held, what other Mates save comes in by itself. */
    looking: Effect.acquireRelease(
      Effect.sync(() => {
        lookers++;
        owe({ look: true });
      }),
      () =>
        Effect.sync(() => {
          lookers--;
        }),
    ),
    /** Takes a design into main: a change of its own, which HQ merges by itself. */
    merge,
    /** Puts the newest save in the Draft the design goes with, and hands that over again. */
    addToDraft: (name: string) => inLine(addToDraft(name)),
    /** Brings main's newer state of a design into it. */
    bringIn: (name: string) => inLine(bringIn(name)),
    /** A design's history in sittings, newest first; as this Mate last read it from HQ. */
    history: (name: string): Effect.Effect<DesignHistory, DesignError> => pressed(historyOf(name)),
    /** What a design was, its texts whole and its pictures by name. */
    stateAt: (name: string, id: string) =>
      Effect.gen(function* () {
        const files = [...(yield* stateAt(name, id)).entries()];
        const written = files.filter(([file]) => isDesignTextFile(file));
        const contents = yield* pressed(pastContents(written.map(([, content]) => content)));
        return {
          texts: written.flatMap(([file, content]) => {
            const bytes = contents.get(content);
            return bytes === undefined ? [] : [{ file, bytes }];
          }),
          assets: files.flatMap(([file, content]) =>
            isDesignAssetFile(file) ? [{ file, content }] : [],
          ),
        };
      }),
    /** Who deleted a design and what brings it back whole; null where it was never saved. */
    deletionOf: (name: string) =>
      Effect.gen(function* () {
        const known = deletions.get(name);
        if (known !== undefined) return known;
        const last = opened ? (yield* recordOf(name)).brought : null;
        if (last === null || !(yield* git.holds(last))) return null;
        if ((yield* git.filesAt(last, name)).size === 0) return null;
        const found = { by: handsOn(name, [...(drawn.get(name)?.keys() ?? [])]), back: last };
        deletions.set(name, found);
        return found;
      }).pipe(Effect.catchTags({ DesignGitError: () => Effect.succeed(null) })),
    bringBack: (name: string, id: string, by: DesignBy | null, landed: Landed) =>
      inLine(bringBack(name, id, by, landed)),
    /**
     * A conversation draws this design now, on its canvas or by a tool call. `wrote` false: the call
     * named it and may only have read it, so it counts where the folder moved since the last pass.
     */
    /**
     * Before words reach the agent of `conversation`: its own copy of each design they name, made
     * where it has none. A copy not made is said; the words go all the same.
     */
    copyFor: (conversation: string, names: ReadonlyArray<string>) =>
      Effect.forEach(
        names.filter(
          (name) => isDesignName(name) && recorded.get(name)?.copies?.[conversation] === undefined,
        ),
        (name) =>
          disk
            .lockOf(folderOf(name))
            .withPermits(1)(putIn(name, conversation))
            .pipe(
              Effect.flatMap((made) =>
                made
                  ? Effect.void
                  : Effect.logWarning("A conversation's copy of a design was not made", {
                      design: name,
                      conversation,
                    }),
              ),
              Effect.catchCause((cause) =>
                Effect.logWarning("A conversation's copy of a design was not made", {
                  design: name,
                  conversation,
                  cause,
                }),
              ),
            ),
        { discard: true },
      ),
    drawingIn: (name: string, conversation: string, wrote: boolean) =>
      Effect.sync(() => {
        if (wrote || touchedNames.has(name)) drawnIn.set(name, conversation);
      }),
    /**
     * An agent's tool call began: what the folders hold from now on is what it may read. `write`: it
     * can write (a command, a file change), in any design, named or not.
     */
    /** Whether `at` is a design's page or part here. */
    holds: (at: string) => pageAt(at) !== undefined,
    /**
     * What an agent's write of `after` to a design's page or part at `path` would put away of a
     * person's change since that agent last read or wrote it as `seen` (`staleWrite`); undefined
     * where the file, or the version it saw, is not known here: let through, never refused on a
     * guess.
     */
    staleWrite: (
      at: string,
      seen: string,
      after: string,
    ): Effect.Effect<
      { readonly file: string; readonly changes: ReadonlyArray<StaleChange> } | undefined
    > =>
      Effect.gen(function* () {
        const found = pageAt(at);
        if (found === undefined) return undefined;
        const { name, file } = found;
        const record = settledHere(name);
        if (record === undefined) return undefined;
        // The version it saw, by its bytes: as the folder, the project or a reading kept it.
        const id = contentId(encoder.encode(seen));
        const held = [
          record.folder[file],
          record.project[file],
          ...(readsOf(record).files[file] ?? []),
        ].find((one) => one?.id === id);
        if (held === undefined) return undefined;
        const page = yield* idTextOf(file, record.folder[file]);
        if (page === null) return undefined;
        const changes = staleWrite({
          file,
          seen: { text: seen, ids: idMapOf(held.ids) },
          page,
          steps: [...record.log, ...record.theirs, ...record.mine],
          after,
        });
        return { file, changes };
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.as(
            Effect.logWarning("A write's check against a person's change failed", { cause }),
            undefined,
          ),
        ),
      ),
    callStarted: (
      conversation: string,
      call: string,
      write: boolean,
      works: ReadonlyMap<string, CallBegun>,
      /** When it began, as its driver stamped it. */
      startedAt: number,
      /** Which of the conversation's agents made it (`AgentCall.agent`); none: not told. */
      agent?: string,
    ) =>
      !Number.isFinite(startedAt)
        ? untimed
        : Effect.sync(() => {
            takeLeft();
            calling.add(conversation);
            if (write) {
              opening.add(conversation);
              writeActs++;
            }
            noteNamed(
              [conversation],
              [...works].flatMap(([name, { written, inPlace }]) => [
                name,
                ...[...written, ...inPlace].map((file) => pageKey(name, file)),
              ]),
              startedAt,
            );
            calls.set(call, {
              conversation,
              startedAt,
              asked: asks.get(conversation) ?? { at: -Infinity, turn: undefined },
              works,
              wrote: new Set(),
              write,
              agent,
            });
          }),
    /**
     * An agent's tool call ended, naming `names` in what it was given or answered, each with the
     * paths of it named. Where it did not write a design it named, it read it between its start and
     * now: a reading of each file named, or of any where it named no file, beside the conversation's
     * other readings of the turn.
     */
    callEnded: (
      conversation: string,
      call: string,
      names: ReadonlyArray<{ readonly name: string } & NamedFiles>,
      wrote: boolean,
      looks: ReadonlyMap<string, DesignLooks>,
      /** When it ended, as its driver stamped it: what it read stood until then, never later. */
      endedAt: number,
    ) => {
      if (!Number.isFinite(endedAt)) return untimed;
      const shownOrNamed = new Set([...names.map((one) => one.name), ...looks.keys()]);
      /** By design, the files it wrote: named other than to show them, or edited. */
      const ends = new Map(
        [...looks].map(
          ([name, one]) => [name, new Set([...writtenOf(one), ...one.inPlace])] as const,
        ),
      );
      /** Designs whose folder holds a write nobody took yet as this call ends: it may be its. */
      const untakenIn = new Set<string>();
      return Effect.gen(function* () {
        const ended = calls.get(call);
        if (ended === undefined) return;
        for (const name of shownOrNamed) {
          if (!isDesignName(name)) continue;
          const given = names.find((one) => one.name === name);
          const shown = looks.get(name);
          yield* disk.lockOf(folderOf(name)).withPermits(1)(
            Effect.gen(function* () {
              // Read before the design's first settle since this start (just started, HQ not
              // answering yet): its reading stands on the record as kept, which the folder holds.
              const record = settledHere(name) ?? (yield* recordOf(name));
              const before = readsOf(record);
              let reads = before;
              // What it showed its agent, at the record's counter as the call began (each page as
              // it stood then): the page it took and wrote back in one call shown in part.
              const then = stoodAt(name, ended.startedAt);
              if (shown !== undefined && then !== null) {
                const began = then?.clock ?? record.clock;
                for (const file of new Set([
                  ...shown.whole,
                  ...shown.part,
                  ...shown.inPlace,
                  ...(shown.partAny ? [""] : []),
                ]))
                  reads = withLooks(
                    reads,
                    conversation,
                    began,
                    {
                      whole:
                        shown.whole.includes(file) || (file === "" && shown.wholeAny) ? [file] : [],
                      part: [file],
                    },
                    endedAt,
                    ended.agent,
                  );
              }
              // A design it named or showed: what it left written there is its, taken below.
              const read = yield* readFolder(folderOf(name));
              if (read !== null) {
                const files = folderFiles(againstFolder(name, record), read.files);
                // Written by its end: its work is done after, and a file written since (by the next
                // command, by a hand) is no write of its.
                const written: Array<string> = [];
                for (const [file, { _tag }] of files) {
                  if (_tag !== "written") continue;
                  const changed = changedAtOf(yield* identityOf(path.join(folderOf(name), file)));
                  if (changed === null || changed <= endedAt) written.push(file);
                }
                if (written.length > 0) {
                  untakenIn.add(name);
                  untaken.set(name, new Set([...(untaken.get(name) ?? []), ...written]));
                }
              }
              if (given !== undefined && read !== null) {
                // A call that could write, and wrote here or whose write may wait untaken: it adds
                // no reading, what it wrote from is one of those before, or what it began at
                // (`endedSince`). A call that cannot write read, whoever else wrote meanwhile.
                if (!(ended.write && (wrote || ended.wrote.has(name) || untakenIn.has(name)))) {
                  // What it read stood between its own start and now: a reading beside the others
                  // of its turn, never instead of one.
                  const at = startOf(name, ended.startedAt, reads);
                  // A path names the file it is, or each file in the folder it is.
                  const named = Object.keys(record.folder).filter((file) =>
                    given.files.some((path) => file === path || file.startsWith(`${path}/`)),
                  );
                  // Read until its end, as the version then: a change heard before its end was
                  // (a busy folder) is never one it read.
                  reads = {
                    ...readFrom(
                      { ...reads, at: stoodAt(name, endedAt)?.at ?? reads.at },
                      conversation,
                      at,
                      { files: named, any: given.any },
                      openStarts(name, reads),
                    ),
                    at: reads.at,
                  };
                }
              }
              if (reads !== before) yield* keepRecord(name, record, reads);
            }),
          );
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("What an agent's call read was not kept", { call, cause }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            const ended = calls.get(call);
            calls.delete(call);
            endsNoted.delete(call);
            if (!ended?.write) return;
            writeActs++;
            // A call that ended may have written only what is still untaken there: a design it named,
            // read here; one it did not name, as its folder's watch says.
            const unnamed = [...touchedNames].filter(
              (name) => !names.some((one) => one.name === name),
            );
            const one = { ...ended, endedAt, named: shownOrNamed, ends };
            endedLately = [...endedLately.slice(1 - ENDED_KEPT), one];
            for (const name of [...untakenIn, ...unnamed])
              endedSince.set(name, [...(endedSince.get(name) ?? []), one]);
          }),
        ),
        // What the call left written and untaken is taken now, as its agent's steps, whether a
        // canvas has the design open here or not: each write a step of its own, told live, and
        // never said saved untaken. A write no call is known for stays with the watch and the save.
        Effect.andThen(
          Effect.suspend(() =>
            Effect.forEach(
              // What the call's read above found written, known only once it has run.
              [...untakenIn],
              (name) =>
                disk.lockOf(folderOf(name)).withPermits(1)(
                  Effect.gen(function* () {
                    const record = settledHere(name) ?? (yield* recordOf(name));
                    const writes = yield* writesOf(name, record, untaken.get(name) ?? []);
                    if (writes.length > 0)
                      yield* tell(name, writes, false, yield* options.link.live);
                  }),
                ),
              { discard: true },
            ),
          ).pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("An agent's write was not taken at its call's end", {
                call,
                cause,
              }),
            ),
          ),
        ),
      );
    },
    /**
     * An agent's tool call ended at `endedAt`, as its driver stamped it, naming `names` and showing
     * `looks`: noted the moment it is heard, before `callEnded` does its work, so no take meanwhile
     * counts it as running or misses what its conversation named.
     */
    callEnding: (
      conversation: string,
      call: string,
      names: ReadonlyArray<{ readonly name: string } & NamedFiles>,
      looks: ReadonlyMap<string, DesignLooks>,
      endedAt: number,
    ) =>
      !Number.isFinite(endedAt)
        ? untimed
        : Effect.sync(() => {
            noteNamed(
              [conversation],
              [
                ...names.map((one) => one.name),
                ...looks.keys(),
                ...[...looks].flatMap(([name, one]) =>
                  [...one.whole, ...one.part, ...one.inPlace, ...writtenOf(one)].map((file) =>
                    pageKey(name, file),
                  ),
                ),
              ],
              endedAt,
            );
            if (calls.has(call) && !endsNoted.has(call)) endsNoted.set(call, endedAt);
            // A write left untaken for want of a known call's business is owed again now.
            takeLeft();
          }),
    /**
     * A conversation's turn ended at `at`: noted the moment it is heard. Its ask is over and its
     * calls still open ended then; `turnEnded`, in order after their ends' work, lets them go.
     */
    turnEnding: (conversation: string, at: number) =>
      !Number.isFinite(at)
        ? untimed
        : Effect.sync(() => {
            asks.delete(conversation);
            calling.delete(conversation);
            opening.delete(conversation);
            const open = [...calls].flatMap(([call, one]) =>
              one.conversation === conversation && !endsNoted.has(call) ? [call] : [],
            );
            for (const call of open) endsNoted.set(call, at);
            turnLetsGo.set(conversation, [...(turnLetsGo.get(conversation) ?? []), open]);
          }),
    /**
     * A turn of `conversation` was asked at `at`, as its driver stamped it, with its provider turn:
     * its work began then.
     */
    turnStarted: (conversation: string, at: number, providerTurn?: string) =>
      !Number.isFinite(at)
        ? untimed
        : Effect.sync(() => {
            if (!asks.has(conversation))
              asks.set(conversation, {
                at: calling.has(conversation) ? -Infinity : at,
                turn: providerTurn,
              });
          }),
    /**
     * A conversation's turn ended (`turnEnding` noted it): its calls are over, after their ends'
     * work. What its agent read stays in the record, as the page stays in its memory: a later
     * turn's write from it is made on what it read.
     */
    turnEnded: (conversation: string) =>
      Effect.sync(() => {
        // Only those its end found open: a call of the next turn, begun since, is not this turn's.
        const ends = turnLetsGo.get(conversation) ?? [];
        for (const call of ends.shift() ?? []) {
          const one = calls.get(call);
          calls.delete(call);
          endsNoted.delete(call);
          if (one?.write === true) writeActs++;
        }
        if (ends.length === 0) turnLetsGo.delete(conversation);
      }),
    /**
     * A person wrote `files` of a design by hand, null for one removed; the rest is the Mate's.
     * Asked under the folder's lock as the write is taken: the step and its person are in the
     * record before the write answers.
     */
    drew: (name: string, by: DesignBy, files: ReadonlyMap<string, Uint8Array | null>) =>
      Effect.gen(function* () {
        drew(
          name,
          by,
          new Map(
            [...files].map(([file, bytes]) => [file, bytes === null ? null : contentId(bytes)]),
          ),
        );
        // Not settled here yet, nor begun by this write: the first settle takes it, the hand known.
        const settled = settledHere(name);
        const record = settled ?? (yield* begunHere(name, files.keys()));
        if (record === undefined) return;
        const taken = yield* takeOwn(name, record, files.keys(), by);
        if (taken === record) return;
        yield* keepRecord(name, taken);
        // Somebody draws: a look that comes before the folder's watch says so saves nothing yet.
        // A design this write begins is saved soon: the others' lists see it only by its save.
        const at = yield* Clock.currentTimeMillis;
        yield* drawnNow(name, at, settled === undefined);
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A person's write was not taken as a step yet", { cause }),
        ),
      ),
    /**
     * A person's steps on a design's files, from a canvas of this Mate's (`DesignFileEdit.steps`):
     * each taken once by its seat and counter, a seat not of this Mate's refused, then the design
     * put down, record first. Asked under the folder's lock. Answers what the steps were taken as
     * (`took`) and the files as they stand then; null where the design is not settled here yet.
     */
    takeSteps: (
      name: string,
      by: DesignBy,
      edits: ReadonlyArray<DesignFileEdit>,
      /** Pages named apart while the canvas drew, by the name they had (`drawnOn`). */
      moved: ReadonlyMap<string, ReadonlyArray<PageMoved>>,
    ) =>
      Effect.gen(function* () {
        const known = settledHere(name);
        if (known === undefined) return null;
        const folder = folderOf(name);
        const me = (yield* options.mate).id;
        const read = yield* readFolder(folder);
        const ours = heldIn(read, known);
        let record = yield* takeOwn(name, known, namedIn(known, ours));
        const has = (one: {
          readonly seat: string;
          readonly clock: number;
          readonly file: string;
        }) =>
          [...record.mine, ...record.log].some(
            ({ step }) =>
              step.seat === one.seat && step.clock === one.clock && step.file === one.file,
          );
        const took: Array<DesignStamp> = [];
        const notes: Array<{ mine: Mine; op: Op }> = [];
        const made: Array<OpStep> = [];
        const emptied: Array<OpStep> = [];
        let mineNow = record.mine;
        // Only a canvas of this Mate's draws as it. A step belongs to the page it was drawn on:
        // one whose name went to another's page after the canvas had it is that page where it
        // went (`drawnOn`); then each where it stands here (`onTheirPages`).
        const sent = edits.flatMap(({ file, steps, told }) =>
          (steps ?? []).flatMap((step) =>
            step.seat.startsWith(`${me}.`)
              ? [{ ...step, file: drawnOn(file, told, moved).at(-1)! }]
              : [],
          ),
        );
        for (const { seat: from, clock, file, ops } of yield* onPagesHere(name, record, sent)) {
          if (!took.some((one) => one.seat === from && one.clock === clock))
            took.push({ seat: from, clock });
          // Taken back by its canvas before a save held it: kept emptied (`emptiedAgain`).
          const again = emptiedAgain(mineNow, { seat: from, clock, file, ops });
          if (again !== null) {
            mineNow = again;
            emptied.push({ seat: from, clock, file, ops });
            continue;
          }
          // Taken before (sent again after a lost answer or a restart): kept as it was taken,
          // never made again on a page where it already stands, and it tells nothing.
          if (
            has({ seat: from, clock, file }) ||
            made.some((one) => one.seat === from && one.clock === clock && one.file === file) ||
            (yield* savedLongAgo(name, record, { seat: from, clock, file }))
          )
            continue;
          // An undo is made again here, on all this Mate knows of the file: only it sees that
          // somebody changed inside what the undone step added (`keep`).
          const undone = yield* undoneHere(record, { seat: from, clock, file, ops }, made);
          const step = undone.step;
          notes.push(...undone.told.map(({ op }) => ({ mine: { step, by }, op })));
          made.push(step);
        }
        const takenAt = yield* Clock.currentTimeMillis;
        record = {
          ...record,
          mine: [
            ...mineNow,
            ...made.reduce<Array<Mine>>((taken, step) => {
              const on = pageMadeBy(record, step, taken);
              return [
                ...taken,
                { step, by: { ...by, mate: me }, ...(on === undefined ? {} : { on }), at: takenAt },
              ];
            }, []),
          ],
          clock: Math.max(record.clock, ...made.map(({ clock }) => clock)),
        };
        // Taken back, they change nothing of the folder: a pass says anew what the design waits for.
        if (emptied.length > 0) {
          untold.set(name, [...(untold.get(name) ?? []), ...emptied]);
          lookNow(name);
        }
        if (made.length > 0) {
          const came = yield* Clock.currentTimeMillis;
          for (const step of made) madeAt.set(stepFileKey(step), came);
          for (const key of [...madeAt.keys()].slice(0, Math.max(0, madeAt.size - MADE_KEPT)))
            madeAt.delete(key);
        }
        if (made.length > 0) {
          untold.set(name, [...(untold.get(name) ?? []), ...made]);
          const at = yield* Clock.currentTimeMillis;
          yield* drawnNow(name, at);
        }
        const put = yield* putDown(
          name,
          ours,
          record,
          { unread: read?.unread ?? NO_NAMES },
          (edits, _, moved) =>
            Effect.map(
              disk.write(folder, edits, "person", moved),
              (wrote) => wrote._tag !== "conflict",
            ),
        );
        // Not written: they are in the record, and the next settle puts them down. What of an undo
        // was refused here is told now whatever became of the put: no later fold says it again.
        if (put === null) {
          yield* keepRecord(name, { ...(yield* recordOf(name)), mine: record.mine });
          if (notes.length > 0) yield* tellLost(name, record, { lost: [], dropped: [] }, notes);
        } else yield* tellLost(name, put.record, put.put, notes);
        const now = (yield* readFolder(folder))?.files ?? NO_FILES;
        const changed = [...new Set([...ours.keys(), ...now.keys()])].filter(
          (file) => ours.get(file) !== now.get(file),
        );
        // A step taken is told because it was taken (`untold`), not because a text moved: one of a
        // file this take left as it stood (an act and its undo in one write, a put not written)
        // goes now, with that file's text as the folder holds it. Those of the files it changed go
        // with their texts as the canvas's write is told (`tell`). The others fold what they hear
        // by its stamp, whatever this folder shows of it yet.
        const left = (untold.get(name) ?? []).filter(({ file }) => !changed.includes(file));
        if (left.length > 0 && (yield* options.link.live)) {
          const stay = (untold.get(name) ?? []).filter(({ file }) => changed.includes(file));
          if (stay.length === 0) untold.delete(name);
          else untold.set(name, stay);
          const kept = yield* recordOf(name);
          const see = new Map<string, IdText>();
          for (const file of new Set(left.map((step) => step.file))) {
            const it = yield* idTextOf(file, kept.folder[file]);
            if (it !== null) see.set(file, it);
          }
          yield* tellSteps(
            name,
            left.map(
              (step) =>
                kept.mine.find((one) => stepFileKey(one.step) === stepFileKey(step)) ?? { step },
            ),
            see,
          );
        }
        // `put`: the folder holds what the steps leave; else what it holds is no answer to them.
        return { took, changed, put: put !== null };
      }),
    /**
     * The files as a canvas is shown them: each page and part with its ids as this Mate holds its
     * text, every other file with none. A page whose text the record does not hold (taken by no
     * step yet) is left out: it is shown once a step takes it.
     */
    shownFiles: <F extends { readonly file: string; readonly text: string }>(
      name: string,
      files: ReadonlyArray<F>,
    ): ReadonlyArray<F & Shown & { readonly made?: DesignMade }> => {
      const record = settledHere(name);
      const steps =
        record === undefined
          ? []
          : [...laidOf(record.log), ...[...record.mine, ...record.theirs].map(({ step }) => step)];
      const saved = new Set(record === undefined ? [] : laidOf(record.log).map(stepFileKey));
      return files.flatMap((file): ReadonlyArray<F & Shown & { readonly made?: DesignMade }> => {
        const page = ["screen", "part"].includes(designFileKind(file.file));
        if (record === undefined) return page ? [] : [{ ...file, ids: [] }];
        const id = contentId(encoder.encode(file.text));
        const held = [
          record.folder[file.file],
          record.before[file.file],
          record.project[file.file],
        ].find((one) => one !== undefined && one.id === id);
        // What the text holds goes with every file whose text this Mate knows it of (a page, its
        // design.json, its theme): put down by a fold, taken as a step on a version that said it,
        // or a save brought in. Only pages and parts have ids.
        const holds = held?.holds === undefined ? {} : toldHolds(held.holds);
        if (!page) return [{ ...file, ids: [], ...holds }];
        if (held === undefined) return [];
        // Which make the page is, as the record folds it: told, decided nowhere by it.
        const made = pageMade(
          file.file,
          record.project[file.file] === undefined ? null : NO_PAGE,
          steps,
          (step) => saved.has(stepFileKey(step)),
        );
        return [{ ...file, ids: held.ids, ...holds, ...(made === null ? {} : { made }) }];
      });
    },
    /**
     * The text this Mate's record says the design's folder holds of a file; none where it holds
     * none, or git no longer has it. What a canvas is shown of a page that is there but not read yet.
     */
    heldText: (name: string, file: string) =>
      Effect.suspend(() => {
        const id = settledHere(name)?.folder[file]?.id ?? null;
        return id === null || !isDesignTextFile(file)
          ? Effect.succeedNone
          : Effect.option(textOf(id));
      }),
    /** This Mate's place in a design's order: its seat, and the highest counter it has seen. */
    orderOf: (name: string) => ({ seat, clock: recorded.get(name)?.clock ?? 0 }),
    /** Whose hand wrote a file last, while it holds what they wrote; null for an agent's. */
    handOn: (name: string, file: string, id: string | null): DesignBy | null => {
      const hand = drawn.get(name)?.get(file);
      return hand?.id === id ? ([...hand.by.values()].at(-1) ?? null) : null;
    },
    /** What one write left in a design, for the other Mates that have it open. */
    tell,
    /** A frame of HQ's: a write of theirs, taken into the folder at once, or word of what moved. */
    heard: (frame: DesignFrame, landed: Landed): Effect.Effect<void> =>
      (frame.type === "design-change"
        ? take(frame, landed)
        : frame.type === "change-ended"
          ? relook
          : Effect.gen(function* () {
              const { branch, head } = frame;
              const tracked = yield* git.tracked.pipe(Effect.option);
              const known =
                branch !== undefined &&
                (pushing.get(branch) === head ||
                  (Option.isSome(tracked) && tracked.value.get(branch) === head));
              if (!opened || known) return;
              // Named as a branch this Mate follows and a commit, it is brought in alone; anything
              // else has every branch looked at.
              const followed =
                branch === "main" ||
                (branch?.startsWith(DESIGN_BRANCHES) === true &&
                  isDesignName(branch.slice(DESIGN_BRANCHES.length)));
              if (branch !== undefined && head !== undefined && followed && COMMIT.test(head))
                owe({ moved: { branch, head } });
              else lookNow(null);
            })
      ).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("Another Mate's change of a design was not taken live", {
            cause,
          }),
        ),
      ),
    /** Saves a design now, rather than once it settles; answers where it stands then. */
    saveNow: (name: string) =>
      Effect.gen(function* () {
        touchedNames.add(name);
        hurried.add(name);
        yield* guarded(true, false, true);
        return standings.get(name);
      }),
    /** Where a design of the project stands; undefined before the first look at it. */
    standing: (name: string): DesignSaved | undefined => standings.get(name),
    /** Whether every design the project holds is in the folder since the start. */
    whole: (): boolean => whole,
    changes: Stream.fromPubSub(told),
    /**
     * What only one of two people could keep, told: never anything of design.json, which is no thing
     * of a person's, whatever becomes of it; a page in it is told by the page's own name.
     */
    clashes: Stream.fromPubSub(clashed).pipe(
      Stream.map(({ name, clashes, asides }) => ({
        name,
        clashes: clashes.filter(({ file }) => file !== MANIFEST_FILE),
        asides: asides.filter(({ file }) => file !== MANIFEST_FILE),
      })),
      Stream.filter(({ clashes, asides }) => clashes.length + asides.length > 0),
    ),
    /** Pages that stand as they were with other elements: no write of the folder tells them. */
    madeAgain: Stream.fromPubSub(madeAgain),
    /**
     * Done once this Mate holds a record of the design, from disk or from its first settle here:
     * from then on every event of it carries this Mate's place in the order and each page's ids.
     * A design with neither is looked at now; what is read before would carry neither. Done too
     * once HQ answered and the project holds no such design: it is then not there, and said so.
     */
    settledOnce: (name: string) =>
      Effect.gen(function* () {
        // What the record on disk holds is enough: a cold start without HQ still opens it.
        yield* recordOf(name);
        // It goes before the designs nobody has open until it is settled on what HQ holds: due
        // here or not, settled already while HQ was silent or not, its moved branch first.
        inView.add(name);
        if (settledHere(name) !== undefined) return;
        let first = firstSettles.get(name);
        if (first === undefined) {
          first = yield* Deferred.make<void>();
          firstSettles.set(name, first);
        }
        lookNow(name);
        yield* Deferred.await(first);
      }),
  };
});

export type ProjectDesigns = Effect.Success<ReturnType<typeof make>>;
