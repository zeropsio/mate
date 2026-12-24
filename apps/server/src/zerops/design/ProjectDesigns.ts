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
  type DesignHistory,
  DesignError,
  type DesignPlace,
  type DesignSaved,
} from "@t3tools/contracts";
import { changeWords } from "@t3tools/shared/design/changed";
import {
  designFileKind,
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
import { screenNames } from "@t3tools/shared/design/naming";
import { screenTitle } from "@t3tools/shared/design/tree";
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
import {
  type DesignCommit,
  type DesignGitError,
  type DesignRemote,
  makeDesignGit,
} from "./designGit.ts";
import type { DesignFrame, DesignLink } from "./designLink.ts";
import {
  isLiveName,
  liveFiles,
  othersHeld,
  type LiveWrite,
  type OtherUnsaved,
  takeLive,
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
  readSave,
  refusedWords,
  sameSaved,
  saveMessage,
  drawersOf,
  lastTouched,
  sittingsOf,
  type DesignSaveRecord,
  type SavedChanges,
} from "./designSave.ts";
import { nextPass } from "./designPace.ts";
import { designNow, type DesignHolds, takeBack, type StepLost } from "./designSaves.ts";
import { makeWatches } from "./designWatch.ts";

/**
 * How long another Mate's live change stands here without that Mate's own save. A Mate never saves
 * what only another drew: past this it goes back to what the project holds, and comes again with
 * that Mate's save, if that Mate still has it.
 */
const OTHERS_SAVE_WITHIN_MS = 45_000;
/** How long a save HQ did not take waits to be tried again, doubling while it does not. */
const RETRY_FIRST_MS = 30_000;
const RETRY_LONGEST_MS = 5 * 60_000;
/** A save another Mate got in first for is made again on theirs, this often before it waits. */
const MERGE_TRIES = 4;
/** A screen two people drew stands as one while no more than this of it is only one of theirs. */
const FEW_CLASHES = 3;
/** How far back a design's history is read. */
const HISTORY_SAVES = 500;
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
  readonly link: Pick<DesignLink["Service"], "hearing" | "tell">;
  /** Told what this Mate's own agents drew, as a pass finds it. */
  readonly agentDrew: (draws: ReadonlyArray<AgentDraw>) => Effect.Effect<void>;
}

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

const sameFiles = (a: DesignFiles, b: DesignFiles): boolean =>
  a.size === b.size && [...a].every(([file, id]) => b.get(file) === id);

const NO_ANSWER = "No answer yet: try again in a moment";
const listed = new Intl.ListFormat("en", { type: "conjunction" });
const NO_FILES: DesignFiles = new Map();
const NO_CONTENTS: ReadonlySet<string> = new Set();
/** No contents: what a file joined from two hands is to either. */
const TITLE = /<title>([\s\S]*?)<\/title>/iu;
const decoder = new TextDecoder();
const encoder = new TextEncoder();
/** How much text is kept at hand for changes on their fast way: some hundred screens. */
const RECENT_CHARACTERS = 4_000_000;
/** How much of what designs were is kept at hand, so a state looked at again is there at once. */
const PAST_BYTES = 8_000_000;
/** The titles screens ever had, by contents: a history names its screens from them. */
const TITLES_HELD = 10_000;

/** The latest of what was kept, by name, up to `limit` in all. */
const heldUpTo = <A extends { readonly length: number }>(limit: number) => {
  const held = new Map<string, A>();
  let size = 0;
  return {
    get: (id: string) => held.get(id),
    keep: (id: string, value: A) => {
      if (held.delete(id)) size -= value.length;
      held.set(id, value);
      size += value.length;
      for (const [oldest, { length }] of held) {
        if (size <= limit) break;
        held.delete(oldest);
        size -= length;
      }
    },
  };
};

/** A design the project held before a Mate saved it. */
const NEVER_SAVED: DesignSaved = { _tag: "saved", at: null, by: [] };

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

/** A state's screens, by their contents. */
const screensOf = (files: DesignFiles): ReadonlyArray<string> =>
  [...files].flatMap(([file, id]) => (designFileKind(file) === "screen" ? [id] : []));

/** Files with what a save changed of them undone (`before`), or done (`after`). */
const withChanges = (
  files: DesignFiles,
  changes: SavedChanges,
  side: "before" | "after",
): DesignFiles => {
  const next = new Map(files);
  for (const { file, [side]: id } of changes)
    if (id === null) next.delete(file);
    else next.set(file, id);
  return next;
};

/** A write of this Mate's own, a person's here or its agent's: what the file held, what it left. */
const Step = Schema.Struct({
  before: Schema.NullOr(Schema.String),
  after: Schema.NullOr(Schema.String),
  /** Its place in the order every Mate computes alike (`designSaves.ts`). */
  clock: Schema.Number,
  seat: Schema.String,
  /** Whose hand it was, a person's here; absent: the Mate's own agent's. */
  by: Schema.optionalKey(DesignBy),
});
type Step = typeof Step.Type;
type Steps = ReadonlyMap<string, ReadonlyArray<Step>>;

/**
 * What a design's folder holds that the project does not, by file and by whom: this Mate's own
 * steps not saved yet; the file as the last write this Mate knows of left it; other Mates' live
 * changes no save of theirs holds yet (`OtherUnsaved`), with the run the last came from (`take`'s
 * sender). Kept beside the repository, so a restart here keeps its own steps and never takes the
 * others' for its own. Contents by git's names.
 */
const StepsHere = Schema.fromJsonString(
  Schema.Record(
    Schema.String,
    Schema.Struct({
      mine: Schema.Record(Schema.String, Schema.Array(Step)),
      known: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
      /** The highest step counter this Mate has seen in the design. */
      clock: Schema.Number,
      theirs: Schema.Record(
        Schema.String,
        Schema.Struct({
          id: Schema.NullOr(Schema.String),
          changes: Schema.Array(Step),
          at: Schema.Number,
          from: Schema.String,
          by: DesignBy,
        }),
      ),
    }),
  ),
);
type OtherHere = Omit<OtherUnsaved, "changes"> & {
  readonly changes: ReadonlyArray<Step>;
  readonly from: string;
  /** Whose hand the last of them was. */
  readonly by: DesignBy;
};
const readSteps = Schema.decodeUnknownEffect(StepsHere);
const writeSteps = Schema.encodeEffect(StepsHere);

/** What came of one look at one design. */
type Outcome =
  | { readonly _tag: "settled"; readonly saved: DesignSaved | null }
  /** Somebody still draws it: what HQ holds is in, and it is saved once they pause. */
  | { readonly _tag: "drawing" }
  /** The folder or the branch moved meanwhile: looked at again at once. */
  | { readonly _tag: "again"; readonly look: boolean };

export const make = Effect.fn("ProjectDesigns.make")(function* (options: ProjectDesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* makeDesignGit({ state: options.state });
  const { disk } = options;
  const designs = path.join(options.home, "design");
  const folderOf = (name: string) => path.join(designs, name);

  const standings = new Map<string, DesignSaved>();
  const told = yield* PubSub.sliding<void>(1);
  const setStanding = (name: string, saved: DesignSaved | null) =>
    Effect.suspend(() => {
      const place = places.get(name);
      if (saved?._tag === "saved" && place !== undefined) saved = { ...saved, place };
      if (sameSaved(standings.get(name), saved ?? undefined)) return Effect.void;
      if (saved === null) standings.delete(name);
      else standings.set(name, saved);
      return Effect.asVoid(PubSub.publish(told, undefined));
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

  /** What other Mates' live changes left in a folder that no save holds yet: by file, and since when. */
  const theirsHere = new Map<string, Map<string, OtherHere>>();
  /** This Mate's own steps no save holds yet, by design and file, oldest first. */
  const mine = new Map<string, Map<string, ReadonlyArray<Step>>>();
  /** Each file as the last write this Mate knows of left it: what differs is a step not told yet. */
  const known = new Map<string, Map<string, string | null>>();
  /** By design, the highest step counter this Mate has seen: its next step's is past it. */
  const clocks = new Map<string, number>();
  /** By design and file, the counter this Mate's last write of it went to the others with. */
  const toldClock = new Map<string, Map<string, number>>();
  /** Each file as this Mate's agent last read it, or wrote it: what its next writing is made on. */
  const agentRead = new Map<string, Map<string, string | null>>();
  const stepsFile = path.join(options.state, "steps.json");
  let stepsSaid = "";
  {
    const read = yield* fs.readFileString(stepsFile).pipe(Effect.flatMap(readSteps), Effect.option);
    for (const [name, held] of Object.entries(Option.getOrElse(read, () => ({})))) {
      mine.set(name, new Map(Object.entries(held.mine)));
      known.set(name, new Map(Object.entries(held.known)));
      clocks.set(name, held.clock);
      if (Object.keys(held.theirs).length > 0)
        theirsHere.set(name, new Map(Object.entries(held.theirs)));
    }
  }
  /** All of it as it stands, on disk: written whole, and only when it changed. */
  const keepOthers = Effect.gen(function* () {
    const names = new Set([
      ...mine.keys(),
      ...known.keys(),
      ...theirsHere.keys(),
      ...clocks.keys(),
    ]);
    const said = yield* Effect.orDie(
      writeSteps(
        Object.fromEntries(
          [...names].map((name) => [
            name,
            {
              mine: Object.fromEntries(mine.get(name) ?? []),
              known: Object.fromEntries(known.get(name) ?? []),
              clock: clocks.get(name) ?? 0,
              theirs: Object.fromEntries(theirsHere.get(name) ?? []),
            },
          ]),
        ),
      ),
    );
    if (said === stepsSaid) return;
    yield* fs.makeDirectory(options.state, { recursive: true });
    yield* fs.writeFileString(`${stepsFile}.new`, said);
    yield* fs.rename(`${stepsFile}.new`, stepsFile);
    stepsSaid = said;
  });
  /** The last change taken from each run of another Mate, and what of it still stands as taken. */
  const heardFrom = new Map<
    string,
    { readonly seq: number; readonly files: ReadonlyMap<string, string | null> }
  >();
  /** This run's own changes told, by design. */
  /** When a change another Mate has not saved is due to go back here; null for none. */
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

  /** What the project's saves of a design hold of each Mate's steps, by file (`DesignHolds`). */
  const holdsOf = (commit: string, name: string) =>
    Effect.map(git.history(commit, name, 500), (saves) => {
      const holds = new Map<string, Map<string, number>>();
      for (const save of saves) {
        const { mate, clocks } = readSave(save.message);
        if (mate === undefined || clocks === undefined) continue;
        const files = holds.get(mate) ?? new Map<string, number>();
        for (const [file, clock] of Object.entries(clocks))
          files.set(file, Math.max(files.get(file) ?? -Infinity, clock));
        holds.set(mate, files);
      }
      return holds as DesignHolds;
    });

  /** What each design's folder held when it was last settled. */
  const settledAs = new Map<string, DesignFiles>();

  /** How far each saved design is on its way into main, as the last pass read it. */
  const places = new Map<string, DesignPlace>();
  /** The conversation that last drew each design: its Draft takes the design along. */
  const drawnIn = new Map<string, string>();
  /** The Mate's Drafts and landings as HQ last said them; null before it did. */
  let changes: DesignChanges | null = null;

  // What wakes the loop, and what it was woken for. Told synchronously, read when it runs.
  const woken = yield* Queue.sliding<void>(1);
  let lookWanted = false;
  /** The first and the last write since the last save looked at them; null for none. */
  let writing: { readonly from: number; readonly last: number } | null = null;
  const wrote = (now: number) => {
    writing = { from: writing?.from ?? now, last: now };
  };
  /** Designs saved as they stand, though somebody still draws: a press, or a file read only from git. */
  const hurried = new Set<string>();
  /** The designs written in since the last pass; `all` for the folder that holds them. */
  const touchedNames = new Set<string>();
  let touchedAll = true;
  let lookers = 0;
  let unsaved = false;
  let retryMs = RETRY_FIRST_MS;
  /** HQ was last asked in vain: it is asked at the even pace until it answers. */
  let unanswered = false;
  const clock = yield* Clock.Clock;
  const watches = makeWatches((folder) => {
    wrote(clock.currentTimeMillisUnsafe());
    const [name] = path.relative(designs, folder).split(path.sep);
    if (name === undefined || name === "") touchedAll = true;
    else touchedNames.add(name);
    Queue.offerUnsafe(woken, undefined);
  });
  yield* Effect.addFinalizer(() => Effect.sync(watches.close));

  const contentsById = new Map<
    string,
    { readonly size: number; readonly mtime: number; readonly id: string }
  >();

  interface Held {
    readonly files: DesignFiles;
    readonly folders: ReadonlyArray<string>;
  }
  /** A design's files as they stand on disk, by their contents; null for no such folder. */
  const readFolder = (folder: string): Effect.Effect<Held | null, PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const files = new Map<string, string>();
      const folders: Array<string> = [];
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
          for (const entry of entries.value.toSorted()) {
            const file = prefix === "" ? entry : `${prefix}/${entry}`;
            if (!isDesignFileName(file) || entry === "node_modules") continue;
            const absolute = path.join(dir, entry);
            const info = yield* fs.stat(absolute).pipe(Effect.option);
            if (Option.isNone(info)) continue;
            if (info.value.type === "Directory") {
              if (depth < DESIGN_FOLDER_DEPTH) yield* visit(absolute, file, depth + 1);
              continue;
            }
            const size = Number(info.value.size);
            if (
              info.value.type !== "File" ||
              files.size >= DESIGN_FILE_COUNT ||
              size > LARGEST_FILE_BYTES ||
              !(isDesignTextFile(file) || isDesignAssetFile(file))
            )
              continue;
            const mtime = Option.match(info.value.mtime, {
              onNone: () => 0,
              onSome: (date) => date.getTime(),
            });
            const known = contentsById.get(absolute);
            if (known !== undefined && known.size === size && known.mtime === mtime) {
              files.set(file, known.id);
              continue;
            }
            const bytes = yield* fs.readFile(absolute).pipe(Effect.option);
            if (Option.isNone(bytes)) continue;
            const id = contentId(bytes.value);
            // A file still being written keeps its time out of the memory: it is read again.
            if (bytes.value.length === size) contentsById.set(absolute, { size, mtime, id });
            files.set(file, id);
          }
          return true;
        });
      return (yield* visit(folder, "", 0)) ? { files, folders } : null;
    });

  /**
   * Texts written here or told of lately, by the name git gives them, the latest last: a change on
   * its fast way waits for no git.
   */
  const recent = heldUpTo<string>(RECENT_CHARACTERS);
  const remember = (text: string): string => {
    const id = contentId(encoder.encode(text));
    recent.keep(id, text);
    return id;
  };
  /** Texts of the designs as they were, by contents, which never change. */
  const pastTexts = heldUpTo<Uint8Array>(PAST_BYTES);
  /** Contents of the designs as they were, read in one call where not at hand; the first stay longest. */
  const pastContents = (ids: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const held = new Map(
        ids.flatMap((id) => {
          const bytes = pastTexts.get(id);
          return bytes === undefined ? [] : [[id, bytes] as const];
        }),
      );
      const read = yield* git.allContents(ids.filter((id) => !held.has(id)));
      for (const [id, bytes] of [...read].toReversed()) {
        held.set(id, bytes);
        pastTexts.keep(id, bytes);
      }
      return held as ReadonlyMap<string, Uint8Array>;
    });
  const titles = new Map<string, string>();
  /** Learns the titles of screens by their contents, in one call for those not known. */
  const learnTitles = (ids: Iterable<string>) =>
    Effect.gen(function* () {
      const unread = [...new Set(ids)].filter((id) => !titles.has(id));
      for (const [id, bytes] of yield* pastContents(unread))
        titles.set(id, screenTitle(decoder.decode(bytes)));
      for (const oldest of titles.keys()) {
        if (titles.size <= TITLES_HELD) break;
        titles.delete(oldest);
      }
    });
  /** What the screens of a state were called then, by file: each by what told it from the others. */
  const namedThen = (files: DesignFiles) =>
    screenNames(
      [...files].flatMap(([file, id]) =>
        designFileKind(file) === "screen" ? [{ file, title: titles.get(id) ?? "" }] : [],
      ),
    );
  const bytesOf = (id: string) =>
    Effect.suspend(() => {
      const text = recent.get(id);
      const bytes = text === undefined ? pastTexts.get(id) : encoder.encode(text);
      return bytes === undefined ? git.contents(id) : Effect.succeed(bytes);
    });
  /** Text of a content the repository or the folder holds. */
  const textOf = (id: string) => Effect.map(bytesOf(id), (bytes) => decoder.decode(bytes));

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
      // Another Mate's change is known by name past a restart, when what wrote each file is not.
      const others = theirsHere.get(name);
      for (const [file, id] of ours) {
        if (file === MANIFEST_FILE || before.get(file) === id || theirs.get(file) === id) continue;
        if (others?.get(file)?.id === id) continue;
        if (disk.originOf(folder, file, revisionOf(yield* bytesOf(id))) !== undefined) continue;
        const at = contentsById.get(path.join(folder, file))?.mtime;
        const how = before.has(file) ? "changed" : "added";
        draws.push({ design: name, file, how, at: at ?? (yield* Clock.currentTimeMillis) });
      }
      for (const file of before.keys()) {
        if (file === MANIFEST_FILE || ours.has(file) || others?.get(file)?.id === null) continue;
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
   * Two sides of a design put together into its folder, asked under its lock: what stands then, and
   * what only one side could have. Null where somebody wrote in the folder meanwhile.
   */
  const fold = (input: {
    readonly name: string;
    readonly ours: DesignFiles;
    readonly base: DesignFiles;
    readonly theirs: DesignFiles;
    /** The commit whose saves say who drew `theirs`; null where they are nobody's by name. */
    readonly from: string | null;
    /** Contents known to be older than `theirs`. */
    readonly older: ReadonlySet<string>;
  }) =>
    Effect.gen(function* () {
      const { name, theirs } = input;
      const folder = folderOf(name);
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
      const edits = yield* editsTo(folder, input.ours, next);
      if (edits === null) return null;
      if (edits.length > 0) {
        yield* fs.makeDirectory(folder, { recursive: true });
        const saves = input.from === null ? [] : yield* savesOf(input.from, name, 20);
        const told = new Map<string, Told>(
          edits.flatMap(({ file }) => {
            const save = saves.find(({ by, files }) => by.length > 0 && files.includes(file));
            if (save === undefined) return [];
            const { by: who, back } = save;
            return [[file, { who, ...(back === undefined ? {} : { back }) }] as const];
          }),
        );
        for (const [was, file] of names) told.set(file, { was });
        if ((yield* disk.write(folder, edits, "project", told))._tag === "conflict") return null;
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
          ours.get(file) !== id && isDesignTextFile(file) && recent.get(id) === undefined
            ? [id]
            : [],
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
          message: saveMessage({ design: name, screens: [], record: { by: lost, files } }),
          author: { name: lost[0]!.name, email: `${lost[0]!.id}@mate.invalid` },
        });
        besides.set(name, [...(besides.get(name) ?? []), beside]);
      }
      const saves = yield* savesOf(input.stands, name, 50);
      yield* PubSub.publish(clashed, {
        name,
        clashes: met.map((one) => ({
          ...one,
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
    readonly held: Held;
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
          message: saveMessage({ design: name, screens: [], record: { by, files: drew } }),
          author: { name: by[0]!.name, email: `${by[0]!.id}@mate.invalid` },
        });
        besides.set(name, [...(besides.get(name) ?? []), back]);
      }
      const [save] = yield* savesOf(tip, name, 1);
      deletions.set(name, { by: save?.by ?? [], back });
      if (edits.length > 0) {
        const written = yield* disk.write(folderOf(name), edits, "project");
        if (written._tag === "conflict") return false;
      }
      yield* removeEmpty(held.folders);
      yield* git.share(name, tip);
      return true;
    });

  /** Other Mates' live changes in a design their own save has not followed in time. */
  const lateOf = (name: string, now: number) =>
    othersHeld({ others: theirsHere.get(name) ?? new Map(), now, within: OTHERS_SAVE_WITHIN_MS })
      .late;
  /** A file's contents as the page merge reads them: a text, or for a picture its name in git. */
  const contentOf = (file: string, id: string | null) =>
    id === null || !isDesignTextFile(file) ? Effect.succeed(id) : textOf(id);
  /** And back: a text kept in git, by the name git gives it. */
  const idOf = (file: string, content: string | null) =>
    content === null || !isDesignTextFile(file) ? Effect.succeed(content) : git.keepText(content);
  const stepTexts = (file: string, step: Step) =>
    Effect.map(
      Effect.all([contentOf(file, step.before), contentOf(file, step.after)]),
      ([before, after]): Step => ({ ...step, before, after }),
    );

  /** The file as a write this Mate knows of left it. */
  const knownNow = (name: string, file: string, id: string | null) => {
    const files = known.get(name) ?? new Map<string, string | null>();
    files.set(file, id);
    known.set(name, files);
  };
  /**
   * What the folder holds that no write known here explains is a step of this Mate's own: a
   * person's here, or its agent's. An agent's is read against the file as the agent last read it,
   * else without the other Mates' live changes, which it never knew of: what a person drew since
   * stands on whatever it wrote.
   */
  const stepOf = (name: string, file: string, now: string | null) =>
    Effect.gen(function* () {
      const was = known.get(name)?.get(file) ?? null;
      if (was === now) return;
      const hand = drawn.get(name)?.get(file);
      const person =
        hand?.id === now ? [...hand.by.values()].findLast((by) => by.kind === "person") : undefined;
      let before = was;
      if (person === undefined) {
        const read = agentRead.get(name);
        const held = theirsHere.get(name)?.get(file);
        if (read?.has(file)) before = read.get(file) ?? null;
        else if (held !== undefined) {
          let text = yield* contentOf(file, was);
          for (const change of held.changes.toReversed())
            text = takeBack(file, yield* stepTexts(file, change), text);
          before = yield* idOf(file, text);
        }
      }
      const steps = new Map(mine.get(name));
      const earlier = steps.get(file) ?? [];
      // The counter its last write went to the others with; one nobody was told of takes the next.
      const told = toldClock.get(name)?.get(file);
      const clock =
        told !== undefined && told > (earlier.at(-1)?.clock ?? -Infinity)
          ? told
          : (clocks.get(name) ?? 0) + 1;
      clocks.set(name, Math.max(clocks.get(name) ?? 0, clock));
      steps.set(file, [
        ...earlier,
        {
          before,
          after: now,
          clock,
          seat: (yield* options.mate).id,
          ...(person === undefined ? {} : { by: person }),
        },
      ]);
      mine.set(name, steps);
      knownNow(name, file, now);
      // What the agent wrote it knows.
      if (person === undefined) agentRead.get(name)?.set(file, now);
    });
  /** Every step of the folder's not told yet, taken as this Mate's own. */
  const stepsIn = (name: string, files: DesignFiles) =>
    Effect.forEach(
      [...new Set([...files.keys(), ...(known.get(name)?.keys() ?? [])])],
      (file) => stepOf(name, file, files.get(file) ?? null),
      { discard: true },
    );

  /**
   * The design here put together (`designNow`): what this Mate saves, the project's files with its
   * own steps on them; what a person here sees, that with the other Mates' live steps on it. Their
   * steps the project holds now, or their own save has not followed in time, are dropped.
   */
  const putTogether = (
    name: string,
    project: DesignFiles,
    steps: Steps,
    now: number,
    /** What the project's saves hold of each Mate's steps. */
    holds: DesignHolds,
  ) =>
    Effect.gen(function* () {
      const others = theirsHere.get(name);
      const late = new Set(lateOf(name, now));
      for (const file of late) {
        const held = others!.get(file)!;
        others!.delete(file);
        // Taken back out here: that Mate's next change of the file follows from what stands then.
        const heard = heardFrom.get(held.from);
        if (heard !== undefined)
          heardFrom.set(held.from, {
            seq: heard.seq,
            files: new Map(heard.files).set(file, project.get(file) ?? null),
          });
      }
      const texts = new Map<string, string>();
      for (const [file, id] of project) texts.set(file, (yield* contentOf(file, id))!);
      const textSteps = (all: Iterable<readonly [string, ReadonlyArray<Step>]>) =>
        Effect.forEach([...all], ([file, held]) =>
          Effect.map(
            Effect.forEach(held, (step) => stepTexts(file, step)),
            (one) => [file, one] as const,
          ),
        );
      const mineTexts = yield* textSteps(steps);
      const theirsTexts = yield* textSteps(
        [...(others ?? [])].map(([file, { changes }]) => [file, changes] as const),
      );
      const put = designNow({
        project: texts,
        holds,
        mine: new Map(mineTexts),
        theirs: new Map(theirsTexts),
      });
      /** Of each file's steps, those the project does not hold yet. */
      const leftOf = (
        file: string,
        held: ReadonlyArray<Step>,
        all: ReadonlyArray<readonly [string, ReadonlyArray<Step>]>,
        left: ReadonlyMap<string, ReadonlyArray<Step>>,
      ) => {
        const kept = new Set(left.get(file) ?? []);
        const texts = all.find(([one]) => one === file)?.[1] ?? [];
        return held.filter((_, at) => kept.has(texts[at]!));
      };
      // Their steps the project holds now are theirs no longer to wait for.
      for (const [file, held] of others ?? []) {
        const changes = leftOf(file, held.changes, theirsTexts, put.theirs);
        if (changes.length === 0) others!.delete(file);
        else others!.set(file, { ...held, changes });
      }
      if (others?.size === 0) theirsHere.delete(name);
      // Its own steps a save holds already, tried again after it went through, are done.
      const ours = new Map(
        [...steps].flatMap(([file, held]) => {
          const left = leftOf(file, held, mineTexts, put.mine);
          return left.length === 0 ? [] : [[file, left] as const];
        }),
      );
      mine.set(name, ours);
      const ids = (all: ReadonlyMap<string, string>) =>
        Effect.map(
          Effect.forEach([...all], ([file, text]) =>
            Effect.map(idOf(file, text), (id) => [file, id!] as const),
          ),
          (pairs) => new Map(pairs) as DesignFiles,
        );
      return {
        save: yield* ids(put.save),
        see: yield* ids(put.see),
        saveTexts: put.save,
        renamed: put.renamed,
        waiting: put.waiting,
        lost: put.lost,
        mine: ours as Steps,
      };
    });

  /**
   * One design brought together: what HQ holds into the folder, then the folder's own work as a
   * save on top. The folder's lock is held only while its files are read and written.
   */
  const settle = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    remote: DesignRemoteRead,
    folderLost: boolean,
    midway: boolean,
  ): Effect.Effect<Outcome, DesignGitError | DesignError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const tip = tracked.get(designBranch(name)) ?? null;
      const main = tracked.get("main") ?? null;
      const onMain = main === null ? NO_FILES : yield* git.filesAt(main, name);
      // The design's own branch is the newest; one that has none yet starts from main.
      const source = tip ?? (onMain.size > 0 ? main : null);
      const theirs = source === null ? NO_FILES : yield* git.filesAt(source, name);
      const mate = yield* options.mate;

      const last = yield* git.shared(name);
      const lastFiles = last === null ? NO_FILES : yield* git.filesAt(last, name);
      // What this folder holds that no save does is kept before anything is decided on it.
      const keep = (files: DesignFiles) =>
        git.keepFiles(
          [...files]
            .filter(([file, id]) => lastFiles.get(file) !== id && theirs.get(file) !== id)
            .map(([file]) => path.join(folder, file)),
        );
      const before = (yield* readFolder(folder))?.files ?? NO_FILES;
      yield* keep(before);

      // Whoever writes in the folder waits for this: git was asked what it can be before.
      const settled = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          const held = yield* readFolder(folder);
          const ours = held?.files ?? NO_FILES;
          yield* keep(new Map([...ours].filter(([file, id]) => before.get(file) !== id)));
          // A folder that went with everything around it was not deleted: it is filled again.
          const base = held === null && folderLost ? NO_FILES : lastFiles;
          if (held !== null || !folderLost)
            yield* tellDraws(name, ours, settledAs.get(name) ?? base, theirs);

          // With no save in common, a file the design's history holds is an older one, not a clash.
          const older =
            last === null && source !== null ? yield* git.everHeld(source, name) : NO_CONTENTS;
          if (tip !== null && last !== null && theirs.size === 0 && lastFiles.size > 0 && held)
            return (yield* deleteToo({ name, held, last, lastFiles, tip })) ? "deleted" : null;
          // A save is the project's files and this Mate's own steps on them, each carried by the
          // page merge; what a person here sees is that and the others' live steps on it.
          if (!known.has(name)) {
            // First seen here: what the design's history held is the project's, not this Mate's.
            const first = new Map<string, string | null>(base);
            for (const [file, id] of ours) if (older.has(id)) first.set(file, id);
            known.set(name, first);
          }
          yield* stepsIn(name, ours);
          const steps: Steps = new Map(mine.get(name));
          const now = yield* Clock.currentTimeMillis;
          // Deleted whole here, it is deleted for everyone, with what others saved in it since.
          const put =
            ours.size === 0 && base.size > 0
              ? {
                  save: NO_FILES,
                  see: NO_FILES,
                  saveTexts: new Map<string, string>(),
                  renamed: new Map<string, string>(),
                  waiting: new Map<string, number>(),
                  lost: [] as ReadonlyArray<StepLost>,
                  mine: steps,
                }
              : yield* putTogether(
                  name,
                  theirs,
                  steps,
                  now,
                  source === null ? new Map() : yield* holdsOf(source, name),
                );
          const edits = yield* editsTo(folder, ours, put.see);
          if (edits === null) return null;
          if (edits.length > 0) {
            yield* fs.makeDirectory(folder, { recursive: true });
            const saves = source === null ? [] : yield* savesOf(source, name, 20);
            const told = new Map<string, Told>(
              edits.flatMap(({ file }) => {
                const save = saves.find(({ by, files }) => by.length > 0 && files.includes(file));
                // What came with a save is told as its; anything else here is this Mate's, or live.
                if (save === undefined || put.see.get(file) !== theirs.get(file)) return [];
                const { by: who, back } = save;
                return [[file, { who, ...(back === undefined ? {} : { back }) }] as const];
              }),
            );
            for (const [was, file] of put.renamed) told.set(file, { was });
            if ((yield* disk.write(folder, edits, "project", told))._tag === "conflict")
              return null;
          }
          // Pages made here under a name another took meanwhile: their steps follow the new name.
          if (put.renamed.size > 0) {
            const held = new Map(mine.get(name));
            for (const [was, file] of put.renamed) {
              const moved = held.get(was);
              held.delete(was);
              if (moved !== undefined) held.set(file, moved);
            }
            mine.set(name, held);
          }
          known.set(name, new Map(put.see));
          yield* keepOthers;
          if (put.see.size === 0 && held !== null) yield* removeEmpty(held.folders);
          if (source !== null) yield* git.share(name, source);
          return {
            files: put.save,
            shown: put.see,
            // The steps this save holds: in each file all, or those before one that waits.
            steps: new Map(
              [...put.mine].map(
                ([file, held]) =>
                  [put.renamed.get(file) ?? file, held.slice(0, put.waiting.get(file))] as const,
              ),
            ),
            lost: put.lost,
            saveTexts: put.saveTexts,
            ours,
            from: last ?? source,
            // As the folder was found: a hand that writes on from here belongs to the next save.
            drawnHere: drawn.get(name),
          };
        }),
      );
      if (settled === null) return { _tag: "again", look: false } as const;
      if (settled === "deleted") {
        settledAs.set(name, NO_FILES);
        drawn.delete(name);
        theirsHere.delete(name);
        mine.delete(name);
        known.delete(name);
        yield* keepOthers;
        return { _tag: "settled", saved: null } as const;
      }
      const { files: merged, shown, steps, lost, drawnHere } = settled;
      settledAs.set(name, shown);
      if (merged.size > 0) deletions.delete(name);
      // What of this Mate's steps somebody took the thing of away is told to whoever made it, with
      // what brings it back.
      if (lost.length > 0) {
        const saves = source === null ? [] : yield* savesOf(source, name, 20);
        yield* PubSub.publish(clashed, {
          name,
          clashes: lost.map(({ file, of, label, tag, removal }) => ({
            file,
            of,
            label,
            ...(tag === undefined ? {} : { tag }),
            ...(removal === undefined ? {} : { removal }),
            who: saves.find((save) => save.files.includes(file))?.by ?? [],
            lost: [steps.get(file)?.at(-1)?.by ?? mate],
          })),
          asides: lost.flatMap(({ file, step }) =>
            step.after === null
              ? []
              : [{ file, theirs: settled.saveTexts.get(file) ?? "", mine: step.after }],
          ),
        });
      }
      if (merged.size === 0 && theirs.size === 0) return { _tag: "settled", saved: null } as const;
      const kept: ReadonlyArray<string> = [];

      // Only this Mate's own steps go with its save: what another drew comes with theirs.
      const committed = merged;
      /** The steps a save held are in the project: they are no longer this Mate's to carry. */
      const saved = Effect.gen(function* () {
        const now = mine.get(name);
        for (const [file, held] of steps) {
          const left = (now?.get(file) ?? []).slice(held.length);
          if (left.length > 0) now!.set(file, left);
          else now?.delete(file);
        }
        if (now?.size === 0) mine.delete(name);
        yield* keepOthers;
      });
      /** Hands known by name go with the save that held what they drew. */
      const leaveHands = (hands: Drawn | undefined) => {
        if (drawn.get(name) === hands) drawn.delete(name);
      };
      if (sameFiles(committed, theirs) && kept.length === 0) {
        yield* saved;
        leaveHands(drawn.get(name));
        if (merged.size === 0) return { _tag: "settled", saved: null } as const;
        const lastSave = tip === null ? NEVER_SAVED : lastDrawn(yield* savesOf(tip, name, 20));
        return { _tag: "settled", saved: lastSave } as const;
      }
      if (remote._tag === "none")
        return { _tag: "settled", saved: { _tag: "waiting", why: remote.why } } as const;

      const touched = [...new Set([...committed.keys(), ...theirs.keys()])]
        .filter((file) => committed.get(file) !== theirs.get(file))
        .toSorted();
      if (midway && !hurried.has(name)) return { _tag: "drawing" } as const;
      hurried.delete(name);

      yield* setStanding(name, { _tag: "saving" });
      // Whose steps it holds, and no one else: a person's here by name, the agent's as the Mate.
      // `design.json` alone is where screens stand: the server places new ones, which is no drawing.
      const stepsSaved = touched.flatMap((file) =>
        [...(steps.get(file) ?? [])].map((step) => ({ file, step })),
      );
      const people = [
        ...new Map(
          stepsSaved.flatMap(({ step }) =>
            step.by === undefined ? [] : [[step.by.id, step.by] as const],
          ),
        ).values(),
      ];
      const byMate =
        people.length === 0 ||
        stepsSaved.some(({ file, step }) => step.by === undefined && file !== MANIFEST_FILE);
      const by = [...people, ...(byMate ? [mate] : [])];
      const drew: ReadonlyArray<string> = [];
      const manifest = committed.get(MANIFEST_FILE);
      const called = manifest === undefined ? null : readManifest(yield* textOf(manifest)).name;
      // The save says its screens as every surface calls them (`screenNames`): each by what tells
      // it from the design's others, which takes every screen's title, not only the touched ones'.
      const screensTouched: ReadonlyArray<string> = touched.filter(
        (file) => designFileKind(file) === "screen",
      );
      const listed: DesignFiles =
        screensTouched.length === 0
          ? NO_FILES
          : new Map([
              ...[...theirs].filter(([file]) => screensTouched.includes(file)),
              ...committed,
            ]);
      yield* learnTitles(screensOf(listed));
      const names = namedThen(listed);
      const screens: ReadonlyArray<string> = screensTouched.map((file) => names.get(file) ?? file);
      const back = broughtBack.get(name);
      // Per file, the latest of this Mate's steps the save holds: the others know them in it by that.
      const clocks = Object.fromEntries(
        [...steps].flatMap(([file, held]) =>
          held.length === 0 ? [] : [[file, Math.max(...held.map(({ clock }) => clock))] as const],
        ),
      );
      const record: DesignSaveRecord = {
        by,
        files: touched,
        mate: mate.id,
        ...(Object.keys(clocks).length === 0 ? {} : { clocks }),
        ...(back === undefined ? {} : { back }),
        ...(drew.length === 0 || drew.length === by.length ? {} : { drew }),
      };
      const first = by[0] ?? mate;
      // HQ keeps one history: a branch that shares no commit with main is refused. A design's starts
      // from main, and one begun before the project had a main takes main in with its next save.
      const alone = tip !== null && main !== null && (yield* git.mergeBase(tip, main)) === null;
      const sha = yield* git.commit({
        name,
        files: committed,
        parents: [
          ...(tip === null ? [] : [tip]),
          ...(tip === null || alone ? [main] : []),
          ...kept,
        ].filter((one) => one !== null),
        ...(alone ? { over: main } : {}),
        message: saveMessage({ design: called ?? name, screens, record }),
        author: { name: first.name, email: `${first.id}@mate.invalid` },
      });
      const pushed = yield* git.push(remote.remote, sha, designBranch(name));
      if (pushed._tag === "behind") return { _tag: "again", look: true } as const;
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
      yield* git.share(name, sha);
      besides.delete(name);
      broughtBack.delete(name);
      yield* saved;
      yield* Effect.logInfo("design saved", {
        design: name,
        files: touched,
        steps: [...steps].map(([file, held]) => `${file}:${String(held.length)}`),
        by: by.map(({ id }) => id),
        onto: source,
        asDrawn: sameFiles(committed, settled.ours),
      });
      // Edits made while it was sent belong to the next save.
      leaveHands(drawnHere);
      return {
        _tag: "settled",
        saved: lastDrawn(yield* savesOf(sha, name, 20)),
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

  /** Brings in what HQ's branches hold now, and marks the designs whose saves moved. */
  const look = (remote: DesignRemote) =>
    Effect.gen(function* () {
      const heads = yield* git.heads(remote);
      const before = yield* git.tracked;
      const moved = [...heads].flatMap(([branch, sha]) =>
        before.get(branch) === sha ? [] : [branch],
      );
      yield* git.fetch(remote, moved);
      for (const branch of moved) {
        if (branch === "main") touchedAll = true;
        else touchedNames.add(branch.slice(DESIGN_BRANCHES.length));
      }
    });

  /**
   * The files of a design a Draft carries, where it carries it: they differ from what it began on.
   * `mainMoved`: main took another state of the design since, which the Draft would clash with.
   */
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
      const first = by[0] ?? mate;
      return {
        called,
        files,
        message: saveMessage({ design: called, screens: "all", record: { by, files: [] } }),
        author: { name: first.name, email: `${first.id}@mate.invalid` },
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
      for (const name of new Set(moved)) {
        const saved = standings.get(name);
        if (saved?._tag !== "saved") continue;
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

  /** `midway`: a look while somebody draws, which brings in and saves nothing of theirs yet. */
  const pass = (looking: boolean, midway = false) =>
    Effect.gen(function* () {
      if (!opened) {
        yield* git.open;
        opened = true;
      }
      const folderLost = !(yield* fs.exists(designs));
      yield* fs.makeDirectory(designs, { recursive: true });
      let remote = yield* options.remote(false);
      const looked = (at: DesignRemoteRead) =>
        at._tag === "none"
          ? Effect.succeed(at)
          : look(at.remote).pipe(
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
      const found = yield* names;
      const due = [...found.names].filter(
        (name) =>
          touchedAll ||
          touchedNames.has(name) ||
          theirsHere.has(name) ||
          standings.get(name)?._tag === "waiting",
      );
      touchedAll = false;
      touchedNames.clear();
      theirsDue = null;
      let waiting = false;
      for (const name of due) {
        let { tracked } = found;
        for (let tries = 0; ; tries++) {
          const outcome: Outcome = yield* settle(name, tracked, remote, folderLost, midway).pipe(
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
          if (outcome._tag === "drawing") {
            touchedNames.add(name);
            break;
          }
          if (outcome._tag === "settled") {
            yield* setStanding(name, outcome.saved);
            waiting ||= outcome.saved?._tag === "waiting";
            break;
          }
          if (tries === MERGE_TRIES) {
            // Drawn on without a pause, here or elsewhere: the next look takes it up.
            touchedNames.add(name);
            waiting = true;
            break;
          }
          if (outcome.look && remote._tag === "remote") {
            yield* look(remote.remote).pipe(
              Effect.catchTags({
                DesignGitError: (error) =>
                  error.kind === "broken" ? Effect.fail(error) : Effect.void,
              }),
            );
            tracked = yield* git.tracked;
          }
        }
      }
      yield* keepOthers;
      const passed = yield* Clock.currentTimeMillis;
      for (const others of theirsHere.values())
        for (const { at } of others.values())
          if (at + OTHERS_SAVE_WITHIN_MS > passed)
            theirsDue = Math.min(theirsDue ?? Infinity, at + OTHERS_SAVE_WITHIN_MS);
      if (remote._tag === "remote") yield* placeAll(remote.remote, due, looking);
      for (const name of standings.keys())
        if (!found.names.has(name)) yield* setStanding(name, null);
      yield* watchAll;
      unsaved = waiting;
      retryMs = waiting ? Math.min(retryMs * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS;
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
    for (const name of new Set([...names, ...settledAs.keys()])) {
      const held = yield* readFolder(folderOf(name));
      if (sameFiles(held?.files ?? NO_FILES, settledAs.get(name) ?? NO_FILES)) continue;
      touchedNames.add(name);
      if (writing === null) wrote(yield* Clock.currentTimeMillis);
      Queue.offerUnsafe(woken, undefined);
    }
  });

  const one = yield* Semaphore.make(1);
  /** One pass at a time. A repository git no longer reads is made again, and the pass with it. */
  const run = (looking: boolean, midway = false) =>
    one.withPermits(1)(
      pass(looking, midway).pipe(
        Effect.catchTags({
          DesignGitError: (error) =>
            Effect.logWarning("The project's designs are read from HQ again", {
              cause: error,
            }).pipe(
              Effect.andThen(git.remake),
              // What the repository held alone went with it: the folder has what stands.
              Effect.andThen(Effect.sync(() => besides.clear())),
              Effect.andThen(pass(true)),
            ),
        }),
      ),
    );
  const guarded = (looking: boolean, midway = false) =>
    run(looking, midway).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("The project's designs could not be kept in step", { cause }).pipe(
          Effect.andThen(
            Effect.sync(() => {
              touchedAll = true;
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
      yield* pass(true);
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
      const waiting = [...(theirsHere.get(name)?.keys() ?? [])];
      if (waiting.length > 0) {
        const who = [...new Set(waiting.map((file) => theirsHere.get(name)!.get(file)!.by.name))];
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
          yield* pass(true);
          return { _tag: "in-draft", number: opened.number };
        }
        return { _tag: "opened", number: opened.number, files, remote };
      }),
    );

  /** HQ merges such a change within seconds: a press waits for it, holding up no other save. */
  const merge = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    Effect.gen(function* () {
      const opened = yield* one.withPermits(1)(openLanding(name));
      if (opened._tag !== "opened") return opened;
      const { number, files, remote } = opened;
      const until = (yield* Clock.currentTimeMillis) + LANDS_WITHIN_MS;
      const lands = pressed(
        Effect.gen(function* () {
          yield* look(remote);
          const head = (yield* git.tracked).get("main");
          const landed = head !== undefined && sameFiles(yield* git.filesAt(head, name), files);
          if (landed) yield* pass(true);
          return landed;
        }),
      );
      while ((yield* Clock.currentTimeMillis) < until) {
        yield* Effect.sleep(LANDING_LOOK);
        if (yield* one.withPermits(1)(lands)) return { _tag: "in-main" } as const;
      }
      touchedNames.add(name);
      yield* guarded(true);
      return { _tag: "landing", number } as const;
    });

  /**
   * Each design's history as its newest save holds it, with the files each sitting left: that save
   * never changes, so neither does what it holds.
   */
  const histories = new Map<
    string,
    {
      readonly tip: string;
      readonly history: DesignHistory;
      readonly states: ReadonlyMap<string, DesignFiles>;
      /** What each sitting changed, in words, by its contents before and after. */
      readonly words: ReadonlyMap<string, string | null>;
    }
  >();
  const historyOf = (name: string) =>
    Effect.gen(function* () {
      const tracked = yield* git.tracked;
      const tip = tracked.get(designBranch(name)) ?? tracked.get("main");
      if (tip === undefined) return { sittings: [], last: [] };
      const known = histories.get(name);
      if (known?.tip === tip) return known.history;
      const [line, every, now] = yield* Effect.all(
        [
          git.line(tip, name, HISTORY_SAVES),
          git.everySave(tip, name, HISTORY_SAVES),
          git.filesAt(tip, name),
        ],
        { concurrency: 3 },
      );
      const saves = line.map((save) => ({ ...save, ...readSave(save.message) }));
      const onLine = new Set(line.map(({ sha }) => sha));
      const besides = every
        .filter(({ sha }) => !onLine.has(sha))
        .map((save) => ({ ...save, ...readSave(save.message) }))
        .filter(({ by, changes }) => by.length > 0 && changes.length > 0)
        .map(({ sha: id, at, by, changes }) => ({ id, at, from: at, by, changes, beside: true }));
      const sittings = [
        ...sittingsOf(saves).map((sitting) => ({ ...sitting, beside: false })),
        ...besides,
      ].toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));

      // The files at each save, from the newest back over what each changed: no call of its own.
      const wanted = new Set(sittings.map(({ id }) => id));
      const states = new Map<string, DesignFiles>();
      let files = now;
      for (const { sha, changes } of line) {
        if (wanted.has(sha)) states.set(sha, files);
        files = withChanges(files, changes, "before");
      }
      /** The design as a sitting left it, and the screens it took away. */
      const seen = ({ id, changes }: (typeof sittings)[number]): DesignFiles => {
        const left = states.get(id) ?? withChanges(now, changes, "after");
        return new Map([
          ...changes.flatMap(({ file, before, after }) =>
            after === null && before !== null ? [[file, before] as const] : [],
          ),
          ...left,
        ]);
      };
      yield* learnTitles(sittings.flatMap((sitting) => screensOf(seen(sitting))));
      /** What a sitting changed, in words, read once: neither side of a change ever changes. */
      const words = new Map<string, string | null>();
      const contentsOf = (changes: SavedChanges, side: "before" | "after") =>
        new Map(
          changes.flatMap(({ file, [side]: id }) => {
            const bytes = id === null ? undefined : texts.get(id);
            return bytes === undefined ? [] : [[file, decoder.decode(bytes)] as const];
          }),
        );
      const keyOf = (changes: SavedChanges) =>
        changes.map(({ file, before, after }) => [file, before, after].join(" ")).join("\n");
      const unread = sittings.filter(({ changes }) => known?.words.has(keyOf(changes)) !== true);
      const texts = yield* pastContents(
        unread.flatMap(({ changes }) =>
          changes.flatMap(({ file, before, after }) =>
            isDesignTextFile(file) ? [before, after].filter((id) => id !== null) : [],
          ),
        ),
      );
      const names = new Map(sittings.map((sitting) => [sitting, namedThen(seen(sitting))]));
      for (const sitting of sittings) {
        const { changes } = sitting;
        const key = keyOf(changes);
        const said = known?.words.get(key);
        // A long history's pages are read one row at a time, never holding up who draws.
        if (said === undefined) yield* Effect.yieldNow;
        words.set(
          key,
          said !== undefined
            ? said
            : changeWords(
                contentsOf(changes, "before"),
                contentsOf(changes, "after"),
                changes.map(({ file }) => file),
                Object.fromEntries(names.get(sitting)!),
              ),
        );
      }
      const began = sittings.findLast(({ beside }) => !beside);
      const history: DesignHistory = {
        sittings: sittings.map((sitting) => {
          const { changes, beside, ...told } = sitting;
          const called = names.get(sitting)!;
          // The first drew all there is: its screens say it better.
          const what =
            sitting === began && changes.every(({ before }) => before === null)
              ? null
              : words.get(keyOf(changes));
          return {
            ...told,
            ...(what === null || what === undefined ? {} : { what }),
            files: changes.map(({ file }) => file),
            names: Object.fromEntries(
              changes.flatMap(({ file }) => {
                const said = called.get(file);
                return said === undefined ? [] : [[file, said]];
              }),
            ),
            ...(beside ? { beside: true as const } : {}),
          };
        }),
        last: lastTouched(saves),
      };
      histories.set(name, { tip, history, states, words });
      return history;
    });

  /** A state of the design its history holds, by file; a name it does not hold is no state of it. */
  const stateAt = (name: string, id: string) =>
    pressed(
      Effect.gen(function* () {
        const files =
          histories.get(name)?.states.get(id) ??
          ((yield* git.holds(id)) ? yield* git.filesAt(id, name) : NO_FILES);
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
        yield* pass(true);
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
            if (!sameFiles(ours, settledAs.get(name) ?? NO_FILES)) return false;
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
        yield* pass(true);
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
        const folder = folderOf(name);
        const folded = yield* disk.lockOf(folder).withPermits(1)(
          Effect.gen(function* () {
            const ours = (yield* readFolder(folder))?.files ?? NO_FILES;
            if (!sameFiles(ours, settledAs.get(name) ?? NO_FILES)) return null;
            const done = yield* fold({
              name,
              ours,
              base: common,
              theirs,
              from: null,
              older: NO_CONTENTS,
            });
            return done === null ? null : { ...done, ours };
          }),
        );
        if (folded === null)
          return yield* notNow("It is being drawn on: bring it in once it rests");
        settledAs.set(name, folded.files);
        yield* keepBeside({ name, ...folded, from: tip, stands: main });
        const mate = yield* options.mate;
        const kept = besides.get(name) ?? [];
        // Main is in this design's history from here on, so what it holds now is no news again.
        const sha = yield* git.commit({
          name,
          files: folded.files,
          parents: [tip, main, ...kept],
          over: main,
          message: saveMessage({ design: name, screens: "all", record: { by: [], files: [] } }),
          author: { name: mate.name, email: `${mate.id}@mate.invalid` },
        });
        const pushed = yield* git.push(remote, sha, designBranch(name));
        if (pushed._tag === "refused") return yield* notNow(refusedWords(pushed.reason));
        if (pushed._tag === "pushed") {
          yield* git.share(name, sha);
          besides.delete(name);
        }
        // Another Mate saved in the same moment: what came in stands in the folder and is saved on top.
        touchedNames.add(name);
        hurried.add(name);
        yield* pass(true);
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
        yield* pass(true);
        return { _tag: "in-draft", number: draft.number };
      }),
    );

  /** Asks HQ for a design's branches now, and saves what stands without waiting for it to settle. */
  const lookNow = (name: string | null) => {
    if (name !== null) {
      touchedNames.add(name);
      hurried.add(name);
    }
    lookWanted = true;
    Queue.offerUnsafe(woken, undefined);
  };

  /** Tells the other Mates that have it open what one write left in a design. */
  const tell = (name: string, writes: ReadonlyArray<LiveWrite>, pictures: boolean) =>
    Effect.gen(function* () {
      if (!isLiveName(name)) return;
      for (const { was, text } of writes)
        for (const one of [was, text]) if (one !== null) remember(one);
      // The design's list goes with the design alone: a deletion is saved at once for the others.
      if (writes.some(({ path: file, text }) => file === MANIFEST_FILE && text === null))
        lookNow(name);
      const { files, whole } = liveFiles(writes);
      if (files.length > 0) {
        // Past every step seen here: the others order it after all of them.
        const seq = (clocks.get(name) ?? 0) + 1;
        clocks.set(name, seq);
        const told = new Map(toldClock.get(name));
        for (const { path: file } of files) told.set(file, seq);
        toldClock.set(name, told);
        yield* options.link.tell({ type: "design-change", design: name, seq, files });
      }
      // What a change does not carry, a picture or a large screen, the others read from git.
      if (!whole || pictures) lookNow(name);
    });

  /**
   * Two texts of one file written since `base`, put together the same way at every Mate that gets
   * both: null where they meet, which the next save settles.
   */
  const joinLive = (file: string, base: string, mine: string, theirs: string) =>
    Effect.gen(function* () {
      const [a, b] = [mine, theirs].toSorted() as [string, string];
      const before = yield* textOf(base);
      const kind = designFileKind(file);
      const whole = (joined: Joined | null) =>
        joined === null || joined.met.length > 0 ? null : joined.text;
      if (kind === "manifest" || kind === "screen" || kind === "part")
        return whole(joinFile(file, before, a, b));
      const lines = yield* git.joinText(before, a, b, "none");
      if (kind !== "theme") return lines;
      return whole(
        mergeTheme(before, a, b, lines ?? (yield* git.joinText(before, a, b, "ours")) ?? a),
      );
    }).pipe(
      // The contents they were made from never came here: the save has the whole history.
      Effect.catchTags({ DesignGitError: () => Effect.succeed(null) }),
    );

  /**
   * Another Mate's write, into this folder at once where it follows from what stands. `landed` is
   * told what stands then, before anybody else writes or reads the folder.
   */
  const take = (change: DesignChangeDown, landed: Landed) =>
    Effect.gen(function* () {
      const { design: name } = change;
      if (!opened || !isDesignName(name)) return;
      const sender = [change.mate, change.run, name].join("\n");
      const mateOf = `${change.mate}\n`;
      const heard = heardFrom.get(sender) ?? { seq: 0, files: new Map<string, string | null>() };
      if (change.seq <= heard.seq) return;
      // Deleted whole: its save says so, and by whom.
      if (
        change.files.some(({ path: file, content }) => file === MANIFEST_FILE && content === null)
      )
        return lookNow(name);
      const folder = folderOf(name);
      const stands = new Map(heard.files);
      const credits: Array<() => void> = [];
      const edits: Array<DiskEdit> = [];
      const taken: Array<string> = [];
      /** What stood before another Mate's change first came: kept, to go back to. */
      const stood: Array<string> = [];
      /** Whose hand each file taken is. */
      const whose = new Map<string, ReadonlyArray<DesignBy>>();
      let behind = false;
      const now = yield* Clock.currentTimeMillis;
      const written = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          for (const { path: file, content, blob, base, by } of change.files) {
            if (!isDesignFileName(file) || !isDesignTextFile(file)) continue;
            if (content === undefined) {
              behind = true;
              continue;
            }
            const absolute = path.join(folder, file);
            const held = yield* fs.readFile(absolute).pipe(
              Effect.map(Option.some),
              Effect.catchTags({
                PlatformError: (error) =>
                  isNotFound(error) ? Effect.succeedNone : Effect.fail(error),
              }),
            );
            const mine = Option.isNone(held) ? null : contentId(held.value);
            const theirs = content === null ? null : remember(content);
            if (theirs !== null && theirs !== blob) continue;
            // What was written here since the last write known is a step of this Mate's own.
            yield* stepOf(name, file, mine);
            // What stands is that Mate's own change no save holds yet: this one follows it.
            const unsaved = theirsHere.get(name)?.get(file);
            // Exactly as their last change left it: nothing of this Mate's is in it.
            const own =
              unsaved !== undefined &&
              unsaved.changes.at(-1)?.after === mine &&
              unsaved.from.startsWith(mateOf);
            const how = takeLive({
              mine,
              theirs,
              base: base ?? null,
              last: own ? mine : heard.files.get(file),
            });
            if (how === "none") stands.set(file, theirs);
            else stands.delete(file);
            if (how === "none" || how === "wait") continue;
            // What their change is taken back to, here and wherever it was made on.
            if (Option.isSome(held)) stood.push(decoder.decode(held.value));
            let id = theirs;
            let text = content;
            if (how === "join") {
              text = yield* joinLive(
                file,
                base!,
                decoder.decode(Option.getOrThrow(held)),
                content!,
              );
              if (text === null) continue;
              id = remember(text);
              // What their change was made on, to take it back out by.
              taken.push(yield* textOf(base!));
            } else stands.set(file, theirs);
            edits.push({
              file,
              base: Option.isNone(held) ? null : revisionOf(held.value),
              bytes: text === null ? null : encoder.encode(text),
            });
            if (content !== null) taken.push(content);
            const hand: DesignBy =
              by === undefined
                ? {
                    kind: "mate",
                    id: change.mate,
                    name: matesCalled.get(change.mate) ?? "Another Mate",
                  }
                : { kind: "person", id: by.userId, name: by.name };
            whose.set(file, [hand]);
            credits.push(() => {
              const others = theirsHere.get(name) ?? new Map();
              others.set(file, {
                id,
                // Their write alone: taken whole, from what stood here; put together, from what
                // they wrote on. Never what else their text carries.
                changes: [
                  ...(others.get(file)?.changes ?? []),
                  {
                    before: how === "take" ? mine : (base ?? null),
                    after: theirs,
                    clock: change.seq,
                    seat: change.mate,
                  },
                ],
                at: now,
                from: sender,
                by: hand,
              });
              theirsHere.set(name, others);
              knownNow(name, file, id);
            });
          }
          if (edits.length === 0) return true;
          if ((yield* disk.write(folder, edits, "project"))._tag !== "written") return false;
          yield* landed(name, edits, whose);
          return true;
        }),
      );
      // Written over meanwhile: nothing of it was taken, and the next save brings it.
      if (!written) return;
      heardFrom.set(sender, { seq: change.seq, files: stands });
      // Its counter seen here: this Mate's next step comes after it.
      clocks.set(name, Math.max(clocks.get(name) ?? 0, change.seq));
      for (const credit of credits) credit();
      yield* keepOthers;
      if (behind) lookNow(name);
      // What both sides share from here on, held for as long as it takes a save to say so.
      yield* Effect.forEach([...taken, ...stood], git.keepText, { discard: true });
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
        Queue.offerUnsafe(woken, undefined);
      }),
    ),
    Effect.forkScoped,
  );
  // Work a restart left unsaved is saved without waiting for somebody to open the designs.
  if (yield* fs.exists(designs)) yield* Deferred.succeed(started, undefined);

  return {
    /** The designs' folder made and kept in step from now on. */
    ready: Effect.gen(function* () {
      yield* fs.makeDirectory(designs, { recursive: true });
      yield* Deferred.succeed(started, undefined);
    }),
    /** HQ is asked again, where somebody looks: the Mate's Drafts may have moved. */
    relook,
    /** While held, what other Mates save comes in by itself. */
    looking: Effect.acquireRelease(
      Effect.sync(() => {
        lookers++;
        lookWanted = true;
        Queue.offerUnsafe(woken, undefined);
      }),
      () =>
        Effect.sync(() => {
          lookers--;
        }),
    ),
    /** Takes a design into main: a change of its own, which HQ merges by itself. */
    merge,
    /** Puts the newest save in the Draft the design goes with, and hands that over again. */
    addToDraft: (name: string) => one.withPermits(1)(addToDraft(name)),
    /** Brings main's newer state of a design into it. */
    bringIn: (name: string) => one.withPermits(1)(bringIn(name)),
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
        const last = opened ? yield* git.shared(name) : null;
        if (last === null || (yield* git.filesAt(last, name)).size === 0) return null;
        const found = { by: handsOn(name, [...(drawn.get(name)?.keys() ?? [])]), back: last };
        deletions.set(name, found);
        return found;
      }).pipe(Effect.catchTags({ DesignGitError: () => Effect.succeed(null) })),
    bringBack: (name: string, id: string, by: DesignBy | null, landed: Landed) =>
      one.withPermits(1)(bringBack(name, id, by, landed)),
    /**
     * A conversation draws this design now, on its canvas or by a tool call. `wrote` false: the call
     * named it and may only have read it, so it counts where the folder moved since the last pass.
     */
    drawingIn: (name: string, conversation: string, wrote: boolean) =>
      Effect.gen(function* () {
        if (wrote || touchedNames.has(name)) drawnIn.set(name, conversation);
        // What its agent read is what its next writing is made on.
        if (wrote || !isDesignName(name)) return;
        const read = yield* Effect.option(readFolder(folderOf(name)));
        // Not read: its next writing is read against what this Mate knew last.
        if (Option.isSome(read) && read.value !== null)
          agentRead.set(name, new Map(read.value.files));
      }),
    /** A person wrote `files` of a design by hand, null for one removed; the rest is the Mate's. */
    drew: (name: string, by: DesignBy, files: ReadonlyMap<string, Uint8Array | null>) =>
      Effect.sync(() =>
        drew(
          name,
          by,
          new Map(
            [...files].map(([file, bytes]) => [file, bytes === null ? null : contentId(bytes)]),
          ),
        ),
      ),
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
                Option.isSome(tracked) &&
                tracked.value.get(branch) === head;
              if (opened && !known) lookNow(null);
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
        yield* guarded(true);
        return standings.get(name);
      }),
    /** Where a design of the project stands; undefined before the first look at it. */
    standing: (name: string): DesignSaved | undefined => standings.get(name),
    changes: Stream.fromPubSub(told),
    clashes: Stream.fromPubSub(clashed),
  };
});

export type ProjectDesigns = Effect.Success<ReturnType<typeof make>>;
