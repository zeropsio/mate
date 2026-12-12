/**
 * *Add a Stage*: a project's Stage in one press, from any door to it, over the page the door stands
 * on — a work card's *Try it on a Stage…*, Places' *Add a Stage…*, the overview's *Add stage*. Its
 * sheet is *Put it live*'s (`PlaceSheet`), in the same grammar: what the Stage is, what it creates
 * and costs, one button, and the press under way in it. It asks nothing it already knows: the
 * Stage's name follows the project, it gets the project's people at their level there, no agent,
 * on the free Lightweight package, from the project's setup files. What the sheet decides for the
 * person, its *Set up yourself…* leaves to the project's own form.
 *
 * Pure: what the sheet says, and how it stands as HQ's answers do. The one start is the host's
 * (`PlaceSheetHost`); HQ makes the Stage as its `environment` operation.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { recipeTierRunning } from "@t3tools/client-runtime/zerops";

import { highlyAvailableCopies, putLiveServices, type PutLiveService } from "./putLive.logic";

export interface StageSheetModel {
  readonly title: string;
  readonly stage: {
    readonly line: string;
    /** Each service the press creates, billed by Zerops; `undefined` while the setup files are read. */
    readonly creates: ReadonlyArray<PutLiveService> | undefined;
    /** How many copies run and on which core package; `undefined` while the setup files are read. */
    readonly costs: string | undefined;
  };
  readonly button: string;
  /** Why the button waits, where it does. */
  readonly hold: string | undefined;
  /** Pressed here: HQ is asked, and the button says so. */
  readonly busy?: true | undefined;
  /** Why HQ did not take the last press, said beside the button, which is pressed again. */
  readonly refused?: string | undefined;
  /** Whether the project's own form for a Stage is offered from the sheet. */
  readonly setUpYourself?: boolean | undefined;
}

const STAGE_LINE = "Its own address to try each change on before Production.";
const RECIPE_READING = "Reading how the project runs…";
const SETUP_MISSING = "The project has no setup files for a Stage yet: ask the Mate to add them.";
const SETUP_UNREADABLE = "The project's setup files can't be read right now.";
const OTHER_SETUP = "Another setup on this application is running.";
const GIT_ONLY = "A Stage can be added here only as a Git branch.";
const ON_ITS_WAY = "It's already on its way.";

/** The sheet from what the project's setup files say of its Stage. */
export function stageSheet(input: {
  readonly project: string;
  /** The Stage's recipe, as read (`useZeropsGroupRecipe`). */
  readonly recipe: "loading" | "present" | "absent" | "unreadable";
  /** The Stage's setup file, once read. */
  readonly yaml: string | undefined;
}): StageSheetModel {
  const read = input.recipe !== "loading";
  return {
    title: `Add a Stage to ${input.project}`,
    stage: {
      line: STAGE_LINE,
      creates: !read ? undefined : input.yaml === undefined ? [] : putLiveServices(input.yaml),
      costs: !read ? undefined : input.yaml === undefined ? "" : stageCosts(input.yaml),
    },
    button: "Add a Stage",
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
 * The sheet as HQ's answers stand now, on any device: pressed here, the press under way; else a
 * Stage HQ is already adding, whichever device's press started it, another setup, what HQ offers,
 * and why the button waits. A project may hold several Stages: one made meanwhile holds nothing.
 */
export function stageSheetNow(
  model: StageSheetModel,
  input: {
    readonly pressedHere: boolean;
    /** HQ's `environment` operation adds a Stage to the application. */
    readonly going: boolean;
    readonly otherSetup: boolean;
    /** HQ offers a Zerops Stage; `undefined` before it says. */
    readonly zeropsStage: boolean | undefined;
    readonly waits: string | undefined;
    readonly refused: string | undefined;
  },
): StageSheetModel {
  if (input.pressedHere)
    return {
      ...model,
      button: "Adding a Stage…",
      busy: true,
      hold: undefined,
      setUpYourself: false,
    };
  if (input.going) return { ...model, hold: ON_ITS_WAY, setUpYourself: false };
  if (input.otherSetup) return { ...model, hold: OTHER_SETUP, setUpYourself: true };
  if (input.zeropsStage === false) return { ...model, hold: GIT_ONLY, setUpYourself: true };
  if (input.waits !== undefined && model.hold === undefined)
    return { ...model, hold: input.waits, setUpYourself: true };
  return { ...model, refused: input.refused, setUpYourself: true };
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
