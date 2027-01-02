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
  type DesignUnread,
  type Principal,
} from "@t3tools/contracts";
import {
  COPIES_FOLDER,
  copyFolderName,
  designFileKind,
  designPathOf,
  DESIGNS_FOLDER,
  freeName,
  MANIFEST_FILE,
  PROJECT_HOME,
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
  insertedIds,
  namedIn as wordsNamed,
  pageMade,
  type IdText,
  type LostOp,
  type Op,
  type OpStep,
} from "@t3tools/shared/design/ops";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import type { DesignChangeDown } from "@t3tools/shared/mateLink";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { absurd } from "effect/Function";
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
import { makeCopyPut } from "./designCopyPut.ts";
import type { DesignDisk, DiskEdit, Told } from "./designDisk.ts";
import {
  contentId,
  designFileCount,
  DESIGN_FOLDER_DEPTH,
  isDesignAssetFile,
  isDesignFileName,
  isDesignTextFile,
  photoFileKind,
  revisionOf,
} from "./designFiles.ts";
import { type HoldsSaid, holdsSaid } from "@t3tools/shared/design/holds";
import { alike, SAME_ELEMENT } from "@t3tools/shared/design/merge";
import {
  type FileIdentity,
  type FileSeen,
  identityOf,
  READ_CONCURRENCY,
  readSettled,
  seenAt,
  stillAsSeen,
} from "./designRead.ts";
import {
  type DesignCommit,
  type DesignGitError,
  type DesignPush,
  type DesignRemote,
  type DesignTip,
  makeDesignGit,
} from "./designGit.ts";
import type { DesignFrame, DesignLink } from "./designLink.ts";
import {
  askChange,
  asksSteps,
  heardSteps,
  isLiveName,
  liveFiles,
  type LiveWrite,
} from "./designLive.ts";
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
  dueAfterPass,
  nextInPass,
  nextPass,
  overdue,
  type PassEnd,
  retryWait,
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
  copyWith,
  type Held,
  type Logged,
  idListOf,
  idMapOf,
  makeDesignRecords,
  type Mine,
  prunedLog,
  laidOf,
  sameTextNamed,
  sameTextOtherIds,
  stepsKept,
  stepWhole,
  type Theirs,
  toldNow,
  unfinishedWrite,
  savedWebPage,
} from "./designRecord.ts";
import {
  filesKeptByCome,
  keptByCome,
  bookOf,
  drawnOn,
  emptiedAgain,
  fewestChanges,
  basesNamed,
  readNamed,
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
  backSaid,
  copyFileEnd,
  keptJoin,
  agentLost,
  folderWriterOf,
  overAgents,
  askersOf,
  agentCalled,
  keptName,
  metRemoval,
  anewHeard,
  remadeAfter,
  goneWith,
  anewOver,
  keptLines,
  type KeptWord,
  madeGone,
  OWN_CONVERSATION,
  nameNow,
  pageKeyOf,
  refusalSaid,
  takeAwayGoes,
  copyAsRecorded,
  theirsStand,
  judgedSteps,
  UNSEEN_SEAT,
  whoseStep,
  wishOf,
  type StaleChange,
  onTheirPages,
  takeSave,
  undoneAgain,
  keptLeftOut,
  writtenAgain,
} from "./designSteps.ts";
import { saysAnew } from "./designWholeWrite.ts";
import { makeDesignHistory } from "./designHistory.ts";
import type { DesignLooks } from "./designLooks.ts";

import { makeDesignTexts, screensOf } from "./designTexts.ts";
import { makeWatches } from "./designWatch.ts";

/**
 * How long another Mate's live change stands here without that Mate's own save. A Mate never saves
 * what only another drew: past this it goes back to what the project holds, and comes again with
 * that Mate's save, if that Mate still has it.
 */
const OTHERS_SAVE_WITHIN_MS = 45_000;
/** A design that says saving this long with no save is said in the log, with what waits for what. */
const SAVING_TOO_LONG_MS = 45_000;
/**
 * How long a design waits for a file that is there but does not read, as a write would end: one
 * that still does not read then is left as the project holds it, and the rest saved.
 */
const UNREAD_WAITED_MS = 20_000;
/**
 * How long a take waits for the design's saves to say who made what an unread write takes: one
 * file's history reads from the Mate's own store in tens of milliseconds; a slow disk is not waited on.
 */
const ANEW_HISTORY_MS = 1_000;
/** What a take makes of one file it read: the steps, the place's page after it, what judged it. */
type Taken = {
  /** The design's file its steps are on. */
  readonly there: string;
  readonly ops: ReadonlyArray<Op>;
  /** What the place holds after it, as its record keeps it; null: no file. */
  readonly held: Held | null;
  /** The law's question of the write, where it judged one (`theirsStand`). */
  readonly judged: Parameters<typeof theirsStand>[0] | null;
  /** The page as the record holds it; the page the write was made on. */
  readonly standing: IdText | null;
  readonly page: Held;
  /** A copy's write that says the page anew (`saysAnew`): what the page it was made on held. */
  readonly saw?: HoldsSaid;
  /** A copy's write of a page its conversation never read: who asked its turn. */
  readonly unread?: DesignUnread;
  /** A copy's write that changed what other agents changed after its reading: who, to be told. */
  readonly over?: ReadonlyArray<string>;
  /** An agent's write over another agent's thing: what its page held, for telling only. */
  readonly heard?: HoldsSaid;
};
/**
 * How the take of one file that reads ends: exactly one of three (now/three-ends). `same`: the
 * bytes are what the steps hold, no step, nothing told (`held`: what the place's record keeps of
 * them; absent: it holds them already). `steps`: all the write says becomes steps. `refused`: part
 * or all of it kept out: what is let through becomes steps, the rest is said where its writer is
 * named (`said`), and the design's folder is put right.
 */
type Said = {
  /** Whose steps stand against it (`whoseStep`), and the latest of them. */
  readonly who: ReadonlyArray<DesignBy>;
  readonly step?: DesignStamp;
  readonly theirs: string;
  readonly mine: string;
} | null;
type FileEnd =
  | { readonly end: "same"; readonly held?: Held | null }
  /** `said`: a page another conversation took away, made again by the write: said once. */
  | ({ readonly end: "steps"; readonly said: Said } & Taken)
  | ({ readonly end: "refused"; readonly said: Said } & Taken);
/** A file the place's record holds as it is: no end but this one. */
const UNCHANGED: FileEnd = { end: "same" };
/** Another Mate's frames a design keeps before its first settle here. */
const EARLY_KEPT = 64;
/** A save another Mate got in first for is made again on theirs, this often before it waits. */
const MERGE_TRIES = 4;

/**
 * What "Bring it in" does once HQ answered the save that brings main in, on its `tries`th go: done
 * only where HQ took it; where another Mate's save of the same moment got there first, made again
 * on theirs, `MERGE_TRIES` goes in all, then `busy`; refused, it says why.
 */
export const afterBringIn = (
  pushed: DesignPush,
  tries: number,
): DesignPush | { readonly _tag: "again" } | { readonly _tag: "busy" } =>
  pushed._tag !== "behind" ? pushed : tries < MERGE_TRIES ? { _tag: "again" } : { _tag: "busy" };
/**
 * How long a copy is taken and put in again while its conversation writes in between. Before words
 * the person's message waits: about a second in all, then the words go with the copy as it is (they
 * say nothing false; what is not in it comes at the next put-in). At a turn's end nobody waits, but
 * the agents' later call ends queue behind it: a few seconds. A writer that never rests (a loop left
 * running) would otherwise hold either for good; a try on a slow disk took about a second.
 */
const PUT_IN_BEFORE_WORDS_MS = 1_000;
const PUT_IN_AT_TURN_END_MS = 5_000;
/** Between a conversation and a design in a take owed by a copy's watch. */
const COPY_KEY = "\u0000";
/** Whether a conversation's copy goes, by when it was last put in (undefined: no record holds it). */
type CopyGoes = (conversation: string, named: number | undefined) => boolean;
/**
 * How long a conversation's copy of a design stands unused (not put in: no words of it, no turn's
 * end) before it goes: its conversation, if it comes back, is given a new one with its next words.
 */
const COPY_KEPT_MS = 3 * 24 * 60 * 60_000;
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

/**
 * Where a design's own changes into main stand: a branch made for each, since a merged one is
 * closed, named for the design and the save it merges (`design-merge/shop-0123456789`).
 */
const LANDING_BRANCHES = "design-merge/";
const landingBranch = (name: string, tip: string) =>
  `${LANDING_BRANCHES}${name}-${tip.slice(0, 10)}`;
/** The design a change's branch merges, or null for none: `shop-2`'s change is never `shop`'s. */
export const landingDesign = (branch: string): string | null =>
  branch.startsWith(LANDING_BRANCHES)
    ? (/^(.+)-[0-9a-f]{10}$/u.exec(branch.slice(LANDING_BRANCHES.length))?.[1] ?? null)
    : null;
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
  /** The other Mates that have a design open, through HQ. */
  readonly link: Pick<DesignLink["Service"], "hearing" | "opened" | "tell" | "live">;
  /** Told what this Mate's own agents drew, as a pass finds it. */
  readonly agentDrew: (draws: ReadonlyArray<AgentDraw>) => Effect.Effect<void>;
  /**
   * The project's other Mates as HQ names them, by id (`ZeropsMatePeers`): a Mate no save named yet
   * is told by that name. Empty where HQ does not say.
   */
  readonly peers?: Effect.Effect<ReadonlyMap<string, string>>;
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

/** How a settle ended, in the pace's words (`PassEnd`). */
const passEndOf = (outcome: Outcome): PassEnd =>
  outcome._tag !== "settled"
    ? outcome._tag
    : outcome.saved === null
      ? "nothing"
      : outcome.saved._tag;

export const make = Effect.fn("ProjectDesigns.make")(function* (options: ProjectDesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* makeDesignGit({ state: options.state });
  const texts = makeDesignTexts(git);
  const { remember, pastContents, learnTitles, namedThen, bytesOf, textOf } = texts;
  const { historyOf, stateOf } = makeDesignHistory(git, texts);
  const { disk } = options;
  const copyPut = yield* makeCopyPut;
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
  /** The record as it stands now, on disk before anything is written of what it says. */
  const keepRecord = (
    name: string,
    wanted: DesignRecord,
    /** What is told now (`tellLost`'s alone): every other write keeps what was. */
    saidNow?: DesignRecord["told"],
    /** Steps let go on purpose (`stepFileKey`): the others' past their while, a design gone. */
    letGo: ReadonlySet<string> = NO_NAMES,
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
      // What was told is the record's own too: only `tellLost` changes it.
      const told = saidNow ?? last.told;
      const kept = prunedLog(
        told === undefined || told === record.told ? record : { ...record, told },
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
  /** The last change taken from each run of another Mate. */
  const heardFrom = new Map<string, number>();
  /**
   * Designs whose changes this Mate may have missed and asked the others for (`askChange`) since it
   * last settled them: asked once until then, as the settle brings in whatever was saved meanwhile.
   */
  const asked = new Set<string>();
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
  /**
   * Designs whose folder a conversation's write in its copy was put down in: their canvases read the
   * folder at once, never waiting on its watch, which a slow disk tells seconds late.
   */
  const putDowns = yield* PubSub.unbounded<string>();

  /** What the project's other Mates are called, as their saves say, else as HQ names them. */
  const matesCalled = new Map<string, string>();
  /** Mates HQ was asked to name once: one it does not know stays "Another Mate". */
  const peersAsked = new Set<string>();
  /**
   * A Mate no save named yet, named by HQ (`peers`) once, beside the take: nothing waits for HQ;
   * what is told before its answer says "Another Mate", what comes after it the name.
   */
  const namedByHq = (mate: string) =>
    Effect.suspend(() => {
      const peers = options.peers;
      if (matesCalled.has(mate) || peersAsked.has(mate) || peers === undefined) return Effect.void;
      peersAsked.add(mate);
      return Effect.forkIn(
        Effect.map(peers, (named) => {
          for (const [id, called] of named)
            if (!matesCalled.has(id) && called.trim() !== "") matesCalled.set(id, called.trim());
        }),
        scope,
      ).pipe(Effect.asVoid);
    });
  /**
   * The one door a step of this Mate's own enters its record by, whoever made it (an agent's take,
   * a person's act or undo, a write set apart on a page of its own): one it could not write down
   * (`stepWhole`) is refused here and logged once, and its maker told it was not taken; every other
   * step goes on.
   */
  const admits = (name: string, step: OpStep) =>
    stepWhole(step)
      ? Effect.succeed(true)
      : Effect.as(
          Effect.logWarning("A step that cannot be kept was refused", {
            design: name,
            step: `${step.seat}:${String(step.clock)}`,
            file: step.file,
            ops: step.ops,
          }),
          false,
        );
  /**
   * The steps the design's saves up to `commit` carry on one page, each with whose hand it was
   * (`stepsOn`), read within `ANEW_HISTORY_MS`. Where they do not read in it (a shallow store, a
   * slow disk), none: said in the log, and whoever is told goes by the steps known here.
   */
  const savedStepsOn = (name: string, commit: string | null, file: string) =>
    commit === null
      ? Effect.succeed([])
      : Effect.flatMap(Effect.result(git.stepsOn(commit, name, file, ANEW_HISTORY_MS)), (read) =>
          read._tag === "Success"
            ? Effect.succeed(read.success)
            : Effect.as(
                Effect.logWarning(
                  "A design's saves did not say who made a page written anew; the steps known here do",
                  { design: name, file, cause: read.failure },
                ),
                [],
              ),
        );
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
  /**
   * The conversations at work, from their words to their turn's end: the clock at which each page
   * was since shown it whole, and the designs it named since (in its words or a call's end). Its write in a design's folder is judged as one in
   * its copy, against what it saw (`writerOf`).
   */
  const atWork = new Map<
    string,
    {
      readonly shown: Map<string, Map<string, number>>;
      readonly named: Set<string>;
    }
  >();
  /** A conversation's turn begins: its words are no look at any page. */
  const beginsWork = (conversation: string) =>
    atWork.set(conversation, {
      shown: new Map(),
      named: new Set(),
    });
  /**
   * Who wrote in a design's folder as far as this Mate can say: the conversations at work that named
   * it, else every conversation at work (a script that writes it by a path its command does not
   * hold, or before its call's end names it). What it saw of a page is the clock it was last shown
   * whole at, there or in its copy, else nothing (its words, its turn's start, are no look); of
   * several, the earliest, so a person's change stands too often rather than too seldom. Undefined while no turn runs here: an outside write (a hand in
   * the shell).
   * Whose it is told, protected and credited as: `folderWriterOf`.
   */
  const writerOf = (name: string) => {
    const who = folderWriterOf(
      [...atWork].map(([conversation, one]) => ({ conversation, named: one.named.has(name) })),
    );
    if (who === undefined) return undefined;
    return {
      ...who,
      conversations: new Set(who.conversations),
      saw: (file: string) =>
        Math.min(
          ...who.conversations.map((conversation) =>
            Math.max(
              atWork.get(conversation)?.shown.get(name)?.get(file) ?? -1,
              // Shown it whole in its copy: the put-in that page came with.
              recorded.get(name)?.copies?.[conversation]?.readAt[file] ?? -1,
            ),
          ),
        ),
    };
  };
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
    /** When the design's oldest step of this Mate's own the save can take was taken. */
    readonly since?: number | null;
    /** The write brought a new picture or font (`pictureCame`). */
    readonly picture?: boolean;
  }) => {
    if (owed.wrote !== undefined) {
      writing = withWrite(
        writing,
        owed.wrote,
        owed.act === true ? { before: actedAt, begins: owed.begins === true } : null,
        owed.since ?? null,
        owed.picture === true,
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
  /** By conversation, whose words its current turn answers (`wordsBy`); none known after a start. */
  const turnWhose = new Map<string, ReadonlyArray<Principal | undefined>>();
  /** Designs saved as they stand, though somebody still draws: a press, or a file read only from git. */
  const hurried = new Set<string>();
  /** By design, when its last save pass took up what was drawn (not put off for the drawing). */
  const savedThrough = new Map<string, number>();
  /**
   * When the design's oldest step of this Mate's own was taken that no save pass has taken up yet,
   * from the record: a start, or a pass put off for somebody drawing, does not begin its wait
   * anew. One a pass took up and left unsaved (it waits on another's save, or HQ refused it) is
   * that pass's to take up again, never a reason for a pass per stroke.
   */
  const unsavedSince = (name: string): number | null => {
    const after = savedThrough.get(name) ?? -Infinity;
    let since: number | null = null;
    for (const { at } of recorded.get(name)?.mine ?? [])
      if (at !== undefined && at > after) since = since === null ? at : Math.min(since, at);
    return since;
  };
  /** The designs written in since the last pass; `all` for the folder that holds them. */
  const touchedNames = new Set<string>();
  /**
   * A design was drawn in here and its steps taken: it is due at the next pass by this, never only
   * by the folder's watch, which may not watch its folder yet (a start, a folder new to it), may
   * miss the write, or sees none (a step that leaves the folder as it was: an undo where another's
   * same value stands); and from now on it is not said saved until a save holds them.
   */
  /**
   * A new picture or font came into a design, whoever's and however (a person's put, a Done, a made
   * one, an agent's write in its copy or the folder): its save is due shortly after (`Writing.picture`)
   * and is not put off for somebody drawing on, as a colleague's page waits for its file.
   */
  const pictureCame = (name: string) => {
    hurried.add(name);
    touchedNames.add(name);
  };
  const drawnNow = (name: string, at: number, begins = false, picture = false) =>
    Effect.suspend(() => {
      drawnAt.set(name, at);
      touchedNames.add(name);
      if (picture) pictureCame(name);
      owe({ wrote: at, act: true, begins, since: unsavedSince(name), picture });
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
  let retryMs = retryWait(false, false, 0);
  /** Designs whose last pass ran out of tries, every one lost to a race (`dueAfterPass`). */
  const ranOut = new Set<string>();
  /** What woke the pass now running, for its designs' spans: a write, a picture, a look, the retry. */
  let passWoke: "write" | "picture" | "look" | "retry" | "rest" | "press" = "look";
  /** HQ was last asked in vain: it is asked at the even pace until it answers. */
  let unanswered = false;
  /** A look at HQ answered since the start (or the Mate is in no project). */
  let lookedOnce = false;
  /**
   * The repository was made again (a start that found it missing or unreadable where records were
   * kept, any local git command that failed): the texts the records name may be in no repository.
   * Nothing is decided until a look at HQ answers (`hqSinceRemade`); each design known here is then
   * read as it was put down, once, before anything of its record is read (`refoldAt`).
   */
  let remade = false;
  let hqSinceRemade = false;
  let saidRemade = false;
  const refolded = new Set<string>();
  /** A design not known again since the repository was made again (`refoldAt`). */
  const waitsForHq = (name: string) => remade && !refolded.has(name);
  /** The copies said to wait for it, once each. */
  const saidWaits = new Set<string>();
  const repositoryAnew = Effect.sync(() => {
    remade = true;
    hqSinceRemade = false;
    saidRemade = false;
    refolded.clear();
    saidWaits.clear();
    lookAll = true;
  });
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
  /**
   * By copy (conversation and design), the names a put-in brought that its conversation never saw
   * and wrote at, taken at its call's end: only the call says whether it read or changed that page
   * where it stands, or wrote a page of its own there (`takeOwn`).
   */
  const looksOwed = new Map<string, ReadonlySet<string>>();
  /**
   * By design, the conversations at work one of which wrote in its folder what the law kept
   * something out of: taken at the next end of a call of theirs, which says whether the write
   * changed the page where it stood (its looks), else at their turn's end.
   */
  const folderOwed = new Map<string, ReadonlySet<string>>();
  /**
   * By conversation, what its calls running now change where it stands, by design, as their input
   * says (`callRuns`): a write of theirs there is taken as it comes, on the page as it stood. Gone
   * at a call's end, which says it again.
   */
  const running = new Map<string, Map<string, ReadonlySet<string>>>();
  /** The saved web pages an agent was told of (`savedWebPage`), by copy, design, file and contents. */
  const webTold = new Set<string>();
  /**
   * One copy's take-in as a new design (`takeInNew`) and its going (`dropCopy`), one at a time: a
   * sweep at another's words waits for a take-in its call's end is running, and then finds the copy
   * recorded, never takes the same folder in again under a free name. Taken before the design's own
   * lock, never inside it.
   */
  const copyLocked = (conversation: string, name: string) =>
    disk.lockOf(copyFolderOf(conversation, name)).withPermits(1);
  /** A take of the design owed: one after the one running, however often it is owed meanwhile. */
  const takeAgain = (name: string) => {
    if (owedTakes.has(name)) return;
    owedTakes.add(name);
    Queue.offerUnsafe(watched, name);
  };
  /** The copies' folders, each change taken as its conversation's (`takeCopy`). */
  const copyWatches = makeWatches((folder) => {
    const found = designPathOf(folder);
    if (found?.conversation !== undefined)
      takeAgain(`${found.conversation}${COPY_KEY}${found.name}`);
  });
  yield* Effect.addFinalizer(() => Effect.sync(copyWatches.close));
  /**
   * What a conversation wrote in its copy of a design, taken as its steps, under the design's lock
   * the caller holds. A picture it changed since it was put in goes into the design's folder as it
   * is, nobody's, and the next pass takes it there.
   */
  const takeCopy = (
    conversation: string,
    name: string,
    final = false,
    /** What was waiting for its call's end is decided now (`looksOwed`). */
    decides = final,
    /** The files its call changed where they stand, at the call's end that decides. */
    inPlace: ReadonlySet<string> = NO_NAMES,
  ) =>
    Effect.gen(function* () {
      // Its record is known again once a look at HQ answers, which takes it then.
      if (waitsForHq(name)) {
        if (!saidWaits.has(`${conversation}${COPY_KEY}${name}`))
          yield* Effect.logInfo(
            "A conversation's copy waits for HQ: the repository was made again",
            {
              design: name,
              conversation,
            },
          );
        saidWaits.add(`${conversation}${COPY_KEY}${name}`);
        return;
      }
      // What a writer that held a file open wrote into it after a put-in moved it aside: a write on
      // the page the copy held then, and each next one on what was taken of it. It is kept until a
      // message or the turn's end: the writer may write again, or be halfway.
      for (const [at, one] of asides) {
        if (one.conversation !== conversation || one.name !== name) continue;
        const bytes = yield* fs.readFile(at).pipe(Effect.option);
        const changed = Option.isSome(bytes) && contentId(bytes.value) !== one.id;
        if (changed)
          yield* tell(
            name,
            [
              {
                path: one.file,
                before: one.on.id,
                was: null,
                text: decoder.decode(bytes.value),
                blob: contentId(bytes.value),
                by: null,
              },
            ],
            false,
            yield* options.link.live,
            conversation,
            { at, on: one.on },
          );
        if (final || Option.isNone(bytes)) {
          asides.delete(at);
          yield* fs.remove(at).pipe(Effect.ignore);
        }
      }
      const record = settledHere(name) ?? (yield* recordOf(name));
      const copy = record.copies?.[conversation];
      if (copy === undefined) return;
      const held = yield* readFolder(copyFolderOf(conversation, name));
      // A copy gone as a whole (its folder, or every file it held: a lost folder, a rebuilt
      // container, rm -rf) took nothing of anybody's: it is made again from the design.
      const known = Object.keys(copy.files);
      if (
        held === null ||
        (known.length > 0 && known.every((file) => !held.files.has(file) && !held.unread.has(file)))
      ) {
        if (yield* putIn(name, conversation, true)) {
          const again = yield* readFolder(copyFolderOf(conversation, name));
          if (again !== null) copyWatches.add(again.folders);
        }
        return;
      }
      copyWatches.add(held.folders);
      const shared = yield* readFolder(folderOf(name));
      // Its files that are no text, each by the contents it was put in with (`copyFileEnd`): only
      // what the copy changed since goes into the design, and where the design changed it too, the
      // design's stands and the conversation is told at its next words.
      const files = { ...copy.files };
      const kept: Record<string, KeptWord> = { ...copy.kept };
      const took: Record<string, string> = { ...copy.took };
      let moved = false;
      let told = false;
      for (const file of new Set([...held.files.keys(), ...Object.keys(copy.files)])) {
        // Nor does a copy bring a photo's tile back: none is put in it.
        if (isDesignTextFile(file) || photoFileKind(file) === "tile" || held.unread.has(file))
          continue;
        const id = held.files.get(file) ?? null;
        const end = copyFileEnd(copy.files[file]?.id ?? null, id, shared?.files.get(file) ?? null);
        if (end === "give") continue;
        if (end === "take") {
          const target = path.join(folderOf(name), file);
          if (id === null) yield* fs.remove(target).pipe(Effect.ignore);
          else {
            yield* fs.makeDirectory(path.dirname(target), { recursive: true });
            yield* fs.copyFile(path.join(copyFolderOf(conversation, name), file), target);
            pictureCame(name);
          }
          owe({ wrote: yield* Clock.currentTimeMillis, picture: id !== null });
          if (id === null) delete took[file];
          else took[file] = id;
        }
        if (end === "theirs") {
          kept[file] = keptJoin(kept[file], [], false);
          told = true;
        }
        if (id === (copy.files[file]?.id ?? null)) continue;
        moved = true;
        if (id === null) delete files[file];
        else files[file] = { id, ids: [] };
      }
      // An aside taken and gone above is gone from the record too.
      const stillAside = new Set(
        [...asides.values()].flatMap((one) =>
          one.conversation === conversation && one.name === name ? [one.file] : [],
        ),
      );
      const { asides: wasAside, ...rest } = copy;
      const leftAside = Object.fromEntries(
        Object.entries(wasAside ?? {}).filter(([file]) => stillAside.has(file)),
      );
      const asideGone = Object.keys(leftAside).length !== Object.keys(wasAside ?? {}).length;
      const taken: DesignRecord =
        !moved && !told && !asideGone
          ? record
          : {
              ...record,
              copies: {
                ...record.copies,
                [conversation]: {
                  ...rest,
                  files,
                  ...(told ? { kept } : {}),
                  ...(Object.keys(took).length === 0 ? {} : { took }),
                  ...(Object.keys(leftAside).length === 0 ? {} : { asides: leftAside }),
                },
              },
            };
      if (taken !== record) yield* keepRecord(name, taken);
      const changed = [...new Set([...held.files.keys(), ...Object.keys(copy.files)])].filter(
        (file) =>
          isDesignTextFile(file) &&
          !held.unread.has(file) &&
          (held.files.get(file) ?? null) !== (copy.files[file]?.id ?? null),
      );
      // At a put-in, its own write that met a removal it could not know of (`metRemoval`) is taken
      // again: on no page of the design, or said where a person's removal stands.
      const remake = final ? metRemoval(taken, conversation, held.files) : NO_NAMES;
      if (changed.length === 0 && remake.size === 0) return;
      // A call running now that changes all of it in place, as its input said: taken now on that.
      const live = running.get(conversation)?.get(name);
      const runs =
        inPlace.size === 0 && live !== undefined && changed.every((file) => live.has(file));
      yield* tell(
        name,
        yield* writesOf(name, taken, [...new Set([...changed, ...remake])], conversation),
        false,
        yield* options.link.live,
        conversation,
        undefined,
        decides || runs,
        runs ? live : inPlace,
        remake,
      );
    });
  /**
   * A conversation's copy of a design brought to the design as it stands: what it wrote there is
   * taken first, then the design put in (made, where it has none). A write landing between the two
   * is taken and the put-in tried again, each try under the design's lock, so people's steps go on
   * between tries, until `until`: then the copy stays as it is, nothing of it lost, and is put in at
   * its next chance. One try at least.
   */
  const givenNow = (conversation: string, name: string, until: number) =>
    Effect.gen(function* () {
      for (;;) {
        if (waitsForHq(name)) return yield* takeCopy(conversation, name, true);
        const given = yield* disk.lockOf(folderOf(name)).withPermits(1)(
          Effect.gen(function* () {
            yield* takeCopy(conversation, name, true);
            if (!(yield* putIn(name, conversation))) return false;
            const held = yield* readFolder(copyFolderOf(conversation, name));
            if (held !== null) copyWatches.add(held.folders);
            return true;
          }),
        );
        if (given) return;
        if ((yield* Clock.currentTimeMillis) >= until) break;
      }
      yield* Effect.logWarning("A conversation's copy of a design was not brought up to date", {
        design: name,
        conversation,
      });
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("A conversation's copy of a design was not brought up to date", {
          design: name,
          conversation,
          cause,
        }),
      ),
    );
  /**
   * A conversation's copy of a design gone where `goes` says so of it, asked under the design's
   * lock by when it was last put in (undefined: no record holds it): what it wrote there is taken
   * first, then the copy and its record go, and its conversation's folder once it holds no copy. A
   * design whose record this start could not read keeps its copies.
   */
  const dropCopy = (conversation: string, name: string, goes: CopyGoes) =>
    copyLocked(
      conversation,
      name,
    )(
      disk
        .lockOf(folderOf(name))
        .withPermits(1)(
          Effect.gen(function* () {
            const folder = copyFolderOf(conversation, name);
            const record = settledHere(name) ?? (yield* recordOf(name));
            if (unknown.has(name) || !goes(conversation, record.copies?.[conversation]?.named))
              return;
            if (record.copies?.[conversation] !== undefined) {
              if (yield* fs.exists(folder)) {
                yield* takeCopy(conversation, name, true);
                // Only a copy whose every file was taken goes: one that did not read, or that holds
                // what its record does not say, stays until a later look takes it.
                const left = (settledHere(name) ?? (yield* recordOf(name))).copies?.[conversation];
                const held = yield* readFolder(folder);
                // A page left with nothing in it holds nothing to lose (`unfinishedWrite`).
                const untaken =
                  held === null || left === undefined
                    ? []
                    : yield* Effect.filter(
                        [...new Set([...held.files.keys(), ...Object.keys(left.files)])].filter(
                          (file) =>
                            (held.files.get(file) ?? null) !== (left.files[file]?.id ?? null),
                        ),
                        (file) =>
                          !held.files.has(file) || !isDesignTextFile(file)
                            ? Effect.succeed(true)
                            : Effect.map(
                                fs.readFileString(path.join(folder, file)),
                                (text) => !unfinishedWrite(file, text, left.files[file]),
                              ),
                      );
                if ((held?.unread.size ?? 0) > 0 || untaken.length > 0)
                  return yield* Effect.logWarning(
                    "A left copy holds a write not taken yet: it stays until it is",
                    { design: name, conversation },
                  );
              }
              const now = settledHere(name) ?? (yield* recordOf(name));
              yield* keepRecord(name, {
                ...now,
                copies: Object.fromEntries(
                  Object.entries(now.copies ?? {}).filter(([one]) => one !== conversation),
                ),
              });
            }
            copyWatches.drop(folder);
            yield* fs.remove(folder, { recursive: true }).pipe(Effect.ignore);
            for (const above of [path.dirname(folder), path.dirname(path.dirname(folder))]) {
              const left = yield* fs.readDirectory(above).pipe(Effect.option);
              if (Option.isSome(left) && left.value.length === 0)
                yield* fs.remove(above, { recursive: true }).pipe(Effect.ignore);
            }
          }),
        )
        .pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("A conversation's copy of a design could not go", {
              design: name,
              conversation,
              cause,
            }),
          ),
        ),
    );

  /** Every copy that `goes` says of, whether its folder stands or only a record says of it. */
  const copiesGo = (goes: CopyGoes) =>
    Effect.gen(function* () {
      const copies = path.join(options.home, COPIES_FOLDER);
      const pairs = new Map<string, { readonly conversation: string; readonly name: string }>();
      for (const [name, record] of recorded)
        for (const conversation of Object.keys(record.copies ?? {}))
          pairs.set(`${conversation}${COPY_KEY}${name}`, { conversation, name });
      // A folder that is not there holds no copy.
      const listed = (folder: string) =>
        fs.readDirectory(folder).pipe(
          Effect.catchTags({
            PlatformError: (error) =>
              isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
          }),
        );
      for (const folder of yield* listed(copies)) {
        const found = designPathOf(path.join(copies, folder, DESIGNS_FOLDER, "-"));
        if (found?.conversation === undefined) continue;
        const names = yield* listed(path.join(copies, folder, DESIGNS_FOLDER));
        for (const name of names.filter(isDesignName))
          pairs.set(`${found.conversation}${COPY_KEY}${name}`, {
            conversation: found.conversation,
            name,
          });
      }
      for (const { conversation, name } of pairs.values()) {
        // A design a conversation made in its copies' folder is the project's first, never swept.
        if (yield* takeInNew(conversation, name)) continue;
        yield* dropCopy(conversation, name, goes);
      }
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("The conversations' copies could not be looked over", { cause }),
      ),
    );
  /**
   * Whether this Mate knows a design of `name`: in its folder, its record, or HQ's branches as last
   * read. A conversation gets no copy of a design nobody has.
   */
  const designKnown = (name: string) =>
    Effect.gen(function* () {
      const record = recorded.get(name) ?? (yield* recordOf(name));
      if (record.brought !== null || Object.keys(record.folder).length > 0) return true;
      if (((yield* readFolder(folderOf(name)))?.files.size ?? 0) > 0) return true;
      const tracked = yield* git.tracked;
      if (tracked.has(designBranch(name))) return true;
      const main = tracked.get("main");
      return main !== undefined && (yield* git.namesAt(main)).includes(name);
    });
  /**
   * A design its conversation made in its copies' folder (`.drawing/<conversation>/design/<name>/`
   * with a text file in it) that is no copy of a design here: a new design of that conversation,
   * put into the project's folder (under a free name where the project has one of that name now)
   * and taken there as one written whole; from then on that folder is its copy. True where it was.
   */
  const takeInNew = (conversation: string, name: string) =>
    copyLocked(
      conversation,
      name,
    )(
      Effect.gen(function* () {
        const from = copyFolderOf(conversation, name);
        const held = yield* readFolder(from);
        const texts = [...(held?.files.keys() ?? [])].filter(isDesignTextFile);
        if (held === null || held.unread.size > 0 || texts.length === 0) return false;
        const record = recorded.get(name) ?? (yield* recordOf(name));
        const known = yield* designKnown(name);
        if (known && record.copies?.[conversation] !== undefined) return false;
        const to = known
          ? freeName(
              name,
              new Set([
                ...recorded.keys(),
                ...(yield* fs.readDirectory(designs)).filter(isDesignName),
              ]),
            )
          : name;
        yield* disk.lockOf(folderOf(to)).withPermits(1)(
          Effect.gen(function* () {
            for (const file of held.files.keys()) {
              yield* fs.makeDirectory(path.dirname(path.join(folderOf(to), file)), {
                recursive: true,
              });
              yield* fs.copyFile(path.join(from, file), path.join(folderOf(to), file));
            }
            yield* tell(
              to,
              yield* writesOf(to, yield* recordOf(to), texts),
              false,
              yield* options.link.live,
            );
          }),
        );
        if (to !== name) yield* fs.rename(from, copyFolderOf(conversation, to));
        yield* disk.lockOf(folderOf(to)).withPermits(1)(putIn(to, conversation));
        const copy = yield* readFolder(copyFolderOf(conversation, to));
        if (copy !== null) copyWatches.add(copy.folders);
        owe({ wrote: yield* Clock.currentTimeMillis });
        yield* Effect.logInfo(
          "A design a conversation made in its copies' folder is the project's",
          {
            design: to,
            made: name,
            conversation,
          },
        );
        return true;
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.as(
            Effect.logWarning(
              "A design a conversation made in its copies' folder was not taken in",
              {
                design: name,
                conversation,
                cause,
              },
            ),
            false,
          ),
        ),
      ),
    );

  /** Each design a conversation made in its copies' folder, taken in (`takeInNew`). */
  const takeInNewOf = (conversation: string) =>
    Effect.gen(function* () {
      const folder = path.join(
        options.home,
        COPIES_FOLDER,
        copyFolderName(conversation),
        DESIGNS_FOLDER,
      );
      // A conversation with no copies' folder made nothing there.
      const names = yield* fs.readDirectory(folder).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
        }),
      );
      for (const name of names.filter(isDesignName)) yield* takeInNew(conversation, name);
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("A conversation's copies' folder could not be looked over", {
          conversation,
          cause,
        }),
      ),
    );
  /**
   * Designs whose take left a write untaken (a file being written, a write no known call has
   * business with yet): owed again at the next start or end of a call, and taken by the save.
   */
  const leftUntaken = new Set<string>();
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
  /**
   * A design's files as they stand on disk, by their contents; null for no such folder. A page or
   * part of the design's folder that this Mate's record holds with elements and that now holds none
   * does not read: it is being written in place (opened for writing, its text still to come), and
   * is neither taken nor written over until it reads (`unfinishedWrite`).
   */
  const readFolder = (
    folder: string,
  ): Effect.Effect<FolderRead | null, PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const lookedAt = yield* Clock.currentTimeMillis;
      const held =
        path.dirname(folder) === designs ? recorded.get(path.basename(folder)) : undefined;
      const files = new Map<string, string>();
      const folders: Array<string> = [];
      const unread = new Set<string>();
      const counts = designFileCount();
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
            if (info.success.type !== "File" || !counts(file) || size > LARGEST_FILE_BYTES)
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
            if (
              bytes === "unread" ||
              (held !== undefined &&
                isDesignTextFile(file) &&
                unfinishedWrite(file, decoder.decode(bytes), held.folder[file]))
            ) {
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
        new Set(
          [...(was?.mine ?? []), ...(was?.theirs ?? []), ...(was?.log ?? [])].map(({ step }) =>
            stepFileKey(step),
          ),
        ),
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
   * null for a file that is there but did not read, which is no removal. `at`: where it stands
   * under another name (a copy's file a put-in moved aside), its kind still the file's.
   */
  const readNow = (folder: string, file: string, at = path.join(folder, file)) =>
    Effect.gen(function* () {
      const bytes = yield* settledBytes(at);
      if (bytes === "unread") return null;
      if (bytes === null) return { id: null, text: null, bytes: null };
      const id = contentId(bytes);
      return { id, text: isDesignTextFile(file) ? decoder.decode(bytes) : id, bytes };
    });

  /** A page or a part: what has a make and a name that means it. */
  const isPageFile = (file: string) => ["screen", "part"].includes(designFileKind(file));
  /** The page each page's name of the design holds now, as the record folds it (`pageKeyOf`). */
  const keysOf = (record: DesignRecord) =>
    Effect.map(
      Effect.suspend(() => {
        const steps = [
          ...laidOf(record.log),
          ...[...record.mine, ...record.theirs].map(({ step }) => step),
        ];
        return Effect.forEach(Object.keys(record.folder).filter(isPageFile), (file) =>
          Effect.map(
            idTextOf(file, record.project[file]),
            (project) => [file, pageKeyOf(file, pageMade(file, project, steps), steps)] as const,
          ),
        );
      }),
      (pairs): ReadonlyMap<string, string | null> => new Map(pairs),
    );
  /**
   * What was written in a design's folder, or in a conversation's own copy of it (`copy`), taken as
   * steps. A write in a copy is its conversation's, whatever wrote it there: diffed against the page
   * the copy held and asked again against the conversation's last reading of it (`wishOf`). A write
   * in the design's folder is a person's where the canvas wrote it, else nobody's (a hand outside the
   * canvas, an agent that wrote there all the same): diffed against the page the folder held, it
   * takes and sets nothing of anybody's. What a person changed since the copy was last put in stands
   * against the write, and what that kept out is said once, with what puts the write's wording in.
   * Each file read ends in one of three ways (`FileEnd`); `putRight`: the files whose end was a
   * refusal, which the design's folder is put right for.
   */
  const takeOwn = (
    name: string,
    record: DesignRecord,
    files: Iterable<string>,
    by?: DesignBy,
    copy?: string,
    /** A copy's file a put-in moved aside, written into since: a write on the page it held then. */
    aside?: { readonly at: string; readonly on: Held },
    /**
     * A write whose base only its call's end can say is decided now: at a name a put-in brought
     * that its conversation never saw (`looksOwed`), or in the design's folder what the law kept
     * out of (`folderOwed`). Not deciding, while its turn is at work it waits for that end.
     */
    decides = false,
    /** The files the call that decides changed where they stand (`DesignLooks.part`). */
    inPlace: ReadonlySet<string> = NO_NAMES,
    /** Its own writes that met a removal they could not know of, taken again (`metRemoval`). */
    remake: ReadonlySet<string> = NO_NAMES,
  ): Effect.Effect<
    { readonly record: DesignRecord; readonly putRight: ReadonlySet<string> },
    DesignGitError | PlatformError.PlatformError
  > =>
    Effect.gen(function* () {
      const folder = copy === undefined ? folderOf(name) : copyFolderOf(copy, name);
      const me = (yield* options.mate).id;
      const stamp = { seat: me, clock: record.clock + 1 };
      const mine: Array<Mine> = [...record.mine];
      const kept = { ...record.folder };
      const before = { ...record.before };
      const was = copy === undefined ? undefined : record.copies?.[copy];
      // A write in the design's folder by a conversation at work, judged as one in its copy.
      const writer = copy === undefined && by === undefined ? writerOf(name) : undefined;
      /**
       * What a folder writer saw of a page: its whole looks (`writerOf`); a change in place (`sed -i`,
       * a script that reads the file and writes it, an edit) was made on the page as it stood, every
       * step put down there before it.
       */
      const sawOf = (there: string) =>
        writer === undefined ? -1 : inPlace.has(there) ? record.clock : writer.saw(there);
      const inCopy: Record<string, Held> = { ...was?.files, ...was?.coming };
      const known: Record<string, Held> = { ...was?.read };
      const knownAt: Record<string, number> = { ...was?.readAt };
      const made: Array<OpStep> = [];
      /** What its conversation drew in a copy, for its run to say (`agentDrew`). */
      const draws: Array<AgentDraw> = [];
      /** What people's changes kept out of a copy's write, said once below. */
      /**
       * Its copy's removals that went over a person's step made after the page came into its copy
       * (`takeAwayGoes`): she is told who deleted the page with her change in it.
       */
      const goneOver: Array<DesignClash> = [];
      const keptOut: Array<
        DesignAside & { readonly who: ReadonlyArray<DesignBy>; readonly step?: DesignStamp }
      > = [];
      const putRight = new Set<string>();
      /** What a folder write of a conversation with a copy kept out: said at its next words. */
      const folderKept = new Map<string, Record<string, KeptWord>>();
      const owedAt = `${copy}${COPY_KEY}${name}`;
      /** Its names that wait for its call's end (`looksOwed`), as this take leaves them. */
      const owed = new Set(copy === undefined ? [] : (looksOwed.get(owedAt) ?? []));
      const steps = [...record.log, ...record.theirs, ...record.mine];
      /** Each name's page in a copy (`DesignCopy.pages`), as this take leaves it. */
      const pages: Record<string, string> = { ...was?.pages };
      /** The copy's pages this take wrote: seen by their conversation from now on. */
      const wroteHere = new Set<string>();
      const notIn: Record<string, KeptWord> = { ...was?.kept };
      /** The page each name of the design holds now, as the record folds it; asked once. */
      let keys: ReadonlyMap<string, string | null> | undefined;
      const keysNow = Effect.suspend(() =>
        keys !== undefined
          ? Effect.succeed(keys)
          : Effect.tap(keysOf(record), (now) => Effect.sync(() => (keys = now))),
      );
      /** The step that last took a name's page away, with whose it was. */
      const dropOf = (file: string) =>
        [...record.log, ...record.theirs, ...record.mine].findLast(
          ({ step }) => step.file === file && step.ops.some((op) => op.op === "drop"),
        );
      /** Whose taking away a conversation is told: a person by name, an agent as `agentCalled`. */
      const dropTold = (one: (typeof steps)[number]) =>
        "by" in one && one.by?.kind === "person"
          ? one.by.name
          : agentCalled(one.step.seat.split(".")[0]!, me, matesCalled);
      /**
       * The design's file a conversation's write of `file` in its copy is on: where the page its
       * name means is now; a page it makes where the design holds another page under that name
       * (one it never saw there) is kept apart under a free name.
       */
      const nameOf = (file: string, meant: string | undefined, writes: boolean) =>
        Effect.gen(function* () {
          const now = yield* keysNow;
          const named = nameNow(file, meant, now);
          if (named !== null && named !== file) return named;
          // A page its conversation saw nothing of (a put-in brought it after its copy was made, and
          // it never read or wrote it, or made at the name since its last put-in, the page its copy
          // holds there taken away) is no page it writes on: what it writes at that name is a page
          // of its own, at a free name.
          const key = now.get(file);
          const madeSince =
            key != null &&
            (inCopy[file]?.id ?? null) !== null &&
            steps.some(
              ({ step, ...one }) =>
                !("conversation" in one && one.conversation === copy) &&
                step.file === file &&
                step.clock > (was?.at ?? Infinity) &&
                step.ops.some((op) => op.op === "make") &&
                pageKeyOf(file, step, [step]) === key,
            );
          // A change where it stands (a running call said so at its start, or its end did) was
          // made on the page as it stood: seen, as `sawOf` takes it, whoever decides first.
          const seen =
            meant !== undefined ||
            inPlace.has(file) ||
            (!(was?.given ?? []).includes(file) && !madeSince);
          const makes = named === null || (inCopy[file]?.id ?? null) === null || !seen;
          return writes && makes && now.has(file) && now.get(file) !== meant
            ? freeName(file, new Set(now.keys()))
            : file;
        });

      /**
       * Where its copy moved a page it took away in this take: another file of the take holding
       * the page as the copy held it, or a file new to the copy holding half its words or more,
       * edited on the way (`alike`); the likest. None for a page no file of the take carries on.
       */
      const movedOn = (file: string) =>
        Effect.gen(function* () {
          const held = was?.files[file] ?? inCopy[file];
          if (copy === undefined || was === undefined || held === undefined || held.id === null)
            return Option.none<string>();
          const before = yield* contentOf(file, held.id);
          const likeness = yield* Effect.forEach(
            [...new Set(files)].filter(
              (other) => other !== file && designFileKind(other) === designFileKind(file),
            ),
            (other) =>
              Effect.map(readNow(folder, other), (read) => ({
                other,
                much:
                  read?.id === held.id
                    ? 1
                    : was.files[other] === undefined && read?.text != null && before !== null
                      ? alike(before, read.text)
                      : 0,
              })),
          );
          const likest = likeness
            .filter(({ much }) => much >= SAME_ELEMENT)
            .toSorted((a, b) => b.much - a.much)[0];
          return likest === undefined ? Option.none<string>() : Option.some(likest.other);
        });
      /** How the take of one file that reads ends: decided here alone, acted on below alone. */
      const endOf = (
        file: string,
        /** The design's file the write is on: `file`, or where the page its name means is now. */
        there: string,
        now: { readonly id: string | null; readonly text: string | null },
        person: DesignBy | undefined,
        /** The page its name means is gone: the write makes it anew. */
        gone: boolean,
        /** The step of another conversation that took that page away: said once. */
        back: { readonly step: OpStep } | undefined,
      ): Effect.Effect<FileEnd, DesignGitError | PlatformError.PlatformError> =>
        Effect.gen(function* () {
          let on: ReadonlyArray<Held>;
          if (aside !== undefined) on = [aside.on];
          else if (was === undefined) {
            const found = folderFile(againstFolder(name, record), file, now.id);
            if (found._tag !== "written") return UNCHANGED;
            on = fromDisk.has(name) ? found.on : found.on.slice(0, 1);
          } else {
            const held = inCopy[file];
            if ((held?.id ?? null) === now.id && !remake.has(file)) return UNCHANGED;
            // What was coming when the Mate stopped is there: put in, no write.
            if (was.coming?.[file]?.id === now.id) return UNCHANGED;
            // Its page under another name now: the write is on that page as it last knew it.
            on = [
              (gone ? undefined : there === file ? held : known[file]) ?? { id: null, ids: [] },
            ];
          }
          const page = on[0]!;
          // A conversation's write in the design's folder is on the page as it saw it: the steps
          // up to then, and its own since (as its copy would hold them).
          const own = ({ step, ...one }: (typeof steps)[number]) =>
            "conversation" in one && one.conversation !== undefined
              ? writer!.conversations.has(one.conversation)
              : writer!.conversation === undefined &&
                step.seat === me &&
                !("by" in one && one.by !== undefined);
          const standing = yield* idTextOf(there, record.folder[there]);
          // A conversation's write in the design's folder is on the page as it saw it, or, edited
          // where it stands (read and written back in place), on the folder's page before it,
          // with what came there since: whichever needs fewer changes.
          const bases =
            was === undefined && writer !== undefined && person === undefined && aside === undefined
              ? [
                  fileNow(
                    there,
                    yield* idTextOf(there, record.project[there]),
                    [
                      ...record.log.filter(({ aside: set }) => set !== true),
                      ...record.theirs,
                      ...record.mine,
                    ]
                      .filter(
                        (one) =>
                          one.step.file === there && (one.step.clock <= sawOf(there) || own(one)),
                      )
                      .map(({ step }) => step),
                  ).file,
                  standing,
                ].flatMap((one) => (one === null ? [] : [one]))
              : yield* Effect.forEach(
                  on.filter(({ id }, _, all) => id !== null || all.every((one) => one.id === null)),
                  (held) => idTextOf(file, held),
                );
          // A base short of ids for its elements is none: the write is said on the page as the
          // design holds it, with the design's ids (what its copy is given at its next put-in).
          const texts = basesNamed(there, bases, standing);
          const first = fewestChanges(there, texts, now.text, stamp);
          // A write in the design's folder that changed nothing of what it was made on, while the
          // bytes are not what the steps hold: the difference against what the steps hold is the
          // write, and the law judges it.
          const fromFold =
            was === undefined &&
            first.ops.length === 0 &&
            now.text !== null &&
            standing !== null &&
            standing.text !== now.text;
          const chosen = fromFold ? fewestChanges(there, [standing], now.text, stamp) : first;
          // A thing the last take kept of what this writer left out, which it now writes again:
          // on the page as the writer was given it, the steps folded up to then.
          const kept = keptLeftOut(there, chosen.on, standing, now.text, was?.at);
          const again =
            kept === null || chosen.on === null || now.text === null
              ? null
              : writtenAgain(
                  there,
                  chosen.on,
                  fileNow(
                    there,
                    yield* idTextOf(there, record.project[there]),
                    [
                      ...laidOf(record.log),
                      ...record.theirs.map(({ step }) => step),
                      ...record.mine.map(({ step }) => step),
                    ].filter((one) => one.file === there && one.clock <= kept.until),
                  ).file,
                  kept.ids,
                  now.text,
                  stamp,
                );
          const { on: base, ops: diffed } = again ?? chosen;
          // A copy's write is its change on what was put in, values set back to older ones too;
          // only another's thing it never saw stays (`wishOf`). What it made itself it has seen,
          // wherever it made it. A page taken away whole is its, as it stood.
          const reading = known[file];
          const madeWith = new Set([...(was?.madeWith?.[file] ?? []), ...(again?.seen ?? [])]);
          const ownStamps = new Set(
            steps.flatMap(({ step, ...one }) =>
              step.file === there && "conversation" in one && one.conversation === copy
                ? [`s:${step.seat}:${String(step.clock)}:`]
                : [],
            ),
          );
          // A change in place in its copy was made on the page as its copy held it: every thing
          // of that page is one it saw, a person's put in since its last whole look too.
          const seenHere = new Set([
            ...(reading?.ids ?? []),
            ...(inPlace.has(file) ? (was?.files[file]?.ids ?? []) : []),
            ...page.ids.filter((id) => ownStamps.has(id.slice(0, id.lastIndexOf(":") + 1))),
          ]);
          const asked =
            was === undefined || now.text === null || gone
              ? { ops: diffed, unsaid: 0 }
              : wishOf(diffed, seenHere, madeWith);
          // A person's step after the page its conversation last knew whole (put in, then shown it
          // whole or written by it), or any where it never knew the page, it never saw: setting
          // words on her thing goes through only after a look since her change, and a put-in is
          // no look. Nothing of the write takes or sets that step.
          // A change in place in its copy (an edit, `sed -i`, a script that reads and writes it) was
          // made on the page as its copy held it: everything that put-in brought is seen.
          const saw =
            was !== undefined
              ? inPlace.has(file)
                ? Math.max(knownAt[file] ?? -1, was.at)
                : (knownAt[file] ?? -1)
              : writer === undefined
                ? -1
                : sawOf(there);
          // Judged by the steps known, and by what the page holds that its last reading did not,
          // where the log no longer reaches back to that reading (`judgedSteps`); a change in place
          // by the page its copy held.
          const onPage = (inPlace.has(file) ? was?.files[file] : undefined) ?? reading;
          const seen = readNamed(
            file,
            gone || onPage === undefined ? null : yield* idTextOf(file, onPage),
          );
          const law =
            was === undefined ? steps : judgedSteps(there, steps, seen && { saw, seen }, standing);
          const during = new Map(
            law.flatMap(({ step, by: hers }): ReadonlyArray<[string, boolean]> =>
              hers?.kind === "person" &&
              step.file === there &&
              ((was === undefined && writer === undefined) || step.clock > saw)
                ? [[stepFileKey(step), true]]
                : [],
            ),
          );
          // The law judges a conversation's write, in its copy or in the design's folder. One there
          // nobody can be named for is an outside one (a hand in the shell): taken whole as it
          // stands, nothing of it refused, unless it changed nothing of what it was made on.
          const judged =
            person === undefined &&
            (was !== undefined || writer !== undefined || fromFold) &&
            standing !== null &&
            now.text !== null
              ? {
                  file: there,
                  saw,
                  sawWhole: saw,
                  during,
                  page: standing,
                  steps: law,
                  after: now.text,
                  said: asked.ops,
                }
              : null;
          const stood = judged === null ? asked.ops : theirsStand(judged);
          // A line's words and the marks the write put in among them go in together or stay out
          // together: a mark whose words were kept out is kept out with them.
          const cutWords = asked.ops.filter(
            (op) => op.op === "runs" && !stood.some((one) => one.op === "runs" && one.id === op.id),
          );
          const cutLines = new Set(cutWords.flatMap((op) => ("id" in op ? [String(op.id)] : [])));
          const cutMarks = new Set(cutWords.flatMap((op) => wordsNamed(op)));
          const ops =
            cutMarks.size === 0
              ? stood
              : stood.filter(
                  (op) =>
                    !(
                      (op.op === "insert" && cutLines.has(op.parent) && cutMarks.has(op.id)) ||
                      // ... or is hers brought back (`theirsStand`), under the id it had.
                      (op.op === "restore" && cutLines.has(op.parent))
                    ),
                );
          // A copy's page holds what it was made on and this write: what its next write was made on.
          const holds =
            was === undefined || page.holds === undefined
              ? undefined
              : ops.length === 0
                ? page.holds
                : holdsSaid([stamp], new Map(), page.holds);
          // What the place holds now: the folder's, these bytes; a copy's, these bytes too, which
          // its conversation knows whole, as it wrote them.
          const held =
            now.id === null || now.text === null
              ? null
              : {
                  id: now.id,
                  ids: idListOf(idsAfter(there, base, diffed, now.text, stamp)),
                  ...(holds === undefined ? {} : { holds }),
                };
          // Said anew by its conversation's agent, the step carries what its page held: every fold
          // lets it stand alone over an earlier one said anew that it never saw.
          const anew =
            was !== undefined &&
            person === undefined &&
            page.holds !== undefined &&
            saysAnew(there, base, ops);
          // What it changed that another agent changed after its reading: its write stands, and it
          // is told whose, once at its next words (a person's the law holds). A page another made
          // anew after its reading (taken away and written again) is theirs as a whole: a value
          // the write sets on a thing that make made changes what they made.
          const VALUES = new Set(["class", "style", "attr", "text", "runs"]);
          const valued = new Set(
            ops.flatMap((op) => (VALUES.has(op.op) && "id" in op ? [String(op.id)] : [])),
          );
          const madeThere = (step: OpStep) =>
            step.ops.some((op) => op.op === "make") &&
            [...valued].some((id) => id.startsWith(`s:${step.seat}:${String(step.clock)}:`));
          const over =
            was === undefined
              ? []
              : steps.flatMap(({ step, ...one }) =>
                  step.file === there &&
                  step.clock > saw &&
                  !("by" in one && one.by?.kind === "person") &&
                  !("conversation" in one && one.conversation === copy) &&
                  (madeThere(step) ||
                    step.ops.some(
                      (op) => VALUES.has(op.op) && "id" in op && valued.has(String(op.id)),
                    ))
                    ? [step.seat.split(".")[0]!]
                    : [],
                );
          const overBy = [...new Set(over.map((mate) => agentCalled(mate, me, matesCalled)))];
          // A page there before that its conversation never read, written: the step names whose
          // things it took (but who asked its turn), told wherever it is heard (`anewHeard`). Who
          // made them before the steps known here is read from the design's saves within a
          // moment; where they do not read in it (a shallow store, a slow disk), the write goes
          // on with those the steps known here name.
          // A change in place is none: it was made on the page its copy held, each thing it took
          // told by name.
          const unread =
            copy !== undefined &&
            was !== undefined &&
            !inPlace.has(file) &&
            isPageFile(there) &&
            page.id !== null &&
            known[file] === undefined &&
            now.text !== null
              ? {
                  over: anewOver(
                    there,
                    ops,
                    [...steps, ...(yield* savedStepsOn(name, record.brought, there))],
                    copy,
                    askersOf(turnWhose.get(copy) ?? []),
                  ),
                }
              : undefined;
          // An agent's write, in its copy or in the folder, over another agent's thing: what the
          // page it was written on held as its writer heard it (`heard`), its own steps too, so the
          // agent whose step that lacks is told (`agentLost`). In place, the page as it stood; a
          // copy's write from its head, its last whole look; a folder's, the steps its look came
          // after.
          const writing = copy ?? writer?.conversation;
          const heard =
            person === undefined &&
            (copy !== undefined || writer !== undefined) &&
            overAgents(there, ops, steps, writing)
              ? holdsSaid(
                  steps
                    .filter(
                      ({ step, ...one }) =>
                        step.file === there &&
                        "conversation" in one &&
                        one.conversation === writing,
                    )
                    .map(({ step }) => step),
                  new Map(),
                  (copy !== undefined
                    ? (inPlace.has(file) ? was?.files[file] : reading)?.holds
                    : inPlace.has(there)
                      ? page.holds
                      : holdsSaid(
                          steps
                            .filter(({ step }) => step.file === there && step.clock <= saw)
                            .map(({ step }) => step),
                        )) ?? [],
                )
              : undefined;
          const take: Taken = {
            there,
            ops,
            held,
            judged,
            standing,
            page,
            ...(anew ? { saw: page.holds } : {}),
            ...(unread === undefined ? {} : { unread }),
            ...(overBy.length === 0 ? {} : { over: overBy }),
            ...(heard === undefined ? {} : { heard }),
          };
          // Its taking a page away goes only where nobody else changed the page after the last
          // put-in brought it to its copy: else the page stands, said once. Moved to another name
          // (what its copy held of it is that name's now), a person's change keeps it too.
          const moved =
            copy !== undefined &&
            now.text === null &&
            page.id !== null &&
            Option.isSome(yield* movedOn(file));
          if (
            copy !== undefined &&
            was !== undefined &&
            now.text === null &&
            standing !== null &&
            !takeAwayGoes(there, steps, was, copy, me, moved)
          )
            return {
              end: "refused",
              ...take,
              ops: [],
              said: yield* saidOf(
                there,
                { ...take, ops: [] },
                null,
                changedSince(there, was.at).filter(
                  (one) => !takeAwayGoes(there, [one], was, copy, me, moved),
                ),
              ),
            };
          // A page another conversation took away, made again by this one's write: it stands
          // again, and that is said once.
          if (back !== undefined && ops.length > 0) {
            const own = yield* options.mate;
            return {
              end: "steps",
              ...take,
              said: {
                who: [own],
                step: { seat: back.step.seat, clock: back.step.clock },
                theirs: "",
                mine: now.text ?? "",
              },
            };
          }
          // The law put part of the write aside, or the write set back what its conversation read
          // before: kept out, said where its writer is named.
          const cut = ops.length !== asked.ops.length || ops.some((op, at) => op !== asked.ops[at]);
          // Whose steps stand: her things the law kept, and what changed the things the write lost
          // since its conversation last saw the page.
          const lost = new Set(
            diffed.flatMap((op) => (ops.includes(op) || !("id" in op) ? [] : [String(op.id)])),
          );
          const standers = [
            ...(judged === null ? [] : takenBy(judged).map(({ mine: hers }) => hers)),
            ...(was === undefined
              ? []
              : changedSince(there, knownAt[file] ?? -1).filter(({ step }) =>
                  step.ops.some((op) => "id" in op && lost.has(String(op.id))),
                )),
          ];
          if (cut || asked.unsaid > 0)
            return {
              end: "refused",
              ...take,
              said: yield* saidOf(there, take, now.text, standers),
            };
          if (ops.length > 0) return { end: "steps", ...take, said: null };
          // No step and nothing kept out. In the design's folder, bytes that are not what the steps
          // hold and that no step carries are kept out whole, and the folder is put right; nothing
          // seen differs, so nothing is said.
          if (was === undefined && now.text !== (standing?.text ?? null))
            return {
              end: "refused",
              ...take,
              said: yield* saidOf(there, take, now.text, standers),
            };
          yield* Effect.logWarning("A write changed nothing of what it was made on", {
            design: name,
            file,
            on: base === null ? null : contentId(encoder.encode(base.text)),
            hand: person === undefined ? (copy === undefined ? "nobody" : "agent") : "person",
          });
          return { end: "same", held } satisfies FileEnd;
        });
      /**
       * What a refusal says, once, with the press that puts the write's wording in: only where
       * something written does not stand and could be seen (`refusalSaid`), naming whose steps
       * stand against it (`standers`, `whoseStep`) and the latest of them, by which a canvas says
       * one write once.
       */
      const saidOf = (
        file: string,
        { ops, standing }: Pick<Taken, "ops" | "standing">,
        text: string | null,
        standers: ReadonlyArray<{ readonly step: OpStep; readonly by?: DesignBy }>,
      ) =>
        Effect.gen(function* () {
          if (standing === null) return null;
          const stands =
            ops.length === 0 ? standing : fileNow(file, standing, [{ ...stamp, file, ops }]).file;
          if (!refusalSaid(file, stands, text, stamp)) return null;
          const own = yield* options.mate;
          const nameOf = (mate: string) =>
            mate === own.id ? own.name : (matesCalled.get(mate) ?? "Another Mate");
          // What the log no longer knows the hand of is said without a name.
          const named = standers.filter(({ step }) => step.seat !== UNSEEN_SEAT);
          const who = named.map((one) => whoseStep(one, nameOf));
          const latest = named.reduce<OpStep | undefined>(
            (last, { step }) => (last === undefined || last.clock < step.clock ? step : last),
            undefined,
          );
          return {
            who: [
              ...new Map(
                who.map((one) => [`${one.kind}\n${one.id}\n${one.mate ?? ""}`, one]),
              ).values(),
            ],
            ...(latest === undefined ? {} : { step: { seat: latest.seat, clock: latest.clock } }),
            theirs: stands?.text ?? "",
            mine: text ?? "",
          };
        });
      /** The steps on a design's file after a conversation last saw it, of anybody else. */
      const changedSince = (there: string, since: number) =>
        steps.filter(
          ({ step, ...one }) =>
            step.file === there &&
            step.clock > since &&
            !("conversation" in one && one.conversation === copy),
        );
      /** What the steps of a take make: this Mate's step, its draw, and her things it took. */
      const stepOf = (
        now: { readonly text: string | null },
        { there: file, ops, judged, standing, page, saw, unread, heard }: Taken,
        person: DesignBy | undefined,
      ) =>
        Effect.gen(function* () {
          if (ops.length === 0) return;
          const step = {
            ...stamp,
            file,
            ops,
            ...(saw === undefined ? {} : { saw }),
            ...(unread === undefined ? {} : { unread }),
            ...(heard === undefined ? {} : { heard }),
          };
          // A step it could not keep is not taken: its agent is told, the design's page stands.
          if (!(yield* admits(name, step))) {
            const key = copy === undefined ? null : (yield* keysNow).get(file);
            if (key != null)
              notIn[key] = {
                ...(notIn[key] ?? { who: [], cut: false, removal: false }),
                untaken: true,
              };
            return;
          }
          made.push(step);
          if (copy !== undefined && file !== MANIFEST_FILE)
            draws.push({
              design: name,
              file,
              how: now.text === null ? "removed" : page.id === null ? "added" : "changed",
              at: yield* Clock.currentTimeMillis,
              conversation: copy,
            });
          if (
            judged !== null &&
            standing !== null &&
            now.text !== null &&
            (was !== undefined || writer !== undefined)
          ) {
            // A take whose record was not kept (a frame told again) is made again with the same
            // stamp: what it took of hers is waiting to be told already, and is told once.
            const overKey = ({ mine: hers, op, by: one }: LostHere) =>
              `${stepFileKey(hers.step)}\n${String(hers.step.ops.indexOf(op))}\n${one?.seat}:${String(one?.clock)}`;
            const waiting = new Set((untoldOver.get(name) ?? []).map(overKey));
            untoldOver.set(name, [
              ...(untoldOver.get(name) ?? []),
              ...takenBy({ ...judged, said: ops })
                .flatMap(({ mine: hers, op, gone }): ReadonlyArray<LostHere> =>
                  // A person at another Mate is told there, by this step's coming (`changedAfter`).
                  hers.by?.mate === me
                    ? [{ mine: hers, op, by: stamp, after: gone ? "gone" : "both" }]
                    : [],
                )
                .filter((one) => !waiting.has(overKey(one))),
            ]);
          }
          // A conversation's step taken here: the design goes in with its Draft. Credited only to
          // a conversation that named the design (`namedBy`).
          const drew = copy ?? writer?.namedBy;
          if (drew !== undefined && person === undefined) drawnIn.set(name, drew);
          mine.push({
            step,
            ...(person === undefined ? {} : { by: { ...person, mate: me } }),
            ...(drew === undefined ? {} : { conversation: drew }),
            at: yield* Clock.currentTimeMillis,
          });
        });

      /** Whose steps stand against its write, as its conversation is told them. */
      const toldNames = (who: ReadonlyArray<DesignBy>) =>
        // A Mate no record here names (a page with no hand known) is nobody to name.
        who.flatMap((one) =>
          one.kind !== "mate"
            ? [one.name]
            : one.id === me
              ? [OWN_CONVERSATION]
              : matesCalled.has(one.id)
                ? [one.name]
                : [],
        );
      /** Whose newer values its write changed, said at its next words, once a page. */
      const toldOver = ({ there, over }: Taken) =>
        Effect.gen(function* () {
          if (copy === undefined || over === undefined) return;
          const key = (yield* keysNow).get(there);
          if (key == null) return;
          const before = notIn[key];
          notIn[key] = {
            ...(before ?? { who: [], cut: false, removal: false }),
            over: [...new Set([...(before?.over ?? []), ...over])],
          };
        });
      for (const file of new Set(files)) {
        const now = yield* readNow(folder, file, aside?.at);
        const hand = drawn.get(name)?.get(file);
        const person =
          was !== undefined || now === null
            ? undefined
            : (by ??
              (hand?.id === now.id
                ? [...hand.by.values()].findLast((one) => one.kind === "person")
                : undefined));
        const place =
          aside?.on ??
          (was === undefined ? againstFolder(name, record).folder[file] : inCopy[file]);
        // Being written, so it does not read: a file that did not read, or a page left with nothing
        // in it, its writer's text still to come (as in `readFolder`). Not taken (no end), never
        // written over: read again at its next change.
        if (
          now === null ||
          (person === undefined && now.text !== null && unfinishedWrite(file, now.text, place))
        )
          continue;
        // A web page an agent saved (`savedWebPage`) is never a page of the design: not taken,
        // left where it lies, and its agent told once by its contents. Written over a page of
        // the design, that page stands as it was and the write is told as not taken.
        const web =
          person === undefined && now.text !== null && isPageFile(file)
            ? savedWebPage(now.text)
            : null;
        if (web !== null) {
          const once = `${copy ?? ""}\n${name}\n${file}\n${now.id ?? ""}`;
          const to = copy ?? writer?.conversation;
          if (!webTold.has(once) && to !== undefined && record.copies?.[to] !== undefined) {
            webTold.add(once);
            const word: KeptWord = {
              who: [],
              cut: false,
              removal: false,
              web: {
                page: file,
                why: record.folder[file] === undefined ? null : web,
                ...(copy === undefined ? { folder: true as const } : {}),
              },
            };
            if (copy !== undefined) notIn[`web:${file}`] = word;
            else folderKept.set(to, { ...folderKept.get(to), [`web:${file}`]: word });
          }
          continue;
        }
        // A conversation's name means the page it last saw or wrote under it (`nameNow`).
        const meant = was?.pages?.[file];
        // Written at a name whose page a put-in brought it and it never saw: whether the write was
        // made on that page (read, or changed where it stands) only its call's end says. Until
        // then, while its turn is at work, it is not taken.
        const waits = !decides && copy !== undefined && atWork.has(copy);
        if (
          copy !== undefined &&
          was !== undefined &&
          aside === undefined &&
          now.text !== null &&
          isPageFile(file) &&
          meant === undefined &&
          (was.given ?? []).includes(file) &&
          waits
        ) {
          owed.add(file);
          continue;
        }
        // Gone while its write there waited: that write never went in, so its removal (an `rm`, a
        // `mv` on) is of its own page and takes nothing of the page standing at the name, which
        // comes into its copy again at the next put-in and is said as any removal refused.
        if (copy !== undefined && now.text === null && owed.has(file)) {
          if (waits) continue;
          owed.delete(file);
          const key = (yield* keysNow).get(file);
          const last = steps.findLast(({ step }) => step.file === file);
          if (key != null)
            notIn[key] = keptJoin(
              notIn[key],
              last === undefined
                ? []
                : toldNames([whoseStep(last, (mate) => matesCalled.get(mate) ?? "Another Mate")]),
              true,
            );
          delete inCopy[file];
          delete known[file];
          delete knownAt[file];
          delete pages[file];
          continue;
        }
        owed.delete(file);
        // A write into what a put-in set aside is on the page the copy held then; one that held no
        // page there (a new page underway) makes its own, kept apart where another's stands now.
        const there =
          was === undefined ||
          !isPageFile(file) ||
          (aside !== undefined && aside.on.id !== null && meant === undefined)
            ? file
            : yield* nameOf(file, meant, now.text !== null);
        // The copy's page under this name is no page of the design now: the page its name means
        // is gone, or the page it holds there was taken away since it came into its copy. A write
        // there is on no page of the design, as a new page's is (`nameOf`), here at a name free.
        const keysHere = yield* keysNow;
        // Its own write that met a removal it could not know of is on no page either, under its
        // name or, that name taken by a page made since, under a free one (`metRemoval`).
        const drop =
          remake.has(file) ||
          (there === file &&
            (meant !== undefined
              ? nameNow(file, meant, keysHere) === null
              : copy !== undefined &&
                was !== undefined &&
                aside === undefined &&
                now.text !== null &&
                isPageFile(file) &&
                (inCopy[file]?.id ?? null) !== null &&
                !keysHere.has(file)))
            ? dropOf(file)
            : undefined;
        // Written whole after an agent took it away, it is a page of its own at that name. Taken
        // away by a person, hers stands; changed where it stood (which only the call's end says),
        // the page gone is not brought back: the write does not go in, it is said, and kept
        // beside, as a refused write is (`keptOut`).
        if (drop !== undefined && copy !== undefined && was !== undefined && now.text !== null) {
          const hers = drop.by?.kind === "person";
          if (!hers && waits && backSaid(drop) && !remake.has(file)) {
            owed.add(file);
            continue;
          }
          if (hers || (backSaid(drop) && inPlace.has(file))) {
            notIn[`gone:${file}`] = {
              ...(notIn[`gone:${file}`] ?? { who: [], cut: false, removal: false }),
              wroteGone: { by: dropTold(drop), page: file, stands: false },
            };
            keptOut.push({
              file,
              who: [whoseStep(drop, (mate) => matesCalled.get(mate) ?? "another Mate")],
              step: { seat: drop.step.seat, clock: drop.step.clock },
              theirs: "",
              mine: now.text,
            });
            // Its copy holds its write until the next put-in takes the page away there too.
            inCopy[file] = { id: now.id!, ids: [] };
            delete known[file];
            delete knownAt[file];
            delete pages[file];
            continue;
          }
        }
        const back = backSaid(drop) ? drop : undefined;
        // Kept apart at a name free in the design (`nameOf`): no page stands there, so the write
        // makes its own page there, never steps on the page its copy last knew, which stand on
        // nothing.
        const free = there !== file && record.folder[there] === undefined;
        const end = yield* endOf(file, there, now, person, back !== undefined || free, back);
        // Its page made anew where an agent took it away: said at its next words, by the page.
        if (back !== undefined && copy !== undefined && end.end === "steps" && now.text !== null) {
          const key = pageKeyOf(end.there, stamp, [{ ...stamp, file: end.there, ops: end.ops }]);
          const was = back.step.ops.find((op) => op.op === "drop");
          const to =
            was?.op !== "drop"
              ? undefined
              : steps.find(
                  ({ step }) =>
                    step.seat === back.step.seat &&
                    step.clock === back.step.clock &&
                    step.file !== file &&
                    step.ops.some((op) => op.op === "make" && op.text === was.was),
                )?.step.file;
          if (key !== null)
            notIn[key] = {
              ...(notIn[key] ?? { who: [], cut: false, removal: false }),
              wroteGone: {
                by: dropTold(back),
                page: file,
                ...(to === undefined ? {} : { to }),
                stands: true,
              },
            };
        }
        switch (end.end) {
          case "same":
            break;
          case "steps": {
            yield* stepOf(now, end, person);
            if (end.said !== null) keptOut.push({ file: end.there, ...end.said });
            yield* toldOver(end);
            const hers =
              copy !== undefined && was !== undefined && now.text === null
                ? changedSince(end.there, was.at).flatMap(({ by: hand }) =>
                    hand?.kind === "person" ? [hand] : [],
                  )
                : [];
            if (hers.length > 0)
              goneOver.push({
                file: end.there,
                of: "all",
                label: "",
                kind: "gone",
                who: [yield* options.mate],
                lost: [...new Map(hers.map((one) => [one.id, one])).values()],
              });
            break;
          }
          case "refused":
            // Kept out of its write in its copy while its turn is at work: whether the write changed
            // the page where it stood (`inPlace`) only its call's end says; it waits for that.
            if (
              copy !== undefined &&
              waits &&
              aside === undefined &&
              now.text !== null &&
              isPageFile(file)
            ) {
              owed.add(file);
              continue;
            }
            // Kept out of a write in the design's folder by a conversation at work: whether it was
            // made on the page as it stood (a change in place) only its call's end says; until
            // then nothing of it is taken and the folder is left as written.
            if (
              copy === undefined &&
              !decides &&
              writer !== undefined &&
              [...writer.conversations].some((one) => atWork.has(one))
            ) {
              folderOwed.set(
                name,
                new Set([...(folderOwed.get(name) ?? []), ...writer.conversations]),
              );
              continue;
            }
            // What the law let through is steps as any; the folder is put right for the rest.
            yield* stepOf(now, end, person);
            yield* toldOver(end);
            putRight.add(end.there);
            if (end.said !== null) keptOut.push({ file: end.there, ...end.said });
            // Its conversation is told at its next words, once a page, the names joined.
            const key = (yield* keysNow).get(end.there);
            // A removal that is its move (the page as its copy held it written under another name in
            // the same write) against another agent's write of the old name is no removal kept: the
            // move stands, and the page at the old name is that agent's, made there again after it
            // moved it. Against a person's change, her page stands at the name, said as before.
            const movedTo =
              copy !== undefined &&
              now.text === null &&
              end.said !== null &&
              end.said.who.every((one) => one.kind !== "person")
                ? yield* movedOn(file)
                : Option.none<string>();
            if (copy !== undefined && end.said !== null && key != null)
              notIn[key] = Option.isSome(movedTo)
                ? {
                    ...(notIn[key] ?? { who: [], cut: false, removal: false }),
                    remade: {
                      by: toldNames(end.said.who).join(" and "),
                      page: file,
                      to: movedTo.value,
                    },
                  }
                : keptJoin(notIn[key], toldNames(end.said.who), now.text === null);
            // A write in the design's folder by a conversation with a copy: told it at its next
            // words as a write in its copy is, so it never fights what stands blindly.
            if (
              copy === undefined &&
              end.said !== null &&
              key != null &&
              writer?.conversation !== undefined &&
              record.copies?.[writer.conversation] !== undefined
            ) {
              const words = { ...folderKept.get(writer.conversation) };
              words[key] = keptJoin(words[key], toldNames(end.said.who), now.text === null);
              folderKept.set(writer.conversation, words);
            }
            break;
          default:
            return absurd(end);
        }
        // Its removal of a name whose page it wrote under another name (kept apart, `nameOf`)
        // takes that page of its own; another's page standing under the name stays, comes into
        // its copy again at the next put-in, and is said as any removal refused.
        if (copy !== undefined && now.text === null && there !== file) {
          const key = (yield* keysNow).get(file);
          const last = steps.findLast(({ step }) => step.file === file);
          if (key != null) {
            notIn[key] = keptJoin(
              notIn[key],
              last === undefined
                ? []
                : toldNames([whoseStep(last, (mate) => matesCalled.get(mate) ?? "Another Mate")]),
              true,
            );
            delete inCopy[file];
            delete known[file];
            delete knownAt[file];
            delete pages[file];
          }
        }
        // Nothing changed in the place: nothing is recorded of it.
        if (end.held === undefined) continue;
        // What the record names now is kept in git by the bytes that were read: after a restart, or
        // a memory let go, its next write is asked against it there.
        if (now.text !== null && isDesignTextFile(file)) remember(now.text);
        if (now.bytes !== null && isDesignTextFile(file)) yield* git.keepBytes(now.bytes);
        const held = end.held;
        if (was === undefined) {
          delete before[file];
          if (held === null) delete kept[file];
          else kept[file] = held;
        } else if (aside !== undefined) {
          // The copy's file is another now: what its record says of it stands, and the aside's
          // next write is on what was taken here.
          const one = asides.get(aside.at);
          if (one !== undefined && held !== null && held.id !== null)
            asides.set(aside.at, { ...one, on: held, id: held.id });
          // The page it made there is its own: its name in its copy means it, wherever it is kept.
          if (end.end !== "same" && end.ops.some((op) => op.op === "make"))
            pages[file] =
              pageKeyOf(end.there, stamp, [{ ...stamp, file: end.there, ops: end.ops }]) ??
              pages[file]!;
        } else if (held === null) {
          delete inCopy[file];
          delete known[file];
          delete knownAt[file];
          delete pages[file];
        } else {
          inCopy[file] = held;
          known[file] = held;
          // Its own write is no look at what others did there: what it saw of them stays what
          // its last whole look showed (`readAt`), none where it never had one.
          wroteHere.add(file);
          // What its name means now: the page it made, else the page it wrote on.
          const key =
            end.end !== "same" && end.ops.some((op) => op.op === "make")
              ? pageKeyOf(end.there, stamp, [{ ...stamp, file: end.there, ops: end.ops }])
              : (meant ?? (yield* keysNow).get(file) ?? null);
          if (key === null) delete pages[file];
          else pages[file] = key;
        }
      }
      if (made.length > 0) untold.set(name, [...(untold.get(name) ?? []), ...made]);
      if (draws.length > 0) yield* options.agentDrew(draws);
      if (keptOut.length + goneOver.length > 0) {
        const mate = yield* options.mate;
        yield* PubSub.publish(clashed, {
          name,
          clashes: [
            ...keptOut.map(({ file, who, step }) => ({
              file,
              of: "all" as const,
              label: "",
              kind: "both" as const,
              who,
              lost: [mate],
              ...(step === undefined ? {} : { step }),
            })),
            ...goneOver,
          ],
          asides: keptOut.map(({ file, theirs, mine: written }) => ({
            file,
            theirs,
            mine: written,
          })),
        });
      }
      if (copy !== undefined)
        if (owed.size === 0) looksOwed.delete(owedAt);
        else looksOwed.set(owedAt, owed);
      const givenLeft = (was?.given ?? []).filter(
        (file) => inCopy[file] !== undefined && !wroteHere.has(file),
      );
      return {
        putRight,
        record: {
          ...record,
          mine,
          folder: kept,
          before,
          clock: made.length > 0 ? stamp.clock : record.clock,
          // Its folder write's words, kept in its copy's record for its next words.
          ...(folderKept.size === 0
            ? {}
            : {
                copies: Object.fromEntries(
                  Object.entries(record.copies ?? {}).map(([conversation, one]) => {
                    const words = folderKept.get(conversation);
                    return [
                      conversation,
                      words === undefined
                        ? one
                        : copyWith(one, { kept: { ...one.kept, ...words } }),
                    ];
                  }),
                ),
              }),
          ...(copy === undefined || was === undefined
            ? {}
            : {
                copies: {
                  ...record.copies,
                  // What the take did not touch of the copy's record stays as it was.
                  [copy]: copyWith(was, {
                    files: inCopy,
                    read: known,
                    readAt: knownAt,
                    pages: Object.keys(pages).length === 0 ? undefined : pages,
                    kept: Object.keys(notIn).length === 0 ? undefined : notIn,
                    // A page it wrote now is one it has seen.
                    given: givenLeft.length === 0 ? undefined : givenLeft,
                    coming: undefined,
                  }),
                },
              }),
        },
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
   * A design's record where the repository was made again, before anything of it is read: the
   * texts it names may be in no repository. The folder was put down from the project at `brought`
   * and the steps then: folded so again and kept, what the record names that comes back the same
   * is known again; a page that does not is that fold (`unsure`), on which the take keeps only what
   * the folder adds. Where `brought` is not in HQ's history, every page is, on what HQ holds now. A
   * copy keeps what comes back; its other pages are the fold, and what its conversation read of
   * them is let go of: people's changes stand against its writes as unread.
   */
  const refoldAt = (name: string, record: DesignRecord, source: string | null) =>
    Effect.gen(function* () {
      const files = Object.keys(record.folder);
      const copies = Object.entries(record.copies ?? {});
      const known = record.brought === null || (yield* git.holds(record.brought));
      const { record: folded, shown } = yield* foldOf(
        known ? record : yield* bringUp(name, record, source),
        files,
      );
      const ids = [
        record.folder,
        ...copies.flatMap(([, c]) => [c.files, c.read, c.coming ?? {}]),
      ].flatMap((held) => Object.values(held).flatMap(({ id }) => (id === null ? [] : [id])));
      const readable = yield* pastContents([...new Set(ids)]);
      const back = (held: Record<string, Held>) =>
        Object.fromEntries(
          Object.entries(held).filter(([, { id }]) => known && (id === null || readable.has(id))),
        );
      const fold = (held: Record<string, Held>) => ({
        ...Object.fromEntries(
          Object.keys(held).flatMap((file) => (file in shown ? [[file, shown[file]!]] : [])),
        ),
        ...back(held),
      });
      const unsure = new Set(files.filter((file) => !(file in back(record.folder))));
      const next: DesignRecord = {
        ...folded,
        folder: fold(record.folder),
        before: {},
        ...(copies.length === 0
          ? {}
          : {
              copies: Object.fromEntries(
                copies.map(([conversation, { coming, ...copy }]) => {
                  const read = back(copy.read);
                  const kept = back(coming ?? {});
                  return [
                    conversation,
                    {
                      ...copy,
                      files: fold(copy.files),
                      read,
                      readAt: Object.fromEntries(
                        Object.entries(copy.readAt).filter(([file]) => file in read),
                      ),
                      ...(Object.keys(kept).length === 0 ? {} : { coming: kept }),
                    },
                  ];
                }),
              ),
            }),
      };
      yield* keepRecord(name, next);
      refolded.add(name);
      yield* Effect.logWarning(
        "The repository was made again: the design is read as it was put down",
        {
          design: name,
          brought: record.brought,
          inHistory: known,
          unsure: [...unsure],
          copies: copies.map(([conversation]) => conversation),
        },
      );
      // What a copy's conversation wrote meanwhile is read against it now.
      for (const [conversation] of copies) takeAgain(`${conversation}${COPY_KEY}${name}`);
      return { record: next, unsure };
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
      // Judged on the fold of all it knows, the same write's steps before it among them, never on
      // what the folder was last given: a step taken but not put down yet stands in one, not the other.
      return undoneAgain(step, known, yield* idTextOf(step.file, record.project[step.file]));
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
   * A copy's file a put-in moved aside, by its path there: the page the copy held then, and its
   * contents as compared. A writer that held the file open writes into it after the put-in: its
   * next look takes those bytes as a write on that page (`takeCopy`).
   */
  const asides = new Map<
    string,
    {
      readonly conversation: string;
      readonly name: string;
      readonly file: string;
      readonly on: Held;
      readonly id: string;
    }
  >();
  /**
   * The design as its steps leave it put into a conversation's copy: its text files, and every
   * other file the copy left as it was put in (`copyFileEnd`). The record says what
   * comes before the files are written and what is there once they are, so a stop between finds
   * one or the other. Under the design's lock. False where the copy holds what its record does not
   * say (`copyAsRecorded`): a write of its conversation not taken yet, which is taken first.
   * `anew`: the copy went as a whole and is made again, whatever is left of it.
   */
  const putIn = (name: string, conversation: string, anew = false) =>
    Effect.gen(function* () {
      const record = settledHere(name) ?? (yield* recordOf(name));
      const folder = copyFolderOf(conversation, name);
      const was = record.copies?.[conversation];
      const there = yield* readFolder(folder);
      const ours = new Map(
        [...(there?.files ?? NO_FILES)].filter(([file]) => isDesignTextFile(file)),
      );
      // A write or removal its conversation made since the copy was last taken (a process it left
      // running, a turn its agent opened itself while words are on their way), or a page it is
      // still writing: taken first. A copy gone as a whole is made anew.
      const emptied = new Set<string>();
      for (const [file, id] of ours)
        if (
          was !== undefined &&
          id !== (was.files[file]?.id ?? null) &&
          unfinishedWrite(
            file,
            Option.match(yield* fs.readFile(path.join(folder, file)).pipe(Effect.option), {
              onNone: () => "x",
              onSome: (bytes) => decoder.decode(bytes),
            }),
            was.files[file],
          )
        )
          emptied.add(file);
      for (const [file, id] of ours)
        if (
          was !== undefined &&
          id !== (was.files[file]?.id ?? null) &&
          (was.files[file]?.id ?? null) === null &&
          isPageFile(file) &&
          record.folder[file] === undefined &&
          savedWebPage(
            Option.match(yield* fs.readFile(path.join(folder, file)).pipe(Effect.option), {
              onNone: () => "",
              onSome: (bytes) => decoder.decode(bytes),
            }),
          ) !== null
        )
          emptied.add(file);
      // Its texts as recorded; its other files go by their base below (`copyFileEnd`).
      const textsOf = (held: Readonly<Record<string, Held>>) =>
        Object.fromEntries(Object.entries(held).filter(([file]) => isDesignTextFile(file)));
      if (
        was !== undefined &&
        !anew &&
        !copyAsRecorded(
          textsOf(was.files),
          was.coming === undefined ? undefined : textsOf(was.coming),
          ours,
          emptied,
        )
      )
        return false;
      const { shown } = yield* foldOf(record, Object.keys(record.folder));
      // With what each text holds: a write its conversation says the page anew with is marked
      // with what it was made on (`saysAnew`).
      const texts = Object.fromEntries(
        Object.entries(shown).flatMap(([file, held]) =>
          isDesignTextFile(file)
            ? [
                [
                  file,
                  {
                    id: held.id,
                    ids: held.ids,
                    ...(held.holds === undefined ? {} : { holds: held.holds }),
                  },
                ] as const,
              ]
            : [],
        ),
      );
      // A new page it is still writing (empty yet), or a web page it saved (`savedWebPage`), is
      // none of the design's: left where it is.
      const underway = (file: string) =>
        emptied.has(file) && (was?.files[file]?.id ?? null) === null && texts[file] === undefined;
      const textEdits = yield* editsTo(
        folder,
        new Map([...ours].filter(([file]) => !underway(file))),
        filesOf(texts),
      );
      if (textEdits === null) return false;
      // Its files that are no text come in as the design holds them where the copy left them as
      // they were put in (`copyFileEnd`); one it changed since stays as it is, for its take.
      const project = yield* readFolder(folderOf(name));
      const given: Record<string, Held> = {};
      const edits: Array<DiskEdit> = [...textEdits];
      /** Its own pictures the design holds otherwise now: another's took their place, told once. */
      const replaced: Array<readonly [file: string, now: string | null]> = [];
      for (const file of new Set([
        ...(project?.files.keys() ?? []),
        ...(there?.files.keys() ?? []),
        ...Object.keys(was?.files ?? {}),
      ])) {
        // A photo's tiles stay out of an agent's copy: its pages show the photo's flat picture,
        // which it holds; only the photo editor reads the tiles (one photo holds dozens).
        if (
          isDesignTextFile(file) ||
          photoFileKind(file) === "tile" ||
          project?.unread.has(file) ||
          there?.unread.has(file)
        )
          continue;
        const theirs = project?.files.get(file) ?? null;
        const end = copyFileEnd(
          was?.files[file]?.id ?? null,
          there?.files.get(file) ?? null,
          theirs,
        );
        const bytes =
          end !== "give" || theirs === null
            ? null
            : yield* fs.readFile(path.join(folderOf(name), file));
        if (end === "take" || end === "theirs" || (bytes !== null && contentId(bytes) !== theirs)) {
          const held = was?.files[file];
          if (held !== undefined) given[file] = held;
          continue;
        }
        if (end === "give") {
          edits.push({ file, base: null, bytes });
          const base = was?.files[file]?.id;
          if (base !== undefined && was?.took?.[file] === base) replaced.push([file, theirs]);
        }
        if (theirs !== null) given[file] = { id: theirs, ids: [] };
      }
      const brought = { ...given, ...texts };
      // A new copy's conversation was shown none of it whole yet.
      const named = yield* Clock.currentTimeMillis;
      // Its counter moves only with a put-in done: nothing of anybody else's after the last one is
      // in it (`takeAwayGoes`), and one stopped halfway brought what it placed, not all.
      const before = was?.at ?? -1;
      // What each page held as the copy was made: a look at those things for taking them away
      // (`wishOf`), an agent's or nobody's; for a person's (the law's) the making is no look.
      // The pages a put-in brings after the copy was made, as they stand in it now. Its making is a
      // look at what it holds, but not at a page only another's agent made, which no save holds yet.
      const madeByAnotherAgent = (file: string) =>
        [...record.mine, ...record.theirs].some(
          ({ step, ...one }) =>
            step.file === file &&
            step.ops.some((op) => op.op === "make") &&
            !("by" in one && one.by?.kind === "person") &&
            !("conversation" in one && one.conversation === conversation),
        );
      // A name whose page its conversation means stands elsewhere now holds another page: brought.
      const keysThere = was?.pages === undefined ? undefined : yield* keysOf(record);
      const brings = [
        ...new Set([
          ...(was?.given ?? []),
          ...Object.keys(texts).filter((file) =>
            was === undefined
              ? madeByAnotherAgent(file)
              : was.files[file] === undefined ||
                (was.pages?.[file] !== undefined && keysThere?.get(file) !== was.pages[file]),
          ),
        ]),
      ].filter((file) => texts[file] !== undefined);
      const madeWith =
        was === undefined
          ? Object.fromEntries(Object.entries(texts).map(([file, { ids }]) => [file, ids]))
          : was.madeWith;
      // What it put into the design itself that its copy still holds as it put it.
      const tookNow = Object.fromEntries(
        Object.entries(was?.took ?? {}).filter(
          ([file, id]) => !replaced.some(([one]) => one === file) && brought[file]?.id === id,
        ),
      );
      /** Its pages moved aside for a writer that held them open, as each was: kept on record. */
      const setAside: Record<string, Held> = { ...was?.asides };
      /** Of those, new pages still being written: taken from the aside, never left unfinished. */
      const asideNew = new Set<string>();
      const copy = (
        files: Record<string, Held>,
        at: number,
        coming?: Record<string, Held>,
        kept = was?.kept,
        took = was?.took,
      ) =>
        copyWith(was ?? {}, {
          files,
          given: brings.length === 0 ? undefined : brings,
          took: took === undefined || Object.keys(took).length === 0 ? undefined : took,
          asides: Object.keys(setAside).length === 0 ? undefined : { ...setAside },
          read: was?.read ?? {},
          readAt: was?.readAt ?? {},
          kept,
          madeWith,
          at,
          named,
          coming,
        });
      const noted = {
        ...record,
        copies: { ...record.copies, [conversation]: copy(was?.files ?? {}, before, brought) },
      };
      yield* keepRecord(name, noted);
      const placed: Record<string, Held> = { ...was?.files };
      // What went in stands in the record; the rest is the copy's as it was.
      const stopped = Effect.suspend(() =>
        keepRecord(name, {
          ...record,
          copies: { ...record.copies, [conversation]: copy(placed, before) },
        }),
      );
      for (const { file, bytes } of edits) {
        const target = path.join(folder, file);
        const expected = there?.files.get(file) ?? null;
        for (const [at, one] of asides)
          if (one.conversation === conversation && one.name === name && one.file === file)
            asides.delete(at);
        const put = yield* copyPut
          .put(target, bytes, expected)
          .pipe(Effect.tapError(() => stopped));
        // A new page it is still writing was no page of the copy's: what it writes is on none.
        const on = was?.files[file] ?? { id: null, ids: [] };
        // What the copy held, moved aside, waits for a writer of its conversation that held it
        // open, while a turn of it runs; with none running, nobody writes there: it goes now.
        if (put.aside !== null)
          if (atWork.has(conversation) && expected !== null) {
            asides.set(put.aside, { conversation, name, file, on, id: expected });
            setAside[file] = on;
            if (on.id === null) asideNew.add(file);
          } else yield* fs.remove(put.aside).pipe(Effect.ignore);
        if (put._tag === "written") {
          yield* stopped;
          return false;
        }
        const now = brought[file];
        if (now === undefined) delete placed[file];
        else placed[file] = now;
      }
      // A page its conversation left empty or cut open, put in over: said once at its next words.
      const keys = emptied.size === 0 ? undefined : yield* keysOf(record);
      const kept = [...emptied].reduce<Record<string, KeptWord> | undefined>((all, file) => {
        if (asideNew.has(file)) return all;
        const key = keys?.get(file);
        return key == null
          ? all
          : {
              ...all,
              // Nothing else said of it yet: no names, no cut, no removal kept.
              [key]: { ...(all?.[key] ?? { who: [], cut: false, removal: false }), emptied: true },
            };
      }, was?.kept);
      // Its page said anew that a later one said anew took the place of (`saysAnew`): said once,
      // by whom, at the put-in that brings that page in place of its own.
      const madeBy = ({ ops, saw }: OpStep) =>
        saw === undefined ? [] : ops.flatMap((op) => (op.op === "insert" ? insertedIds(op) : []));
      const steps = [...record.log, ...record.theirs, ...record.mine];
      const own = (yield* options.mate).id;
      const itsOwn = (one: (typeof steps)[number]) =>
        "conversation" in one && one.conversation === conversation;
      let told = kept;
      for (const [file, { ids }] of Object.entries(texts)) {
        const had = new Set(was?.files[file]?.ids ?? []);
        const stands = new Set(ids);
        const on = (one: (typeof steps)[number], where: ReadonlySet<string>) =>
          one.step.file === file && madeBy(one.step).some((id) => where.has(id));
        if (!steps.some((one) => itsOwn(one) && on(one, had) && !on(one, stands))) continue;
        const by = steps.filter((one) => !itsOwn(one) && on(one, stands) && !on(one, had));
        const key = by.length === 0 ? null : ((keys ?? (yield* keysOf(record))).get(file) ?? null);
        if (key === null) continue;
        const names = by.map(({ step }) => agentCalled(step.seat.split(".")[0]!, own, matesCalled));
        const before = told?.[key];
        told = {
          ...told,
          [key]: {
            ...(before ?? { who: [], cut: false, removal: false }),
            replaced: [...new Set([...(before?.replaced ?? []), ...names])],
          },
        };
      }
      // Its own picture another's took the place of in the design: said once, by whose it is now
      // (another conversation here that put it in, a hand known here, else the save that holds
      // it), as this put-in brings that one in.
      for (const [file, now] of replaced) {
        const here = Object.entries(record.copies ?? {}).some(
          ([other, one]) => other !== conversation && now !== null && one.took?.[file] === now,
        );
        const hands: ReadonlyArray<DesignBy> = here
          ? [{ kind: "mate", id: own, name: OWN_CONVERSATION }]
          : handsOn(name, [file]);
        const saved =
          hands.length > 0 || record.brought == null
            ? []
            : // Another's save: this Mate's own may hold it again since, as it stands.
              ((yield* savesOf(record.brought, name, 20))
                .find(
                  (save) =>
                    save.files.includes(file) &&
                    save.by.some((one) => one.kind === "person" || one.id !== own),
                )
                ?.by.filter((one) => one.kind === "person" || one.id !== own) ?? []);
        const names = [...hands, ...saved].map((one) =>
          one.kind === "person"
            ? one.name
            : one.id === own
              ? OWN_CONVERSATION
              : `${one.name}'s agent`,
        );
        const before = told?.[file];
        told = {
          ...told,
          [file]: {
            ...(before ?? { who: [], cut: false, removal: false }),
            replaced: [...new Set([...(before?.replaced ?? []), ...names])],
          },
        };
      }
      yield* keepRecord(name, {
        ...noted,
        copies: {
          ...noted.copies,
          [conversation]: copy(brought, record.clock, undefined, told, tookNow),
        },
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
  /**
   * The design put together (`putTogether`) and put down: the record first, then the folder. A
   * write somebody beat sets the record back to what the folder holds. Null then. A page made
   * here under a name another's took first (a save, or an earlier make heard) goes to a free one
   * first (`namedApart`); `moved` tells each such file where it was.
   */
  const putDown = (
    name: string,
    ours: DesignFiles,
    held: DesignRecord,
    /**
     * `unread`: files there that do not read: the folder is never written there, the record keeps
     * them. `refill`: the folder went with everything around it, so what it lacks was not taken
     * away and is written again. `over`: pages there that have not read for `UNREAD_WAITED_MS`, by
     * their contents now: no write, written over from the steps (`ours` holds them so).
     */
    folder: {
      readonly unread: ReadonlySet<string>;
      readonly refill?: boolean;
      readonly over?: ReadonlyMap<string, string>;
    },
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
        // A page written over is, to the record, the page it last knew there: what it falls back to
        // if the write does not land, never the bytes that did not read (no ids: a take on them
        // would find the whole page new).
        if (id !== null && folder.over?.get(file) === id) return record.folder[file] ?? null;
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
        yield* keepRecord(name, next, undefined, letGo);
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
        keepRecord(name, { ...next, folder: folderNow, before: {} }, undefined, letGo),
      );
      if (!wrote) return null;
      fromDisk.delete(name);
      return { put, record: next, see, moved };
    });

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
      yield* Effect.logWarning("A design says saving and no save comes", {
        design: name,
        seconds: Math.round((now - since) / 1000),
        steps: (record?.mine ?? []).map(({ step }) => ({
          step: `${step.seat}:${step.clock}`,
          file: step.file,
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
      return { after: [], logged: [], came: [] };
    const seen = lastSteps.get(name) ?? {
      last: new Map(),
      live: new Set<string>(),
      logged: null,
    };
    lastSteps.set(name, seen);
    const came: Array<CameStep & { readonly conversation?: string }> = [];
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
        ...(one.conversation === undefined ? {} : { conversation: one.conversation }),
        at: one.at,
      });
    }
    const logged = came.map(({ step }) => step);
    const end = record.log.at(-1);
    if (end !== undefined) seen.logged = stepFileKey(end.step);
    for (const one of [...record.mine, ...record.theirs]) {
      const key = stepFileKey(one.step);
      if (seen.live.has(key)) continue;
      seen.live.add(key);
      came.push({
        step: one.step,
        ...(one.by === undefined ? {} : { by: one.by }),
        ...("conversation" in one && one.conversation !== undefined
          ? { conversation: one.conversation }
          : {}),
        at: "at" in one ? one.at : now,
      });
    }
    return { after: changedAfter(seen.last, came, mate, told, now), logged, came };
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
      const came = cameAfter(name, record, at, mate.id, told);
      // An undo of hers a step come in a save keeps from taking hold since: told by it, once,
      // as at the undo's own take. Its page folded only where a come step touches an undone one.
      const own = [
        ...record.log.filter(
          ({ step }) => step.seat === mate.id || step.seat.startsWith(`${mate.id}.`),
        ),
        ...record.mine,
      ];
      const folded = new Map<string, ReadonlyArray<LostOp>>();
      const touched = filesKeptByCome(came.logged, own);
      const known =
        touched.size === 0
          ? []
          : [...laidOf(record.log), ...[...record.mine, ...record.theirs].map((one) => one.step)];
      // Folded as the saves hold the log: a saved typing is not laid again on the saved page.
      const inLog = new Set(laidOf(record.log).map(stepFileKey));
      for (const file of touched) {
        const page = yield* idTextOf(file, record.project[file]);
        folded.set(
          file,
          fileNow(file, page, known, { holds: (step) => inLog.has(stepFileKey(step)) }).lost,
        );
      }
      const fresh = [
        ...untoldLost(lossesToTellNow(put.lost, takenAt, at), told, wasHeard),
        ...came.after,
        ...untoldLost(
          keptByCome(came.logged, own, (file) => folded.get(file) ?? []),
          told,
          wasHeard,
        ),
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
      // A page an agent wrote that its conversation never read: whose things it took is told so,
      // by the writer, a person on her canvas, another conversation here at its next words.
      const anew = anewHeard(
        came.came,
        [...record.log, ...record.mine, ...record.theirs],
        (one) =>
          whoseStep(one, (id) =>
            id === mate.id ? mate.name : (matesCalled.get(id) ?? "Another Mate"),
          ),
        told,
        at,
      );
      const clashes = [
        ...lostNotes(fresh, handOf, nameOf, tookBack, mate),
        ...lostNotes(builtOn, handOf, nameOf, tookBack, mate, true),
        // Written whole, the page is said anew; only changed, every element standing, it is said
        // as changed after her (`wroteWhole`).
        ...anew.flatMap(({ file, who, whole, person }): ReadonlyArray<DesignClash> =>
          person === undefined
            ? []
            : [
                {
                  file,
                  of: "all",
                  label: "",
                  ...(whole
                    ? { kind: "gone" as const, anew: true as const }
                    : { kind: "both" as const, after: true as const }),
                  who: [who],
                  lost: [person],
                },
              ],
        ),
      ];
      // Its own that does not stand, to an agent: at its conversation's next words, where its copy
      // still stands (`agentLost`).
      const agents = agentLost(
        [...fresh, ...builtOn],
        nameOf,
        (one) => {
          const hand = one.by === undefined ? undefined : handOf(one.by);
          return hand === undefined
            ? null
            : hand.kind === "mate" && hand.id === mate.id
              ? OWN_CONVERSATION
              : hand.name;
        },
        (one) =>
          one.over === true
            ? "changed"
            : tookBack(one)
              ? "took back"
              : steps
                    .find((step) => step.seat === one.by?.seat && step.clock === one.by.clock)
                    ?.ops.some((op) => op.op === "delete")
                ? "deleted"
                : "changed",
        (one) =>
          steps.find((step) => step.seat === one.by?.seat && step.clock === one.by.clock)?.heard,
      );
      let words = kept;
      const rewritten = anew.flatMap(({ file, who, whole, conversation }) =>
        conversation === undefined
          ? []
          : [
              {
                file,
                conversation,
                whole,
                by: agentCalled(who.id, mate.id, matesCalled),
              },
            ],
      );
      // A page a conversation here made that another hand deleted, renamed or wrote anew: said to
      // it at its next words, the last of them (`madeGone`).
      /** A step's hand as an agent is told it. */
      const handTold = ({
        step,
        by,
        conversation,
      }: {
        readonly step: OpStep;
        readonly by?: DesignBy;
        readonly conversation?: string;
      }) =>
        by?.kind === "person"
          ? by.name
          : step.seat.split(".")[0] === mate.id
            ? conversation === undefined
              ? "somebody"
              : OWN_CONVERSATION
            : // A Mate known by name since its step was heard is named so.
              `${matesCalled.get(step.seat.split(".")[0]!) ?? by?.name ?? "another Mate"}'s agent`;
      // A page a conversation here took away or moved on, made again at that name by another: said
      // to it at its next words (`remadeAfter`).
      // A page a conversation here had changed, taken away by another: said to it (`goneWith`).
      const along = came.came.some(({ step }) => step.ops.some((op) => op.op === "drop"))
        ? goneWith(
            came.came,
            [...record.log, ...record.mine, ...record.theirs],
            mate.id,
            handTold,
            told,
            at,
          )
        : [];
      const remade = came.came.some(({ step }) => step.ops.some((op) => op.op === "make"))
        ? remadeAfter(
            came.came,
            [...record.log, ...record.mine, ...record.theirs],
            mate.id,
            handTold,
            told,
            at,
          )
        : [];
      const made = came.came.some(
        ({ step }) =>
          step.ops.some((op) => op.op === "drop") ||
          (step.ops.some((op) => op.op === "insert") && step.ops.some((op) => op.op === "delete")),
      )
        ? madeGone(
            came.came,
            [...record.log, ...record.mine, ...record.theirs],
            yield* projectOf(record),
            mate.id,
            handTold,
            (step) =>
              record.log.some(
                (one) =>
                  one.step.seat === step.seat &&
                  one.step.clock === step.clock &&
                  one.step.file === step.file,
              ),
            told,
            at,
          )
        : [];
      if (
        agents.size > 0 ||
        rewritten.length > 0 ||
        made.length > 0 ||
        remade.length > 0 ||
        along.length > 0
      ) {
        const keys = yield* keysOf(kept);
        const copies = { ...kept.copies };
        for (const { conversation, key, word } of along) {
          const copy = copies[conversation];
          if (copy === undefined) continue;
          const was = copy.kept?.[key] ?? { who: [], cut: false, removal: false };
          copies[conversation] = {
            ...copy,
            kept: { ...copy.kept, [key]: { ...was, goneWith: word } },
          };
        }
        for (const { conversation, key, word } of remade) {
          const copy = copies[conversation];
          if (copy === undefined) continue;
          const was = copy.kept?.[key] ?? { who: [], cut: false, removal: false };
          copies[conversation] = {
            ...copy,
            kept: { ...copy.kept, [key]: { ...was, remade: word } },
          };
        }
        for (const { conversation, key, word } of made) {
          const copy = copies[conversation];
          if (copy === undefined) continue;
          const was = copy.kept?.[key] ?? { who: [], cut: false, removal: false };
          copies[conversation] = {
            ...copy,
            kept: {
              ...copy.kept,
              // The last of them, by the name it knows the page by.
              [key]: {
                ...was,
                made: was.made === undefined ? word : { ...word, page: was.made.page },
              },
            },
          };
        }
        for (const { file, conversation, whole, by } of rewritten) {
          const copy = copies[conversation];
          const key = keys.get(file);
          if (copy === undefined || key == null) continue;
          const was = copy.kept?.[key] ?? { who: [], cut: false, removal: false };
          // Written whole, or only changed with its elements standing: said as what it was.
          copies[conversation] = {
            ...copy,
            kept: {
              ...copy.kept,
              [key]: whole
                ? { ...was, replaced: [...new Set([...(was.replaced ?? []), by])] }
                : { ...was, changed: [...new Set([...(was.changed ?? []), by])] },
            },
          };
        }
        for (const [conversation, files] of agents) {
          const copy = copies[conversation];
          if (copy === undefined) continue;
          const notIn: Record<string, KeptWord> = { ...copy.kept };
          for (const [file, losses] of files) {
            const key = keys.get(file);
            if (key == null) continue;
            const was = notIn[key] ?? { who: [], cut: false, removal: false };
            notIn[key] = { ...was, lost: [...(was.lost ?? []), ...losses] };
          }
          copies[conversation] = { ...copy, kept: notIn };
        }
        words = { ...kept, copies };
      }
      // Said and kept as said in one go: a stop (an update's restart) waits for both, so a start
      // after it says nothing twice, however slow the disk. Said first on purpose: a process
      // killed between the two (a crash, no finalizer) says that note once more after its start,
      // where kept first it would never say it at all.
      yield* Effect.uninterruptible(
        Effect.gen(function* () {
          if (clashes.length > 0) yield* PubSub.publish(clashed, { name, clashes, asides: [] });
          if (told.size === Object.keys(toldBefore).length && words === kept) return;
          yield* keepRecord(name, words, toldNow(told, toldBefore, kept.mine, at));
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
      // What it may have missed is in what this settle reads, or asked for anew.
      asked.delete(name);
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
      // Kept by the bytes it was read as: one changed since the read is no longer there to keep, and
      // the next read of it (a take, a look) reads and keeps it anew.
      const keep = (files: DesignFiles) =>
        Effect.forEach(
          [...files].filter(([file, id]) => lastFiles.get(file) !== id && theirs.get(file) !== id),
          ([file, id]) =>
            Effect.gen(function* () {
              const bytes = yield* settledBytes(path.join(folder, file));
              if (bytes !== null && bytes !== "unread" && contentId(bytes) === id)
                yield* git.keepBytes(bytes);
            }),
          { discard: true },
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
          // Where the repository was made again, nothing of the record is read before it is known
          // again (`refoldAt`).
          let unsure: ReadonlySet<string> = NO_NAMES;
          if (waitsForHq(name)) ({ record, unsure } = yield* refoldAt(name, record, source));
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
              known.every((file) => !held.files.has(file) && !held.unread.has(file)));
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
          /**
           * Of a take's own steps past `was` on the pages `on` says, only what adds is taken; what
           * would take away or set back is kept aside and said once.
           */
          const onlyAdds = (taken: DesignRecord, was: number, on: (file: string) => boolean) =>
            Effect.gen(function* () {
              const aside = new Set<string>();
              const mine = taken.mine.flatMap((one, at) => {
                if (at < was || !on(one.step.file)) return [one];
                const ops = one.step.ops.filter((op) => op.op === "insert" || op.op === "make");
                if (ops.length < one.step.ops.length) aside.add(one.step.file);
                return ops.length === 0 ? [] : [{ ...one, step: { ...one.step, ops } }];
              });
              const kept = { ...taken, mine };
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
              return kept;
            });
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
            record = (yield* takeOwn(name, record, namedIn(record, ours))).record;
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
              record = (yield* takeOwn(name, record, namedIn(record, ours))).record;
              // With no record of it, nothing says the folder is newer than the project: only
              // what it adds is taken; what it would take away or set back is kept aside.
              record = yield* onlyAdds(record, was, () => true);
            }
          } else if (!refill) {
            const was = record.mine.length;
            record = (yield* takeOwn(name, record, namedIn(record, ours))).record;
            // A page the record knew is in no repository: the folder is newer than nothing known.
            if (unsure.size > 0) record = yield* onlyAdds(record, was, (file) => unsure.has(file));
          }
          record = yield* bringUp(name, record, source);
          // A page that has not read for UNREAD_WAITED_MS (a writer that died, leaving it empty) is
          // no write: put down as the steps hold it, where it still does not read now; a person's
          // step on it is then in what her canvas is told.
          const over = new Map<string, string>();
          for (const file of held?.unread ?? NO_NAMES) {
            const bytes = yield* settledBytes(path.join(folder, file));
            if (
              bytes === null ||
              bytes === "unread" ||
              record.folder[file] === undefined ||
              !unfinishedWrite(file, decoder.decode(bytes), record.folder[file])
            )
              continue;
            over.set(file, contentId(bytes));
            yield* Effect.logInfo("A page that did not read is put down from the steps", {
              design: name,
              file,
              bytes: bytes.length,
            });
          }
          const put = yield* putDown(
            name,
            over.size === 0 ? ours : new Map([...ours, ...over]),
            record,
            {
              unread: new Set([...(held?.unread ?? NO_NAMES)].filter((file) => !over.has(file))),
              refill,
              over,
            },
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
      // fold made of the project is no work of this Mate's to sign. Every ready step is saved, also
      // where together they change no byte (a bold and its undo): its files then as they were, read
      // only for its steps, listed by no history. So a step of a Mate's own ends in a save, as it
      // ends at every other Mate, which lets it go once that seat goes quiet unsaved; and whatever
      // another's step rests on it stands by that save.
      const { touched, ids } = changedBy({
        saved: put.save,
        files: committed,
        projectFiles: theirs,
        project: kept.project,
      });
      if (ready.length === 0) {
        savedThrough.set(name, passDecided);
        leaveHands(drawn.get(name));
        // Steps of this Mate's own still wait (on another's save): never said as saved.
        if (put.mine.length > ready.length)
          return { _tag: "settled", saved: { _tag: "saving" } } as const;
        if (committed.size === 0) return { _tag: "settled", saved: null } as const;
        const lastSave = tip === null ? NEVER_SAVED : lastDrawn(yield* savesOf(tip, name, 20));
        return { _tag: "settled", saved: lastSave } as const;
      }
      if (remote._tag === "none") {
        savedThrough.set(name, passDecided);
        return { _tag: "settled", saved: { _tag: "waiting", why: remote.why } } as const;
      }

      // Drawn on since this pass was decided: it is saved once they pause.
      if (
        (midway || (drawnAt.get(name) ?? -Infinity) >= passDecided) &&
        !hurried.has(name) &&
        !overdue(unsavedSince(name), passDecided)
      )
        return { _tag: "drawing" } as const;
      hurried.delete(name);
      savedThrough.set(name, passDecided);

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
      // Its own steps to save are `settle`'s to save.
      if (ready.length > 0) return null;
      drawn.delete(name);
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
      const landing = now.landings.find(({ branch }) => landingDesign(branch) === name);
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
          changes.landings.find(({ branch }) => landingDesign(branch) === name)?.number ?? "",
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
        // Made where records were kept before: it was lost, and their texts with it.
        if ((yield* git.open) && records.keptBefore) yield* repositoryAnew;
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
      // A repository made again holds nothing of HQ: nothing is made up of it while HQ is silent.
      // The folders keep what is drawn meanwhile.
      if (remade && !hqSinceRemade) {
        if (looking && !unanswered) hqSinceRemade = true;
        else {
          if (!saidRemade)
            yield* Effect.logWarning(
              "The repository was made again and HQ does not answer: nothing is decided until it does",
            );
          saidRemade = true;
          if (!looking) owe({ look: true });
          return;
        }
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
            // HQ did not answer: each stands as it is known here, waiting for HQ; one not read
            // since the repository was made again waits whole.
            for (const name of heldBack)
              if (!waitsForHq(name)) left.add(name);
              else touchedNames.add(name);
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
        // One span a design a pass takes: what woke the pass, how it ended, what it left due.
        yield* Effect.gen(function* () {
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
            if (yield* ended(name, outcome)) {
              const end = passEndOf(outcome);
              yield* Effect.annotateCurrentSpan({
                "design.end": end,
                "design.tries": tries + 1,
                "design.due": dueAfterPass(end, false),
                ...(outcome._tag === "settled" && outcome.saved?._tag === "waiting"
                  ? { "design.why": outcome.saved.why }
                  : {}),
              });
              ranOut.delete(name);
              break;
            }
            if (tries === MERGE_TRIES) {
              // Drawn on without a pause, here or elsewhere: due again in its own time, once; a
              // second pass that runs out of tries waits for the retry, so HQ is not pushed at on.
              touchedNames.add(name);
              const due = dueAfterPass("again", ranOut.has(name));
              yield* Effect.annotateCurrentSpan({
                "design.end": "again",
                "design.tries": tries + 1,
                "design.due": due,
              });
              if (due === "retry") waiting = true;
              else {
                ranOut.add(name);
                owe({ wrote: yield* Clock.currentTimeMillis, since: unsavedSince(name) });
              }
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
        }).pipe(
          Effect.withSpan("design.pass", {
            attributes: { "design.name": name, "design.woke": passWoke },
          }),
        );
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
      retryMs = retryWait(waiting, unsaved, retryMs);
      unsaved = waiting;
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
              Effect.andThen(repositoryAnew),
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
              retryMs = retryWait(true, unsaved, retryMs);
              unsaved = true;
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
      passWoke = "press";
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
        const branch = landingBranch(name, tip);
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
          passWoke = "press";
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
      passWoke = "press";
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
        passWoke = "press";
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
        passWoke = "press";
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
        for (let tries = 1; ; tries++) {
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
          const branch = designBranch(name);
          const next = afterBringIn(yield* git.push(remote, sha, branch), tries);
          if (next._tag === "refused") return yield* notNow(refusedWords(next.reason));
          if (next._tag === "busy")
            return yield* notNow("Another Mate is saving this design: try again in a moment");
          // Another Mate saved in the same moment: their save is taken in, and main brought in on it.
          if (next._tag === "again") {
            yield* git.fetch(remote, [branch]);
            continue;
          }
          besides.delete(name);
          touchedNames.add(name);
          hurried.add(name);
          passWoke = "press";
          yield* pass(true, false, true);
          return { _tag: "brought-in" } as const;
        }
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
        passWoke = "press";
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
  /**
   * `steps` of this Mate's own told live, with the files as `see` holds them: one change for each
   * run of them by one hand, in their order, as a change names one hand a file.
   */
  const tellSteps = (name: string, again: ReadonlyArray<Mine>, see: ReadonlyMap<string, IdText>) =>
    Effect.gen(function* () {
      if (again.length === 0 || !isLiveName(name)) return;
      const handOf = ({ by }: Mine) => (by?.kind === "person" ? by.id : "");
      const runs: Array<Array<Mine>> = [];
      for (const one of again)
        if (runs.length > 0 && handOf(runs.at(-1)![0]!) === handOf(one)) runs.at(-1)!.push(one);
        else runs.push([one]);
      for (const run of runs) {
        const by = run[0]!.by;
        const writes = yield* Effect.forEach(
          [...new Set(run.map(({ step }) => step.file))],
          (file) =>
            Effect.gen(function* () {
              const text = see.get(file)?.text ?? null;
              const blob = yield* idOf(file, text);
              return {
                path: file,
                before: blob,
                was: text,
                text,
                blob,
                by: by?.kind === "person" ? { userId: by.id, name: by.name } : null,
                steps: run.filter(({ step }) => step.file === file).map(({ step }) => step),
              };
            }),
        );
        const { files } = liveFiles(writes);
        if (files.some(({ ops }) => ops !== undefined))
          yield* options.link.tell({
            type: "design-change",
            design: name,
            seq: Math.max(...run.map(({ step }) => step.clock)),
            files,
          });
      }
    });

  /**
   * What one write left in a design taken as this Mate's own steps, where the person's hand did
   * not already, and told to the other Mates that have it open while HQ carries it (`live`): its
   * steps, with the texts where they fit. Asked under the folder's lock, by whoever wrote, before
   * any canvas is told the write: a text goes out only with the ids its steps gave it.
   */
  /** What `files` of a design hold now against its record: a write to take and tell (`tell`). */
  const writesOf = (
    name: string,
    record: DesignRecord,
    files: Iterable<string>,
    /** The conversation whose copy was written; none: the design's folder. */
    copy?: string,
  ) =>
    Effect.gen(function* () {
      const writes: Array<Omit<LiveWrite, "steps">> = [];
      for (const file of files) {
        const now = yield* readNow(
          copy === undefined ? folderOf(name) : copyFolderOf(copy, name),
          file,
        );
        if (now === null) continue;
        const held = copy === undefined ? record.folder[file] : record.copies?.[copy]?.files[file];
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
  const takeWatched = (
    name: string,
    /** A write the law kept something out of is decided now, not held for its call's end. */
    decides = false,
    /** The files the call that decides changed where they stand. */
    inPlace: ReadonlySet<string> = NO_NAMES,
  ) =>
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
          // A picture or font new or changed here (an agent's, a made one put with no hand).
          const picture = changed.some((file) => !isDesignTextFile(file) && files.has(file));
          if (picture) pictureCame(name);
          if (texts.length < changed.length)
            owe({ wrote: yield* Clock.currentTimeMillis, picture });
          if (texts.length === 0) return;
          // Calls of conversations at work running now that change all of it in place.
          const live = new Set(
            [...running].flatMap(([conversation, by]) =>
              atWork.has(conversation) ? [...(by.get(name) ?? [])] : [],
            ),
          );
          const runs = inPlace.size === 0 && live.size > 0 && texts.every((file) => live.has(file));
          yield* tell(
            name,
            yield* writesOf(name, record, texts),
            false,
            yield* options.link.live,
            undefined,
            undefined,
            decides || runs,
            runs ? live : inPlace,
          );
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
    /** The conversation whose copy was written; none: the design's folder. */
    copy?: string,
    aside?: { readonly at: string; readonly on: Held },
    /** A write that waits for its call's end is decided now (`takeOwn`). */
    decides = false,
    /** The files the call that decides changed where they stand. */
    inPlace: ReadonlySet<string> = NO_NAMES,
    /** Its own writes that met a removal they could not know of, taken again (`metRemoval`). */
    remake: ReadonlySet<string> = NO_NAMES,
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
      const { record: taken, putRight } = yield* takeOwn(
        name,
        record,
        writes.map(({ path: file }) => file),
        undefined,
        copy,
        aside,
        decides,
        inPlace,
        remake,
      );
      if (taken !== record) yield* keepRecord(name, taken);
      // Only a step made here is an act: a canvas's write its steps already took is none again.
      const took = taken.clock !== record.clock;
      if (took) yield* drawnNow(name, yield* Clock.currentTimeMillis);
      // What a canvas is told is the fold of the steps, never the bytes as written. A copy's steps
      // are put down in the design's folder as its Mate's own agent's write, as one in the folder
      // is told (no hand: a canvas offers back what it took of hers); a refusal (`FileEnd`) puts
      // the folder right for what it kept out (her thing the law keeps against a named writer's
      // write, bytes no step carries), now, under the lock the caller holds, before anybody reads
      // it.
      if (took || putRight.size > 0) {
        const folder = folderOf(name);
        const held = yield* readFolder(folder);
        const ours = held?.files ?? NO_FILES;
        const own = yield* options.mate;
        const put = yield* putDown(
          name,
          ours,
          taken,
          { unread: held?.unread ?? NO_NAMES },
          (edits, _, moved) =>
            Effect.map(
              disk.write(
                folder,
                edits,
                copy === undefined ? "project" : null,
                // A copy's write says whose conversation's it is, its hand drawing it on the canvas,
                // and that it is this Mate's: a canvas with no hand of it in sight (its turn over)
                // still names who wrote it.
                copy === undefined
                  ? moved
                  : new Map(
                      edits.map(({ file }) => [
                        file,
                        { ...moved.get(file), conversation: copy, who: [own] },
                      ]),
                    ),
              ),
              (wrote) => wrote._tag === "written",
            ),
        );
        if (put !== null) yield* tellLost(name, put.record, put.put);
        if (put !== null && copy !== undefined) yield* PubSub.publish(putDowns, name);
      }
      // Taken as this Mate's own either way; told live only where HQ carries it.
      if (!live || !isLiveName(name)) return;
      // The steps of the files this write left go with its texts. A step taken is told because it
      // was taken (`untold`), not because a text moved: one of a file the write did not name (a
      // copy's page kept apart or called another name now, a put not written) goes now, with that
      // file's text as the folder holds it. The others fold what they hear by its stamp.
      const paths = new Set(writes.map(({ path: file }) => file));
      const steps = (untold.get(name) ?? []).filter(({ file }) => paths.has(file));
      const rest = (untold.get(name) ?? []).filter(({ file }) => !paths.has(file));
      untold.delete(name);
      if (rest.length > 0) {
        const kept = yield* recordOf(name);
        const see = new Map<string, IdText>();
        for (const file of new Set(rest.map((step) => step.file))) {
          const it = yield* idTextOf(file, kept.folder[file]);
          if (it !== null) see.set(file, it);
        }
        yield* tellSteps(
          name,
          rest.map(
            (step) =>
              kept.mine.find((one) => stepFileKey(one.step) === stepFileKey(step)) ?? { step },
          ),
          see,
        );
      }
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
      // Another Mate asks what it may have missed of the design (just opened there, its link
      // back, a change heard without its steps): this Mate's own unsaved steps of it are told
      // again. What left them since is saved, and reaches it with HQ's move.
      if (asksSteps(change)) {
        yield* tellUnsavedOf(name).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Unsaved steps were not told again to a Mate that asked", {
              design: name,
              cause,
            }),
          ),
        );
        if (change.files.every(({ path: file }) => !isDesignFileName(file))) return;
      }
      // A frame past the last one taken from that run: one told again brings nothing new to ask for.
      const newer = change.seq > (heardFrom.get(sender) ?? 0);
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
      yield* namedByHq(change.mate);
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
          record = (yield* takeOwn(name, record, namedIn(record, ours))).record;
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
      // Written over meanwhile, or heard without its steps: asked again of whoever made them, once
      // for a frame past what was heard of its run (told again, the same file comes without them
      // again, and asking again would only bring it back).
      if (newer && (!written || behind)) yield* askOthers(name);
      if (!written) return;
      heardFrom.set(sender, Math.max(change.seq, heardFrom.get(sender) ?? 0));
      if ((newer && behind) || whole) lookNow(name);
    });
  /** Asks the others for their unsaved steps of a design, once until it is settled again (`asked`). */
  const askOthers = (name: string) =>
    Effect.suspend(() => {
      if (asked.has(name) || !isLiveName(name)) return Effect.void;
      asked.add(name);
      return options.link.tell(askChange(name, recorded.get(name)?.clock ?? 1));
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
        passWoke = "rest";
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
      passWoke = next.looking
        ? "look"
        : writing?.picture !== undefined
          ? "picture"
          : writing !== null
            ? "write"
            : "retry";
      if (!next.midway) writing = null;
      passDecided = now;
      yield* guarded(next.looking, next.midway);
      passedAt = yield* Clock.currentTimeMillis;
      if (next.looking) lookedAt = passedAt;
    }
  });
  yield* Effect.forkScoped(loop);
  // A design said open on a link (opened here, or the link back): what the others hold unsaved of it
  // was told to nobody here, so it is asked for.
  yield* options.link.opened.pipe(
    Stream.runForEach((name) =>
      Effect.suspend(() => {
        asked.delete(name);
        return askOthers(name);
      }),
    ),
    Effect.forkScoped,
  );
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
  // A write to a design's folder a stop cut short leaves nothing staged there.
  yield* disk
    .dropStaged(path.join(options.home, DESIGNS_FOLDER))
    .pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("What a stopped write staged could not go", { cause }),
      ),
    );
  // A put-in a stop cut short leaves no copy's page missing: before any copy is looked at. A page
  // moved aside beside the one put in is judged by its copy's record: as it was moved, it goes;
  // written since, it is its writer's write, taken at its conversation's next take with the
  // rest. One its record cannot tell stays where it is, said.
  const standing = yield* copyPut
    .putBack(path.join(options.home, COPIES_FOLDER))
    .pipe(
      Effect.catchCause((cause) =>
        Effect.as(
          Effect.logWarning("A put-in a stop cut short could not be put back", { cause }),
          [],
        ),
      ),
    );
  for (const { aside: at, target } of standing)
    yield* Effect.gen(function* () {
      const found = designPathOf(target);
      if (found?.conversation === undefined) return;
      const { conversation, name, file } = found;
      const copy = (yield* recordOf(name)).copies?.[conversation];
      // Its record says how it was moved, or a put-in still coming says it was as the copy held it.
      const held =
        copy?.asides?.[file] ?? (copy?.coming === undefined ? undefined : copy.files[file]);
      if (held?.id == null)
        return yield* Effect.logWarning("A page moved aside that no record names stays aside", {
          design: name,
          file,
        });
      const id = contentId(yield* fs.readFile(at));
      if (id === held.id) yield* fs.remove(at);
      else asides.set(at, { conversation, name, file, on: held, id: held.id });
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("A page moved aside could not be judged", { cause }),
      ),
    );
  // Each design the watch saw change is taken in turn; one seen again during its take, once more.
  yield* Queue.take(watched).pipe(
    Effect.flatMap((name) =>
      Effect.suspend(() => {
        owedTakes.delete(name);
        const [conversation, design] = name.split(COPY_KEY);
        return design === undefined
          ? takeWatched(name)
          : disk
              .lockOf(folderOf(design))
              .withPermits(1)(takeCopy(conversation!, design))
              .pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("A conversation's write in its copy was not taken", {
                    design,
                    cause,
                  }),
                ),
              );
      }),
    ),
    Effect.forever,
    Effect.forkScoped,
  );
  // Every copy is taken once at a start: what its agent wrote while the Mate was stopped goes in,
  // and its folder is watched again, a turn that goes on across the start included.
  yield* Effect.gen(function* () {
    const copies = path.join(options.home, COPIES_FOLDER);
    const listed = (folder: string) =>
      fs.readDirectory(folder).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
        }),
      );
    for (const folder of yield* listed(copies)) {
      const found = designPathOf(path.join(copies, folder, DESIGNS_FOLDER, "-"));
      if (found?.conversation === undefined) continue;
      for (const name of (yield* listed(path.join(copies, folder, DESIGNS_FOLDER))).filter(
        isDesignName,
      ))
        takeAgain(`${found.conversation}${COPY_KEY}${name}`);
    }
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logWarning("The conversations' copies could not be taken at the start", { cause }),
    ),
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
     * The copy `conversation` draws `name` in given the design as it stands, where it has one and
     * no call of it writes there now (as words in its turn give one): a file the Mate wrote into the
     * design (a made picture) stands there for the agent's next command, not only at its next words.
     */
    copyGiven: (conversation: string, name: string) =>
      Effect.gen(function* () {
        if (recorded.get(name)?.copies?.[conversation] === undefined) return;
        if (running.get(conversation)?.has(name) === true) return;
        const now = yield* Clock.currentTimeMillis;
        yield* givenNow(conversation, name, now + PUT_IN_BEFORE_WORDS_MS);
      }),
    /**
     * Before words reach the agent of `conversation`: its own copy of each design they name, made
     * where it has none; at a new turn (not `steer`), each copy it has takes what it wrote and is
     * given the design as it stands, so its agent sees people's changes at the message. Answers the
     * designs whose copy stands, what to tell it, and `said`, run once the words went: until then
     * what it is told stays in the record. A copy not made is said; the words go all the same.
     */
    copyFor: (conversation: string, names: ReadonlyArray<string>, steer: boolean) =>
      Effect.gen(function* () {
        // Its turn begins at its words (a steer goes on in it): what each design stood at now.
        if (!steer || !atWork.has(conversation)) beginsWork(conversation);
        for (const name of names.filter(isDesignName)) atWork.get(conversation)!.named.add(name);
        // Copies unused too long, and folders no record holds, go as words come.
        const now = yield* Clock.currentTimeMillis;
        if (!steer)
          yield* copiesGo(
            (one, named) =>
              one !== conversation && (named === undefined || now - named > COPY_KEPT_MS),
          );
        const held = [...recorded].flatMap(([name, record]) =>
          record.copies?.[conversation] === undefined ? [] : [name],
        );
        // A design the words name that nobody has keeps the project's path: no copy of nothing. One
        // not known for a failed read is given its copy, as before.
        const knownOrSaid = (name: string) =>
          designKnown(name).pipe(
            Effect.catchCause((cause) =>
              Effect.as(
                Effect.logWarning("Whether the words' design stands here was not read", {
                  design: name,
                  cause,
                }),
                true,
              ),
            ),
          );
        const named = names.filter(isDesignName).filter((name) => !held.includes(name));
        const known = yield* Effect.filter(named, knownOrSaid);
        const wanted = [...new Set([...known, ...(steer ? [] : held)])];
        // Words that reach its running turn give each other copy the design as it stands now,
        // as words at a turn's start do, but only one that holds no write of its own not taken yet
        // (a call writing it now, or a write that waits for its call's end): that stays as it is.
        const steered = steer
          ? held.filter(
              (name) => !wanted.includes(name) && running.get(conversation)?.has(name) !== true,
            )
          : [];
        // One the words name that is not here: where it comes, if another Mate saved it, and where
        // it is made, if not; its turn holds the designs open, so it comes while the agent works.
        const notHere = named
          .filter((name) => !known.includes(name))
          .map(
            (name) =>
              `There is no design ${name} here yet: one another Mate saved comes into ${PROJECT_HOME}/${DESIGNS_FOLDER}/${name} by itself within seconds while you work, so look there again before you make it there.`,
          );
        const until = now + PUT_IN_BEFORE_WORDS_MS;
        yield* Effect.forEach(wanted, (name) => givenNow(conversation, name, until), {
          discard: true,
        });
        yield* Effect.forEach(
          steered,
          (name) =>
            disk.lockOf(folderOf(name)).withPermits(1)(
              Effect.gen(function* () {
                yield* takeCopy(conversation, name);
                if (!(yield* putIn(name, conversation))) return;
                const held = yield* readFolder(copyFolderOf(conversation, name));
                if (held !== null) copyWatches.add(held.folders);
              }),
            ),
          { discard: true },
        ).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("A copy was not given the design at words in its turn", { cause }),
          ),
        );
        const copied = [...recorded].flatMap(([name, record]) =>
          record.copies?.[conversation] === undefined ? [] : [[name, record] as const],
        );
        // A page its conversation knows by a name the page has no more, which its copy holds under
        // the new one: named to it, and the new name means that page once the words are said. Until
        // then the old name means it (a write of a process left running after its turn); one its copy
        // still holds under the old name (a steer in the turn that kept it apart) waits.
        const renamed = yield* Effect.forEach(copied, ([name, record]) =>
          Effect.gen(function* () {
            const copy = record.copies?.[conversation];
            if (copy?.pages === undefined) return [];
            const keys = yield* keysOf(record);
            // Its own write made the page there while another stood at the name: kept apart.
            const madeHere = (to: string, meant: string) =>
              [...record.log, ...record.mine].some(
                ({ step, ...one }) =>
                  step.file === to &&
                  one.conversation === conversation &&
                  pageKeyOf(to, step, [step]) === meant,
              );
            return Object.entries(copy.pages).flatMap(([from, meant]) => {
              const to = nameNow(from, meant, keys);
              return to === null || to === from || copy.files[to] === undefined
                ? []
                : [
                    {
                      design: name,
                      from,
                      to,
                      meant,
                      apart: keys.get(from) != null && madeHere(to, meant),
                    },
                  ];
            });
          }),
        ).pipe(
          Effect.catchCause((cause) =>
            Effect.as(Effect.logWarning("A copy's pages named apart were not told", { cause }), []),
          ),
        );
        // What it wrote that did not go in: said at these words, and gone from the record once said.
        const told = yield* Effect.forEach(copied, ([name, record]) =>
          Effect.gen(function* () {
            const kept = record.copies?.[conversation]?.kept;
            if (kept === undefined) return { name, kept: {}, lines: [] };
            const keys = [...(yield* keysOf(record))];
            const files = record.copies?.[conversation]?.files ?? {};
            const lines = keptLines(kept, (key) =>
              keptName(key, keys, (file) => files[file] !== undefined),
            );
            return { name, kept, lines };
          }),
        ).pipe(
          Effect.catchCause((cause) =>
            Effect.as(Effect.logWarning("What a copy's write lost was not told", { cause }), []),
          ),
        );
        // The words went: under the design's lock, on the record as it stands then, each page named
        // apart is meant by its new name (where its old name still means it), and each word said
        // leaves the record (one kept or joined since stays for the next words).
        const said = Effect.forEach(copied, ([name]) =>
          disk.lockOf(folderOf(name)).withPermits(1)(
            Effect.gen(function* () {
              const record = recorded.get(name);
              const copy = record?.copies?.[conversation];
              if (record === undefined || copy === undefined) return;
              const moved = renamed
                .flat()
                .filter(
                  ({ design, from, meant }) => design === name && copy.pages?.[from] === meant,
                );
              const wasSaid = told.find((one) => one.name === name)?.kept ?? {};
              const left = Object.entries(copy.kept ?? {}).filter(
                ([key, word]) => wasSaid[key] !== word,
              );
              if (moved.length === 0 && left.length === Object.keys(copy.kept ?? {}).length) return;
              const kept = left.length === 0 ? undefined : Object.fromEntries(left);
              // What it read under the old name it read of that page: it goes with the name.
              const pages = { ...copy.pages };
              const read = { ...copy.read };
              const readAt = { ...copy.readAt };
              for (const { from } of moved) {
                delete pages[from];
                delete read[from];
                delete readAt[from];
              }
              for (const { from, to, meant } of moved) {
                pages[to] = meant;
                const seen = copy.read[from];
                if (seen !== undefined) read[to] = seen;
                const at = copy.readAt[from];
                if (at !== undefined) readAt[to] = at;
              }
              yield* keepRecord(name, {
                ...record,
                copies: {
                  ...record.copies,
                  [conversation]: copyWith(
                    copy,
                    moved.length === 0 ? { kept } : { pages, read, readAt, kept },
                  ),
                },
              });
            }),
          ),
        ).pipe(
          Effect.asVoid,
          Effect.catchCause((cause) =>
            Effect.logWarning("What a copy's words said was not marked said", { cause }),
          ),
        );
        return {
          copied: copied.map(([name]) => name),
          renamed: renamed
            .flat()
            .map(({ design, from, to, apart }) => ({ design, from, to, apart })),
          kept: [...notHere, ...told.flatMap(({ lines }) => lines)],
          said,
        };
      }),
    /**
     * A person draws this design in a conversation's panel (a canvas's write, a step brought back):
     * its Draft is the design's. An agent's drawing counts as its step is taken (`takeOwn`).
     */
    drawingIn: (name: string, conversation: string) =>
      Effect.sync(() => {
        drawnIn.set(name, conversation);
      }),
    /** An agent's call of a conversation named this design: its writes there are judged as its. */
    namedBy: (name: string, conversation: string) =>
      Effect.sync(() => {
        atWork.get(conversation)?.named.add(name);
      }),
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
        // The version it saw, by its bytes: as the folder, the project or a copy held it.
        const id = contentId(encoder.encode(seen));
        const held = [
          record.folder[file],
          record.project[file],
          ...Object.values(record.copies ?? {}).flatMap((copy) => [
            copy.files[file],
            copy.read[file],
          ]),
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
    /**
     * An agent's tool call ended, showing `looks`: a page it was shown whole in its conversation's
     * copy is one it knows as the copy holds it, which is what its later writes are asked against.
     */
    callEnded: (conversation: string, looks: ReadonlyMap<string, DesignLooks>) =>
      // A design it made in its copies' folder is the project's at its call's end.
      Effect.andThen(
        takeInNewOf(conversation),
        Effect.forEach(
          [...looks].filter(
            ([name, one]) =>
              isDesignName(name) &&
              (one.whole.length > 0 || one.wholeAny || one.part.length > 0 || one.partAny),
          ),
          ([name, one]) =>
            disk.lockOf(folderOf(name)).withPermits(1)(
              Effect.gen(function* () {
                const record = recorded.get(name);
                const copy = record?.copies?.[conversation];
                // Shown a page in the design's folder: what its writes there are judged against.
                const working = atWork.get(conversation);
                if (record !== undefined && copy === undefined && working !== undefined) {
                  const seen = working.shown.get(name) ?? new Map<string, number>();
                  for (const file of one.wholeAny ? Object.keys(record.folder) : one.whole)
                    seen.set(file, record.clock);
                  working.shown.set(name, seen);
                }
                if (record === undefined || copy === undefined) return;
                const shown = one.wholeAny ? Object.keys(copy.files) : one.whole;
                // Read in part or whole, a page a put-in brought is seen (`given`): naming it in a
                // list (`ls`) is no read.
                const looked = new Set([
                  ...shown,
                  ...(one.partAny ? Object.keys(copy.files) : one.part),
                ]);
                const given = (copy.given ?? []).filter((file) => !looked.has(file));
                const read = { ...copy.read };
                const readAt = { ...copy.readAt };
                const pages = { ...copy.pages };
                const keys = yield* keysOf(record);
                for (const file of shown) {
                  const held = copy.files[file];
                  if (held === undefined) continue;
                  read[file] = held;
                  readAt[file] = copy.at;
                  // A name shown as the design holds it now means that page from now on.
                  const key = keys.get(file);
                  if (key != null && held.id === record.folder[file]?.id) pages[file] = key;
                }
                yield* keepRecord(name, {
                  ...record,
                  copies: {
                    ...record.copies,
                    [conversation]: {
                      ...copy,
                      read,
                      readAt,
                      ...(Object.keys(pages).length === 0 ? {} : { pages }),
                      given,
                    },
                  },
                });
              }),
            ),
          { discard: true },
        ).pipe(
          // A write that waited for this end (`looksOwed`) is taken on what the call showed.
          Effect.andThen(
            Effect.forEach(
              [...looksOwed.keys()].flatMap((key) => {
                const [one, name] = key.split(COPY_KEY);
                return one === conversation && name !== undefined ? [name] : [];
              }),
              (name) =>
                disk.lockOf(folderOf(name)).withPermits(1)(
                  takeCopy(
                    conversation,
                    name,
                    false,
                    true,
                    new Set(looks.get(name)?.changed ?? []),
                  ),
                ),
              { discard: true },
            ),
          ),
          // A write in the design's folder that waited for this end (`folderOwed`): on what the
          // call changed where it stood.
          Effect.andThen(
            Effect.suspend(() => {
              running.delete(conversation);
              const owedHere = [...folderOwed].flatMap(([name, by]) =>
                by.has(conversation) ? [name] : [],
              );
              for (const name of owedHere) folderOwed.delete(name);
              // What it wrote is taken at its end, on what it changed where it stood: each of its
              // copies its looks name, and each design whose folder it changed in place. A write
              // seen after this is a later call's, which waits for that call's own end (a write in
              // place fires no watch on every system, and a file's time is no clock to judge by).
              // A call that names no design reads no disk.
              const changedOf = (name: string) => new Set(looks.get(name)?.changed ?? []);
              const copies = [...looks.keys()].filter(
                (name) => recorded.get(name)?.copies?.[conversation] !== undefined,
              );
              const folders = new Set([
                ...owedHere,
                ...[...looks].flatMap(([name, one]) =>
                  isDesignName(name) && (one.changed?.length ?? 0) > 0 ? [name] : [],
                ),
              ]);
              return Effect.andThen(
                Effect.forEach(
                  copies,
                  (name) =>
                    disk.lockOf(folderOf(name)).withPermits(1)(
                      takeCopy(conversation, name, false, true, changedOf(name)),
                    ),
                  { discard: true },
                ),
                Effect.forEach([...folders], (name) => takeWatched(name, true, changedOf(name)), {
                  discard: true,
                }),
              );
            }),
          ),
          Effect.catchCause((cause) =>
            Effect.logWarning("What an agent's call was shown was not kept", { cause }),
          ),
        ),
      ),
    /**
     * A call of a conversation runs, its input saying what it changes in place, by design: kept
     * until its end, and what it wrote already, its copy's or in the design's folder, taken on it.
     */
    callRuns: (conversation: string, changes: ReadonlyMap<string, ReadonlyArray<string>>) =>
      Effect.gen(function* () {
        const by = new Map(running.get(conversation) ?? []);
        for (const [name, files] of changes)
          if (isDesignName(name)) by.set(name, new Set([...(by.get(name) ?? []), ...files]));
        running.set(conversation, by);
        for (const name of changes.keys()) {
          if (!isDesignName(name)) continue;
          if (recorded.get(name)?.copies?.[conversation] !== undefined)
            yield* disk.lockOf(folderOf(name)).withPermits(1)(takeCopy(conversation, name));
          yield* takeWatched(name);
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("What an agent's running call changes was not kept", { cause }),
        ),
      ),
    /** A conversation was archived: its copies go, what it wrote there taken first. */
    conversationGone: (conversation: string) => copiesGo((one) => one === conversation),
    /**
     * Whose words reach a conversation's agent: its turn's principal (`steer`: one more who steers
     * into the turn), undefined where not known. Kept for its current turn (`askersOf`).
     */
    wordsBy: (conversation: string, whose: Principal | undefined, steer: boolean) =>
      Effect.sync(() => {
        turnWhose.set(
          conversation,
          steer ? [...(turnWhose.get(conversation) ?? []), whose] : [whose],
        );
      }),
    /**
     * A conversation's turn began, as its driver says: one without words before it (a wake, a turn
     * its agent starts itself) is at work from now; words that came first stand.
     */
    turnBegan: (conversation: string) =>
      Effect.sync(() => {
        if (!atWork.has(conversation)) beginsWork(conversation);
      }),
    /**
     * A conversation's turn ended: what it wrote in each of its copies is taken, and each is given
     * the design as it stands, so its next turn begins on what people did meanwhile.
     */
    turnEnded: (conversation: string) =>
      Effect.gen(function* () {
        // A design it made in its copies' folder is the project's before its copies are taken.
        yield* takeInNewOf(conversation);
        // What it wrote in a design's folder and still lies untaken (its last act, a slow watch)
        // is its own: taken before it leaves the conversations at work.
        const working = atWork.get(conversation);
        if (working !== undefined)
          yield* Effect.forEach(
            working.named.size > 0 ? [...working.named] : [...recorded.keys()],
            (name) => takeWatched(name, true),
            { discard: true },
          );
        for (const [name, by] of folderOwed)
          if (by.has(conversation)) {
            folderOwed.delete(name);
            yield* takeWatched(name, true);
          }
        atWork.delete(conversation);
        running.delete(conversation);
        const now = yield* Clock.currentTimeMillis;
        // Its copies' writes are taken as they are given the design: still its turn's.
        yield* Effect.forEach(
          [...recorded].flatMap(([name, record]) =>
            record.copies?.[conversation] === undefined ? [] : [name],
          ),
          (name) => givenNow(conversation, name, now + PUT_IN_AT_TURN_END_MS),
          { discard: true },
        );
        turnWhose.delete(conversation);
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
        const { record: taken } = yield* takeOwn(name, record, files.keys(), by);
        if (taken === record) return;
        yield* keepRecord(name, taken);
        // Somebody draws: a look that comes before the folder's watch says so saves nothing yet.
        // A design this write begins is saved soon: the others' lists see it only by its save, as
        // a picture put in is: a colleague's page waits for its file.
        const at = yield* Clock.currentTimeMillis;
        const picture = [...files].some(
          ([file, bytes]) => bytes !== null && !isDesignTextFile(file),
        );
        yield* drawnNow(name, at, settled === undefined, picture);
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
        let record = (yield* takeOwn(name, known, namedIn(known, ours))).record;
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
          // Not taken: missing from what the write answers it took, so her canvas says so.
          if (!(yield* admits(name, step))) {
            const at = took.findIndex((one) => one.seat === from && one.clock === clock);
            if (at >= 0) took.splice(at, 1);
            continue;
          }
          // Named by the step that changed it after her, as the canvas's undo found it.
          notes.push(
            ...undone.told.map(({ op, by: taker, gone, line }) => ({
              mine: { step, by },
              op,
              ...(taker === undefined ? {} : { by: taker }),
              ...(gone === true ? { gone } : {}),
              ...(line === undefined ? {} : { line }),
            })),
          );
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
     * The files as a canvas is shown them: a canvas is only ever told the fold of the steps. A
     * text the record does not hold as it is (taken by no step yet, being written, or bytes a
     * refusal puts right) is left out: it is shown once a step takes it. Each page and part goes
     * with its ids as this Mate holds its text, every other file with none.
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
        if (!isDesignTextFile(file.file)) return [{ ...file, ids: [] }];
        if (record === undefined) return [];
        const id = contentId(encoder.encode(file.text));
        const held = [
          record.folder[file.file],
          record.before[file.file],
          record.project[file.file],
        ].find((one) => one !== undefined && one.id === id);
        // What the text holds goes with it (a page, its design.json, its theme): put down by a
        // fold, taken as a step on a version that said it, or a save brought in. Only pages and
        // parts have ids.
        if (held === undefined) return [];
        const holds = held.holds === undefined ? {} : toldHolds(held.holds);
        if (!page) return [{ ...file, ids: [], ...holds }];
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
        passWoke = "press";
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
    putDown: Stream.fromPubSub(putDowns),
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
