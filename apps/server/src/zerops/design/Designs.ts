/**
 * Designs: the folders `design/<name>` of the Mate's working copies, streamed to the canvas as
 * they change on disk and written all or none on its edits. The files are the only record: the
 * service keeps what it last read only to send what changed.
 *
 * A change made through a mount fires a watch (inotify); one made on the service itself (git over
 * SSH, a command there) fires none, so every watched design is read again at each end of an
 * agent's tool call and turn. One watch per design however many viewers, closed with the last.
 * Every read of a working copy is bounded: a mount whose service sleeps holds back nothing else.
 *
 * @module Designs
 */
import {
  DESIGN_ASSET_MAX_BYTES,
  DESIGN_FILE_MAX_BYTES,
  DesignError,
  type MadeFit,
  type DesignAsset,
  type DesignBringPageInput,
  type DesignBrought,
  type DesignPictured,
  type DesignTakePictureInput,
  type DesignPageRead,
  type DesignReadPageInput,
  type DesignAside,
  type DesignBy,
  type DesignBringBackInput,
  type DesignCarried,
  type DesignClash,
  type DesignCopied,
  type DesignCopyInput,
  type DesignVectoriseInput,
  type DesignEvent,
  type DesignFile,
  type DesignWriting,
  type DesignFileEdit,
  type DesignHandOrigin,
  type DesignHistory,
  type DesignPast,
  type DesignList,
  type DesignListEvent,
  type DesignAssetPut,
  type DesignFindFontsInput,
  type DesignFontsFound,
  type DesignFontTaken,
  type DesignPutAssetInput,
  type DesignPutPhotoFileInput,
  type DesignPhotoFilePut,
  type DesignTakeFontInput,
  type DesignSaved,
  type DesignSummary,
  type DesignWriteInput,
  type DesignWriteResult,
  type SpiEvent,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as Queue from "effect/Queue";
import * as RcMap from "effect/RcMap";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpServer } from "effect/http";

import { applyEdit } from "@t3tools/shared/design/edit";
import { FONT_FILE } from "@t3tools/shared/design/fonts";
import {
  boxFitEdits,
  newPictureEdits,
  newVideoEdits,
  pictureTargetOf,
  type PictureTarget,
} from "@t3tools/shared/design/pictures";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

import { signFolderAddress } from "../../assets/AssetAccess.ts";
import { makeSendLanes } from "../../sendLanes.ts";
import { readFontFile } from "./designFonts.ts";
import type { NamedFiles } from "./designRecord.ts";
import { type PageMoved, seatTail, type StaleChange } from "./designSteps.ts";
import { DesignCopies } from "../../spi/designCopies.ts";
import { DesignWriteGuard } from "../../spi/designWriteGuard.ts";
import { FilesBeingWritten, type FileBeingWritten } from "../../spi/filesBeingWritten.ts";
import {
  findOpenFonts,
  makeOpenFontSource,
  OPEN_FONT_BYTES_MOST,
  type OpenFontSource,
} from "./openFonts.ts";
import * as ProcessRunner from "../../processRunner.ts";
import * as DesignBrowserModule from "./designBrowser.ts";
import { type DesignLooks, designLooksIn } from "./designLooks.ts";
import { pageAddress, pageName, pageScreenText, type DesignBrowserShape } from "./designBrowser.ts";
import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { resolveListeningPort } from "../../startupAccess.ts";
import {
  COPIES_FOLDER,
  copyFolderName,
  DESIGNS_FOLDER,
  MANIFEST_FILE,
  PROJECT_HOME,
  designFileKind,
  designNamed,
  designPathOf,
  projectDesignsIn,
  folderInWords,
  readManifest,
  rowArrivals,
  writeManifest,
} from "@t3tools/shared/design/format";
import { listChanges } from "@t3tools/shared/design/list";
import { listWords } from "@t3tools/shared/listWords";
import { DESIGN_GUIDE } from "@t3tools/shared/design/guide";
import { BOXES_KEYWORD } from "@t3tools/shared/design/io/elementBoxes";
import { pngSize, withPngText } from "@t3tools/shared/design/io/pngText";
import type { RowSpot } from "@t3tools/shared/design/model";
import {
  PAGE_PICTURE,
  facesInSheet,
  fontsStyle,
  snapshotToHtml,
  type SnapshotNode,
} from "@t3tools/shared/design/io/snapshot";
import { inWayOrder } from "@t3tools/shared/design/io/ways";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

import { ServerConfig } from "../../config.ts";
import { ProviderRuntimeEventBus } from "../../spi/ProviderRuntimeEventBus.ts";
import { isZeropsEnvironment, type ZeropsEnvironment } from "../ZeropsEnvironment.ts";
import { ZeropsMateKey } from "../ZeropsMateKey.ts";
import { ZeropsMatePeers } from "../ZeropsMatePeers.ts";
import { ZeropsMateState } from "../ZeropsMateState.ts";
import { ZEROPS_WORKSPACE_ROOT, ZeropsRepositorySource } from "../ZeropsRepositorySource.ts";
import {
  freeAssetName,
  freeCopyName,
  isDesignAssetFile,
  isDesignFileName,
  contentId,
  fileAddress,
  isDesignTextFile,
  parseDesignPath,
  revisionOf,
  photoFileKind,
  sniffAsset,
  DESIGN_ROUTE_PREFIX,
} from "./designFiles.ts";
import { AgentDraws } from "./agentDraws.ts";
import { DesignLink } from "./designLink.ts";
import { isLiveName, LIST_OPEN, type LiveWrite, OPEN_AT_MOST } from "./designLive.ts";
import { type DesignDisk, makeDesignDisk } from "./designDisk.ts";
import { isDesignName, refusedWords } from "./designSave.ts";
import { vectorise as traceToSvg } from "./designVectorise.ts";
import { makeWatches } from "./designWatch.ts";
import { makeDesignHq } from "./designHq.ts";
import * as ProjectDesignsModule from "./ProjectDesigns.ts";
import type { DesignRemoteRead, ProjectDesigns } from "./ProjectDesigns.ts";
import {
  type DesignState,
  diffDesign,
  EMPTY_DESIGN,
  readAsset,
  readDesign as readDesignWith,
  readSettled,
} from "./designRead.ts";

/** The longest one picture's tracing may take. */
const VECTORISE_BOUND = Duration.seconds(30);
/** How long one read of a working copy may take before it counts as asleep. */
const READ_BOUND = Duration.seconds(5);
/** How long after a first read of the designs that failed they are read again. */
const LIST_AGAIN = Duration.seconds(1);
/**
 * How long the list rests after it was told: what changes meanwhile (a start settles every design,
 * each its own standing) is told once, with the rest, as it then stands.
 */
const LIST_REST = Duration.millis(500);
/** How long a design an agent's call wrote in stays told as its conversation's after the call. */
const MADE_COMES_WITHIN = Duration.seconds(5);
/**
 * A design's signed address is good for one to two of these: the same within one, so a page's
 * pictures keep their address, and sent again fresh at its end to every viewer.
 */
const ADDRESS_PERIOD_MS = 60 * 60 * 1000;
/** design.json as this server wrote it with a screen's row, told in that screen's own change. */
interface DesignRowed {
  readonly file: string;
  readonly revision: string;
  readonly text: string;
  readonly by: "server";
}
const NO_FILES: ReadonlyArray<DesignRowed> = [];
const NOTHING_MOVED: ReadonlyMap<string, ReadonlyArray<PageMoved>> = new Map();

export interface DesignsOptions {
  /** What design paths are relative to; canonical. */
  readonly root: string;
  /** Writes a design's folder, one at a time per folder. */
  readonly disk: DesignDisk;
  /**
   * Where else in the workspace a design may be found, relative to `root`; `""` is `root` itself:
   * services' code, the server's own folder.
   */
  readonly copies: Effect.Effect<ReadonlyArray<string>>;
  /**
   * The project's designs and the folder that holds them, where every new one goes. None where the
   * server runs in no project's container: designs are the working copies' own there.
   */
  readonly project?:
    | {
        readonly home: string;
        readonly designs: ProjectDesigns;
        /** The project's other Mates, through HQ: what is open here, and what they write. */
        readonly link: Pick<DesignLink["Service"], "live" | "open" | "told">;
      }
    | undefined;
  /** Each end of an agent's tool call or turn: changes made on a service fire no watch. */
  readonly settled: Stream.Stream<unknown>;
  /** Each start and end of a conversation's agent's calls: what it may have read and drawn. */
  readonly drawing?: Stream.Stream<AgentCall>;
  /** Each file a conversation's call begins to write, and each end of a call or a turn. */
  readonly writing?: Stream.Stream<WritingNow>;
  /** Each conversation archived, as its record moves: its copies of the designs go. */
  readonly archived?: Stream.Stream<string>;
  /** The guide's address inside the container, on the port the server really listens on. */
  readonly guide: Effect.Effect<string>;
  /** The container's own browser, to bring a page of the web in; none outside a container. */
  readonly browser?: DesignBrowserShape | undefined;
  /** Where open fonts are found and fetched from; absent where a server reaches nothing. */
  readonly fonts?: OpenFontSource | undefined;
}

/** A design as the local pages read it once: its files and where its pictures load from. */
export interface DesignRead {
  readonly path: string;
  readonly state: DesignState;
  /** `<prefix><file>` opens a picture, font or other file of the design. */
  readonly prefix: string;
}

export interface DesignsShape {
  /** Every design in the working copies, whole at each change: an older web's (`subscribeDesigns`). */
  readonly list: Stream.Stream<DesignList>;
  /** Every design in the working copies, whole once, then only what changed. */
  readonly listEvents: Stream.Stream<DesignListEvent>;
  /** One design: first whole, then only what changed. */
  readonly subscribe: (path: string) => Stream.Stream<DesignEvent, DesignError>;
  /**
   * The pages of one design agents' calls are writing now, as far as each has come
   * (`DesignWriting`): a picture of the work under way, from the moment of asking.
   */
  readonly writing: (path: string) => Stream.Stream<DesignWriting, DesignError>;
  /**
   * What each conversation's calls write in the project's designs now, from the first letters of
   * each file's name (`WritingPages`): now, then at each change.
   */
  readonly writingPages: Stream.Stream<WritingPages>;
  /** `by`: whose hand wrote it. */
  readonly write: (
    input: DesignWriteInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignWriteResult, DesignError>;
  readonly putAsset: (
    input: DesignPutAssetInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignAssetPut, DesignError>;
  /**
   * One file of a photo's folder under the exact name its editor's Done gives: a tile there
   * already is taken as it stands (named by what it holds), a state written already is refused.
   */
  readonly putPhotoFile: (
    input: DesignPutPhotoFileInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignPhotoFilePut, DesignError>;
  /** The open fonts a person means by what they typed of a name. */
  readonly findFonts: (input: DesignFindFontsInput) => Effect.Effect<DesignFontsFound, DesignError>;
  /**
   * An open font into a design: its files and its licence's text under `assets/`; answers the
   * files, each with what it says of itself, for the page to write their faces.
   */
  readonly takeFont: (
    input: DesignTakeFontInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignFontTaken, DesignError>;
  /**
   * Files of one design into another of this Mate's, under free names, the copied texts naming
   * each so; answers where each landed.
   */
  readonly copy: (
    input: DesignCopyInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignCopied, DesignError>;
  /** One of a design's pictures traced to SVG; nothing is written. */
  readonly vectorise: (
    input: DesignVectoriseInput,
  ) => Effect.Effect<{ readonly svg: string }, DesignError>;
  /** A design found outside the project becomes the project's; answers its path there. */
  readonly move: (
    path: string,
    by: DesignBy | null,
  ) => Effect.Effect<{ readonly path: string }, DesignError>;
  /** Takes a design of the project into its main. */
  readonly merge: (path: string) => Effect.Effect<DesignCarried, DesignError>;
  /** Puts a design's newest save in its Draft, for a person to review again. */
  readonly addToDraft: (path: string) => Effect.Effect<DesignCarried, DesignError>;
  /** Brings what the project's main holds newer of a design into it. */
  readonly bringIn: (path: string) => Effect.Effect<DesignCarried, DesignError>;
  /** What was drawn in a design of the project, sitting by sitting. */
  readonly history: (path: string) => Effect.Effect<DesignHistory, DesignError>;
  /** A design of the project as its history holds it. */
  readonly stateAt: (path: string, id: string) => Effect.Effect<DesignPast, DesignError>;
  /** Makes a design again what it was, as a change of the person's. */
  readonly bringBack: (
    input: DesignBringBackInput,
    by: DesignBy | null,
  ) => Effect.Effect<void, DesignError>;
  /** Brings a page of the web in as a new screen, read by the container's own browser. */
  readonly bringPage: (
    input: DesignBringPageInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignBrought, DesignError>;
  /**
   * A box of a page a picture or video can be made into, by its lasting id: what it holds now (a
   * picture's file, or none); refused where the design is only looked at or the box is gone.
   */
  readonly madeTarget: (
    path: string,
    screen: string,
    element: string,
  ) => Effect.Effect<PictureTarget, DesignError>;
  /**
   * The design here a made file is written into, by its own path, however an agent wrote it
   * (`designNamed`); refused where there is none of that name (with the names there are), or it is
   * only looked at.
   */
  readonly madeInto: (written: string) => Effect.Effect<string, DesignError>;
  /**
   * A conversation's copy of the design given what it holds now, a made file with it, where its
   * agent draws in one and no call of it writes there now; else it comes at the next words.
   */
  readonly madeToCopy: (conversation: string, path: string) => Effect.Effect<void>;
  /** One of a design's own pictures, every byte: what a make starts from. */
  readonly assetBytes: (
    path: string,
    file: string,
  ) => Effect.Effect<{ readonly bytes: Uint8Array; readonly mimeType: string }, DesignError>;
  /**
   * A made file put in the design as `name` (`assets/<words>-<make>`, its kind's extension added),
   * once: a delivery told again finds it there and keeps it. Answers its name.
   */
  readonly putMade: (
    path: string,
    name: string,
    bytes: Uint8Array,
    by: DesignBy | null,
  ) => Effect.Effect<string, DesignError>;
  /**
   * A made file put in its box as this Mate's own write, the edits a canvas makes for a file put in
   * by hand (`newPictureEdits`, `newVideoEdits`); `gone` where the box is no longer there, or no
   * longer takes one. Nothing where the box holds the file already.
   */
  readonly placeMade: (input: {
    readonly path: string;
    readonly screen: string;
    readonly element: string;
    readonly file: string;
    readonly kind: "picture" | "video";
    /** A wider picture's: its box takes its shape in the same write (`boxFitEdits`). */
    readonly fit?: MadeFit;
  }) => Effect.Effect<"placed" | "gone", DesignError>;
  /** Takes a picture of a page of the web into the design's assets, its boxes inside it. */
  readonly takePicture: (
    input: DesignTakePictureInput,
    by: DesignBy | null,
  ) => Effect.Effect<DesignPictured, DesignError>;
  /** Reads a page of the web with the container's own browser for a change's review; writes nothing. */
  readonly readPage: (input: DesignReadPageInput) => Effect.Effect<DesignPageRead>;
  readonly read: (path: string) => Effect.Effect<DesignRead, DesignError>;
  /**
   * What of the designs holds a Mate's update (`readMateUpdateOwners`): whether a design drawn here
   * is not saved yet, and when a person's last step came (epoch ms; absent before any since the
   * start); `updateChanges` tells either anew.
   */
  readonly updateFacts: Effect.Effect<{
    readonly unsaved: boolean;
    readonly lastStepAt: number | undefined;
  }>;
  readonly updateChanges: Stream.Stream<void>;
}

export class Designs extends Context.Service<Designs, DesignsShape>()("t3/zerops/design/Designs") {}

/** Whether a file's words read as JSON: a design.json half written by its writer does not. */
const readsAsJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** A folder's read under way: when it began, and its end. */
/** A working copy's designs as the list last read them, by design folder (null: no design). */
interface CopyRead {
  readonly held: ReadonlyMap<string, DesignSummary | null>;
  readonly folders: ReadonlyArray<string>;
  readonly summaries: ReadonlyArray<DesignSummary>;
}

interface ReadTurn {
  readonly since: number;
  readonly ended: Deferred.Deferred<void>;
}

const failure = (failure: DesignError["failure"], message: string) =>
  new DesignError({ failure, message });

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

/** A design's pictures and fonts as a canvas loads them, each at its revision's address. */
const assetsOf = (state: DesignState, prefix: string): ReadonlyArray<DesignAsset> =>
  [...state.assets].map(([file, revision]) => ({
    file,
    revision,
    url: fileAddress(prefix, file, revision),
  }));

/** A design's event as its folder tells it, before the Mate's place in the order is put on it. */
type FolderEvent =
  | Extract<DesignEvent, { readonly _tag: "gone" }>
  | (Omit<
      Extract<DesignEvent, { readonly _tag: "snapshot" }>,
      "seat" | "clock" | "look" | "files"
    > & {
      readonly files: ReadonlyArray<DesignFile>;
    })
  | (Omit<
      Extract<DesignEvent, { readonly _tag: "changed" }>,
      "seat" | "clock" | "look" | "files"
    > & {
      readonly files: ReadonlyArray<DesignFile>;
    });

/** A folder's event before the number of the state it tells is put on it. */
type Unversioned = FolderEvent extends infer E
  ? E extends FolderEvent
    ? Omit<E, "version">
    : never
  : never;

/** A write as the folder took it: its files as written, before any canvas is shown them. */
type FolderWrite =
  | { readonly _tag: "written"; readonly files: ReadonlyArray<DesignFile> }
  | {
      readonly _tag: "conflict";
      readonly files: ReadonlyArray<DesignFile>;
      readonly removed: ReadonlyArray<string>;
    };

const isDesignError = Schema.is(DesignError);

/** Said where a design found in a copy is asked to change: it is only looked at. */
const LOOK_ONLY = "A design found here is only looked at: designs are drawn in the project's own";
/** The seat a look-only design's events carry: nobody draws on it. */
const NOBODY = "";

const snapshotOf = (path: string, state: DesignState, prefix: string): Unversioned => ({
  _tag: "snapshot",
  path,
  files: [...state.files.values()],
  assets: assetsOf(state, prefix),
  skipped: state.skipped,
});

/** A design of the project not looked at yet: its first look is under way, or git takes no such name. */
const unlooked = (name: string): DesignSaved =>
  isDesignName(name) ? { _tag: "saving" } : { _tag: "waiting", why: "name" };

export const make = Effect.fn("Designs.make")(function* (options: DesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scope = yield* Effect.scope;
  const signingKey = yield* AssetSigningKey;
  const root = options.root;
  /**
   * A design read again, a text the read before took kept where the disk shows it the same: only on
   * the Mate's own disk, which holds the project's designs. A service's mounted folder may answer a
   * look from what it kept for a while, and its change time is its modification time: there every
   * text is read again.
   */
  const readDesign = (folder: string, previous: DesignState) =>
    readDesignWith(
      folder,
      project !== undefined && folder.startsWith(`${path.join(root, project.home)}/`)
        ? previous
        : { ...previous, looks: EMPTY_DESIGN.looks },
    ).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
    );

  const { disk, project } = options;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const { lockOf } = disk;
  /**
   * The states this server shows of its designs, numbered by one counter for its whole run, so a
   * write's answer outnumbers whatever was told before it, watched or not (SAVES-OPS.md §6b).
   */
  let shown = 0;
  const nextVersion = () => ++shown;
  /** When a person's last step came, by a canvas's write; told anew by `stepTold`. */
  let lastStepAt: number | undefined;
  const stepTold = yield* PubSub.sliding<void>(1);
  /** The folder a new design goes in: the project's, else the first working copy. */
  const home = Effect.map(options.copies, (copies) => project?.home ?? copies[0]);
  /** Every place a design is looked for, the project's first. */
  const places = Effect.map(options.copies, (copies) =>
    project === undefined ? copies : [project.home, ...copies],
  );
  /** The project's design a path names, by its folder's name; null for one elsewhere. */
  const projectName = (designPath: string): string | null => {
    const parsed = parseDesignPath(designPath);
    return parsed !== null && project !== undefined && parsed.copy === project.home
      ? parsed.name
      : null;
  };

  /**
   * A read bounded by `READ_BOUND`, one at a time in each folder: a reader waits, as long at most,
   * for the read under way, which may have begun before what it came for, and then reads itself.
   * One still running past its bound (a copy asleep) is left to finish on its own, no second is
   * started beside it, and whoever asks meanwhile hears none at once.
   */
  const running = new Map<string, ReadTurn>();
  const bounded = <A, E>(
    key: string,
    effect: Effect.Effect<A, E>,
  ): Effect.Effect<Option.Option<A>, E> => {
    /** Starts the read, or answers the one under way. */
    const begin = (since: number): Effect.Effect<Fiber.Fiber<A, E> | ReadTurn> =>
      Effect.uninterruptible(
        Effect.suspend((): Effect.Effect<Fiber.Fiber<A, E> | ReadTurn> => {
          const ahead = running.get(key);
          if (ahead !== undefined) return Effect.succeed(ahead);
          const ended = Deferred.makeUnsafe<void>();
          running.set(key, { since, ended });
          const over = Effect.suspend(() => {
            running.delete(key);
            return Deferred.succeed(ended, undefined);
          });
          return effect.pipe(Effect.ensuring(over), Effect.forkIn(scope));
        }),
      );
    return Effect.gen(function* (): Effect.fn.Return<Option.Option<A>, E> {
      const asked = yield* Clock.currentTimeMillis;
      for (;;) {
        const now = yield* Clock.currentTimeMillis;
        const turn = yield* begin(now);
        if (!("ended" in turn))
          return yield* Fiber.join(turn).pipe(Effect.timeoutOption(READ_BOUND));
        const left = Math.min(turn.since, asked) + Duration.toMillis(READ_BOUND) - now;
        if (left <= 0) return Option.none();
        yield* Deferred.await(turn.ended).pipe(Effect.timeoutOption(left));
      }
    }).pipe(
      Effect.tap((read) =>
        Option.isNone(read)
          ? Effect.logWarning("A design's working copy did not answer in time", {
              folder: path.relative(root, key),
            })
          : Effect.void,
      ),
    );
  };

  /**
   * A design's own path (`<copy>/design/<name>`) from how anybody writes it: a path the canvas
   * uses stands; any other way of naming the project's design (`designNamed`: its name alone, as
   * the guide's `<folder>`, `design/<name>`, a path to its folder or to a conversation's copy of
   * it) is the design in its own folder. Null where it names no design.
   */
  const ownPath = (written: string) =>
    Effect.gen(function* () {
      const parsed = designPathOf(written) === undefined ? parseDesignPath(written) : null;
      // `design/<name>` is the project's design where there is a project, else the root's own.
      if (parsed !== null && (parsed.copy !== "" || project === undefined)) return written;
      const name = designNamed(written);
      const into = yield* home;
      return name === null || !isDesignName(name) || into === undefined
        ? null
        : [into, DESIGNS_FOLDER, name].filter((part) => part !== "").join("/");
    });

  /** The design a path names: its folder, canonical where it exists, and whether it does. */
  const locate = (designPath: string) =>
    Effect.gen(function* () {
      const own = yield* ownPath(designPath);
      const parsed = own === null ? null : parseDesignPath(own);
      if (parsed === null) return yield* failure("outside_workspace", "Not a design's folder");
      if (!(yield* places).includes(parsed.copy))
        return yield* failure("not_found", "No working copy holds this design");
      if (project !== undefined && parsed.copy === project.home)
        yield* project.designs.ready.pipe(
          Effect.mapError(() => failure("unwritable", "The project's designs have no folder")),
        );
      const copy = yield* fs
        .realPath(path.join(root, parsed.copy))
        .pipe(Effect.mapError(() => failure("not_found", "The working copy is not there")));
      if (copy !== root && !copy.startsWith(`${root}/`))
        return yield* failure("outside_workspace", "The working copy leads out of the workspace");
      const lexical = path.join(copy, DESIGNS_FOLDER, parsed.name);
      const real = yield* fs.realPath(lexical).pipe(
        Effect.map(Option.some),
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error)
              ? Effect.succeed(Option.none<string>())
              : Effect.fail(failure("unreadable", "The design's folder could not be read")),
        }),
      );
      if (Option.isNone(real)) return { folder: lexical, exists: false };
      if (!real.value.startsWith(`${copy}/`))
        return yield* failure("outside_workspace", "The design's folder leads out of its copy");
      return { folder: real.value, exists: true };
    }).pipe(
      Effect.timeoutOrElse({
        duration: READ_BOUND,
        orElse: () => Effect.fail(failure("unreadable", "The working copy did not answer")),
      }),
    );

  const addressOf = (folder: string) =>
    Effect.gen(function* () {
      const period = Math.floor((yield* Clock.currentTimeMillis) / ADDRESS_PERIOD_MS);
      const prefix = yield* signFolderAddress({
        workspaceRoot: root,
        folder: path.relative(root, folder),
        expiresAt: (period + 2) * ADDRESS_PERIOD_MS,
      }).pipe(
        Effect.provideService(AssetSigningKey, signingKey),
        Effect.mapError(() => failure("unreadable", "The design's pictures could not be signed")),
      );
      return { prefix, renewAt: (period + 1) * ADDRESS_PERIOD_MS };
    });

  /**
   * Each design watched now, by its folder: what a tool call's end reads again, and what a write
   * tells its viewers itself, under the design's lock, before the write answers.
   */
  const watched = new Map<
    string,
    {
      readonly changes: Queue.Queue<void>;
      /** Pages named apart since it opened, by the name they had (`drawnOn`). */
      readonly moved: ReadonlyMap<string, ReadonlyArray<PageMoved>>;
      /** Reads the folder and tells what changed in it; asked under its lock. */
      readonly told: Effect.Effect<void>;
      readonly wrote: (
        files: ReadonlyArray<DesignFile>,
        removed: ReadonlyArray<string>,
        /** Whose hand it was here; `project`: another Mate's, which the others hear from it. */
        by: DesignBy | "project" | null,
        /** Whose hand each file removed was, where another Mate's write says it. */
        whoRemoved?: ReadonlyMap<string, ReadonlyArray<DesignBy>>,
      ) => Effect.Effect<void>;
      readonly clashed: (
        clashes: ReadonlyArray<DesignClash>,
        asides: ReadonlyArray<DesignAside>,
      ) => Effect.Effect<void>;
      /** Files told again as their text stands: with their ids and holds now (`madeAgain`). */
      readonly madeAgain: (files: ReadonlySet<string>) => Effect.Effect<void>;
    }
  >();
  /** Windows on the project's list of designs open here now. */
  let listsOpen = 0;
  /**
   * The conversations whose turn works here, each one somebody at the project's designs as a window
   * is: what other Mates save comes in (`looking`), the list counts as open to HQ, and so does each
   * design it has a copy of (`copied`, as its words last got them). Closed at the turn's end.
   */
  const working = new Map<string, Scope.Closeable>();
  const copied = new Map<string, ReadonlyArray<string>>();
  /**
   * The project's designs open here now, the latest opened last: whose changes this Mate hears. One
   * at a time, so the set told last is the latest.
   */
  const opening = Semaphore.makeUnsafe(1);
  const sayOpen = opening.withPermits(1)(
    Effect.suspend(() => {
      if (project === undefined) return Effect.void;
      const names = [
        ...new Set([
          ...[...working.keys()].flatMap((conversation) => copied.get(conversation) ?? []),
          ...[...watched.keys()].flatMap((folder) => {
            const name = projectName(path.relative(root, folder));
            return name === null ? [] : [name];
          }),
        ]),
      ].filter(isLiveName);
      return project.link.open(
        [...(listsOpen > 0 || working.size > 0 ? [LIST_OPEN] : []), ...names].slice(-OPEN_AT_MOST),
      );
    }),
  );
  /** Whether a picture or font is this Mate's own; one gone again by now is no longer anybody's. */
  const drawnHere = (folder: string, file: string) =>
    Effect.map(
      Effect.option(fs.readFile(path.join(folder, file))),
      (bytes) =>
        Option.isSome(bytes) && disk.originOf(folder, file, revisionOf(bytes.value)) !== "project",
    );
  /** Tells the project's other Mates what one write left in a design of its own. */
  const tellOthers = (
    folder: string,
    before: DesignState | null,
    change: {
      readonly files: ReadonlyArray<DesignFile>;
      readonly removed: ReadonlyArray<string>;
      readonly pictures: boolean;
      readonly by: DesignBy | null;
    },
  ) =>
    Effect.gen(function* () {
      const name = projectName(path.relative(root, folder));
      if (project === undefined || name === null) return;
      const live = yield* project.link.live;
      const heldAs = (file: string) => {
        const was = before?.files.get(file)?.text ?? null;
        return { was, before: was === null ? null : contentId(encoder.encode(was)) };
      };
      const left = (file: string, text: string | null): Omit<LiveWrite, "steps"> => {
        const blob = text === null ? null : contentId(encoder.encode(text));
        const by = change.by ?? project.designs.handOn(name, file, blob);
        return {
          path: file,
          ...heldAs(file),
          text,
          blob,
          by: by?.kind === "person" ? { userId: by.id, name: by.name } : null,
        };
      };
      const writes = [
        ...change.files.map(({ file, text }) => left(file, text)),
        ...change.removed.filter(isDesignTextFile).map((file) => left(file, null)),
      ];
      if (writes.length > 0 || change.pictures)
        yield* project.designs.tell(name, writes, change.pictures, live);
    });
  /** The open list reads `folder` again, or every folder (null); undefined while none is open. */
  let listChanged: ((folder: string | null) => void) | undefined;
  /** The list as this Mate last told it, whoever opened it: told at once to whoever asks next. */
  let lastList: DesignList | undefined;
  /**
   * What each working copy last answered, kept from one opening of the list to the next: one
   * asleep keeps its designs in the list.
   */
  const byCopy = new Map<string, CopyRead>();
  /** The open list is told again as it stands, its folders unread; undefined while none is open. */
  let listTold: (() => void) | undefined;
  /**
   * The calls writing in the project's designs now, by call, from the first letters of a file's
   * name to the call's end (`writingNow`): what the list says each design's writers are. Kept
   * here only, never in a record.
   */
  let writingCalls: WritingCalls = new Map();
  /** What each conversation's calls write now, for whoever tells its hands (`writingPages`). */
  const pagesWritten = yield* SubscriptionRef.make<WritingPages>(new Map());
  /** Each file a call writes as it grows, and each call's end, for the canvases that look. */
  const beingWritten = yield* PubSub.sliding<WritingNow>(1024);
  /**
   * Designs whose last writing call ended, by name, with who wrote and until when the list still
   * says so (`writingMarks`).
   */
  const madeLately = new Map<
    string,
    { readonly writing: ReadonlyArray<string>; readonly until: number }
  >();
  /** By the project's design's folder name, the conversations writing in it now. */
  const writersNow = (): ReadonlyMap<string, ReadonlyArray<string>> => {
    const by = new Map<string, Set<string>>();
    for (const { conversation, pages } of writingCalls.values())
      for (const name of pages.keys()) by.set(name, (by.get(name) ?? new Set()).add(conversation));
    return new Map([...by].map(([name, writers]) => [name, [...writers].toSorted()]));
  };
  const poke = (folder: string) =>
    Effect.sync(() => {
      const design = watched.get(folder);
      if (design !== undefined) Queue.offerUnsafe(design.changes, undefined);
      listChanged?.(folder);
    });

  /** One design's watch, read and viewers; lives while one viewer does. */
  const openDesign = (folder: string) =>
    Effect.gen(function* () {
      const designPath = path.relative(root, folder);
      const lock = lockOf(folder);
      const events = yield* PubSub.unbounded<FolderEvent>();
      /** Pages named apart here, by the name they had: where each went, in the state told. */
      const moved = new Map<string, Array<PageMoved>>();
      const publish = (event: Unversioned) =>
        Effect.suspend(() => {
          const version = nextVersion();
          if (event._tag === "changed")
            for (const { file, was } of event.files)
              if (was !== undefined && moved.get(was)?.at(-1)?.to !== file)
                moved.set(was, [...(moved.get(was) ?? []), { to: file, told: version }]);
          return PubSub.publish(events, { ...event, version } as FolderEvent);
        });
      const changes = yield* Queue.sliding<void>(1);
      const watches = makeWatches(() => {
        Queue.offerUnsafe(changes, undefined);
      });
      yield* Effect.addFinalizer(() => Effect.sync(watches.close));
      // Whoever has it open sees what others save, whether or not a list is shown beside it.
      if (project !== undefined && projectName(designPath) !== null) yield* project.designs.looking;
      // Armed before the first read, so a change made during it is read again; the folders above
      // see the design go, and come or come back.
      const above = [path.dirname(folder), path.dirname(path.dirname(folder))];
      watches.set([folder, ...above]);
      const first = yield* bounded(folder, readDesign(folder, EMPTY_DESIGN)).pipe(
        Effect.mapError(() => failure("unreadable", "The design could not be read")),
      );
      if (Option.isNone(first))
        return yield* failure("unreadable", "The design's working copy did not answer");
      /** Null while the folder is not there: its viewers have `gone` and wait for it. */
      let state: DesignState | null = first.value;
      let address = yield* addressOf(folder);
      // What came into a folder in it between its read and its watch is read then.
      if (state !== null && watches.set([...state.folders, ...above]))
        Queue.offerUnsafe(changes, undefined);

      /** The row this server gave each screen: one an agent's design.json dropped comes back. */
      const rowedHere = new Map<string, RowSpot>();
      /** The row the last arrivals went in, and when the last came: a turn's screens go on in it. */
      let openRow: { readonly at: number; readonly n: number; readonly last: number } | null = null;

      /**
       * Where a screen stands is a fact of design.json, the same for everyone and after every
       * reload: a place a person gave it, else its row. A screen this Mate's own agent writes
       * with neither gets a row (`rowArrivals`): the row of its turn's screens, written as part
       * of that write, before the screen is told to anyone. Reading a design never writes it: a
       * screen that came from the project or another Mate without a row is laid out by the
       * canvas from the file as it is, alike at every Mate, until a write of this Mate's brings a
       * screen: then it is given the row it stands in (`rowArrivals`'s `came`), so nothing moves as
       * the new one comes. A version's place is derived from
       * its screen's, never written. A design.json that does not read as JSON is being written:
       * it is left to its writer, and read again at its next change. `here`: the screens this
       * Mate's own write made.
       */
      const placeArrivals = (here: ReadonlySet<string>) =>
        Effect.gen(function* () {
          if (state === null || here.size === 0) return NO_FILES;
          const manifestFile = state.files.get(MANIFEST_FILE);
          if (manifestFile !== undefined && !readsAsJson(manifestFile.text)) return NO_FILES;
          const read = readManifest(manifestFile?.text ?? null);
          // In the order they came, never by name: new pages are laid so (`rowArrivals`); those a
          // Mate wrote at once stand in the order they lead to each other.
          const written = state.files;
          const screens = [...state.files.values()]
            .filter((file) => designFileKind(file.file) === "screen")
            .map((file) => file.file);
          // Only what this write made is placed; the rest keeps whatever the file says of it.
          const placed = (rows: Readonly<Record<string, RowSpot>>) =>
            Object.fromEntries(Object.entries(rows).filter(([file]) => here.has(file)));
          const kept = Object.fromEntries(
            screens.flatMap((file) => {
              const spot = rowedHere.get(file);
              return spot && read.places[file] === undefined && read.rows[file] === undefined
                ? [[file, spot]]
                : [];
            }),
          );
          const manifest = { ...read, rows: { ...read.rows, ...kept } };
          const arrived = rowArrivals({
            files: screens,
            manifest,
            open: openRow,
            now: yield* Clock.currentTimeMillis,
            came: here,
            order: (files) => inWayOrder(files, (file) => written.get(file)?.text ?? null),
          });
          // What this write made, and what stood without a row before it, where it stood.
          const made = arrived.rows;
          const again = placed(kept);
          if (Object.keys(made).length === 0 && Object.keys(again).length === 0) return NO_FILES;
          openRow = arrived.open;
          const rows = { ...read.rows, ...again, ...made };
          for (const [file, spot] of Object.entries(made)) rowedHere.set(file, spot);
          const text = writeManifest(manifestFile?.text ?? null, { ...read, rows });
          const result = yield* applyEdits(
            folder,
            [{ file: MANIFEST_FILE, base: manifestFile?.revision ?? null, text }],
            "server",
          );
          // Someone wrote design.json first: its change is read, and the places follow it then.
          if (result._tag !== "written") return NO_FILES;
          const before = state;
          const files = new Map(before.files);
          for (const file of result.files) files.set(file.file, file);
          state = { ...before, files };
          yield* tellOthers(folder, before, {
            files: result.files,
            removed: [],
            pictures: false,
            by: null,
          });
          // Taking the rows may have put design.json right (the fold of the steps): what is told
          // is the folder's design.json after that, never the rows' text as written before it.
          const now = (yield* foldedNow(state)).files.get(MANIFEST_FILE);
          if (now !== undefined)
            state = { ...state, files: new Map(state.files).set(MANIFEST_FILE, now) };
          return result.files.map((file) => ({
            ...(file.file === MANIFEST_FILE && now !== undefined ? now : file),
            by: "server" as const,
          }));
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("A design's new screens could not be placed", {
              design: designPath,
              cause,
            }).pipe(Effect.as(NO_FILES)),
          ),
        );
      /** The hand of each file taken away, where it went through here (`disk.handOf`). */
      const removalsOf = (folder: string, removed: ReadonlyArray<string>) => {
        const removedBy = removed.flatMap((file) => {
          const hand = disk.handOf(folder, file, null);
          // A conversation's removal through its copy has no `by` (this Mate's own agent), and
          // says whose it is all the same (`who`).
          return hand === undefined || (hand.by === undefined && hand.who === undefined)
            ? []
            : [
                {
                  file,
                  ...(hand.by === undefined ? {} : { by: hand.by }),
                  ...(hand.who === undefined ? {} : { who: hand.who }),
                },
              ];
        });
        return removedBy.length === 0 ? {} : { removedBy };
      };
      /** A change's files as they are told, the rows written for it in place of an older design.json. */
      const withRows = <File extends { readonly file: string }>(
        files: ReadonlyArray<File>,
        rowed: ReadonlyArray<DesignRowed>,
      ) => [...files.filter((file) => !rowed.some((each) => each.file === file.file)), ...rowed];

      const goneEvent = Effect.gen(function* () {
        const name = projectName(designPath);
        const deletion =
          project === undefined || name === null ? null : yield* project.designs.deletionOf(name);
        return { _tag: "gone", ...deletion } satisfies Unversioned;
      });

      /**
       * A state as a whole design is shown (a snapshot): every text that is there is in it, never
       * one left out as if gone. A text this Mate has not taken yet (an agent's write a
       * stop came between) is taken first, as a write read here is; one that did not read, or
       * changed again meanwhile, shows what this Mate's record holds of it. Under the lock.
       */
      const whole = (read: DesignState) =>
        Effect.gen(function* () {
          const name = projectName(designPath);
          if (project === undefined || name === null) return read;
          const unheld = () =>
            [...read.files.values()].filter(
              (file) =>
                isDesignTextFile(file.file) &&
                project.designs.shownFiles(name, [file]).length === 0,
            );
          /** Each file as the record holds it, where it does. */
          const held = (files: ReadonlyArray<string>) =>
            Effect.map(
              Effect.forEach(files, (file) =>
                Effect.map(project.designs.heldText(name, file), (text) =>
                  Option.isNone(text)
                    ? []
                    : [
                        [
                          file,
                          {
                            file,
                            revision: revisionOf(encoder.encode(text.value)),
                            text: text.value,
                          },
                        ] as const,
                      ],
                ),
              ),
              (pairs) => new Map(pairs.flat()),
            );
          const untaken = unheld();
          if (untaken.length > 0)
            yield* tellOthers(
              folder,
              { ...read, files: yield* held(untaken.map(({ file }) => file)) },
              { files: untaken, removed: [], pictures: false, by: null },
            );
          const now = untaken.length > 0 ? yield* foldedNow(read) : read;
          const missing = [...now.unread, ...unheld().map(({ file }) => file)];
          if (missing.length === 0) return now;
          return { ...now, files: new Map([...now.files, ...(yield* held(missing))]) };
        });

      const changedFrom = (read: DesignState, again: DesignState) => {
        const diff = diffDesign(read, again);
        return diff.files.length > 0 || diff.assets.length > 0 || diff.removed.length > 0;
      };
      /** The folder read again after a take that may have put it right; as read where it did not. */
      const foldedNow = (read: DesignState) =>
        Effect.map(
          bounded(folder, readDesign(folder, read)).pipe(
            Effect.catchCause(() => Effect.succeed(Option.none<DesignState | null>())),
          ),
          (again) =>
            Option.isSome(again) && again.value !== null && changedFrom(read, again.value)
              ? again.value
              : read,
        );

      const refresh = Effect.gen(function* () {
        const read = yield* bounded(folder, readDesign(folder, state ?? EMPTY_DESIGN)).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("A design could not be read", { design: designPath, cause }).pipe(
              Effect.as(Option.none()),
            ),
          ),
        );
        if (Option.isNone(read)) return;
        const next = read.value;
        if (next === null) {
          if (state !== null) yield* publish(yield* goneEvent);
          state = null;
          watches.set([folder, ...above]);
          return;
        }
        // A folder new in it (its first part) may hold more than was read before its watch stood.
        if (watches.set([...next.folders, ...above])) Queue.offerUnsafe(changes, undefined);
        if (state === null) {
          state = yield* whole(next);
          // A design this Mate's own agent began here is placed as it comes.
          yield* placeArrivals(
            new Set(
              [...next.files.values()].flatMap(({ file, revision }) =>
                disk.originOf(folder, file, revision) === "project" ? [] : [file],
              ),
            ),
          );
          yield* publish(snapshotOf(designPath, state ?? next, address.prefix));
          return;
        }
        const before = state;
        const diff = diffDesign(before, next);
        state = next;
        if (diff.files.length === 0 && diff.assets.length === 0 && diff.removed.length === 0)
          return;
        // Screens this Mate's own agent wrote anew are placed with that write.
        const rowed = yield* placeArrivals(
          new Set(
            diff.files.flatMap(({ file, revision }) =>
              !before.files.has(file) && disk.originOf(folder, file, revision) !== "project"
                ? [file]
                : [],
            ),
          ),
        );
        // What came in from another Mate is that Mate's to tell. What else was written here (an
        // agent's text) is taken as this Mate's own steps first, so the canvas is told it with
        // the ids those steps gave it: telling a text and taking it are one act.
        const removed = diff.removed.filter(
          (file) => disk.originOf(folder, file, null) !== "project",
        );
        yield* tellOthers(folder, before, {
          files: diff.files.filter(
            ({ file, revision }) => disk.originOf(folder, file, revision) !== "project",
          ),
          removed,
          pictures:
            removed.some((file) => !isDesignTextFile(file)) ||
            (yield* Effect.forEach(diff.assets, ([file]) => drawnHere(folder, file))).includes(
              true,
            ),
          by: null,
        });
        // Taking it may have put the folder right (the fold of the steps, not the bytes as
        // written): what is told is the folder as it is now, the rows written for its new screens
        // with it (taken too), never their text as written before the take folded it. A file
        // this read again finds written since the first (an agent's next write, landing in
        // between) was not taken: it stays as the first read had it, so the next read, at once,
        // takes and tells it.
        const again = yield* foldedNow(next);
        const taken = new Set([
          ...diff.files.map(({ file }) => file),
          ...diff.removed,
          ...rowed.map(({ file }) => file),
        ]);
        const late = diffDesign(next, again);
        const untaken = [
          ...late.files.map(({ file }) => file),
          ...late.removed.filter((file) => next.files.has(file)),
        ].filter((file) => !taken.has(file));
        const shown =
          untaken.length === 0
            ? again
            : {
                ...again,
                files: new Map([
                  ...[...again.files].filter(([file]) => !untaken.includes(file)),
                  ...untaken.flatMap((file) => {
                    const was = next.files.get(file);
                    return was === undefined ? [] : [[file, was] as const];
                  }),
                ]),
              };
        if (untaken.length > 0) Queue.offerUnsafe(changes, undefined);
        state = shown;
        const told = shown === next ? diff : diffDesign(before, shown);
        if (told.files.length === 0 && told.assets.length === 0 && told.removed.length === 0)
          return;
        yield* publish({
          _tag: "changed",
          files: told.files.map((file) => ({
            ...file,
            ...disk.handOf(folder, file.file, file.revision),
          })),
          assets: assetsOf({ ...shown, assets: new Map(told.assets) }, address.prefix),
          removed: told.removed,
          // Each removal's hand, as its files' (another Mate's save, live steps heard, this Mate's
          // conversation through its copy): absent for one disk alone knows of.
          ...removalsOf(folder, told.removed),
        });
      });

      yield* Queue.take(changes).pipe(
        Effect.andThen(lock.withPermits(1)(refresh)),
        Effect.forever,
        Effect.forkScoped,
      );
      // The pictures' address, signed again before the old one ends, for every viewer at once.
      yield* Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        yield* Effect.sleep(Duration.millis(Math.max(0, address.renewAt - now)));
        yield* lock.withPermits(1)(
          Effect.gen(function* () {
            address = yield* addressOf(folder);
            if (state === null || state.assets.size === 0) return;
            yield* publish({
              _tag: "changed",
              files: [],
              assets: assetsOf(state, address.prefix),
              removed: [],
            });
          }),
        );
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A design's pictures could not be signed again", { cause }),
        ),
        Effect.forever,
        Effect.forkScoped,
      );

      watched.set(folder, {
        changes,
        moved,
        told: refresh,
        clashed: (clashes, asides) =>
          Effect.asVoid(
            publish({
              _tag: "changed",
              files: [],
              assets: [],
              removed: [],
              clashes,
              asides,
            }),
          ),
        madeAgain: (files) =>
          lock.withPermits(1)(
            Effect.suspend(() => {
              const again = [...(state?.files.values() ?? [])].filter(({ file }) =>
                files.has(file),
              );
              return again.length === 0
                ? Effect.void
                : Effect.asVoid(
                    publish({ _tag: "changed", files: again, assets: [], removed: [] }),
                  );
            }),
          ),
        // What a write put down is sent as written and counted as sent: a read from before it
        // cannot follow its answer, and a later change back is a change again.
        wrote: (files, removed, by, whoRemoved) =>
          state === null
            ? refresh
            : Effect.gen(function* () {
                const before = state!;
                const next = new Map(before.files);
                for (const file of files) next.set(file.file, file);
                for (const file of removed) next.delete(file);
                state = { ...before, files: next };
                // Taken as steps before any canvas is told it, and told before the design.json
                // rows of its new pages: the others hear a Mate's steps in their order, or not.
                if (by !== "project")
                  yield* tellOthers(folder, before, { files, removed, pictures: false, by });
                const gone = removed.filter((file) => before.files.has(file));
                const rowed = yield* placeArrivals(
                  by === "project"
                    ? new Set()
                    : new Set(files.flatMap(({ file }) => (before.files.has(file) ? [] : [file]))),
                );
                // A person's hand is named, so another person at this Mate's canvas can tell it from
                // their own; this Mate's agent is no person and is never named as one.
                const here = projectName(designPath);
                const who =
                  by === null || by === "project" || by.kind !== "person"
                    ? undefined
                    : [
                        project === undefined || here === null
                          ? by
                          : { ...by, mate: project.designs.orderOf(here).seat },
                      ];
                yield* publish({
                  _tag: "changed",
                  files: withRows(
                    files.map((file) => ({
                      ...file,
                      by: by === "project" ? by : ("person" as const),
                      ...(who === undefined || file.who !== undefined ? {} : { who }),
                    })),
                    rowed,
                  ),
                  assets: [],
                  removed: gone,
                  // Its removals' hands, as its files': a page another person took away is theirs.
                  ...(gone.length === 0
                    ? {}
                    : {
                        removedBy: gone.map((file) => {
                          const hands = whoRemoved?.get(file) ?? who;
                          return {
                            file,
                            by: by === "project" ? by : ("person" as const),
                            ...(hands === undefined ? {} : { who: hands }),
                          };
                        }),
                      }),
                });
              }),
      });
      yield* sayOpen;
      yield* Effect.addFinalizer(() =>
        Effect.andThen(
          Effect.sync(() => watched.delete(folder)),
          sayOpen,
        ),
      );

      const name = projectName(designPath);
      // A design of the project's is told with this Mate's place in the order of steps and each
      // page's ids, as they are when it goes out.
      const ordered = (event: FolderEvent): DesignEvent => {
        if (event._tag === "gone") return event;
        // A copy is only looked at: no order, no ids.
        if (project === undefined || name === null)
          return {
            ...event,
            files: event.files.map((file) => ({ ...file, ids: [] })),
            seat: NOBODY,
            clock: 0,
            look: true,
          };
        return {
          ...event,
          files: project.designs.shownFiles(name, event.files),
          ...project.designs.orderOf(name),
        };
      };

      return {
        /**
         * The row a page this design does not hold yet would get if it came now: the same rule its
         * write is placed by (`placeArrivals`), nothing written. Null for a page it holds, one
         * whose design.json is being written, or one with a place of its own.
         */
        spotFor: (file: string): Effect.Effect<RowSpot | null> =>
          Effect.gen(function* () {
            const files = state?.files ?? new Map<string, DesignFile>();
            if (files.has(file)) return null;
            const manifestFile = files.get(MANIFEST_FILE);
            if (manifestFile !== undefined && !readsAsJson(manifestFile.text)) return null;
            const screens = [...files.keys()].filter((one) => designFileKind(one) === "screen");
            const arrived = rowArrivals({
              files: [...screens, file],
              manifest: readManifest(manifestFile?.text ?? null),
              open: openRow,
              now: yield* Clock.currentTimeMillis,
              came: new Set([file]),
            });
            return arrived.rows[file] ?? null;
          }),
        /**
         * The design whole as it stands, then each change: taken together under its lock. A design
         * of the project's goes out only once this Mate settled it, so even its first read carries
         * the order and its pages' ids.
         */
        join: Effect.andThen(
          // Also a design this Mate has no folder of yet: it is gone only once the project is
          // known to lack it, never while HQ has not answered.
          Effect.suspend(() =>
            project === undefined || name === null
              ? Effect.void
              : project.designs.settledOnce(name),
          ),
          lock.withPermits(1)(
            Effect.gen(function* () {
              // Its first settle may have just put it down: the folder is read as it stands now.
              if (state === null) yield* refresh;
              else state = yield* whole(state);
              const subscription = yield* PubSub.subscribe(events);
              // The state as it stands now, read under the lock with its own next number: newer
              // than anything told or answered of the design before it.
              const first: FolderEvent = {
                ...(state === null
                  ? yield* goneEvent
                  : snapshotOf(designPath, state, address.prefix)),
                version: nextVersion(),
              } as FolderEvent;
              return Stream.concat(Stream.make(first), Stream.fromSubscription(subscription)).pipe(
                Stream.map(ordered),
              );
            }),
          ),
        ),
      };
    });

  const designs = yield* RcMap.make({ lookup: openDesign });

  /** One design's folder as the list says it; null where it holds no design (yet). */
  const readSummary = (design: string) =>
    Effect.gen(function* () {
      const info = yield* fs.stat(design).pipe(Effect.option);
      if (Option.isNone(info) || info.value.type !== "Directory") return null;
      // A design that does not answer fails the copy's read, which keeps its last list.
      const entries = yield* fs.readDirectory(design).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
        }),
      );
      const screens = entries.filter((entry) => designFileKind(entry) === "screen");
      if (screens.length === 0 && !entries.includes("design.json")) return { summary: null };
      let newest = 0;
      for (const entry of entries) {
        if (!isDesignFileName(entry)) continue;
        const stat = yield* fs.stat(path.join(design, entry)).pipe(Effect.option);
        if (Option.isSome(stat) && stat.value.type === "File")
          newest = Math.max(
            newest,
            Option.match(stat.value.mtime, { onNone: () => 0, onSome: (date) => date.getTime() }),
          );
      }
      const manifest = entries.includes("design.json")
        ? yield* fs.readFileString(path.join(design, "design.json")).pipe(
            Effect.catchTags({
              PlatformError: (error) =>
                isNotFound(error) ? Effect.succeed(null) : Effect.fail(error),
            }),
          )
        : null;
      const read = readManifest(manifest);
      const summary: DesignSummary = {
        path: path.relative(root, design),
        name: read.name ?? folderInWords(path.basename(design)),
        screens: screens.length,
        changedAt: newest === 0 ? null : DateTime.formatIso(DateTime.makeUnsafe(newest)),
        ...(read.isLibrary ? { isLibrary: true as const } : {}),
        ...(read.isStyle ? { isStyle: true as const } : {}),
      };
      return { summary };
    });

  /**
   * The designs of one working copy (canonical): a folder with a manifest or a screen. Its
   * designs' folder is read each time, so one that came, went or was renamed is seen; of the
   * designs it read `before`, only those `changed` names are read again (all, where it is not
   * known what changed).
   */
  const listCopy = (copy: string, before?: CopyRead, changed?: ReadonlySet<string>) =>
    Effect.gen(function* () {
      const folder = path.join(copy, DESIGNS_FOLDER);
      const names = yield* fs.readDirectory(folder).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
        }),
      );
      const held = new Map<string, DesignSummary | null>();
      const folders = [copy, folder];
      for (const name of names.toSorted()) {
        const design = path.join(folder, name);
        if (parseDesignPath(path.relative(root, design)) === null) continue;
        const known = before?.held.get(design);
        // One design that does not read keeps what it last read, else is left out: never the list.
        const read =
          known === undefined || changed === undefined || changed.has(design)
            ? yield* readSummary(design).pipe(
                Effect.catchCause((cause) =>
                  Effect.as(
                    Effect.logWarning("A design's folder could not be read for the list", {
                      design,
                      cause,
                    }),
                    known === undefined ? null : { summary: known },
                  ),
                ),
              )
            : { summary: known };
        if (read === null) continue;
        // Watched before it holds anything: a new design's folder comes first, its files after.
        folders.push(design);
        held.set(design, read.summary);
      }
      return {
        held,
        folders,
        summaries: [...held.values()].flatMap((summary) => (summary === null ? [] : [summary])),
      } satisfies CopyRead;
    });

  /** The list's one watch and read; lives while one viewer does. */
  const openList = () =>
    Effect.gen(function* () {
      const events = yield* PubSub.unbounded<DesignList>();
      const changes = yield* Queue.sliding<void>(1);
      const lock = yield* Semaphore.make(1);
      /**
       * The folders whose watch fired since the last read: only their designs are read again. A
       * standing told reads no folder; "all" where it is not known what changed.
       */
      let changed: Set<string> | "all" = "all";
      const readAgain = (folder: string | null) => {
        if (folder === null) changed = "all";
        else if (changed !== "all") changed.add(folder);
        Queue.offerUnsafe(changes, undefined);
      };
      const watches = makeWatches(readAgain);
      let watching: ReadonlySet<string> = new Set();
      yield* Effect.addFinalizer(() => Effect.sync(watches.close));
      let current: DesignList = lastList ?? { designs: [], guide: yield* options.guide };
      /** Whether this opening has read the designs once: before, the last list told stands. */
      let readOnce = false;
      let pages = false;
      // What may wait (the project's folder made, HQ asked, a disk) waits here, beside the list:
      // whoever asks meanwhile is told the last list at once, and the read when it comes.
      const opening = Effect.gen(function* () {
        // Whether pages can be read is a browser's first answer, a process started (seconds on a
        // busy container, cached after): told when it comes, never waited for by the list.
        const pagesTold =
          options.browser === undefined
            ? Effect.void
            : Effect.flatMap(options.browser.available, (readable) =>
                Effect.sync(() => {
                  if (!readable) return;
                  pages = true;
                  Queue.offerUnsafe(changes, undefined);
                }),
              );
        yield* Effect.forkScoped(pagesTold);
        if (project !== undefined) {
          // Somebody looks: the project's designs are kept in step, and their standings told.
          yield* project.designs.ready.pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("The project's designs have no folder", { cause }),
            ),
          );
          yield* project.designs.looking;
          // A Mate new to the project tells no list before it knows the project's designs: never
          // "none" while HQ is asked or silent; the panel reads them meanwhile.
          yield* project.designs.known.pipe(
            Effect.catchCause((cause) =>
              Effect.logWarning("The project's designs have no folder", { cause }),
            ),
          );
          listsOpen++;
          yield* sayOpen;
          yield* Effect.addFinalizer(() =>
            Effect.suspend(() => {
              listsOpen--;
              return sayOpen;
            }),
          );
          yield* project.designs.changes.pipe(
            Stream.runForEach(() => Queue.offer(changes, undefined)),
            Effect.forkScoped,
          );
        }

        /** Reads `some` places, each bounded, into `byCopy`; one that does not answer keeps its last. */
        const readSome = (some: ReadonlyArray<string>, now: Set<string> | "all") =>
          Effect.forEach(
            some,
            (absolute) =>
              Effect.gen(function* () {
                const listed = listCopy(
                  absolute,
                  byCopy.get(absolute),
                  now === "all" ? undefined : now,
                );
                const answer = yield* Effect.result(bounded(absolute, listed));
                if (answer._tag === "Success") {
                  if (Option.isSome(answer.success)) byCopy.set(absolute, answer.success.value);
                  return;
                }
                yield* Effect.logWarning("A working copy's designs could not be listed", {
                  copy: path.relative(root, absolute),
                  cause: answer.failure,
                });
                // What changed there is read the next time.
                if (now === "all") changed = "all";
                else if (changed !== "all") for (const folder of now) changed.add(folder);
              }),
            { concurrency: "unbounded", discard: true },
          );
        /** The list as `byCopy` holds it now, told where it changed; under the lock, no disk. */
        const tell = (all: ReadonlySet<string>, into: string | undefined) =>
          Effect.gen(function* () {
            for (const absolute of byCopy.keys()) if (!all.has(absolute)) byCopy.delete(absolute);
            // What came into a folder between its read and its watch is read now.
            const folders = [...byCopy.values()].flatMap((copy) => copy.folders);
            const fresh = folders.filter((folder) => !watching.has(folder));
            watching = new Set(folders);
            if (watches.set(folders)) for (const folder of fresh) readAgain(folder);
            const listedNames = new Set(
              [...byCopy.values()]
                .flatMap((copy) => copy.summaries)
                .flatMap((design) => projectName(design.path) ?? []),
            );
            const marks = writingMarks({
              writers: writersNow(),
              lately: madeLately,
              listed: (name) => listedNames.has(name),
              now: yield* Clock.currentTimeMillis,
            });
            for (const name of marks.over) madeLately.delete(name);
            for (const name of marks.late)
              yield* Effect.logWarning("A design an agent's call made did not come", {
                design: name,
                withinMs: Duration.toMillis(MADE_COMES_WITHIN),
              });
            const writers = marks.writing;
            const listed = [...byCopy.values()]
              .flatMap((copy) => copy.summaries)
              .map((design): DesignSummary => {
                if (project === undefined) return design;
                const name = projectName(design.path);
                if (name === null) return { ...design, movable: true as const };
                const saved = project.designs.standing(name) ?? unlooked(name);
                const writing = writers.get(name);
                const marked = writing === undefined ? design : { ...design, writing };
                // Held as it stands by the project: its last change is its last save, never when
                // this Mate's copy of the files was written (a new Mate's would all read "just now").
                return saved._tag === "saved" && saved.at !== null
                  ? { ...marked, saved, changedAt: saved.at }
                  : { ...marked, saved };
              });
            // A design an agent's call is making, whose folder is not there yet, stands as one with
            // nothing in it: it opens for its conversation from the first letters written.
            const making: Array<DesignSummary> =
              project === undefined
                ? []
                : [...writers].flatMap(([name, writing]) =>
                    listedNames.has(name)
                      ? []
                      : [
                          {
                            path: path.join(project.home, DESIGNS_FOLDER, name),
                            name: folderInWords(name),
                            screens: 0,
                            changedAt: null,
                            writing,
                          },
                        ],
                  );
            const next: DesignList = {
              designs: [...listed, ...making].toSorted((a, b) => a.path.localeCompare(b.path)),
              ...(into === undefined ? {} : { home: into }),
              guide: current.guide,
              ...(pages ? { pages: true } : {}),
              ...(project === undefined ? {} : { whole: project.designs.whole() }),
            };
            // Only the telling is under the lock, never a disk: a viewer who joins waits for no read.
            return yield* lock.withPermits(1)(
              Effect.gen(function* () {
                const first = !readOnce;
                readOnce = true;
                lastList = next;
                if (!first && listChanges(current, next) === null) return false;
                current = next;
                yield* PubSub.publish(events, next);
                return true;
              }),
            );
          });
        /**
         * The designs read again: the folder new designs go in first (this server's own disk), told
         * as soon as it answers, whatever the other places do; then each other place, bounded, its
         * designs told when it answers. No list is told before the own folder was read once, or a
         * slow first read would say there are no designs.
         */
        const refresh = Effect.gen(function* () {
          const into = yield* home;
          const own = into === undefined ? undefined : path.join(root, into);
          const all = (yield* places).map((copy) => path.join(root, copy));
          const now = changed;
          changed = new Set();
          yield* readSome(
            all.filter((one) => one === own),
            now,
          );
          if (own !== undefined && !byCopy.has(own)) {
            yield* Effect.logWarning("The designs' folder did not answer: it is read again", {
              folder: own,
            });
            yield* Effect.forkScoped(
              Effect.andThen(
                Effect.sleep(LIST_AGAIN),
                Effect.sync(() => readAgain(null)),
              ),
            );
            return false;
          }
          const placed = new Set(all);
          const toldOwn = yield* tell(placed, into);
          const others = all.filter((one) => one !== own);
          if (others.length === 0) return toldOwn;
          yield* readSome(others, now);
          return (yield* tell(placed, into)) || toldOwn;
        });

        yield* refresh;
        // A change is told at once; what comes while the list rests after it waits for the rest
        // and is told as one, the last state always.
        return yield* Queue.take(changes).pipe(
          Effect.andThen(refresh),
          Effect.flatMap((told) => (told ? Effect.sleep(LIST_REST) : Effect.void)),
          Effect.forever,
        );
      });
      yield* Effect.forkScoped(opening);
      listChanged = readAgain;
      listTold = () => Queue.offerUnsafe(changes, undefined);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          listChanged = undefined;
          listTold = undefined;
        }),
      );
      return {
        join: lock.withPermits(1)(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(events);
            // The last list told, at once; none at all only before the first read after a start.
            const now = readOnce || lastList !== undefined ? [current] : [];
            return Stream.concat(Stream.fromIterable(now), Stream.fromSubscription(subscription));
          }),
        ),
        /** The whole list once, then only what changed from the list told before (`listChanges`). */
        changes: lock.withPermits(1)(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(events);
            const known = readOnce || lastList !== undefined;
            const first: ReadonlyArray<DesignListEvent> = known
              ? [{ _tag: "list", list: current }]
              : [];
            return Stream.concat(
              Stream.fromIterable(first),
              Stream.fromSubscription(subscription).pipe(
                Stream.mapAccum(
                  () => (known ? current : undefined),
                  (
                    told: DesignList | undefined,
                    next,
                  ): readonly [DesignList, ReadonlyArray<DesignListEvent>] => {
                    // Before any list was told, the first read is told whole.
                    if (told === undefined) return [next, [{ _tag: "list", list: next }]];
                    const changed = listChanges(told, next);
                    return [next, changed === null ? [] : [changed]];
                  },
                ),
              ),
            );
          }),
        ),
      };
    });

  const lists = yield* RcMap.make({ lookup: () => openList() });

  // An agent's tool call or turn ended: what it changed on a service fires no watch. Every open
  // design is read again: `callEnded` takes only what a call with an id wrote in a design it named,
  // never a call naming no design, a call without an id, a turn's end, or a folder whose watch never fires.
  yield* options.settled.pipe(
    Stream.runForEach(() =>
      Effect.sync(() => {
        for (const design of watched.values()) Queue.offerUnsafe(design.changes, undefined);
        // What an agent changed on a service fires no watch: every folder is read again.
        listChanged?.(null);
      }),
    ),
    Effect.forkScoped,
  );

  const applyEdits = (folder: string, edits: ReadonlyArray<DesignFileEdit>, by: DesignHandOrigin) =>
    Effect.gen(function* () {
      const planned = edits.map((edit) => ({
        file: edit.file,
        base: edit.base,
        bytes: edit.text === null ? null : encoder.encode(edit.text),
      }));
      const wrote = yield* disk.write(folder, planned, by);
      if (wrote._tag === "conflict") {
        const standing = [...wrote.standing];
        // One made here under a name another person's took meanwhile: what was written goes there.
        const elsewhere = yield* Effect.forEach(standing, ([was]) =>
          Effect.gen(function* () {
            const file = disk.nameNow(folder, was);
            if (file === undefined) return [];
            const read = yield* Effect.option(fs.readFile(path.join(folder, file)));
            // Gone again meanwhile: the write is refused as any to a screen that is not there.
            if (Option.isNone(read)) return [];
            const text = decoder.decode(read.value);
            return [{ file, was, revision: revisionOf(read.value), text }];
          }),
        );
        return {
          _tag: "conflict",
          files: [
            ...standing.flatMap(([file, bytes]) =>
              bytes === null || !isDesignTextFile(file)
                ? []
                : [{ file, revision: revisionOf(bytes), text: decoder.decode(bytes) }],
            ),
            ...elsewhere.flat(),
          ],
          removed: standing.flatMap(([file, bytes]) => (bytes === null ? [file] : [])),
        } satisfies FolderWrite;
      }
      return {
        _tag: "written",
        files: edits.flatMap((edit, index) =>
          edit.text === null
            ? []
            : [{ file: edit.file, revision: revisionOf(planned[index]!.bytes!), text: edit.text }],
        ),
      } satisfies FolderWrite;
    });

  /**
   * Tells the project whose hand wrote these files, for the save they go into: under the folder's
   * lock, so a save that finds them there finds whose they are.
   */
  const drew = (
    designPath: string,
    by: DesignBy | null,
    files: ReadonlyMap<string, Uint8Array | null>,
  ) => {
    const name = projectName(designPath);
    return name === null || by === null ? Effect.void : project!.designs.drew(name, by, files);
  };

  /** A picture's or font's removal, told by size and change time, as the disk takes it: by its bytes. */
  const onDisk = (folder: string, edits: ReadonlyArray<DesignFileEdit>) =>
    Effect.forEach(edits, (edit) =>
      isDesignTextFile(edit.file)
        ? Effect.succeed(edit)
        : readAsset(path.join(folder, edit.file)).pipe(
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.mapError(() => failure("unreadable", "A design file could not be read")),
            Effect.map((asset) =>
              Option.isSome(asset) && asset.value.revision === edit.base
                ? { ...edit, base: asset.value.bytes }
                : edit,
            ),
          ),
    );

  const write = Effect.fn("Designs.write")(function* (
    input: DesignWriteInput,
    by: DesignBy | null,
  ) {
    // A person at work: an update waits for a quiet minute after this step, as after a turn.
    if (by?.kind === "person") {
      lastStepAt = yield* Clock.currentTimeMillis;
      yield* PubSub.publish(stepTold, undefined);
    }
    const files = new Set<string>();
    for (const edit of input.edits) {
      if (!isDesignFileName(edit.file))
        return yield* failure("outside_workspace", "Not a design file's name");
      const taken =
        isDesignTextFile(edit.file) || (edit.text === null && isDesignAssetFile(edit.file));
      if (!taken || files.has(edit.file))
        return yield* failure(
          "not_a_design_file",
          "Only a design's text files are written, and its pictures and fonts removed",
        );
      if (edit.text !== null && encoder.encode(edit.text).length > DESIGN_FILE_MAX_BYTES)
        return yield* failure("too_large", "The file is larger than a design file may be");
      files.add(edit.file);
    }
    const { folder } = yield* locate(input.path);
    const name = projectName(input.path);
    if (project !== undefined && name === null) return yield* failure("unwritable", LOOK_ONLY);
    /** The texts as written: the design list's acts on a whole design. */
    const textsWritten = Effect.tap(
      Effect.flatMap(onDisk(folder, input.edits), (edits) => applyEdits(folder, edits, "person")),
      (result) =>
        result._tag === "written"
          ? Effect.andThen(
              drew(
                input.path,
                by,
                new Map(
                  input.edits.map((edit) => [
                    edit.file,
                    edit.text === null ? null : encoder.encode(edit.text),
                  ]),
                ),
              ),
              watched.get(folder)?.wrote(
                result.files,
                input.edits.flatMap((edit) => (edit.text === null ? [edit.file] : [])),
                by,
              ) ?? Effect.void,
            )
          : Effect.void,
    ).pipe(
      Effect.map((result): DesignWriteResult => {
        const files =
          project === undefined || name === null
            ? result.files.map((file) => ({ ...file, ids: [] }))
            : project.designs.shownFiles(name, result.files);
        // Read under the design's lock, with the files: the state they were read from.
        const version = nextVersion();
        return result._tag === "conflict"
          ? { ...result, files, version }
          : // Texts alone: the design list's acts, which make no step of a person's.
            { _tag: "written", files, took: [], version };
      }),
    );
    /**
     * A canvas that sends its steps: the Mate takes them, by their seat and counter, and writes
     * what they leave; their texts are never written as such. Null: a write without steps (the
     * design list's acts on a whole design), whose texts go as written.
     */
    const stepped = input.edits.some(({ steps }) => steps !== undefined);
    if (stepped && (project === undefined || name === null || by?.kind !== "person"))
      return yield* failure("unwritable", "Steps are taken only from a person's canvas");
    // Steps are taken on what this Mate holds of the design: its first settle here comes first.
    if (stepped && project !== undefined && name !== null) yield* project.designs.settledOnce(name);
    const stepsTaken = Effect.gen(function* () {
      if (!stepped || project === undefined || name === null || by?.kind !== "person") return null;
      // A page named apart that its viewers were not told of yet is told first: whose state was
      // older than that is known only then (`drawnOn`).
      const open = watched.get(folder);
      if (
        open !== undefined &&
        input.edits.some(({ file }) => {
          const now = disk.nameNow(folder, file);
          return now !== undefined && open.moved.get(file)?.at(-1)?.to !== now;
        })
      )
        yield* open.told;
      const taken = yield* project.designs.takeSteps(
        name,
        by,
        input.edits,
        open?.moved ?? NOTHING_MOVED,
      );
      if (taken === null) return yield* failure("unwritable", "The design is not read here yet");
      // What the record says the folder holds is the fold of the steps; the disk may lag behind it
      // (a write the record announced before a stop). A page the steps did not reach yet (the
      // folder not written: the next settle puts them down) is no answer: the canvas keeps its own
      // until the page that holds them is told.
      const unreached = new Set(taken.put ? [] : input.edits.map(({ file }) => file));
      const read = yield* Effect.forEach(
        [...new Set([...input.edits.map(({ file }) => file), ...taken.changed])].filter(
          (file) => !unreached.has(file),
        ),
        (file) =>
          Effect.gen(function* () {
            const held = isDesignTextFile(file)
              ? yield* project.designs.heldText(name, file)
              : Option.none<string>();
            if (Option.isSome(held))
              return {
                file,
                revision: revisionOf(encoder.encode(held.value)),
                text: held.value,
              };
            const bytes = yield* Effect.option(fs.readFile(path.join(folder, file)));
            return Option.isNone(bytes)
              ? { file, removed: true as const }
              : { file, revision: revisionOf(bytes.value), text: decoder.decode(bytes.value) };
          }),
      );
      // A page the take named apart says what it was called: its canvas follows it there.
      const files = read.flatMap((one) => {
        if ("removed" in one) return [];
        const was = disk.handOf(folder, one.file, one.revision)?.was;
        return [
          {
            file: one.file,
            revision: one.revision,
            text: one.text,
            ...(was === undefined ? {} : { was }),
          },
        ];
      });
      const removed = read.flatMap((one) => ("removed" in one ? [one.file] : []));
      const changed = new Set(taken.changed);
      yield* (
        watched.get(folder)?.wrote(
          files.filter(({ file }) => changed.has(file)),
          removed.filter((file) => changed.has(file)),
          by,
        ) ?? Effect.void
      );
      const answer: DesignWriteResult = {
        _tag: "written",
        files: project.designs.shownFiles(name, files),
        took: taken.took,
        // Read under the design's lock, with the files: the state they were read from.
        version: nextVersion(),
      };
      return answer;
    }).pipe(
      Effect.mapError((error) =>
        isDesignError(error)
          ? error
          : failure("unwritable", "The design's steps could not be taken"),
      ),
    );
    // How long it waited for the design's lock (a pass's settle holds it while it reads the
    // folder): said on this write's span.
    const asked = yield* Clock.currentTimeMillis;
    const result = yield* lockOf(folder).withPermits(1)(
      Clock.currentTimeMillis.pipe(
        Effect.flatMap((got) => Effect.annotateCurrentSpan("design.lockWaitMs", got - asked)),
        Effect.andThen(stepsTaken),
        Effect.flatMap((taken): Effect.Effect<DesignWriteResult, DesignError> =>
          taken !== null ? Effect.succeed(taken) : textsWritten,
        ),
      ),
    );
    if (result._tag === "written") {
      if (project !== undefined && name !== null && input.thread !== undefined)
        yield* project.designs.drawingIn(name, input.thread);
      yield* poke(folder);
    }
    return result;
  });

  const putAsset = Effect.fn("Designs.putAsset")(function* (
    input: DesignPutAssetInput,
    by: DesignBy | null,
  ) {
    if (input.base64.length > Math.ceil(DESIGN_ASSET_MAX_BYTES / 3) * 4 + 4)
      return yield* failure("too_large", "The file is larger than 10 MB");
    const bytes = Uint8Array.from(Buffer.from(input.base64, "base64"));
    if (bytes.length > DESIGN_ASSET_MAX_BYTES)
      return yield* failure("too_large", "The file is larger than 10 MB");
    const extension = sniffAsset(bytes);
    if (extension === null)
      return yield* failure(
        "not_a_design_file",
        "Only pictures, videos and fonts are put in a design",
      );
    const { folder } = yield* locate(input.path);
    if (project !== undefined && projectName(input.path) === null)
      return yield* failure("unwritable", LOOK_ONLY);
    const file = yield* lockOf(folder).withPermits(1)(
      Effect.gen(function* () {
        const taken = new Set(
          yield* fs.readDirectory(path.join(folder, "assets")).pipe(
            Effect.catchTags({
              PlatformError: (error) =>
                isNotFound(error)
                  ? Effect.succeed<ReadonlyArray<string>>([])
                  : Effect.fail(failure("unreadable", "The design's pictures could not be read")),
            }),
          ),
        );
        // Another Mate may put in a picture of the same name in the same second: a tail of this
        // Mate's own keeps the two apart; within this Mate the free name does.
        const name = projectName(input.path);
        const tail =
          project === undefined || name === null
            ? null
            : seatTail(project.designs.orderOf(name).seat);
        const file = freeAssetName(
          input.name,
          extension,
          (one) => taken.has(one.slice("assets/".length)),
          tail,
        );
        const wrote = yield* disk.write(folder, [{ file, base: null, bytes }], "person");
        if (wrote._tag === "conflict")
          return yield* failure("unwritable", "The picture could not be written");
        yield* drew(input.path, by, new Map([[file, bytes]]));
        return file;
      }),
    );
    yield* poke(folder);
    // A font says what it is called and how heavy it is: read here, where it can be unpacked.
    const font = FONT_FILE.test(file) ? readFontFile(bytes) : null;
    return { file, ...(font === null ? {} : { font }) };
  });

  /** A page's text as this Mate shows it, with its elements' lasting ids; none where not held. */
  const shownPage = (designPath: string, screen: string) =>
    Effect.gen(function* () {
      const name = projectName(designPath);
      if (project === undefined || name === null) return yield* failure("unwritable", LOOK_ONLY);
      yield* locate(designPath);
      const held = yield* project.designs.heldText(name, screen);
      if (Option.isNone(held)) return yield* failure("not_found", "The page is not there");
      const [shown] = project.designs.shownFiles(name, [{ file: screen, text: held.value }]);
      if (shown === undefined || shown.ids.length === 0)
        return yield* failure("not_now", "The page is being written: try again in a moment");
      return { text: held.value, ids: shown.ids };
    });

  /** The element of a lasting id in a page's text, as a tree reads it; none where it is gone. */
  const elementIn = (text: string, ids: ReadonlyArray<string>, element: string) => {
    const tree = readScreen(text);
    const order = elementOrder(tree);
    const at = ids.indexOf(element);
    const id = order.length === ids.length && at >= 0 ? order[at] : undefined;
    const node = id === undefined ? undefined : tree.nodes.get(id);
    return node === undefined ? null : { tree, node };
  };

  /** The names of the designs in the folder new ones go in, for one that names none of them. */
  const namesHere = Effect.gen(function* () {
    const into = yield* home;
    if (into === undefined) return Option.some<ReadonlyArray<string>>([]);
    const names = yield* fs
      .readDirectory(path.join(root, into, DESIGNS_FOLDER))
      .pipe(Effect.option);
    return Option.map(names, (all) => all.filter(isDesignName).toSorted());
  });

  const madeInto = Effect.fn("Designs.madeInto")(function* (written: string) {
    const own = yield* ownPath(written);
    if (own !== null && project !== undefined && projectName(own) === null)
      return yield* failure("unwritable", LOOK_ONLY);
    if (own !== null && (yield* locate(own)).exists) return own;
    const names = yield* namesHere;
    return yield* failure(
      "not_found",
      Option.match(names, {
        onNone: () => `There is no design “${written}” here.`,
        onSome: (all) =>
          all.length === 0
            ? `There is no design “${written}” here, and no design yet.`
            : `There is no design “${written}” here. The designs here: ${listWords(all)}; name one by its folder's name.`,
      }),
    );
  });

  const madeToCopy = (conversation: string, designPath: string) =>
    Effect.suspend(() => {
      const name = projectName(designPath);
      return project === undefined || name === null
        ? Effect.void
        : project.designs.copyGiven(conversation, name);
    });

  const madeTarget = Effect.fn("Designs.madeTarget")(function* (
    designPath: string,
    screen: string,
    element: string,
  ) {
    const { text, ids } = yield* shownPage(designPath, screen);
    const found = elementIn(text, ids, element);
    const target = found === null ? null : pictureTargetOf(found.node);
    if (target === null)
      return yield* failure("not_found", "The box is not there any more, or holds other things");
    return target;
  });

  const assetBytes = Effect.fn("Designs.assetBytes")(function* (designPath: string, file: string) {
    const relative = file.replace(/^\.\//u, "");
    if (!isDesignAssetFile(relative) || !relative.startsWith("assets/"))
      return yield* failure("not_a_design_file", "Only a picture of the design's own is made from");
    const { folder } = yield* locate(designPath);
    const bytes = yield* fs
      .readFile(path.join(folder, relative))
      .pipe(Effect.mapError(() => failure("not_found", "The picture is not in the design")));
    const extension = sniffAsset(bytes);
    if (extension === null || ![".png", ".jpg", ".webp", ".gif"].includes(extension))
      return yield* failure("not_a_design_file", "Only a picture is made from");
    return { bytes, mimeType: extension === ".jpg" ? "image/jpeg" : `image/${extension.slice(1)}` };
  });

  const putMade = Effect.fn("Designs.putMade")(function* (
    designPath: string,
    name: string,
    bytes: Uint8Array,
    by: DesignBy | null,
  ) {
    if (bytes.length > DESIGN_ASSET_MAX_BYTES)
      return yield* failure(
        "too_large",
        `It came ${(bytes.length / 1_000_000).toFixed(1)} MB: a picture, video or font goes in up to 10 MB`,
      );
    const extension = sniffAsset(bytes);
    if (extension === null)
      return yield* failure("not_a_design_file", "What came is no picture or video");
    if (project !== undefined && projectName(designPath) === null)
      return yield* failure("unwritable", LOOK_ONLY);
    const { folder } = yield* locate(designPath);
    const file = name.endsWith(extension) ? name : `${name}${extension}`;
    if (!isDesignAssetFile(file) || !file.startsWith("assets/"))
      return yield* failure(
        "outside_workspace",
        "A made file goes straight in the design's assets/",
      );
    const there = yield* Effect.option(fs.readFile(path.join(folder, file)));
    if (Option.isSome(there)) return file;
    yield* lockOf(folder).withPermits(1)(
      Effect.gen(function* () {
        const wrote = yield* disk.write(folder, [{ file, base: null, bytes }], "person");
        if (wrote._tag === "conflict")
          return yield* failure("unwritable", "The file could not be written");
        yield* drew(designPath, by, new Map([[file, bytes]]));
      }),
    );
    yield* poke(folder);
    return file;
  });

  const placeMade = Effect.fn("Designs.placeMade")(function* (input: {
    readonly path: string;
    readonly screen: string;
    readonly element: string;
    readonly file: string;
    readonly kind: "picture" | "video";
    readonly fit?: MadeFit;
  }) {
    // Read and written apart: a write between the two refuses the base, and the box is found again.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { text, ids } = yield* shownPage(input.path, input.screen);
      const found = elementIn(text, ids, input.element);
      if (found === null) return "gone" as const;
      const target = pictureTargetOf(found.node);
      if (target === null) {
        // A video put in already stands in the box: a delivery told again changes nothing.
        const holds = found.node.children.some(
          (child) => found.tree.nodes.get(child)?.attributes.get("src") === input.file,
        );
        return holds ? ("placed" as const) : ("gone" as const);
      }
      if (target.kind !== "box" && target.file === input.file) return "placed" as const;
      const edits =
        input.kind === "picture"
          ? [
              ...newPictureEdits([found.node], input.file),
              ...(input.fit === undefined ? [] : boxFitEdits(found.node, input.fit)),
            ]
          : newVideoEdits(found.tree, found.node, input.file);
      let next = text;
      for (const edit of edits) {
        const applied = applyEdit(next, edit);
        if (applied === null) return "gone" as const;
        next = applied.text;
      }
      const { folder } = yield* locate(input.path);
      // The server's own write, as its rows in design.json are: the record takes it as this Mate's.
      const result = yield* lockOf(folder).withPermits(1)(
        applyEdits(
          folder,
          [{ file: input.screen, base: revisionOf(encoder.encode(text)), text: next }],
          "server",
        ),
      );
      if (result._tag === "written") {
        yield* watched.get(folder)?.wrote(result.files, [], null) ?? Effect.void;
        yield* poke(folder);
        return "placed" as const;
      }
    }
    return yield* failure("not_now", "The page kept changing: the file is in the design's assets");
  });

  const putPhotoFile = Effect.fn("Designs.putPhotoFile")(function* (
    input: DesignPutPhotoFileInput,
    by: DesignBy | null,
  ) {
    const kind = photoFileKind(input.file);
    if (kind === null)
      return yield* failure(
        "not_a_design_file",
        "Only a photo's tiles and flat pictures are put in its folder",
      );
    if (input.base64.length > Math.ceil(DESIGN_ASSET_MAX_BYTES / 3) * 4 + 4)
      return yield* failure("too_large", "The file is larger than 10 MB");
    const bytes = Uint8Array.from(Buffer.from(input.base64, "base64"));
    if (bytes.length > DESIGN_ASSET_MAX_BYTES)
      return yield* failure("too_large", "The file is larger than 10 MB");
    if (sniffAsset(bytes) !== (kind === "tile" ? ".png" : ".webp"))
      return yield* failure(
        "not_a_design_file",
        kind === "tile" ? "A photo's tile is a PNG picture" : "A photo's flat picture is a WebP",
      );
    const { folder } = yield* locate(input.path);
    if (project !== undefined && projectName(input.path) === null)
      return yield* failure("unwritable", LOOK_ONLY);
    yield* lockOf(folder).withPermits(1)(
      Effect.gen(function* () {
        const wrote = yield* disk.write(
          folder,
          [{ file: input.file, base: null, bytes }],
          "person",
        );
        if (wrote._tag === "conflict") {
          // A tile is named by what it holds: the one there is this one. A state is never written
          // over: an undo, History or a colleague's page may show it.
          if (kind === "tile") return;
          return yield* failure("not_now", "This state of the photo is written already");
        }
        yield* drew(input.path, by, new Map([[input.file, bytes]]));
      }),
    );
    yield* poke(folder);
    return { file: input.file };
  });

  /** Said wherever the open fonts' sources do not answer: nothing else of a design depends on them. */
  const fontsAway = () => failure("not_now", "Open fonts cannot be reached from this Mate");
  const openFonts = options.fonts
    ? options.fonts.list.pipe(Effect.mapError(fontsAway))
    : Effect.fail(fontsAway());

  const findFonts = Effect.fn("Designs.findFonts")(function* (input: DesignFindFontsInput) {
    const found = findOpenFonts(yield* openFonts, input.query);
    const source = options.fonts;
    const fonts = yield* Effect.forEach(
      found,
      ({ id, family, category, weights, italic, folder }) => {
        const named = { id, family, category, weights, italic };
        // A sample that did not come in time leaves the name to the list's own face.
        return source
          ? source.sample({ ...named, folder }).pipe(
              Effect.match({
                onFailure: () => named,
                onSuccess: (sample) => ({ ...named, sample }),
              }),
            )
          : Effect.succeed(named);
      },
      { concurrency: "unbounded" },
    );
    return { fonts } satisfies DesignFontsFound;
  });

  const takeFont = Effect.fn("Designs.takeFont")(function* (
    input: DesignTakeFontInput,
    by: DesignBy | null,
  ) {
    const font = (yield* openFonts).find((each) => each.id === input.id);
    if (font === undefined || options.fonts === undefined)
      return yield* failure("not_found", "No open font is called that");
    const { exists, folder } = yield* locate(input.path);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const fetched = yield* options.fonts.files(font).pipe(Effect.mapError(fontsAway));
    const taken: Array<DesignFontTaken["files"][number]> = [];
    for (const each of fetched.files) {
      // A file every page would load and that is larger than a font may be stays away.
      if (each.bytes.length > OPEN_FONT_BYTES_MOST) continue;
      const put = yield* putAsset(
        {
          path: input.path,
          name: each.name,
          base64: Buffer.from(each.bytes).toString("base64"),
          ...(input.writer === undefined ? {} : { writer: input.writer }),
        },
        by,
      );
      if (put.font !== undefined) taken.push({ file: put.file, font: put.font });
    }
    if (taken.length === 0)
      return yield* failure("too_large", `${font.family}'s files are larger than a design takes`);
    // The licence travels with the font: its text beside the files, under the family's name.
    if (fetched.licence !== null) {
      const licence = `assets/${font.id}-${fetched.licence.name}`;
      yield* lockOf(folder).withPermits(1)(
        disk
          .write(folder, [{ file: licence, base: null, bytes: fetched.licence.bytes }], "person")
          .pipe(
            Effect.mapError(() => failure("unwritable", "The font's licence could not be written")),
          ),
      );
    }
    return { family: taken[0]!.font.family, files: taken } satisfies DesignFontTaken;
  });

  const copy = Effect.fn("Designs.copy")(function* (input: DesignCopyInput, by: DesignBy | null) {
    if (new Set(input.files).size !== input.files.length)
      return yield* failure("not_a_design_file", "A file is named twice");
    for (const file of input.files) {
      if (!isDesignFileName(file))
        return yield* failure("outside_workspace", "Not a design file's name");
      if (file === MANIFEST_FILE)
        return yield* failure("not_a_design_file", "A design's settings are its own, never copied");
    }
    const from = yield* locate(input.from);
    const into = yield* locate(input.into);
    if (!from.exists) return yield* failure("not_found", "The design to copy from is not there");
    if (!into.exists) return yield* failure("not_found", "The design to copy into is not there");
    if (from.folder === into.folder)
      return yield* failure("not_now", "A design copies into another design, not into itself");
    // One order for the two locks, so two copies the other way round never wait on each other.
    const [first, second] = [from.folder, into.folder].toSorted();
    const copied = yield* lockOf(first!).withPermits(1)(
      lockOf(second!).withPermits(1)(
        Effect.gen(function* () {
          const read = yield* Effect.forEach(input.files, (file) =>
            readSettled(path.join(from.folder, file)).pipe(
              Effect.provideService(FileSystem.FileSystem, fs),
              Effect.mapError(() =>
                failure("not_found", `${file} is not in the design copied from`),
              ),
              Effect.flatMap((bytes) =>
                Option.isSome(bytes)
                  ? Effect.succeed({ file, bytes: bytes.value })
                  : Effect.fail(failure("unreadable", `${file} kept changing while it was read`)),
              ),
            ),
          );
          // The same size and kind rules as a write and a picture put in.
          for (const { file, bytes } of read) {
            if (isDesignTextFile(file)) {
              if (bytes.length > DESIGN_FILE_MAX_BYTES)
                return yield* failure("too_large", `${file} is larger than a design file may be`);
            } else if (bytes.length > DESIGN_ASSET_MAX_BYTES) {
              return yield* failure("too_large", `${file} is larger than 10 MB`);
            } else if (sniffAsset(bytes) === null) {
              return yield* failure("not_a_design_file", `${file} is no picture or font`);
            }
          }
          const named = new Set<string>();
          const landed: Array<{ readonly from: string; readonly file: string }> = [];
          for (const { file } of read) {
            const free = yield* Effect.gen(function* () {
              const taken = new Map<string, boolean>();
              const isTaken = (candidate: string) =>
                named.has(candidate) || taken.get(candidate) === true;
              // Ask the disk for each name a free one could be, until one is free.
              for (let tries = 0; tries < 50; tries++) {
                const candidate = freeCopyName(file, isTaken);
                const there = yield* fs
                  .exists(path.join(into.folder, candidate))
                  .pipe(
                    Effect.mapError(() =>
                      failure("unreadable", "The design copied into could not be read"),
                    ),
                  );
                if (!there) return candidate;
                taken.set(candidate, true);
              }
              return yield* failure("unwritable", `No free name for ${file}`);
            });
            named.add(free);
            landed.push({ from: file, file: free });
          }
          // A copied text names what it brought along by where each landed.
          const renamed = landed.filter((each) => each.file !== each.from);
          const edits = read.map(({ file, bytes }, index) => {
            const to = landed[index]!.file;
            if (!isDesignTextFile(file) || renamed.length === 0)
              return { file: to, base: null, bytes };
            let text = new TextDecoder().decode(bytes);
            for (const each of renamed) text = text.split(each.from).join(each.file);
            return { file: to, base: null, bytes: encoder.encode(text) };
          });
          const wrote = yield* disk.write(into.folder, edits, "person");
          if (wrote._tag === "conflict")
            return yield* failure("unwritable", "Another write took a name meanwhile: copy again");
          yield* drew(input.into, by, new Map(edits.map((edit) => [edit.file, edit.bytes])));
          return landed;
        }),
      ),
    );
    yield* poke(into.folder);
    return { files: copied };
  });

  const vectorise = Effect.fn("Designs.vectorise")(function* (input: DesignVectoriseInput) {
    if (!isDesignFileName(input.file) || isDesignTextFile(input.file))
      return yield* failure("not_a_design_file", "Only a design's pictures are traced");
    const { folder, exists } = yield* locate(input.path);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const read = yield* readSettled(path.join(folder, input.file)).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.mapError(() => failure("not_found", "The picture is not in the design")),
    );
    if (Option.isNone(read))
      return yield* failure("unreadable", "The picture kept changing while it was read");
    const bytes = read.value;
    if (bytes.length > DESIGN_ASSET_MAX_BYTES)
      return yield* failure("too_large", "The picture is larger than 10 MB");
    const kind = sniffAsset(bytes);
    if (kind === null || kind === ".svg")
      return yield* failure("not_a_design_file", "Only a picture that is no drawing yet is traced");
    const svg = yield* Effect.tryPromise(() => traceToSvg(bytes, input.look)).pipe(
      Effect.timeout(VECTORISE_BOUND),
      Effect.mapError(() => failure("unreadable", "The picture could not be traced")),
    );
    // It stands in a screen's file: a drawing larger than half of what a file may be is no use there.
    if (encoder.encode(svg).length > DESIGN_FILE_MAX_BYTES / 2)
      return yield* failure(
        "too_large",
        "The picture is too detailed to draw: try Black and white",
      );
    return { svg };
  });

  const subscribe = (designPath: string): Stream.Stream<DesignEvent, DesignError> =>
    Stream.unwrap(
      Effect.gen(function* () {
        const { folder } = yield* locate(designPath);
        const design = yield* RcMap.get(designs, folder);
        return yield* design.join;
      }),
    );

  /**
   * The pages and the theme of one of the project's designs that agents' calls are writing now, as
   * far as each has come: from the moment of asking, each call's file whole at its first word, then
   * only what it grew by; its end, failed or not. Nothing for a design of no project.
   */
  const writing = (designPath: string): Stream.Stream<DesignWriting, DesignError> =>
    Stream.unwrap(
      Effect.gen(function* () {
        const name = projectName(designPath);
        if (project === undefined || name === null) return Stream.empty;
        const { folder } = yield* locate(designPath);
        const design = yield* RcMap.get(designs, folder);
        const home = `${path.join(root, project.home)}/`;
        /** What this asker was told of each call's file, by call and file. */
        const told = new Map<
          string,
          { readonly thread: string; readonly call: string; readonly file: string; text: string }
        >();
        const tell = (one: WritingNow) =>
          Effect.gen(function* (): Effect.fn.Return<ReadonlyArray<DesignWriting>> {
            if (one._tag === "ended") {
              const ended = [...told].filter(([, was]) =>
                one.call === null ? was.thread === one.thread : was.call === one.call,
              );
              for (const [key] of ended) told.delete(key);
              return ended.map(([, { call, file }]) => ({
                call,
                file,
                at: 0,
                text: null,
                ...(one.failed ? { failed: true as const } : {}),
              }));
            }
            const found = designPathOf(one.path);
            if (found === undefined || found.home !== home || found.name !== name) return [];
            const kind = designFileKind(found.file);
            if (kind !== "screen" && kind !== "theme") return [];
            const key = `${one.call}\u0000${found.file}`;
            const was = told.get(key);
            const grows = was !== undefined && one.text.startsWith(was.text);
            if (grows && one.text.length === was.text.length && !one.whole) return [];
            const place =
              was === undefined && kind === "screen" ? yield* design.spotFor(found.file) : null;
            told.set(key, { thread: one.thread, call: one.call, file: found.file, text: one.text });
            return [
              {
                call: one.call,
                file: found.file,
                at: grows ? was.text.length : 0,
                text: grows ? one.text.slice(was.text.length) : one.text,
                ...(one.whole ? { whole: true as const } : {}),
                ...(place === null ? {} : { place: { at: place.at, n: place.n } }),
              },
            ];
          });
        return Stream.fromPubSub(beingWritten).pipe(
          Stream.mapEffect(tell),
          Stream.flatMap((told) => Stream.fromIterable(told)),
        );
      }),
    );

  const list: Stream.Stream<DesignList> = Stream.unwrap(
    Effect.flatMap(RcMap.get(lists, "all"), (hub) => hub.join),
  );
  const listEvents: Stream.Stream<DesignListEvent> = Stream.unwrap(
    Effect.flatMap(RcMap.get(lists, "all"), (hub) => hub.changes),
  );

  const read = Effect.fn("Designs.read")(function* (designPath: string) {
    const { folder, exists } = yield* locate(designPath);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const state = yield* bounded(folder, readDesign(folder, EMPTY_DESIGN)).pipe(
      Effect.mapError(() => failure("unreadable", "The design could not be read")),
    );
    if (Option.isNone(state))
      return yield* failure("unreadable", "The design's working copy did not answer");
    if (state.value === null) return yield* failure("not_found", "The design is not there");
    const { prefix } = yield* addressOf(folder);
    return { path: path.relative(root, folder), state: state.value, prefix } satisfies DesignRead;
  });

  /** A design's own files as they stand, every byte: null while the folder does not hold still. */
  const readWhole = (folder: string) =>
    Effect.gen(function* () {
      const state = yield* bounded(folder, readDesign(folder, EMPTY_DESIGN));
      if (Option.isNone(state) || state.value === null) return null;
      const files = new Map<string, Uint8Array>();
      for (const file of [
        ...state.value.files.keys(),
        ...state.value.assets.keys(),
        ...state.value.skipped,
      ]) {
        const bytes = yield* readSettled(path.join(folder, file));
        if (Option.isNone(bytes)) return null;
        files.set(file, bytes.value);
      }
      return files;
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.mapError(() => failure("unreadable", "The design could not be read")),
    );

  const sameWhole = (
    a: ReadonlyMap<string, Uint8Array>,
    b: ReadonlyMap<string, Uint8Array> | null,
  ): boolean =>
    b !== null &&
    a.size === b.size &&
    [...a].every(([file, bytes]) => {
      const other = b.get(file);
      return other !== undefined && Buffer.compare(bytes, other) === 0;
    });

  /** Every file of `files` taken out of `folder`, and the folders that then hold nothing. */
  const clear = (folder: string, files: ReadonlyMap<string, Uint8Array>) =>
    Effect.gen(function* () {
      const gone = yield* disk.write(
        folder,
        [...files].map(([file, bytes]) => ({ file, base: revisionOf(bytes), bytes: null })),
        "person",
      );
      if (gone._tag === "conflict") return false;
      const folders = new Set([folder]);
      for (const file of files.keys())
        for (let at = path.dirname(file); at !== "."; at = path.dirname(at))
          folders.add(path.join(folder, at));
      for (const at of [...folders].toSorted((a, b) => b.length - a.length))
        yield* fs.readDirectory(at).pipe(
          Effect.flatMap((left) =>
            left.length === 0 ? fs.remove(at, { recursive: true }) : Effect.void,
          ),
          Effect.ignore,
        );
      return true;
    });

  const move = Effect.fn("Designs.move")(function* (designPath: string, by: DesignBy | null) {
    if (project === undefined || projectName(designPath) !== null)
      return yield* failure("not_found", "The design is the project's already");
    const from = yield* locate(designPath);
    if (!from.exists) return yield* failure("not_found", "The design is not there");
    const whole = yield* readWhole(from.folder);
    if (whole === null || whole.size === 0)
      return yield* failure("unreadable", "The design is being drawn: move it once it holds still");
    yield* project.designs.ready.pipe(
      Effect.mapError(() => failure("unwritable", "The project's designs have no folder")),
    );

    // A name the project has not, or the same design from a move that stopped half way.
    const wanted = parseDesignPath(designPath)!.name;
    let name = wanted;
    let stands = false;
    for (let n = 2; ; n++) {
      const at = yield* locate(`${project.home}/${DESIGNS_FOLDER}/${name}`);
      if (!at.exists) break;
      if (sameWhole(whole, yield* readWhole(at.folder))) {
        stands = true;
        break;
      }
      name = `${wanted}-${String(n)}`;
    }
    const to = `${project.home}/${DESIGNS_FOLDER}/${name}`;
    const into = yield* locate(to);
    if (!stands) {
      // Whose hand it was goes into the record under the same lock as the write: no save between.
      const wrote = yield* lockOf(into.folder).withPermits(1)(
        Effect.gen(function* () {
          const done = yield* disk.write(
            into.folder,
            [...whole].map(([file, bytes]) => ({ file, base: null, bytes })),
            "person",
          );
          if (done._tag !== "conflict" && by !== null) yield* project.designs.drew(name, by, whole);
          return done;
        }),
      );
      if (wrote._tag === "conflict")
        return yield* failure("not_saved", "Another design took its name: try again");
    }
    const saved = yield* project.designs.saveNow(name);
    if (saved?._tag !== "saved") {
      // The project has it nowhere but on this disk: the old place stays the only one.
      if (!stands)
        yield* lockOf(into.folder).withPermits(1)(clear(into.folder, whole)).pipe(Effect.ignore);
      return yield* failure(
        "not_saved",
        saved?._tag !== "waiting" || saved.why === "no-answer"
          ? "No answer yet: try again in a moment"
          : saved.why === "no-project"
            ? "This Mate is in no project yet"
            : refusedWords(saved.answer ?? "unknown"),
      );
    }
    // Drawn on meanwhile, the old one stays: nothing written after the copy is lost.
    const cleared = yield* Effect.result(
      lockOf(from.folder).withPermits(1)(clear(from.folder, whole)),
    );
    if (cleared._tag === "Failure" || !cleared.success)
      yield* Effect.logWarning("A moved design's old folder stays: it changed or refused", {
        design: designPath,
      });
    yield* poke(from.folder);
    return { path: to };
  });

  /** A press on one of the project's designs. */
  const pressed = <A>(
    designPath: string,
    press: (designs: ProjectDesigns, name: string) => Effect.Effect<A, DesignError>,
  ): Effect.Effect<A, DesignError> => {
    const name = projectName(designPath);
    return project === undefined || name === null
      ? Effect.fail(failure("not_now", "Move the design to the project first"))
      : press(project.designs, name);
  };
  const merge = (designPath: string) => pressed(designPath, (designs, name) => designs.merge(name));
  const addToDraft = (designPath: string) =>
    pressed(designPath, (designs, name) => designs.addToDraft(name));
  const bringIn = (designPath: string) =>
    pressed(designPath, (designs, name) => designs.bringIn(name));
  const history = (designPath: string) =>
    pressed(designPath, (designs, name) => designs.history(name));
  const stateAt = (designPath: string, id: string) =>
    pressed(designPath, (designs, name) =>
      Effect.gen(function* () {
        const { texts, assets } = yield* designs.stateAt(name, id);
        // Its pictures are served from the folder: those deleted since have no address.
        const { folder } = yield* locate(designPath);
        const { prefix } = yield* addressOf(folder);
        const standing = yield* Effect.filter(
          assets,
          ({ file }) =>
            fs
              .exists(path.join(folder, file))
              .pipe(Effect.mapError(() => failure("unreadable", "The design could not be read"))),
          { concurrency: 8 },
        );
        return {
          files: texts
            .filter(({ bytes }) => bytes.length <= DESIGN_FILE_MAX_BYTES)
            .map(({ file, bytes }) => ({
              file,
              revision: revisionOf(bytes),
              text: decoder.decode(bytes),
            })),
          assets: standing.map(({ file, content }) => ({
            file,
            revision: content,
            url: fileAddress(prefix, file, content),
          })),
        };
      }),
    );
  const bringBack = Effect.fn("Designs.bringBack")(function* (
    input: DesignBringBackInput,
    by: DesignBy | null,
  ) {
    yield* pressed(input.path, (designs, name) =>
      Effect.gen(function* () {
        if (input.thread !== undefined) yield* designs.drawingIn(name, input.thread);
        yield* designs.bringBack(name, input.id, by, landedAs(by));
      }),
    );
  });

  // A file a conversation's call begins to write in one of the project's designs: the list says
  // that conversation writes there until the call ends, or its turn does, and a moment after
  // (`MADE_COMES_WITHIN`): a quick call ends before the list is read, and a copy's take lands later.
  if (project !== undefined && options.writing !== undefined) {
    const home = `${path.join(root, project.home)}/`;
    yield* options.writing.pipe(
      Stream.runForEach((one) =>
        Effect.gen(function* () {
          yield* PubSub.publish(beingWritten, one);
          const next = writingNow(writingCalls, one, home);
          if (next === writingCalls) return;
          const before = writersNow();
          writingCalls = next;
          yield* SubscriptionRef.set(pagesWritten, writingPagesOf(next));
          const after = writersNow();
          const until = (yield* Clock.currentTimeMillis) + Duration.toMillis(MADE_COMES_WITHIN);
          for (const [name, writing] of before)
            if (!after.has(name)) madeLately.set(name, { writing, until });
          if (before.size > after.size)
            yield* Effect.forkScoped(
              Effect.sleep(MADE_COMES_WITHIN).pipe(Effect.andThen(Effect.sync(() => listTold?.()))),
            );
          listTold?.();
        }),
      ),
      Effect.forkScoped,
    );
  }

  /** A turn that works here holds the project's designs as a window does (`working`). */
  const turnHolds = (conversation: string) =>
    Effect.gen(function* () {
      if (project === undefined || working.has(conversation)) return;
      const scope = yield* Scope.make();
      working.set(conversation, scope);
      yield* project.designs.looking.pipe(Scope.provide(scope));
      yield* sayOpen;
    });
  const turnLetGo = (conversation: string) =>
    Effect.gen(function* () {
      const scope = working.get(conversation);
      copied.delete(conversation);
      if (scope === undefined) return;
      working.delete(conversation);
      yield* Scope.close(scope, Exit.void);
      yield* sayOpen;
    });
  if (project !== undefined && options.drawing !== undefined) {
    // A call's end says what it showed its agent and which designs it drew in; a turn's end takes
    // what it wrote in its copies and brings them to the designs as they stand. One conversation's
    // in their order, the conversations side by side: a turn's end trying its put-in for seconds
    // holds no other conversation's looks (the design's lock keeps their takes apart).
    const lanes = makeSendLanes();
    const scope = yield* Effect.scope;
    yield* options.drawing.pipe(
      Stream.runForEach((one) =>
        lanes(
          one.conversation,
          one._tag === "turned"
            ? Effect.andThen(
                project.designs.turnEnded(one.conversation),
                turnLetGo(one.conversation),
              )
            : one._tag === "begun"
              ? Effect.andThen(
                  project.designs.turnBegan(one.conversation),
                  turnHolds(one.conversation),
                )
              : one._tag === "running"
                ? project.designs.callRuns(one.conversation, one.changes)
                : Effect.andThen(
                    Effect.forEach(
                      one.names,
                      ({ name }) => project.designs.namedBy(name, one.conversation),
                      { discard: true },
                    ),
                    project.designs.callEnded(one.conversation, one.looks),
                  ),
        )
          .pipe(
            // One end that fails is said and left out: a conversation's later looks and turn ends
            // are never lost with it.
            Effect.catchCause((cause) =>
              Effect.logWarning("An agent's call or turn end was not taken", {
                kind: one._tag,
                conversation: one.conversation,
                cause,
              }),
            ),
          )
          .pipe(Effect.forkIn(scope), Effect.asVoid),
      ),
      Effect.forkScoped,
    );
  }

  if (project !== undefined && options.archived !== undefined)
    yield* options.archived.pipe(
      Stream.runForEach((conversation) => project.designs.conversationGone(conversation)),
      Effect.forkScoped,
    );

  // An agent's write that would put away a person's change since it read the page is refused
  // before it is made (a driver asks: Claude's PreToolUse), saying what she changed.
  const guard = yield* Effect.serviceOption(DesignWriteGuard);
  if (project !== undefined && Option.isSome(guard))
    yield* guard.value.answer({
      holds: project.designs.holds,
      refusal: (at, seen, after) =>
        Effect.map(project.designs.staleWrite(at, seen, after), (found) =>
          found === undefined || found.changes.length === 0 ? undefined : staleSaid(found),
        ),
    });

  // Before words go to a conversation's agent, its own copy of each design they name stands.
  const copies = yield* Effect.serviceOption(DesignCopies);
  if (project !== undefined && Option.isSome(copies))
    yield* copies.value.answering({
      beforeWords: (conversation, words, steer, whose) =>
        Effect.flatMap(
          Effect.andThen(
            project.designs.wordsBy(conversation, whose, steer),
            project.designs.copyFor(conversation, designNamesIn(words), steer),
          ),
          ({ copied: names, renamed, kept, said }) => {
            copied.set(conversation, names);
            return Effect.as(working.has(conversation) ? sayOpen : Effect.void, {
              text: inCopies(words, conversation, names, renamed, kept),
              said,
            });
          },
        ),
    });

  if (project !== undefined)
    yield* project.designs.clashes.pipe(
      Stream.runForEach(
        ({ name, clashes, asides }) =>
          watched
            .get(path.join(root, project.home, DESIGNS_FOLDER, name))
            ?.clashed(clashes, asides) ?? Effect.void,
      ),
      Effect.forkScoped,
    );
  // A conversation's write put down from its copy is told as the folder holds it now, under its
  // lock, as a canvas's own write is: a slow disk's watch would tell it seconds late.
  if (project !== undefined)
    yield* project.designs.putDown.pipe(
      Stream.runForEach((name) => {
        const folder = path.join(root, project.home, DESIGNS_FOLDER, name);
        const open = watched.get(folder);
        return open === undefined ? Effect.void : lockOf(folder).withPermits(1)(open.told);
      }),
      Effect.forkScoped,
    );
  if (project !== undefined)
    yield* project.designs.madeAgain.pipe(
      Stream.runForEach(
        ({ name, files }) =>
          watched.get(path.join(root, project.home, DESIGNS_FOLDER, name))?.madeAgain(files) ??
          Effect.void,
      ),
      Effect.forkScoped,
    );

  /** Tells whoever has the design open what was written in it, told under its folder's lock. */
  const landedAs =
    (by: DesignBy | "project" | null): ProjectDesignsModule.Landed =>
    (name, edits, who) =>
      Effect.gen(function* () {
        const folder = path.join(root, project!.home, DESIGNS_FOLDER, name);
        const texts = edits.filter(({ file }) => isDesignTextFile(file));
        yield* (
          watched.get(folder)?.wrote(
            texts.flatMap(({ file, bytes }) => {
              if (bytes === null) return [];
              const hands = who?.get(file);
              return [
                {
                  file,
                  revision: revisionOf(bytes),
                  text: decoder.decode(bytes),
                  ...(hands === undefined ? {} : { who: hands }),
                },
              ];
            }),
            texts.flatMap(({ file, bytes }) => (bytes === null ? [file] : [])),
            by,
            who,
          ) ?? Effect.void
        );
        // Its pictures are read again, and the list with them.
        yield* poke(folder);
      });

  // What the project's other Mates write lands here in the order it came.
  if (project !== undefined)
    yield* project.link.told.pipe(
      Stream.runForEach((frame) => project.designs.heard(frame, landedAs("project"))),
      Effect.forkScoped,
    );

  /** Pictures a brought page's screen copies at most; the rest show from their own address. */
  const PAGE_PICTURES = 24;
  const refused = (
    reason: Extract<DesignBrought, { _tag: "refused" }>["reason"],
    message: string,
  ): DesignBrought => ({ _tag: "refused", reason, message });

  const takePicture = Effect.fn("Designs.takePicture")(function* (
    input: DesignTakePictureInput,
    by: DesignBy | null,
  ) {
    const said = (
      reason: Extract<DesignPictured, { _tag: "refused" }>["reason"],
      message: string,
    ): DesignPictured => ({ _tag: "refused", reason, message });
    const browser = options.browser;
    if (browser === undefined || !(yield* browser.available))
      return said("no_browser", "This Mate has no browser to take a picture with.");
    const address = pageAddress(input.url);
    if (address === null)
      return said("address", "Only a page at an http or https address can be taken.");
    const { exists } = yield* locate(input.path);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const answer = yield* browser.look(address, input.width);
    if (answer.kind === "busy")
      return said("busy", "The Mate's browser is reading another page: try again in a moment.");
    if (answer.kind === "timed_out")
      return said("timed_out", "The page took longer than 30 seconds. Try again.");
    if (answer.kind === "unreadable") return said("unreadable", answer.message);
    const size = pngSize(answer.bytes);
    if (size === null) return said("unreadable", "The browser's picture is no picture.");
    const boxes = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(
      answer.boxes,
    ).pipe(
      Effect.catch(() =>
        Effect.fail(failure("unwritable", "The picture's parts could not be written")),
      ),
    );
    const bytes = withPngText(answer.bytes, BOXES_KEYWORD, boxes);
    const { file } = yield* putAsset(
      {
        path: input.path,
        name: `${input.name}.png`,
        base64: Buffer.from(bytes).toString("base64"),
        ...(input.writer === undefined ? {} : { writer: input.writer }),
      },
      by,
    );
    return { _tag: "taken", file, width: size.width, height: size.height } as const;
  });

  const readPage = Effect.fn("Designs.readPage")(function* (input: DesignReadPageInput) {
    const said = (
      reason: Extract<DesignPageRead, { _tag: "refused" }>["reason"],
      message: string,
    ): DesignPageRead => ({ _tag: "refused", reason, message });
    const browser = options.browser;
    if (browser === undefined || !(yield* browser.available))
      return said("no_browser", "This Mate has no browser to read a page with.");
    const address = pageAddress(input.url);
    if (address === null)
      return said("address", "Only a page at an http or https address can be read.");
    const answer = yield* browser.readPage(address, input.width, input.whole === true);
    if (answer.kind === "busy")
      return said("busy", "The Mate's browser is reading other pages: try again in a moment.");
    if (answer.kind === "timed_out")
      return said("timed_out", "The page took longer than 30 seconds. Try again.");
    if (answer.kind === "unreadable") return said("unreadable", answer.message);
    return {
      _tag: "read",
      at: answer.at,
      height: answer.height,
      elements: answer.boxes,
      ...(answer.picture === null
        ? {}
        : { picture: Buffer.from(answer.picture).toString("base64") }),
    } as const;
  });

  const bringPage = Effect.fn("Designs.bringPage")(function* (
    input: DesignBringPageInput,
    by: DesignBy | null,
  ) {
    const browser = options.browser;
    if (browser === undefined || !(yield* browser.available)) {
      return refused("no_browser", "This Mate has no browser to read a page with.");
    }
    const address = pageAddress(input.url);
    if (address === null) {
      return refused(
        "address",
        "Only a page of another site, at an http or https address, comes in.",
      );
    }
    const { exists } = yield* locate(input.path);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const answer = yield* browser.read(
      address,
      input.width,
      input.selector ?? null,
      input.dark === true,
    );
    if (answer.kind === "busy") {
      return refused("busy", "Another page is being read: try again in a moment.");
    }
    if (answer.kind === "timed_out") {
      return refused("timed_out", "The page took longer than 30 seconds to read. Try again.");
    }
    if (answer.kind === "unreadable") return refused("unreadable", answer.message);
    const page = answer.page;
    const { html, pictures } = snapshotToHtml({ ...page.snapshot, tag: "div" } as SnapshotNode);
    // A file the page shows, copied into the design: its name there, or null when it stays away.
    const copyIn = (url: string, fallback: string) =>
      browser.picture(url).pipe(
        Effect.flatMap((fetched) =>
          fetched.kind === "left"
            ? Effect.succeed(null)
            : Effect.result(
                putAsset(
                  {
                    path: input.path,
                    name: url.startsWith("data:")
                      ? fallback
                      : decodeURIComponent(new URL(url).pathname.split("/").at(-1) || fallback),
                    base64: Buffer.from(fetched.bytes).toString("base64"),
                  },
                  by,
                ),
              ).pipe(
                // A file the design refuses (no picture or font by its bytes) stays away.
                Effect.map((put) => (put._tag === "Success" ? put.success.file : null)),
              ),
        ),
      );
    // Its pictures, six at a time; one its site refuses shows from its own address, and one the
    // page drew itself that cannot come is left out.
    const placed = yield* Effect.forEach(
      pictures,
      (url, index) =>
        (index >= PAGE_PICTURES ? Effect.succeed(null) : copyIn(url, "picture")).pipe(
          Effect.map((file) =>
            file !== null
              ? { name: file, left: false }
              : { name: url.startsWith("data:") ? "" : url, left: true },
          ),
        ),
      { concurrency: 6 },
    );
    // Faces the page could not read itself (another site's stylesheet names them): from the
    // sheet's own text, fetched here.
    const wanted = new Set(page.fonts.missing);
    const found = yield* Effect.forEach(
      page.fonts.sheets,
      (sheet) =>
        browser
          .picture(sheet)
          .pipe(
            Effect.map((fetched) =>
              fetched.kind === "copied"
                ? facesInSheet(new TextDecoder().decode(fetched.bytes), sheet, wanted)
                : [],
            ),
          ),
      { concurrency: 3 },
    );
    const sheetFaces = found.flat();
    const readFonts = {
      ...page.fonts,
      faces: [...page.fonts.faces, ...sheetFaces],
      missing: page.fonts.missing.filter(
        (family) => !sheetFaces.some((face) => face.family === family),
      ),
    };
    // Its fonts' files the same way; a face whose file cannot come shows in the next one named.
    const fontUrls = [...new Set(readFonts.faces.flatMap((face) => face.urls))];
    const fontFiles = new Map(
      yield* Effect.forEach(
        fontUrls,
        (url) => copyIn(url, "font").pipe(Effect.map((file) => [url, file] as const)),
        { concurrency: 6 },
      ),
    );
    const fonts = fontsStyle(readFonts, (url) => fontFiles.get(url) ?? null);
    const written = html.replace(
      new RegExp(`${PAGE_PICTURE}(\\d+)`, "gu"),
      (_whole, index: string) => placed[Number(index)]?.name ?? "",
    );
    const name = pageName(page.title, address);
    // One element read becomes a piece of its own size; a page, a screen as wide as it was read.
    const text = pageScreenText(
      name,
      page.size?.width ?? input.width,
      address,
      fonts.css,
      written,
      page.ground,
      page.size?.height ?? null,
    );
    const stem =
      name
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/gu, "-")
        .replace(/^-+|-+$/gu, "")
        .slice(0, 40) || "page";
    // Its row is written with it, a row of its own as an arrival's (`rowArrivals`): a screen that
    // stood without one would be laid at the end of the last row, then move when the server gave
    // it its row. A design.json being written (no JSON yet) is left to its writer.
    const { folder } = yield* locate(input.path);
    const read = yield* Effect.option(fs.readFile(path.join(folder, MANIFEST_FILE)));
    let manifest = Option.isNone(read)
      ? null
      : { text: decoder.decode(read.value), revision: revisionOf(read.value) };
    // A name the design does not hold: the write refuses one somebody made meanwhile.
    let index = 1;
    for (let tries = 0; tries < 20 && index <= 20; tries++) {
      const file = `${index === 1 ? stem : `${stem}-${index}`}.html`;
      const rowed = manifest === null || readsAsJson(manifest.text);
      const now = yield* Clock.currentTimeMillis;
      const current = readManifest(manifest?.text ?? null);
      const result = yield* write(
        {
          path: input.path,
          edits: [
            { file, base: null, text },
            ...(rowed
              ? [
                  {
                    file: MANIFEST_FILE,
                    base: manifest?.revision ?? null,
                    text: writeManifest(manifest?.text ?? null, {
                      ...current,
                      rows: { ...current.rows, [file]: { at: now, n: 0 } },
                    }),
                  },
                ]
              : []),
          ],
          ...(input.writer === undefined ? {} : { writer: input.writer }),
        },
        by,
      );
      if (result._tag === "conflict") {
        const standing = result.files.find((each) => each.file === MANIFEST_FILE);
        // design.json changed meanwhile: the same name again, on it as it stands.
        if (standing !== undefined && !result.files.some((each) => each.file === file)) {
          manifest = { text: standing.text, revision: standing.revision };
          continue;
        }
        index++;
        continue;
      }
      if (result._tag === "written") {
        return {
          _tag: "brought",
          file,
          picturesLeft: placed.filter((entry) => entry.left).length,
          facesLeft: fonts.left,
          cut: page.cut,
        } satisfies DesignBrought;
      }
      index++;
    }
    return yield* failure("unwritable", "The page's screen could not be written");
  });

  return Designs.of({
    updateFacts: Effect.gen(function* () {
      return {
        unsaved: project === undefined ? false : yield* project.designs.saving.unsaved,
        lastStepAt,
      };
    }),
    updateChanges:
      project === undefined
        ? Stream.fromPubSub(stepTold)
        : Stream.merge(Stream.fromPubSub(stepTold), project.designs.saving.changes),
    list,
    listEvents,
    subscribe,
    writing,
    writingPages: SubscriptionRef.changes(pagesWritten),
    write,
    putAsset,
    putPhotoFile,
    findFonts,
    takeFont,
    copy,
    vectorise,
    move,
    merge,
    addToDraft,
    bringIn,
    history,
    stateAt,
    bringBack,
    read,
    bringPage,
    takePicture,
    readPage,
    madeTarget,
    madeInto,
    madeToCopy,
    assetBytes,
    putMade,
    placeMade,
  });
});

/** The Mate's own copy of the project's repository, in the server's state. */
const PROJECT_STATE = "project-designs";

/** How much of a call is searched for a design's folder: a path stands near its start. */
const CALL_TEXT = 20_000;
const CALL_DEPTH = 5;
const NAMED = new RegExp(
  `${PROJECT_HOME}/(?:\\${COPIES_FOLDER}/[^/\\s"'\\\\]+/)?${DESIGNS_FOLDER}/([^/\\s"'\\\\]+)/([^\\s"'\\\\\`<>|;&()]*)`,
  "gu",
);

/** A path in a design as a call wrote it, without what follows it in a message (a line, a stop). */
const pathIn = (rest: string) =>
  rest
    .replace(/[.,:]+$/u, "")
    .replace(/(?::\d+)+$/u, "")
    .replace(/[.,:]+$/u, "");

/** The project's designs, with the paths of each, a tool call names somewhere in `value`. */
const designsNamed = (
  value: unknown,
  depth = 0,
  found = new Map<string, { files: Set<string>; any: boolean }>(),
): Map<string, { files: Set<string>; any: boolean }> => {
  if (typeof value === "string") {
    for (const match of value.slice(0, CALL_TEXT).matchAll(NAMED)) {
      const named = found.get(match[1]!) ?? { files: new Set<string>(), any: false };
      const path = pathIn(match[2]!);
      if (path === "" || path.endsWith("/") || /[*?[{]/u.test(path)) named.any = true;
      else named.files.add(path);
      found.set(match[1]!, named);
    }
  } else if (typeof value === "object" && value !== null && depth < CALL_DEPTH) {
    for (const inner of Object.values(value)) designsNamed(inner, depth + 1, found);
  }
  return found;
};

/**
 * A project's design named in words by its folder, with or without a file of it after: its own, or
 * any conversation's copy of it (`.drawing/<conversation>/design/<name>`), as one agent names the
 * page it asks another for in its own copy.
 */
const NAMED_DESIGN = new RegExp(
  `${PROJECT_HOME}/(?:\\${COPIES_FOLDER}/[^/\\s"'\\\\\`<>|;&(),]+/)?${DESIGNS_FOLDER}/([^/\\s"'\\\\\`<>|;&(),]+)`,
  "gu",
);

/** The project's designs words name by their folder: those a message to an agent tells it of. */
export const designNamesIn = (words: string): ReadonlyArray<string> => [
  ...new Set(
    [...words.slice(0, CALL_TEXT).matchAll(NAMED_DESIGN)].map((match) =>
      match[1]!.replace(/[.,:]+$/u, ""),
    ),
  ),
];

/**
 * Words with each design they name by the reader's own place of it: its copy where the conversation
 * has one, else the project's folder; never another conversation's copy, which no other reader has.
 * What its agent is told is where it draws.
 */
export const inCopies = (
  words: string,
  conversation: string,
  copied: ReadonlyArray<string>,
  /**
   * Pages of a copy under another name since its conversation saw them: one line each. `apart`: its
   * own write, kept beside another's page or component that stands at the name.
   */
  renamed: ReadonlyArray<{
    readonly design: string;
    readonly from: string;
    readonly to: string;
    readonly apart?: boolean;
  }> = [],
  /** What it wrote that did not go in, one line a page (`keptLines`). */
  kept: ReadonlyArray<string> = [],
): string => {
  const has = new Set(copied);
  const named = words.replaceAll(NAMED_DESIGN, (_whole, name: string) =>
    has.has(name.replace(/[.,:]+$/u, ""))
      ? `${PROJECT_HOME}/${COPIES_FOLDER}/${copyFolderName(conversation)}/${DESIGNS_FOLDER}/${name}`
      : `${PROJECT_HOME}/${DESIGNS_FOLDER}/${name}`,
  );
  const lines = [
    ...renamed.map(({ design, from, to, apart }) =>
      apart === true
        ? `In the design ${design}, ${from} is another's ${designFileKind(from) === "part" ? "component" : "page"}, which stands as it was; what you wrote there is kept beside it as ${to}, which nothing uses yet.`
        : `In the design ${design}, your page ${from} is called ${to} now.`,
    ),
    ...kept,
  ];
  return lines.length === 0 ? named : `${named}\n\n${lines.join("\n")}`;
};

/**
 * The project's designs a tool call names in what it was given or answered, whoever's tool it is,
 * each with the paths of it named, or `any` where it named the design, a folder or a glob in it.
 */
export const designsNamedIn = (
  value: unknown,
): ReadonlyArray<{ readonly name: string } & NamedFiles> =>
  [...designsNamed(value)].map(([name, { files, any }]) => ({ name, files: [...files], any }));

/**
 * The end of a conversation's agent's call, or of its turn. `names`: the project's designs its end
 * names in what it was given or answered; `looks`: what it showed its agent of each design, whole or
 * in part (`designLooksIn`).
 */
export type AgentCall =
  | {
      readonly _tag: "ended";
      readonly conversation: string;
      readonly names: ReadonlyArray<{ readonly name: string } & NamedFiles>;
      readonly looks: ReadonlyMap<string, DesignLooks>;
    }
  | { readonly _tag: "turned"; readonly conversation: string }
  /** A turn begins, with words or without (a wake, a turn its agent starts itself). */
  | { readonly _tag: "begun"; readonly conversation: string }
  /**
   * A call runs, its input known (at its start, or an update that gives it whole): by design, what
   * it will change where it stands (`DesignLooks.changed`), so its write is taken as it comes.
   */
  | {
      readonly _tag: "running";
      readonly conversation: string;
      readonly changes: ReadonlyMap<string, ReadonlyArray<string>>;
    };

/**
 * The designs a call named in its words, with those its commands named against the folder they ran
 * in (`DesignLooks.named`): a write by a name relative to its `cd` is the call's too.
 */
const namedWith = (
  said: ReadonlyArray<{ readonly name: string } & NamedFiles>,
  looks: ReadonlyMap<string, DesignLooks>,
): ReadonlyArray<{ readonly name: string } & NamedFiles> => {
  const all = new Map(said.map((one) => [one.name, { files: new Set(one.files), any: one.any }]));
  for (const [name, { named }] of looks) {
    if (named.length === 0) continue;
    const one = all.get(name) ?? { files: new Set<string>(), any: false };
    for (const file of named)
      if (file === "") one.any = true;
      else one.files.add(file);
    all.set(name, one);
  }
  return [...all].map(([name, { files, any }]) => ({ name, files: [...files], any }));
};

/**
 * A provider's event as an agent's call, for the conversation `of` its thread names. Where a driver
 * keeps one shell per thread, the folder each thread's shell was left in is kept here, from its
 * commands' `cd`s; its process gone, nothing is known of it.
 */
export const agentCall = (of: (thread: string) => string | undefined) => {
  /** By thread, where its shell was left; null: somewhere not known. None: as its session began. */
  const shells = new Map<string, string | null>();
  /** By thread, the folder its session began in, as its driver said it (`began`). */
  const begun = new Map<string, string>();
  /**
   * By thread, the script files its turn's calls wrote by heredoc, by name: their words, so a later
   * call that runs one is read by them (`designLooksIn`), never by the disk. Gone at its turn's end.
   */
  const scripts = new Map<string, ReadonlyMap<string, string>>();
  const callOf = (event: SpiEvent): ReadonlyArray<AgentCall> => {
    // A turn ends however it ends: done, stopped by the person, or with its agent's process.
    const ends =
      event.type === "turn.completed" ||
      event.type === "turn.aborted" ||
      event.type === "session.exited";
    if (event.type === "session.exited") {
      shells.delete(event.threadId);
      begun.delete(event.threadId);
    }
    if (ends) scripts.delete(event.threadId);
    const runs = event.type === "item.started" || event.type === "item.updated";
    if (event.type !== "item.completed" && event.type !== "turn.started" && !ends && !runs)
      return [];
    const conversation = of(event.threadId);
    if (conversation === undefined) return [];
    if (ends) return [{ _tag: "turned", conversation }];
    if (event.type === "turn.started") return [{ _tag: "begun", conversation }];
    const shell = shells.has(event.threadId)
      ? (shells.get(event.threadId) ?? undefined)
      : begun.get(event.threadId);
    if (runs) {
      if (event.fileUse === undefined) return [];
      const changes = new Map(
        [
          ...designLooksIn(
            event.fileUse,
            shell,
            event.toolCall?.arguments,
            scripts.get(event.threadId),
          ).looks,
        ].flatMap(([name, one]) =>
          (one.changed?.length ?? 0) > 0 ? [[name, one.changed!] as const] : [],
        ),
      );
      return changes.size === 0 ? [] : [{ _tag: "running", conversation, changes }];
    }
    const written = scripts.get(event.threadId);
    const {
      looks,
      leftIn,
      scripts: wrote,
    } = designLooksIn(event.fileUse, shell, event.toolCall?.arguments, written);
    if (wrote.size > 0) {
      // Each script written by heredoc kept by its words; one written any other way forgotten.
      const kept = new Map(written ?? []);
      for (const [name, words] of wrote)
        if (words === null) kept.delete(name);
        else kept.set(name, words);
      scripts.set(event.threadId, kept);
    }
    if (event.fileUse?.carried === true) shells.set(event.threadId, leftIn ?? null);
    return [
      {
        _tag: "ended",
        conversation,
        names: namedWith(designsNamedIn(event.payload), looks),
        looks,
      },
    ];
  };
  /**
   * Where a thread's shell stands for its next call, as its calls left it: a folder; null where
   * not known (a `cd` to a variable, a command no folder is known of); undefined where no call of
   * its session left it anywhere yet (it stands where the session began).
   */
  const shellOf = (thread: string): string | null | undefined => shells.get(thread);
  /** The folder a thread's session began in: where its shell stands before its first call. */
  const began = (thread: string, folder: string) => {
    if (!begun.has(thread)) begun.set(thread, folder);
  };
  return Object.assign(callOf, { shellOf, began });
};

/** `folder/path`, `.` and `..` read as they stand. */
const joined = (folder: string, path: string): string => {
  const parts: string[] = [];
  for (const part of `${folder}/${path}`.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
};

/**
 * Where a file a call is writing is, by its name and where the call stands: a call in its thread's
 * shell begins where that shell was left (`shell`; undefined: no call left it anywhere, it stands
 * where the session began), any other where its session began; its own `cd`s then lead on. Null
 * where that folder is not known: no path is told rather than a wrong one.
 */
export const pathWritten = (
  file: Pick<FileBeingWritten, "path" | "cd" | "inShell" | "began">,
  shell: string | null | undefined,
): string | null => {
  if (file.path.startsWith("/")) return joined("/", file.path);
  if (file.cd?.startsWith("/") === true) return joined(file.cd, file.path);
  const start = file.inShell && shell !== undefined ? shell : file.began;
  if (start === null) return null;
  return joined(file.cd === null ? start : joined(start, file.cd), file.path);
};

/**
 * The end a provider's event is of a call, or of every call of its thread's turn: a call its turn's
 * end finds still open never wrote what it was writing.
 */
export const writingEnded = (event: SpiEvent): ReadonlyArray<WritingNow> =>
  event.type === "item.completed" && event.itemId !== undefined
    ? [
        {
          _tag: "ended",
          thread: event.threadId,
          call: event.itemId,
          failed: event.payload.status !== "completed",
        },
      ]
    : THREAD_ENDS.has(event.type)
      ? [{ _tag: "ended", thread: event.threadId, call: null, failed: true }]
      : [];

/** The events after which no call of the thread's turn writes any more. */
const THREAD_ENDS: ReadonlySet<SpiEvent["type"]> = new Set([
  "turn.completed",
  "turn.aborted",
  "session.exited",
]);

/**
 * What the list says of the designs being written, by name: the conversations whose calls write in
 * each now, or wrote in it a moment ago (`lately`, until its `until`), so a call that ended before
 * the list was read is told all the same, its design listed or not. `over`: those of `lately` to
 * forget (written again, or their moment over); `late`: of those, a design whose folder never came.
 */
export const writingMarks = (input: {
  readonly writers: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly lately: ReadonlyMap<
    string,
    { readonly writing: ReadonlyArray<string>; readonly until: number }
  >;
  readonly listed: (name: string) => boolean;
  readonly now: number;
}): {
  readonly writing: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly over: ReadonlyArray<string>;
  readonly late: ReadonlyArray<string>;
} => {
  const writing = new Map(input.writers);
  const over: string[] = [];
  const late: string[] = [];
  for (const [name, { writing: wrote, until }] of input.lately) {
    if (input.writers.has(name)) over.push(name);
    else if (input.now >= until) {
      over.push(name);
      if (!input.listed(name)) late.push(name);
    } else writing.set(name, wrote);
  }
  return { writing, over, late };
};

/** A file a conversation's call writes, as far as it has come, or the end of a call or a turn. */
export type WritingNow =
  | {
      readonly _tag: "file";
      readonly thread: string;
      readonly conversation: string;
      readonly call: string;
      /** Absolute. */
      readonly path: string;
      readonly text: string;
      /** The call's input closed it. */
      readonly whole: boolean;
    }
  /**
   * `call` null: the thread's turn ended, or its session, with every call in it. `failed`: what it
   * was writing was not written (refused, failed, stopped).
   */
  | {
      readonly _tag: "ended";
      readonly thread: string;
      readonly call: string | null;
      readonly failed: boolean;
    };

/**
 * The calls writing in the project's designs now, by call: whose they are, and the designs they
 * write in, each with the file of it written last (`""`: the design's folder).
 */
export type WritingCalls = ReadonlyMap<
  string,
  {
    readonly thread: string;
    readonly conversation: string;
    readonly pages: ReadonlyMap<string, string>;
  }
>;

/**
 * By conversation, the designs its calls write in now and the file of each written last
 * (`writingPagesOf`): what the Mate tells of its hands before any call names them.
 */
export type WritingPages = ReadonlyMap<string, ReadonlyMap<string, string>>;

/** The designs each conversation's calls write in now, from `calls`. */
export const writingPagesOf = (calls: WritingCalls): WritingPages => {
  const by = new Map<string, Map<string, string>>();
  for (const { conversation, pages } of calls.values())
    for (const [name, file] of pages)
      by.set(conversation, (by.get(conversation) ?? new Map()).set(name, file));
  return by;
};

/**
 * The calls writing after `one`: a file under the project's designs' `home` (`…/app-designs/`)
 * counts for its design, in its own folder or in a conversation's copy of it; a call's end, or its
 * thread's, lets go of what it wrote in. The same map where nothing changed.
 */
export const writingNow = (calls: WritingCalls, one: WritingNow, home: string): WritingCalls => {
  if (one._tag === "ended") {
    const gone = [...calls].filter(([call, { thread }]) =>
      one.call === null ? thread === one.thread : call === one.call,
    );
    if (gone.length === 0) return calls;
    const next = new Map(calls);
    for (const [call] of gone) next.delete(call);
    return next;
  }
  const found = designPathOf(one.path);
  if (found === undefined || found.home !== home || !isDesignName(found.name)) return calls;
  const held = calls.get(one.call);
  if (held?.pages.get(found.name) === found.file) return calls;
  return new Map(calls).set(one.call, {
    thread: one.thread,
    conversation: one.conversation,
    pages: new Map(held?.pages).set(found.name, found.file),
  });
};

/**
 * A refusal of an agent's write, in Claude Code's own words for a file changed since it was read,
 * then what the person changed, so the agent keeps it without guessing.
 */
export const staleSaid = ({
  file,
  changes,
}: {
  readonly file: string;
  readonly changes: ReadonlyArray<StaleChange>;
}): string =>
  [
    "File has been modified since read, either by the user or by a linter. Read it again before attempting to write it.",
    ...changes.map(({ by, thing, words }) => {
      const what =
        thing === null
          ? "something"
          : `“${thing.label}”${thing.tag === undefined ? "" : ` (${thing.tag})`}`;
      return words === undefined
        ? `${by} changed ${what} on ${file} by hand since you read it: keep that change.`
        : `${by} changed ${what} on ${file} by hand since you read it; it now reads “${words}”: keep those words.`;
    }),
  ].join("\n");

/** Whether the Mate's Drafts may stand elsewhere after this: a turn's start or end, zcp's call on one. */
export const mayMoveDrafts = (event: SpiEvent): boolean =>
  event.type === "turn.started" ||
  event.type === "turn.completed" ||
  (event.type === "item.completed" && event.toolCall?.name === "zerops_workflow");

/** What the engine knows of who draws: handed in by the wiring, which alone reaches it. */
export interface DesignConversations {
  /** The conversation a provider's thread belongs to; none for any other thread. */
  readonly of: (providerThread: string) => string | undefined;
  /** The branch a conversation works on now, by the copy of the code it holds; null for none. */
  readonly branchOf: (conversation: string) => Effect.Effect<string | null>;
  /** Each conversation archived, as its record moves. */
  readonly archived: Stream.Stream<string>;
}

/** The project's designs of a Mate in a project's container: its key, project and name, as HQ says. */
const projectDesigns = Effect.fn("Designs.project")(function* (
  root: string,
  stateDir: string,
  zerops: ZeropsEnvironment,
  disk: DesignDisk,
  branchOf: DesignConversations["branchOf"],
) {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const mateKey = yield* ZeropsMateKey;
  const mateState = yield* ZeropsMateState;
  const peers = yield* Effect.serviceOption(ZeropsMatePeers);
  const draws = yield* AgentDraws;
  const link = yield* DesignLink;
  const hq = yield* makeDesignHq({ hqOrigin: zerops.hqOrigin, mateKey, mateState });
  const guide = projectDesignsIn(root).guide;
  yield* fs.makeDirectory(path.dirname(guide), { recursive: true }).pipe(
    Effect.andThen(fs.writeFileString(guide, DESIGN_GUIDE)),
    Effect.catchCause((cause) =>
      Effect.logWarning("The design guide could not be written for the crew", { cause }),
    ),
  );
  /** Which project HQ holds the Mate in and what it calls it, asked again once HQ refuses it. */
  let known: { readonly appId: string; readonly name: string } | undefined;
  const remote = (again: boolean) =>
    Effect.gen(function* (): Effect.fn.Return<DesignRemoteRead> {
      if (again) {
        known = undefined;
        yield* mateKey.invalidate;
      }
      const [key, organisation] = yield* Effect.all([mateKey.read, mateKey.organisation]);
      if (key === undefined || organisation === undefined)
        return { _tag: "none", why: "no-answer" };
      if (known === undefined) {
        const state = yield* mateState.current;
        if (state === null) return { _tag: "none", why: "no-answer" };
        if (state.appId === null) return { _tag: "none", why: "no-project" };
        known = { appId: state.appId, name: state.name ?? "Mate" };
      }
      const url = `${zerops.hqOrigin}/git/${organisation}/${known.appId}/${RECIPE_REPO}.git`;
      return {
        _tag: "remote",
        remote: {
          url,
          // Named to git for HQ's address alone, in the environment of its one process.
          env: {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: `http.${zerops.hqOrigin}/.extraHeader`,
            GIT_CONFIG_VALUE_0: `Authorization: Project ${key}`,
          },
        },
      };
    });
  return {
    home: PROJECT_HOME,
    link,
    designs: yield* ProjectDesignsModule.make({
      home: path.join(root, PROJECT_HOME),
      state: path.join(stateDir, PROJECT_STATE),
      disk,
      remote,
      hq,
      branchOf,
      agentDrew: draws.offer,
      link,
      // The project's other Mates by HQ's name for each, where HQ answers.
      ...(Option.isNone(peers)
        ? {}
        : {
            peers: Effect.map(peers.value.peers, (answer): ReadonlyMap<string, string> =>
              answer.read === "answered"
                ? new Map(answer.mates.map((one) => [one.projectId, one.mateName]))
                : new Map(),
            ),
          }),
      mate: Effect.sync(() => ({
        kind: "mate",
        id: zerops.projectId,
        name: known?.name ?? "Mate",
      })),
    }),
  };
});

/**
 * The live service, relative to `/var/www` in a Zerops container: the project's designs, and those
 * found in a mounted service, a lease or the server's own folder. Elsewhere the server's own
 * folder holds them all.
 */
export const layer = (conversations: DesignConversations) =>
  Layer.effect(
    Designs,
    Effect.gen(function* () {
      const config = yield* ServerConfig;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const repositories = yield* ZeropsRepositorySource;
      const bus = yield* ProviderRuntimeEventBus;
      const zerops = isZeropsEnvironment(config);
      // Canonical where the disk can say; as configured where it cannot, rather than no designs.
      const canonical = (folder: string) =>
        fs.realPath(folder).pipe(Effect.catchTags({ PlatformError: () => Effect.succeed(folder) }));
      const root = yield* canonical(zerops ? ZEROPS_WORKSPACE_ROOT : config.cwd);
      const own = yield* canonical(config.cwd);
      const ownCopy =
        own === root ? [""] : own.startsWith(`${root}/`) ? [path.relative(root, own)] : [];
      const copies = Effect.map(repositories.list, (outcome) => [
        ...ownCopy,
        ...(outcome._tag === "available"
          ? outcome.repositories.map((repository) => path.relative(root, repository.mountPath))
          : []),
      ]);
      const settled = bus.events.pipe(
        Stream.filter(
          (event) => event.type === "item.completed" || event.type === "turn.completed",
        ),
      );
      const server = yield* HttpServer.HttpServer;
      const guide = Effect.sync(
        () =>
          `http://127.0.0.1:${resolveListeningPort(server.address, config.port)}${DESIGN_ROUTE_PREFIX}guide`,
      );
      const disk = yield* makeDesignDisk;
      const project =
        config.zerops === undefined
          ? undefined
          : yield* projectDesigns(
              root,
              config.stateDir,
              config.zerops,
              disk,
              conversations.branchOf,
            );
      // HQ says to nobody that a Draft was opened, returned or handed over: a turn does each.
      if (project !== undefined)
        yield* bus.events.pipe(
          Stream.filter(mayMoveDrafts),
          Stream.runForEach(() => project.designs.relook),
          Effect.forkScoped,
        );
      const callOf = agentCall(conversations.of);
      const drawing = bus.events.pipe(
        Stream.flatMap((event) => Stream.fromIterable(callOf(event))),
      );
      // What a call writes, from the first letters of each file's name to the call's end.
      const filesBeingWritten = yield* Effect.serviceOption(FilesBeingWritten);
      const writing = Option.isNone(filesBeingWritten)
        ? undefined
        : Stream.merge(
            filesBeingWritten.value.changes.pipe(
              Stream.flatMap((file) => {
                const conversation = conversations.of(file.thread);
                if (file.began !== null) callOf.began(file.thread, file.began);
                const path = pathWritten(file, callOf.shellOf(file.thread));
                return Stream.fromIterable(
                  conversation === undefined || path === null
                    ? []
                    : [
                        {
                          _tag: "file" as const,
                          thread: file.thread,
                          call: file.call,
                          conversation,
                          path,
                          text: file.text,
                          whole: file.whole,
                        },
                      ],
                );
              }),
            ),
            bus.events.pipe(Stream.flatMap((event) => Stream.fromIterable(writingEnded(event)))),
          );
      // The container's own browser reads pages of the web; outside a container there is none.
      const browser = zerops
        ? yield* DesignBrowserModule.make().pipe(Effect.provide(ProcessRunner.layer))
        : undefined;
      const fonts = yield* makeOpenFontSource;
      return yield* make({
        root,
        disk,
        copies,
        project,
        settled,
        drawing,
        ...(writing === undefined ? {} : { writing }),
        archived: conversations.archived,
        guide,
        browser,
        fonts,
      });
    }),
  );
