/**
 * *Add a Stage*: a project's Stage in one press, from any door to it, over the page the door stands
 * on — *No Stage*'s *Add stage* where a release is previewed (`StageMissing`), Places' *Add a
 * Stage…*, a failed setup's *Start again*. Its sheet is *Put live*'s anatomy (`WorkCardSheet`,
 * `ProcessLine`, the `add-stage` process): the reader's step with its one press, then the Stage set
 * up with the parts it makes, what it costs, and the run under way in the same steps. It asks
 * nothing it already knows: the Stage's name follows the project, it gets the project's people at
 * their level there, no agent, on the core package and services its setup files name.
 * What the sheet decides for the person, its *Set up yourself…* leaves to the project's own form.
 *
 * Pure: what the sheet says, and how it stands as HQ's answers do. The one start is the host's
 * (`PlaceSheetHost`); HQ makes the Stage as its `environment` operation.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import {
  RECIPE_TIER_PATHS,
  readTierFacts,
  type MovedRecipe,
  type ReadTierFacts,
} from "@t3tools/shared/hqRecipe";
import { recipeTierRunning, type EnvironmentRecipeChoice } from "@t3tools/client-runtime/zerops";
import type { NewMateRecipeRead } from "@t3tools/client-runtime/zerops/newMateDoor";
import {
  hqOperationOf,
  operationById,
  type GitBrowseView,
  operationOpen,
  placeCreationOfProject,
  placeCreations,
  type HqOperationStanding,
  type PlaceOperationsOf,
} from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { GitBlob } from "@t3tools/shared/hqGitBrowse/blob";
import type { GitHome } from "@t3tools/shared/hqGitBrowse/home";

import { PRICE_LIST } from "./productionPlan.logic";
import {
  highlyAvailableCopies,
  putLiveServices,
  waitsForMaker,
  type PutLiveService,
} from "./putLive.logic";
import { branchProblem, draftSource, type StageDraft } from "./stage.logic";

export interface StageSheetModel {
  readonly title: string;
  readonly stage: {
    /** Each service the press creates, billed by Zerops; `undefined` while its setup file is not read. */
    readonly creates: ReadonlyArray<PutLiveService> | undefined;
    /**
     * How many copies run and on which core package, or that it is not known yet for a branch;
     * `undefined` while the project's setup files are read.
     */
    readonly costs: string | undefined;
  };
  /**
   * The reader's step's press: Add a Stage, `held` while it waits (`hold`); where HQ refused on a
   * finding the Mate fixes, the ask to fix it; where its set-up waits for the reader, their
   * Continue. None once it runs.
   */
  readonly press:
    | {
        readonly act: "add" | "ask-to-fix" | "continue";
        readonly label: string;
        readonly held: boolean;
        /**
         * Pressed here and not yet set up: the press stands where it was, disabled, so the step
         * keeps its place and size while the Stage is set up under it (Karel, 12-20: the button
         * "skákalo").
         */
        readonly sent?: true;
      }
    | undefined;
  /** Why the press waits, or why the set-up waits for its maker, where it does. */
  readonly hold: string | undefined;
  /**
   * HQ offers the reader the End of a set-up that waits for its maker: it stands in the reader's
   * step's press row, beside their Continue where they are the maker.
   */
  readonly end?: boolean | undefined;
  /** Why HQ did not take the last press, said under the steps; the press is pressed again. */
  readonly refused?: string | undefined;
  /** Only a Git branch can be a Stage here: the sheet leads straight to the Git form. */
  readonly gitOnly?: boolean | undefined;
}

const RECIPE_READING = "Reading how the project runs…";
const SETUP_MISSING = "The project has no setup files for a Stage yet: ask the Mate to add them.";
export const SETUP_UNREADABLE = "Mate can't read the setup files right now.";
export const SETUP_TOO_LARGE =
  "The project's setup files are too large for Mate to read. Its Mate can make them smaller.";
/** The press beside setup files that could not be read: it reads them again. */
export interface SetupReread {
  readonly press: () => void;
  /** Asked again, and no answer yet. */
  readonly busy: boolean;
}
/** The way on where `hold` is setup files that could not be read; every other hold has its own. */
export function setupReread(
  hold: string | undefined,
  recipe: { readonly reread: () => void; readonly rereading: boolean },
): SetupReread | undefined {
  return hold === SETUP_UNREADABLE ? { press: recipe.reread, busy: recipe.rereading } : undefined;
}
/**
 * What reads the Stage's setup files again: its branch's file, where that is what could not be read,
 * and `main`'s beside it where the sheet stands on `main`'s too. A Stage with its own agent stands
 * on its branch's file alone (`stageFilesNow`).
 */
export function stageReread(
  file: StageFile,
  ownMate: boolean,
  branch: () => void,
  recipe: {
    readonly state: NewMateRecipeRead;
    readonly reread: () => void;
    readonly rereading: boolean;
  },
): { readonly reread: () => void; readonly rereading: boolean } {
  if (file.kind !== "unknown" || file.why !== "unreadable") return recipe;
  if (ownMate || recipe.state !== "unreadable") return { reread: branch, rereading: false };
  return {
    reread: () => {
      branch();
      recipe.reread();
    },
    rereading: recipe.rereading,
  };
}
/** HQ refused the press because the files moved: the sheet now draws the ones it answered with. */
export const SETUP_MOVED = "The setup files changed. Here is what the Stage gets now.";
/** Where HQ's own sentence for the hold is not at hand. */
const OTHER_SETUP = "The project is being renamed or deleted: add it once that ends.";

/**
 * The sheet's own Stage creation, from that Stage's own entry of HQ's `application.places`
 * (Stages are created side by side, Karel #1372): the one pressed here, by the id HQ took it
 * under; opened from a Stage's row (`follows`), that Stage's (by its Zerops project), or the
 * newest one under way; else the newest one stopped or waiting, whose Continue and Add again stay
 * offered on every device. Another Stage being created is never this sheet's and holds nothing.
 */
export function sheetOperation(input: {
  readonly app: PlaceOperationsOf | undefined;
  /** HQ's operation for the press made here, once HQ answered it. */
  readonly pressedId: string | undefined;
  /** Opened from a Stage's row: `true`, or that Stage's Zerops project. */
  readonly follows: boolean | string;
}): HqOperation | undefined {
  if (input.pressedId !== undefined) return operationById(input.app, input.pressedId);
  if (typeof input.follows === "string") {
    const own = placeCreationOfProject(input.app, input.follows);
    if (own !== undefined) return own;
  }
  const stages = placeCreations(input.app, "stage").map(({ operation }) => operation);
  if (input.follows !== false) {
    const going = stages.filter((operation) => operationOpen(operation)).at(-1);
    if (going !== undefined) return going;
  }
  return stages
    .filter((operation) => {
      const kind = hqOperationOf(operation, operation.kind).kind;
      return kind === "failed" || kind === "waiting";
    })
    .at(-1);
}
/** The project has no setup files for a Stage: the confirm says so above its press, not beside it. */
export function stageSetupMissing(model: Pick<StageSheetModel, "hold">): boolean {
  return model.hold === SETUP_MISSING;
}

const GIT_ONLY = "A Stage can be added here only as a Git branch.";
const ADD = "Add a Stage";
const COSTS_UNKNOWN = "Not known yet: Mate hasn't read the setup file on that branch.";

/**
 * The setup file HQ imports the Stage from: `main`'s, its branch's own (`yaml`, read at the commit
 * `revision`), none where that branch holds none (HQ refuses the start), or not known.
 */
export type StageFile =
  | { readonly kind: "main" }
  | {
      readonly kind: "branch";
      readonly revision: string;
      readonly yaml: string;
      readonly tierFacts: ReadTierFacts;
    }
  | { readonly kind: "absent" }
  | {
      readonly kind: "unknown";
      /** Why, where nothing is being read: no branch Git takes yet, or a read that ended without it. */
      readonly why?: "branch" | "unreadable" | "too_large";
    };

export function stageFileOf(input: {
  readonly draft: Pick<StageDraft, "source" | "branch" | "ownMate">;
  /** The branch the reads below were asked for: the typed one once typing settles. */
  readonly asked: string;
  readonly home: GitBrowseView<GitHome> | undefined;
  readonly blob: GitBrowseView<GitBlob> | undefined;
}): StageFile {
  const { draft, asked, home, blob } = input;
  if (draft.source === "main") return { kind: "main" };
  const typed = draft.branch.trim();
  if (branchProblem(typed) !== undefined) return { kind: "unknown", why: "branch" };
  if (asked !== typed) return { kind: "unknown" };
  if (home?.state === "refused" && home.reason === "commit_not_found") return { kind: "main" };
  // An answer kept from an earlier visit may predate a push: it is read again before it prices.
  if (home?.state !== "known" || home.busy || home.failed) return notRead(home);
  const revision = home.answer.sha;
  if (revision === null) return UNREADABLE_FILE;
  if (blob?.state === "refused" && blob.reason === "path_not_found") return { kind: "absent" };
  if (blob?.state !== "known") return notRead(blob);
  if (blob.answer.truncated) return { kind: "unknown", why: "too_large" };
  const yaml = blob.answer.content;
  const tierFacts = readTierFacts(blob.answer.tierFacts);
  return blob.answer.path !== RECIPE_TIER_PATHS.stage ||
    blob.answer.binary ||
    !revision ||
    yaml === null ||
    tierFacts === undefined ||
    tierFacts.services.length === 0
    ? UNREADABLE_FILE
    : { kind: "branch", revision, yaml, tierFacts };
}

const UNREADABLE_FILE: StageFile = { kind: "unknown", why: "unreadable" };

/** A read that gave no answer: still under way, or over. */
function notRead(view: GitBrowseView<unknown> | undefined): StageFile {
  const reading =
    view === undefined || view.state === "unread" || (view.state === "known" && view.busy);
  return reading ? { kind: "unknown" } : UNREADABLE_FILE;
}

/** The setup files as read: `main`'s, and the file HQ imports the drafted Stage from. */
export interface StageFilesRead {
  readonly recipe: {
    readonly state: NewMateRecipeRead;
    readonly tier: Extract<EnvironmentRecipeChoice, { readonly kind: "tier" }> | undefined;
  };
  readonly file: StageFile;
}

/** The setup files the sheet draws, with the commit its press sends. */
export interface StageFiles extends StageFilesRead {
  /** The commit the drawn file was read at; `undefined` where that file is not read. */
  readonly recipeHead: string | undefined;
}

/** The files HQ refused a press with (`group_moved`), and the draft and read they answered. */
export interface StageRecipeMoved extends MovedRecipe {
  /** The branch the Stage was to follow; `undefined` for `main`. */
  readonly branch: string | undefined;
  /** The commit of the file the sheet had read as HQ refused. */
  readonly over: string | undefined;
}

const stageBranch = (draft: StageDraft): string | undefined => {
  const source = draftSource(draft);
  return source.kind === "branch" ? source.branch : undefined;
};

const headRead = ({ recipe, file }: StageFilesRead): string | undefined =>
  file.kind === "main" ? recipe.tier?.revision : file.kind === "branch" ? file.revision : undefined;

/** The refusal's files as the press was answered with them. */
export function stageMoved(
  recipe: MovedRecipe,
  draft: StageDraft,
  read: StageFilesRead,
): StageRecipeMoved {
  return { ...recipe, branch: stageBranch(draft), over: headRead(read) };
}

/** A refusal's files are for a Stage HQ makes from the same source: a birth or another branch reads its own. */
export function movedAnswers(moved: StageRecipeMoved | undefined, draft: StageDraft): boolean {
  return moved !== undefined && !draft.ownMate && moved.branch === stageBranch(draft);
}

function stageRecipe(
  revision: string,
  yaml: string,
  tierFacts: ReadTierFacts,
): StageFiles["recipe"] {
  return { state: "present", tier: { kind: "tier", tier: "stage", revision, yaml, tierFacts } };
}

/**
 * The files the sheet stands on now: the ones HQ refused the last press with, while they answer
 * this draft and no newer read has arrived; else the ones read.
 */
export function stageFilesNow(
  read: StageFilesRead,
  moved: StageRecipeMoved | undefined,
  draft: StageDraft,
): StageFiles {
  const { recipe, file } = read;
  const recipeHead = headRead(read);
  // With no branch to read yet the press is open: it answers with what the branch's name lacks.
  const without =
    file.kind === "absent"
      ? "absent"
      : file.kind === "unknown" && file.why !== "branch"
        ? (file.why ?? "loading")
        : undefined;
  if (draft.ownMate && without !== undefined)
    return { recipe: { state: without, tier: undefined }, file, recipeHead };
  const settled = file.kind === "main" ? recipe.state !== "loading" : file.kind !== "unknown";
  if (moved === undefined || !movedAnswers(moved, draft) || (settled && recipeHead !== moved.over))
    return {
      recipe:
        file.kind === "branch" ? stageRecipe(file.revision, file.yaml, file.tierFacts) : recipe,
      file,
      recipeHead,
    };
  const { revision, importYaml: yaml } = moved;
  const tierFacts = readTierFacts(moved.tierFacts);
  if (!revision || yaml === undefined || tierFacts === undefined || tierFacts.services.length === 0)
    return {
      recipe: { state: moved.tierFacts === undefined ? "loading" : "unreadable", tier: undefined },
      file: { kind: "unknown" },
      recipeHead: undefined,
    };
  return {
    recipe: stageRecipe(revision, yaml, tierFacts),
    file: { kind: "main" },
    recipeHead: revision,
  };
}

/** Why the press waits for a file that gives no services to price. */
function fileHold(file: StageFile): string {
  if (file.kind === "absent") return SETUP_MISSING;
  if (file.kind !== "unknown") return SETUP_UNREADABLE;
  if (file.why === "too_large") return SETUP_TOO_LARGE;
  return file.why === "unreadable" ? SETUP_UNREADABLE : RECIPE_READING;
}

/** The sheet from what the project's setup files say of its Stage. */
export function stageSheet(input: {
  readonly project: string;
  /** The Stage's recipe, as read (`useZeropsGroupRecipe`). */
  readonly recipe: NewMateRecipeRead;
  /** The Stage's setup file on `main`, once read. */
  readonly tierFacts: ReadTierFacts | undefined;
  /** The setup file HQ imports it from (`stageFileOf`); `main`'s where absent. */
  readonly file?: StageFile;
}): StageSheetModel {
  const file = input.file ?? { kind: "main" };
  const read = input.recipe !== "loading";
  const facts =
    input.recipe !== "present"
      ? undefined
      : file.kind === "main"
        ? input.tierFacts
        : file.kind === "branch"
          ? file.tierFacts
          : undefined;
  const known = facts !== undefined && facts.services.length > 0;
  // With no branch to read yet the press is open: it answers with what the branch's name lacks.
  const unnamed = file.kind === "unknown" && file.why === "branch" && input.recipe === "present";
  const creates = known
    ? putLiveServices(facts)
    : file.kind === "absent" || input.recipe === "absent"
      ? []
      : undefined;
  return {
    title: `Add a Stage to ${input.project}`,
    stage: {
      creates,
      costs: known
        ? stageCosts(facts)
        : creates !== undefined
          ? ""
          : read && file.kind === "unknown"
            ? COSTS_UNKNOWN
            : undefined,
    },
    press: { act: "add", label: ADD, held: !known && !unnamed },
    hold:
      input.recipe === "present"
        ? known || unnamed
          ? undefined
          : fileHold(file)
        : input.recipe === "loading"
          ? RECIPE_READING
          : input.recipe === "absent"
            ? SETUP_MISSING
            : input.recipe === "too_large"
              ? SETUP_TOO_LARGE
              : SETUP_UNREADABLE,
  };
}

/**
 * How the application's Stage set-up stands, as HQ's navigation shows it to every device: its
 * `environment` operation for a Stage (`hqOperationOf`), whoever started it; any other is none.
 */
export function stageStandingOf(operation: HqOperation | undefined): HqOperationStanding {
  return operation?.kind === "environment" && operation.tier === "stage"
    ? hqOperationOf(operation, "environment")
    : { kind: "none" };
}

/**
 * The sheet as HQ's answers stand now, on any device: pressed here, the press under way; else a
 * Stage HQ is already adding, whichever device's press started it, one that waits for its maker
 * (their Continue, or whose it is), another setup, what HQ offers, and why the press waits. A
 * stopped one offers Add a Stage again, its step saying why. A project may hold several Stages:
 * one made meanwhile holds nothing.
 */
export function stageSheetNow(
  model: StageSheetModel,
  input: {
    readonly pressedHere: boolean;
    /** HQ's `environment` operation for a Stage, as it stands (`stageStandingOf`). */
    readonly standing: HqOperationStanding;
    /** Its maker's name (`makerOf`), whom a set-up waiting on them names to anyone else. */
    readonly maker?: string | undefined;
    /** The Stage pressed here is set up: nothing is left to press. */
    readonly done?: boolean | undefined;
    /** Something holds the start: HQ's sentence, or `true` where it is not at hand. */
    readonly otherSetup: boolean | string;
    /** HQ offers a Zerops Stage; `undefined` before it says. */
    readonly zeropsStage: boolean | undefined;
    readonly waits: string | undefined;
    readonly refused: string | undefined;
    /**
     * HQ refused the start on findings (its setup files can't make the Stage): `mate` where their
     * fix is the Mate's (`problemSaid`'s `asksMate`), else `person`.
     */
    readonly blocked?: "mate" | "person" | undefined;
    /** The reader's own Mate in the project, asked to fix them; none where they have none. */
    readonly asker?: string | undefined;
  },
): StageSheetModel {
  const held = (hold: string): StageSheetModel => ({
    ...model,
    press: { act: "add", label: ADD, held: true },
    hold,
  });
  const { standing } = input;
  if (input.pressedHere && input.done !== true)
    return {
      ...model,
      press: { act: "add", label: ADD, held: false, sent: true },
      hold: undefined,
    };
  if (standing.kind === "going" || input.done === true)
    return { ...model, press: undefined, hold: undefined };
  if (standing.kind === "waiting")
    return {
      ...model,
      press: standing.yours ? { act: "continue", label: standing.press, held: false } : undefined,
      hold: standing.yours ? standing.line : waitsForMaker(input.maker),
      end: standing.endable === true,
    };
  if (input.otherSetup !== false)
    return held(typeof input.otherSetup === "string" ? input.otherSetup : OTHER_SETUP);
  if (input.zeropsStage === false) return { ...held(GIT_ONLY), gitOnly: true };
  if (input.blocked !== undefined)
    return {
      ...model,
      press:
        input.blocked === "mate" && input.asker !== undefined
          ? {
              act: "ask-to-fix",
              label: PROCESS_PRESS_WORDS.askToFix(input.asker).label,
              held: false,
            }
          : undefined,
      // The finding and its press say it all: nothing more under the steps.
      hold: undefined,
    };
  if (model.hold !== undefined) return model;
  if (input.waits !== undefined) return held(input.waits);
  return { ...model, refused: input.refused };
}

/**
 * What the Stage costs, from its setup file: its running copies and its project's core package,
 * both of which HQ imports as the file sets them. A highly available managed service runs three;
 * storage's are left uncounted.
 */
function stageCosts(facts: ReadTierFacts): string {
  const running = recipeTierRunning(facts);
  const core =
    facts.corePackage === "SERIOUS"
      ? `Serious core adds $${String(PRICE_LIST.serious)} a month`
      : "Lightweight core adds no monthly fee";
  if (running.length === 0) return `The ${core}.`;
  const counted = running.map((service) =>
    service.runtime || !service.highlyAvailable
      ? service.copies
      : highlyAvailableCopies(service.type),
  );
  const count = counted.reduce<number>((sum, copies) => sum + (copies ?? 0), 0);
  const atLeast = counted.some((copies) => copies === undefined) ? "at least " : "";
  return `What its ${atLeast}${count} running ${oneOrMany(count, "copy uses", "copies use")}; the ${core}.`;
}
