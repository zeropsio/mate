/**
 * What the creation dialog offers and what it accepts — decided without React.
 */

import {
  nameUnderApp,
  ZEROPS_BOT_NAME_MAX_LENGTH,
  type EnvironmentRecipeChoice,
  type ZeropsMateFace,
} from "@t3tools/client-runtime/zerops";
import type { ProjectGrant } from "@t3tools/client-runtime/zerops/projectAccess";
import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import { MATE_SHAPE_OF_TINT, type MateShapeId, type MateTintId } from "@t3tools/shared/brand";
import type {
  NewMateDoorClosed,
  NewMateRecipe,
  NewMateRecipeRead,
} from "@t3tools/client-runtime/zerops/newMateDoor";

import type { DraftPeople } from "./projects/accessDraft.logic";

export interface RecipeOption {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly choice: EnvironmentRecipeChoice;
}

/**
 * The two things a new environment can start as: the project's own recipe, or
 * nothing.
 *
 * There is no third. The group repo is where a project's shape is written down
 * (D13), and a tier read from its `main` is the only description of it anybody
 * has agreed on. Cloning a sibling used to be offered here; it carried service
 * shapes without their build setup, so it produced environments that looked
 * created and could not build.
 *
 * A project with no merged recipe is offered only the second, and the option
 * says why rather than leaving a list of one that reads like a stub — only where HQ answered that
 * there is none: a recipe still being read, or one that could not be read, is not a missing one.
 */
export function recipeOptions(input: {
  /** The word for what is being added, as the dialog says it: "Mate", "stage", "production". */
  readonly roleLabel: string;
  /** The tier read from the group repo, when there is one merged. */
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  /** Every service that tier declares, for the line under it. */
  readonly services: ReadonlyArray<string>;
  /** Where the recipe stands (`creationRecipe`). */
  readonly recipe: CreationRecipe;
}): ReadonlyArray<RecipeOption> {
  const options: Array<RecipeOption> = [];
  if (input.tier !== undefined) {
    options.push({
      id: "tier",
      label: "Same services as the project",
      // Every service arrives empty: the platform cannot clone a private
      // repository, so the tier is imported `startWithoutCode` and the first
      // deploy fills them.
      detail:
        input.services.length === 0
          ? "As the project's setup files describe them."
          : `${input.services.join(", ")} · your code arrives with the first deploy`,
      choice: input.tier,
    });
  }
  options.push({
    id: "none",
    label: "Empty",
    detail:
      options.length === 0 && input.recipe === "absent"
        ? "This project has no setup files yet. Set it up later."
        : "Set it up later.",
    choice: { kind: "none" },
  });
  return options;
}

/**
 * A stage's or a production's form: one name, its project's in full, whether an agent runs in it or
 * not — its agent goes by what follows the application's name in it.
 */
interface CreationForm {
  readonly name: string;
  readonly withAgent: boolean;
  readonly recipeId: string;
}

export interface CreationFormErrors {
  readonly name?: string;
  readonly recipe?: string;
}

/** Why the one rule refuses a name. */
type BotNameRefusal = "blank" | "long" | "taken";

/** What the one rule says of a name: free, refused and why, or not known until the rest is read. */
type BotNameVerdict =
  | { readonly kind: "free" }
  | { readonly kind: "refused"; readonly reason: BotNameRefusal; readonly bot: string }
  | { readonly kind: "unread" };

export const CHECKING_NAMES = "Checking which names are taken…";

function botNameVerdict(
  raw: string,
  taken: TakenBotNames,
  options: { readonly current?: string; readonly appName?: string | undefined } = {},
): BotNameVerdict {
  // A typed `"<application> - "` is the prefix of the project's name, not part of the Mate's own.
  const bot = nameUnderApp(raw.replace(/\s+/g, " ").trim(), options.appName);
  if (bot.length === 0) return { kind: "refused", reason: "blank", bot };
  // The name a Mate already has is never refused, however long it is.
  const isCurrent =
    options.current !== undefined && options.current.toLowerCase() === bot.toLowerCase();
  if (isCurrent) return { kind: "free" };
  if (bot.length > ZEROPS_BOT_NAME_MAX_LENGTH) return { kind: "refused", reason: "long", bot };
  if (taken.names.some((name) => name.toLowerCase() === bot.toLowerCase())) {
    return { kind: "refused", reason: "taken", bot };
  }
  return taken.complete ? { kind: "free" } : { kind: "unread" };
}

const TOO_LONG = `Keep it under ${ZEROPS_BOT_NAME_MAX_LENGTH} characters.`;

/**
 * The one rule for an agent's name: present, short, and new on the account. A name read as taken
 * is refused at once; one missing from a listing not read in full may still be taken, so it waits
 * for the rest (M5) instead of passing as free. Keeping a Mate's own name needs no listing.
 */
export function validateBotName(
  raw: string,
  taken: TakenBotNames,
  options: { readonly current?: string; readonly appName?: string | undefined } = {},
): string | undefined {
  const verdict = botNameVerdict(raw, taken, options);
  if (verdict.kind === "unread") return CHECKING_NAMES;
  if (verdict.kind === "free") return undefined;
  switch (verdict.reason) {
    case "blank":
      return "Give the agent a name.";
    case "long":
      return TOO_LONG;
    case "taken":
      return `${verdict.bot} is already an agent on this account.`;
  }
}

export function validateCreationForm(
  form: CreationForm,
  context: {
    readonly options: ReadonlyArray<RecipeOption>;
    /** Where the recipe stands (`creationRecipe`). */
    readonly recipe: CreationRecipe;
  },
): CreationFormErrors {
  const errors: { name?: string; recipe?: string } = {};
  if (form.name.trim().length === 0) errors.name = "Give the environment a name.";

  // What is created comes from this read: a recipe not read yet, or not read at all, holds it.
  const held = creationRecipeHold(context.recipe);
  const option = context.options.find((entry) => entry.id === form.recipeId);
  if (held !== undefined) errors.recipe = held;
  else if (option === undefined) errors.recipe = "Choose what goes in the environment.";
  else if (option.choice.kind === "none" && !form.withAgent) {
    // Name the way out, not just the rule. With no recipe on `main` the fix is
    // not in this dialog at all — it is a pull request on the group repo.
    errors.recipe =
      context.recipe === "absent"
        ? "This project has no setup files yet. Merge its setup change first, or give it its own Mate."
        : "Start with the project's services, or give it its own Mate to set them up.";
  }
  return errors;
}

/**
 * Where the project's recipe stands for the creation forms: being read — no answer this time yet,
 * whatever the last read said (`useZeropsGroupRecipe`'s `loading`) — or what HQ answered: a recipe,
 * none on `main`, or a read that failed.
 */
export type CreationRecipe = "reading" | "present" | "absent" | "unreadable";

export function creationRecipe(read: {
  readonly state: NewMateRecipeRead;
  readonly loading: boolean;
}): CreationRecipe {
  return read.loading || read.state === "loading" ? "reading" : read.state;
}

const RECIPE_UNREADABLE = "The project's setup files can't be read right now.";

/** What holds a form that imports its recipe: still being read, or not readable. */
export function creationRecipeHold(recipe: CreationRecipe): string | undefined {
  if (recipe === "reading") return READING_RECIPE;
  return recipe === "unreadable" ? RECIPE_UNREADABLE : undefined;
}

export function hasCreationErrors(errors: CreationFormErrors): boolean {
  return errors.name !== undefined || errors.recipe !== undefined;
}

export const READING_PEOPLE = "Reading who can see the project…";
export const PEOPLE_UNREADABLE = "Who can see the project can't be read right now.";

/**
 * What a stage's one sheet sends, or why its button waits. It asks nothing the project already
 * says: its name, its setup, and the people who reach the project now, at their level there
 * (`draftPeople`) — a Developer or a Guest on the project sees the new stage too.
 */
export function environmentSheetSubmit(input: {
  readonly name: string;
  readonly withAgent: boolean;
  readonly options: ReadonlyArray<RecipeOption>;
  readonly recipe: CreationRecipe;
  /** The project's people as the access draft reads them; absent where the host sends none. */
  readonly people: DraftPeople | undefined;
}):
  | {
      readonly kind: "held";
      readonly reason: string;
      /** The one thing that moves it on: the setup change to merge, where none is merged. */
      readonly action?: "setup-change" | undefined;
    }
  | {
      readonly kind: "create";
      readonly choice: {
        readonly name: string;
        readonly withAgent: boolean;
        readonly recipe: EnvironmentRecipeChoice;
        readonly userRoles?: ReadonlyArray<ProjectGrant>;
      };
    } {
  const option = input.options[0];
  const errors = validateCreationForm(
    { name: input.name, withAgent: input.withAgent, recipeId: option?.id ?? "" },
    { options: input.options, recipe: input.recipe },
  );
  const reason = errors.recipe ?? errors.name;
  if (reason !== undefined || option === undefined)
    return {
      kind: "held",
      reason: reason ?? "Choose what goes in the environment.",
      ...(input.recipe === "absent" && errors.recipe !== undefined
        ? { action: "setup-change" as const }
        : {}),
    };
  const { people } = input;
  if (people?.kind === "reading") return { kind: "held", reason: READING_PEOPLE };
  if (people?.kind === "failed") return { kind: "held", reason: PEOPLE_UNREADABLE };
  const userRoles = people?.kind === "ready" ? people.userRoles : [];
  return {
    kind: "create",
    choice: {
      name: input.name,
      withAgent: input.withAgent,
      recipe: option.choice,
      ...(userRoles.length === 0 ? {} : { userRoles }),
    },
  };
}

/**
 * What to call a new stage or production: after its application and its role — `Todo - stage` — so
 * it reads in the organization's project list in Zerops, numbered once the plain name is taken. A
 * suggestion the person may change, here or in Zerops. Under its application the client shows what
 * follows the `Todo - ` (`nameUnderApp`); a Mate's project is named in full the same way, its own
 * name after the application's.
 */
export function proposedEnvironmentName(input: {
  readonly groupName: string;
  readonly roleLabel: string;
  readonly taken: ReadonlyArray<string>;
}): string {
  const base = `${input.groupName} - ${input.roleLabel}`;
  const taken = new Set(input.taken.map((name) => name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base} ${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * The New Mate dialog asks three things — a name, a colour, a shape — and decides the rest: the
 * Mate gets its own copy of the project with the project's recipe deployed (the tier read from
 * the group repo's `main`), runs its agent, and its project is named in full, the application's name and the Mate's.
 */

/** The name a new Mate's face follows: what is typed, or while the field is blank the last name typed. */
export function faceName(typed: string, held: string): string {
  const name = typed.replace(/\s+/g, " ").trim();
  return name.length === 0 ? held : name;
}

/**
 * A new Mate's face: what its person picked, else what its name asks for — the tint the account
 * would give the name (`newMateTint`) and that tint's shape. A pick sticks; until then both follow
 * the name as it is typed, and a picked colour brings its own shape until a shape is picked.
 */
export function newMateFace(input: {
  readonly name: string;
  readonly picked: {
    readonly tint?: MateTintId | undefined;
    readonly shape?: MateShapeId | undefined;
  };
  readonly defaultTint: (name: string) => MateTintId;
  /** The shape a name was asked with before — an Add started over — while no colour is picked. */
  readonly defaultShape?: ((name: string) => MateShapeId | undefined) | undefined;
}): ZeropsMateFace {
  const tint = input.picked.tint ?? input.defaultTint(input.name);
  const asked = input.picked.tint === undefined ? input.defaultShape?.(input.name) : undefined;
  return { tint, shape: input.picked.shape ?? asked ?? MATE_SHAPE_OF_TINT[tint] };
}

export function newMateRecipe(input: {
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  readonly tierLoading: boolean;
}): NewMateRecipe {
  if (input.tier !== undefined) return "recipe";
  return input.tierLoading ? "reading" : "none";
}

/** Why a name will not do, as the Mate's dialog says it — beside its button, so briefly. */
const NEW_MATE_REFUSALS = {
  blank: "Give the Mate a name.",
  long: TOO_LONG,
  taken: "Another Mate already has that name.",
} as const;

/** What pressing Add does now: refuse the name, wait on a read, or create the Mate. */
type NewMateSubmit =
  | {
      readonly kind: "refuse";
      readonly error: string;
      readonly reason: BotNameRefusal;
    }
  | { readonly kind: "wait"; readonly on: "names" | "recipe" }
  | { readonly kind: "create"; readonly recipe: EnvironmentRecipeChoice };

/**
 * The name first — a name refused is refused whatever is still being read — then the reads it
 * waits on: every Mate's name, so a new one cannot take another's, and the recipe, so a Mate is
 * never created empty for having been added before the group repo answered. A project with no
 * recipe on main gets its Mate with nothing in it; the Mate sets the application up.
 */
export function newMateSubmit(input: {
  readonly botName: string;
  /** The application the Mate is added to: a typed prefix of it is cut before the name is judged. */
  readonly appName?: string | undefined;
  readonly takenBotNames: TakenBotNames;
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  readonly tierLoading: boolean;
}): NewMateSubmit {
  const verdict = botNameVerdict(input.botName, input.takenBotNames, {
    appName: input.appName,
  });
  if (verdict.kind === "refused")
    return { kind: "refuse", error: NEW_MATE_REFUSALS[verdict.reason], reason: verdict.reason };
  if (verdict.kind === "unread") return { kind: "wait", on: "names" };
  if (input.tier !== undefined) return { kind: "create", recipe: input.tier };
  return input.tierLoading
    ? { kind: "wait", on: "recipe" }
    : { kind: "create", recipe: { kind: "none" } };
}

/**
 * A new Mate's name and what its button does with it. A proposal is offered only as the refusal
 * judges it against the names read now: none until every name is read, another once it is taken.
 * What the person typed, or asked with before, is theirs and judged the same way.
 */
export function offeredBotName(input: {
  readonly typed: string | null;
  readonly proposal: string;
  readonly appName?: string | undefined;
  readonly takenBotNames: TakenBotNames;
  readonly tier: Extract<EnvironmentRecipeChoice, { kind: "tier" }> | undefined;
  readonly tierLoading: boolean;
  readonly another: ((current: string) => string) | undefined;
}): { readonly proposal: string; readonly botName: string; readonly submit: NewMateSubmit } {
  const { typed, proposal, appName, takenBotNames, tier, tierLoading, another } = input;
  const judge = (botName: string) =>
    newMateSubmit({ botName, appName, takenBotNames, tier, tierLoading });
  if (typed !== null) return { proposal, botName: typed, submit: judge(typed) };
  if (!takenBotNames.complete)
    return { proposal, botName: "", submit: { kind: "wait", on: "names" } };
  const vouched = judge(proposal).kind === "refuse" ? another?.(proposal) : proposal;
  if (vouched === undefined) return { proposal, botName: "", submit: judge("") };
  return { proposal: vouched, botName: vouched, submit: judge(vouched) };
}

/** What a New project's Create says while its press waits on every Mate's name. */
export const CHECKING_NAMES_PRESS = "Checking names…";

/**
 * What a New project form says of its Mate's name, and what a press does with it. The names are
 * read in the background and say nothing unasked: a typed name read as taken or too long is
 * refused as it is typed, a blank one once Create is pressed; a press while they are unread waits,
 * on the button, and goes once every name is read (`submit`, from `offeredBotName`).
 */
export function newProjectMateName(input: {
  /** What a press would do now (`NewMateSubmit`), by what it says of the name. */
  readonly submit:
    | { readonly kind: "refuse"; readonly error: string; readonly reason: BotNameRefusal }
    | { readonly kind: "wait" | "create" };
  /** The person typed the Mate's name. */
  readonly typed: boolean;
  /** Create was pressed. */
  readonly pressed: boolean;
  /** A press waits on the names. */
  readonly waiting: boolean;
}): {
  readonly refusal: string | undefined;
  /** The press waits on the names: the button says so. */
  readonly checking: boolean;
  /** The names a press waited on are read and the name is free: Create goes. */
  readonly go: boolean;
} {
  const { submit, typed, pressed, waiting } = input;
  const said = submit.kind === "refuse" && (pressed || (typed && submit.reason !== "blank"));
  return {
    refusal: said ? submit.error : undefined,
    checking: waiting && submit.kind === "wait",
    go: waiting && submit.kind === "create",
  };
}

/** The quiet line while the group repo is read for the recipe. */
export const READING_RECIPE = "Reading the project's setup files…";

/**
 * What the Mate's dialog says: what the button does, and the one quiet line under it, for what
 * Add waits on.
 */
export function newMateWords(input: {
  readonly groupName: string;
  readonly botName: string;
  readonly recipe: NewMateRecipe;
  /** What a pressed Add waits on, if anything. */
  readonly waitingOn: "names" | "recipe" | null;
}): { readonly button: string; readonly line: string | undefined } {
  const { groupName, recipe } = input;
  const name = input.botName.replace(/\s+/g, " ").trim();
  return {
    button:
      name.length === 0 ? `Add a project Mate to ${groupName}` : `Add ${name} to ${groupName}`,
    line:
      input.waitingOn === "names"
        ? CHECKING_NAMES
        : recipe === "reading"
          ? READING_RECIPE
          : undefined,
  };
}

/**
 * What the Mate's dialog is titled: the form it offers, or, while the project takes no Mate, that
 * state — never a title promising a form the dialog then refuses (run 2).
 */
export function newMateDoorTitle(groupName: string, closed: NewMateDoorClosed | undefined): string {
  if (closed === undefined) return `Adding Mate to ${groupName}`;
  return closed.action?.kind === "retry"
    ? `Can't add a Mate to ${groupName} right now`
    : `${groupName} isn't ready for new Mates yet`;
}

/** Where *Review the change* goes: the recipe's change, on its own page. */
export function recipeChangeView(
  groupId: string,
  number: number,
): {
  readonly to: "/change/$groupId/$number";
  readonly params: { readonly groupId: string; readonly number: string };
} {
  return { to: "/change/$groupId/$number", params: { groupId, number: String(number) } };
}
