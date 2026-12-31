/**
 * Whether a project takes another Mate, and why not — the door the new-Mate form, the menu's
 * *Add a Mate* and a press read alike, decided without React.
 */

import { hasMate } from "./mateEnvironments.ts";
import { projectNameInApp, type ZeropsGroupPendingMember } from "./groups.ts";
import { isRecipeProposal, type FlowPullRequest } from "./projectFlow.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { changeWorkStep } from "./work/workStep.ts";
import { mateHasNoContainer, type ZeropsCandidate } from "./candidates.ts";
import { mateMovedAwaySince } from "./movedAway.ts";
import { crewPossessive } from "./crew/phrases.ts";

/**
 * A Mate's automatic proposal of the recipe's missing tiers (`isRecipeProposal`) that conflicts
 * with main: zcp composes it again from main by itself, and Core lands it or closes it, so nobody
 * is asked. One that stays open otherwise is one Core refused — it judges a recipe change once, on
 * its push — and only a person lands it; one whose Mate is gone nobody redoes.
 */
function recipeProposalRedone(
  pull: Pick<FlowPullRequest, "kind" | "title" | "repos" | "number" | "standing" | "mateGone">,
): boolean {
  return (
    isRecipeProposal(pull) &&
    pull.mateGone !== true &&
    changeWorkStep(pull, unnamedStandingReader).cell === "C8"
  );
}

/** Where the project's recipe stands, as the Mate's dialog tells it. */
export type NewMateRecipe = "reading" | "recipe" | "none";

/** Where the recipe on its repository's `main` stands, as HQ answered (`useZeropsGroupRecipe`). */
export type NewMateRecipeRead = "loading" | "present" | "absent" | "unreadable" | "too_large";

/** One of the project's Mates, as the door names it. */
interface NewMateDoorMate {
  readonly projectId: string;
  readonly name: string;
  /** Up, its agent waiting for the viewer's own sign-in (`useAwaitsYourSignIn`): it sets nothing up yet. */
  readonly awaitsYourSignIn?: true;
  /** Its project holds no container and no birth is bringing one: it waits for its Set up. */
  readonly noContainer?: true;
  /** Zerops says the project or its container is stopped. */
  readonly stopped?: true;
}

/** The change a Mate proposed the recipe in, still open, and that Mate while the project has it. */
interface NewMateRecipeChange {
  readonly number: number;
  readonly mate: string | undefined;
  /** It conflicts with main, and its Mate composes it again from main (`recipeProposalRedone`). */
  readonly redone?: true;
}

/** The one thing to do while the project takes no Mate. */
export type NewMateDoorAction =
  | { readonly kind: "change"; readonly label: string; readonly number: number }
  | { readonly kind: "mate"; readonly label: string; readonly projectId: string }
  | { readonly kind: "retry"; readonly label: string; readonly busy: boolean };

/** Why the project takes no Mate now, and what to do about it where anything can be done. */
export interface NewMateDoorClosed {
  readonly kind: "closed";
  readonly reason: string;
  readonly action: NewMateDoorAction | undefined;
}

/** Whether the project takes another Mate: the form, knowing the recipe as it stands, or why not. */
export type NewMateDoor =
  | { readonly kind: "open"; readonly recipe: NewMateRecipe }
  | NewMateDoorClosed;

/**
 * Whether "Add a Mate" can add one now (the owner, 2026-09-30: adding a second Mate before the
 * first has written the group's import files "shouldn't be possible with explanation").
 *
 * A new Mate is made from the project's recipe on `main`, and its first Mate writes it: a project
 * with no Mate yet takes one, which sets the application up itself, and a project whose recipe is
 * on `main` takes any. A project whose Mates have not written it yet takes none — an empty Mate
 * would set the application up a second time, beside the first — and says where the recipe is:
 * waiting in a Mate's change, which it offers to review, or still to be written by the Mate
 * setting the project up, which it offers to open. A recipe that cannot be read takes none either:
 * nobody knows what the Mate would be made from, so the dialog offers to read it again. One too
 * large to read offers nothing: reading it again ends the same way.
 */
export function newMateDoor(input: {
  readonly groupName: string;
  readonly recipe: NewMateRecipeRead;
  readonly mates: ReadonlyArray<NewMateDoorMate>;
  readonly change: NewMateRecipeChange | undefined;
  /** The recipe that could not be read is being read again (`useZeropsGroupRecipe`). */
  readonly rereading: boolean;
}): NewMateDoor {
  const { change, groupName, mates } = input;
  switch (input.recipe) {
    case "loading":
      return { kind: "open", recipe: "reading" };
    case "present":
      return { kind: "open", recipe: "recipe" };
    case "unreadable":
      return {
        kind: "closed",
        reason: `${crewPossessive(groupName)} setup files can't be read right now. Mate tries again by itself.`,
        action: { kind: "retry", label: "Try again", busy: input.rereading },
      };
    case "too_large":
      return {
        kind: "closed",
        reason: `${crewPossessive(groupName)} setup files are too large for Mate to read. Its Mate can make them smaller.`,
        action: undefined,
      };
    case "absent":
      break;
  }
  if (mates.length === 0) return { kind: "open", recipe: "none" };
  if (change !== undefined) {
    const where = change.mate === undefined ? "a change" : `${crewPossessive(change.mate)} change`;
    // Its Mate composes it again from main by itself: the person only looks.
    if (change.redone === true) {
      return {
        kind: "closed",
        reason: `${crewPossessive(groupName)} setup for new Mates is waiting in ${where}, which ${change.mate ?? "its Mate"} is redoing from the merged code. New Mates can join once it lands.`,
        action: { kind: "change", label: "See the change", number: change.number },
      };
    }
    return {
      kind: "closed",
      reason: `${crewPossessive(groupName)} setup for new Mates is waiting in ${where}. New Mates can join once it's merged.`,
      action: { kind: "change", label: "Review the change", number: change.number },
    };
  }
  const working = mates.filter((mate) => mate.noContainer !== true);
  const needsRecipe = `New Mates can join once ${crewPossessive(groupName)} setup files are merged.`;
  const [waiting] = mates;
  if (working.length === 0 && waiting !== undefined) {
    return {
      kind: "closed",
      reason: `Set up ${waiting.name} first. ${needsRecipe}`,
      action: undefined,
    };
  }
  const [writer, ...others] = working;
  if (writer !== undefined && others.length === 0) {
    return {
      kind: "closed",
      reason:
        writer.stopped === true
          ? `Start ${writer.name} first. ${needsRecipe}`
          : writer.awaitsYourSignIn === true
            ? `Sign ${writer.name} in first. ${needsRecipe}`
            : needsRecipe,
      action: { kind: "mate", label: `Open ${writer.name}`, projectId: writer.projectId },
    };
  }
  if (
    working.every(({ stopped, awaitsYourSignIn }) => stopped === true || awaitsYourSignIn === true)
  ) {
    const hasStopped = working.some(({ stopped }) => stopped === true);
    const hasSignInWait = working.some(
      ({ stopped, awaitsYourSignIn }) => stopped !== true && awaitsYourSignIn === true,
    );
    const next = hasStopped
      ? hasSignInWait
        ? "Start a stopped Mate or sign in to one that's waiting."
        : "Start one of the stopped Mates."
      : "Sign in to one of the waiting Mates.";
    return { kind: "closed", reason: `${next} ${needsRecipe}`, action: undefined };
  }
  return {
    kind: "closed",
    reason: needsRecipe,
    action: undefined,
  };
}

/**
 * Why *Add a Mate* stands off before it is pressed, in the words the door says after the press —
 * only where the project's setup files and changes are already read and the door is closed on
 * them. Anything not known yet leaves Add on, as before; so do setup files that can't be read,
 * whose way on (*Try again*) is behind the press. `null` while Add may be pressed.
 */
export function newMateGate(input: {
  readonly groupName: string;
  /** The project's setup files for a Mate as a held read says them; `undefined` while none is held. */
  readonly recipe: NewMateRecipeRead | undefined;
  readonly mates: ReadonlyArray<NewMateDoorMate>;
  /** The project's changes as read; `undefined` while they are not. */
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateName: (projectId: string) => string | undefined;
}): string | null {
  const { changes, mates } = input;
  if (input.recipe !== "absent" || changes === undefined) return null;
  const door = newMateDoor({
    groupName: input.groupName,
    recipe: "absent",
    mates,
    change: newMateRecipeChange({
      flow: { changesKnown: true, pullRequests: changes },
      mateName: (projectId) =>
        mates.find((mate) => mate.projectId === projectId)?.name ?? input.mateName(projectId),
    }),
    rereading: false,
  });
  return door.kind === "closed" ? door.reason : null;
}

/**
 * The project's Mates, as the door counts and names them: the listed ones by their project, in the
 * tree's order, then the ones still coming up — a Mate the platform took and the listing does not
 * hold yet is setting the project up as surely as one it does. A Mate with no container and no
 * open birth (`birthOn`) sets nothing up: it is named as waiting for its Set up. One another
 * organization has sets nothing up here either, and is not named.
 */
export function newMateDoorMates(input: {
  readonly environments: ReadonlyArray<{ readonly item: ZeropsCandidate }>;
  readonly pending: ReadonlyArray<ZeropsGroupPendingMember>;
  /** Its agent waits for the viewer's own sign-in (`useAwaitsYourSignIn`); none while not read. */
  readonly awaitsYourSignIn?: ((item: ZeropsCandidate) => boolean) | undefined;
  /** HQ holds an open birth on the project. */
  readonly birthOn: (projectId: string) => boolean;
  /** Its computer is stopped, as its Mate row says it (`mateRow.stop`). */
  readonly stopped: (projectId: string) => boolean;
}): ReadonlyArray<NewMateDoorMate> {
  const mates = input.environments.filter(({ item }) => hasMate(item));
  const listed = mates.flatMap(({ item }) =>
    mateMovedAwaySince(item) === undefined
      ? [
          {
            projectId: item.project.id,
            name: projectNameInApp(item.project),
            ...(mateHasNoContainer(item) && !input.birthOn(item.project.id)
              ? { noContainer: true as const }
              : {}),
            ...(input.awaitsYourSignIn?.(item) === true ? { awaitsYourSignIn: true as const } : {}),
            ...(input.stopped(item.project.id) ? { stopped: true as const } : {}),
          },
        ]
      : [],
  );
  const held = new Set(mates.map(({ item }) => item.project.id));
  const coming = input.pending
    .filter((member) => member.kind === "mate" && !held.has(member.projectId))
    .map(({ projectId, name }) => ({ projectId, name }));
  return [...listed, ...coming];
}

/**
 * The change the recipe waits in: a Mate's proposal of it still open on the group repo
 * (`isRecipeProposal`) — the first opened, should two Mates each have proposed it — and the name
 * of the Mate that opened it, while there is one.
 *
 * None is known before the forge has answered for the project (`changesKnown`): until then the
 * door says who writes the recipe, never a form that the answer would take back, and where the
 * recipe waits once the forge says so.
 */
export function newMateRecipeChange(input: {
  /** The project's changes as the forge last read them (`ZeropsProjectFlow`); none read yet. */
  readonly flow:
    | {
        readonly changesKnown: boolean;
        readonly pullRequests: ReadonlyArray<FlowPullRequest>;
      }
    | undefined;
  readonly mateName: (projectId: string) => string | undefined;
}): NewMateRecipeChange | undefined {
  const { flow } = input;
  if (flow === undefined || !flow.changesKnown) return undefined;
  let first: FlowPullRequest | undefined;
  for (const pull of flow.pullRequests) {
    if (!isRecipeProposal(pull) || pull.merged) continue;
    if (first === undefined || pull.number < first.number) first = pull;
  }
  if (first === undefined) return undefined;
  return {
    number: first.number,
    mate: input.mateName(first.mateProjectId),
    ...(recipeProposalRedone(first) ? { redone: true as const } : {}),
  };
}
