/**
 * *Add a Stage*: a project's Stage in one press, from any door to it, over the page the door stands
 * on — *No Stage*'s *Add stage* where a release is previewed (`StageMissing`), Places' *Add a
 * Stage…*, a failed setup's *Start again*. Its sheet is *Put it live*'s anatomy (`WorkCardSheet`,
 * `ProcessLine`, the `add-stage` process): the reader's step with its one press, then the Stage set
 * up with the parts it makes, what it costs, and the run under way in the same steps. It asks
 * nothing it already knows: the Stage's name follows the project, it gets the project's people at
 * their level there, no agent, on the free Lightweight package, from the project's setup files.
 * What the sheet decides for the person, its *Set up yourself…* leaves to the project's own form.
 *
 * Pure: what the sheet says, and how it stands as HQ's answers do. The one start is the host's
 * (`PlaceSheetHost`); HQ makes the Stage as its `environment` operation.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { recipeTierRunning } from "@t3tools/client-runtime/zerops";
import { hqOperationOf, type HqOperationStanding } from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { PROCESS_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import {
  highlyAvailableCopies,
  putLiveServices,
  waitsForMaker,
  type PutLiveService,
} from "./putLive.logic";

export interface StageSheetModel {
  readonly title: string;
  readonly stage: {
    readonly line: string;
    /** Each service the press creates, billed by Zerops; `undefined` while the setup files are read. */
    readonly creates: ReadonlyArray<PutLiveService> | undefined;
    /** What it starts with, said over its steps: the project's services, its code after them. */
    readonly starts: string | undefined;
    /** How many copies run and on which core package; `undefined` while the setup files are read. */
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

const STAGE_LINE = "One shared address. Choose what it shows and when it updates.";
const RECIPE_READING = "Reading how the project runs…";
const SETUP_MISSING = "The project has no setup files for a Stage yet: ask the Mate to add them.";
const SETUP_UNREADABLE = "The project's setup files can't be read right now.";
const OTHER_SETUP = "Another setup on this application is running.";

/**
 * The Stage being created that holds a fresh sheet's press, as every device reads it: the Stage HQ
 * is still bringing up (`EnvironmentRow.birth`). The start's own intent lives only on the device
 * that pressed it.
 */
export function otherStageName(
  environments: ReadonlyArray<{
    readonly name: string;
    readonly tier?: string | undefined;
    readonly birth?: { readonly ended?: boolean | undefined } | null | undefined;
  }>,
): string | undefined {
  return environments.find((row) => row.tier !== "production" && row.birth?.ended === false)?.name;
}

/** Why the press waits while another Stage of the application is being created (HQ refuses a second start). */
export function otherStageWords(name: string | undefined): string {
  return `${name ?? "Another Stage"} is being created: add the next one once it is up.`;
}

/**
 * The sheet's own run, from HQ's Stage set-up on the application: one under way is this sheet's
 * only while its press here stands; one started before it opened (on any device, the reader's
 * own included) is another Stage being created, said on that Stage's own row, which holds this
 * press (Karel, 12-20 11:15: a fresh sheet drew another Stage's run as its own). A stopped or
 * waiting set-up stays the sheet's on every device: its Continue and Add again are offered here.
 */
export function sheetStanding(
  standing: HqOperationStanding,
  pressedHere: boolean,
): { readonly standing: HqOperationStanding; readonly otherStage: boolean } {
  const running = standing.kind === "going" || standing.kind === "needs";
  return running && !pressedHere
    ? { standing: { kind: "none" }, otherStage: true }
    : { standing, otherStage: false };
}
const GIT_ONLY = "A Stage can be added here only as a Git branch.";
const ADD = "Add a Stage";

/** The sheet from what the project's setup files say of its Stage. */
export function stageSheet(input: {
  readonly project: string;
  /** The Stage's recipe, as read (`useZeropsGroupRecipe`). */
  readonly recipe: "loading" | "present" | "absent" | "unreadable";
  /** The Stage's setup file, once read. */
  readonly yaml: string | undefined;
}): StageSheetModel {
  const read = input.recipe !== "loading";
  const creates = !read ? undefined : input.yaml === undefined ? [] : putLiveServices(input.yaml);
  return {
    title: `Add a Stage to ${input.project}`,
    stage: {
      line: STAGE_LINE,
      creates,
      starts:
        creates === undefined || creates.length === 0
          ? undefined
          : `Starts with ${input.project}'s services: ${creates.map(({ hostname }) => hostname).join(", ")}. Your code arrives with the first build.`,
      costs: !read ? undefined : input.yaml === undefined ? "" : stageCosts(input.yaml),
    },
    press: { act: "add", label: ADD, held: input.recipe !== "present" },
    hold:
      input.recipe === "present"
        ? undefined
        : input.recipe === "loading"
          ? RECIPE_READING
          : input.recipe === "absent"
            ? SETUP_MISSING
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
    /** Another setup runs on the application; its words where it is another Stage (`otherStageWords`). */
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
    return held(input.otherSetup === true ? OTHER_SETUP : input.otherSetup);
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
 * What the Stage runs on, from its setup file: its running copies, as the file sets them, on the
 * free Lightweight package it is born on (`EnvironmentCreationChoice.corePackage`). A highly
 * available managed service runs three; storage's are left uncounted (`putLiveShapes`).
 */
function stageCosts(yaml: string): string {
  const running = recipeTierRunning(yaml) ?? [];
  if (running.length === 0) return "";
  const counted = running.map((service) =>
    service.runtime || !service.highlyAvailable
      ? service.copies
      : highlyAvailableCopies(service.type),
  );
  const count = counted.reduce<number>((sum, copies) => sum + (copies ?? 0), 0);
  const atLeast = counted.some((copies) => copies === undefined) ? "At least " : "";
  return `${atLeast}${count} running ${oneOrMany(count, "copy", "copies")} · free Lightweight package`;
}
