/**
 * *Set up a crew*'s presses, as what each waits for: *Let Fen suggest a
 * crew* and *Start the crew* both wait for the goal and say so, a press the
 * viewer may not make says why, and one that waits on the crew home being
 * written waits without words. Why no crew was proposed, in plain words; the
 * setup's draft as it was kept.
 *
 * Pure: no I/O.
 */
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  CREW_SETUP_WORDS,
  crewProposalFailedWords,
  crewSuggestUnavailableWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  type CrewCommand,
  type CrewRunFrom,
  CrewProposalError,
  EnvironmentAuthorizationError,
  type ModelSelection,
} from "@t3tools/contracts";
import type { CrewMemberSpec } from "@t3tools/shared/crewHome";
import * as Schema from "effect/Schema";

import type { CrewRunSource } from "./CrewRunDialog.logic";

/** A press as the setup offers it: whether it waits, and the words under it that say why. */
interface CrewSetupPress {
  readonly disabled: boolean;
  readonly reason: string | null;
}

/** Where a proposal runs: the agent of the Mate's chat — or why it can't, for this viewer. */
export type CrewProposeWith =
  | { readonly kind: "ready"; readonly modelSelection: ModelSelection }
  /** The Mate's server is not read yet: whether it proposes at all is not known. */
  | { readonly kind: "reading" }
  | { readonly kind: "unavailable"; readonly words: string };

/**
 * A proposal runs on the agent the Mate's chat runs, and spends its login: only
 * where this viewer may run that chat (D6, the same lock as asking the Mate).
 */
export function crewProposeWith(input: {
  /** The Mate's server's config is read. */
  readonly serverRead: boolean;
  /** The Mate's chat's model; `undefined` while it has none. */
  readonly modelSelection: ModelSelection | undefined;
  readonly lock: CrewLock | null;
  readonly mateName: string;
}): CrewProposeWith {
  if (!input.serverRead) return { kind: "reading" };
  if (input.modelSelection === undefined)
    return { kind: "unavailable", words: crewSuggestUnavailableWords(input.mateName, "no-chat") };
  if (input.lock !== null)
    return {
      kind: "unavailable",
      words: crewSuggestUnavailableWords(input.mateName, input.lock.ownership),
    };
  return { kind: "ready", modelSelection: input.modelSelection };
}

/** *Let Fen suggest a crew*: it needs the goal, and the Mate's agent this viewer may run. */
export function crewSuggestState(input: {
  readonly goal: string;
  /** The crew home is being written. */
  readonly busy: boolean;
  /** Why the Mate's agent may not propose for this viewer; `null` where it may. */
  readonly unavailable: string | null;
}): CrewSetupPress {
  if (input.goal.trim() === "") return { disabled: true, reason: CREW_SETUP_WORDS.goalFirst };
  if (input.unavailable !== null) return { disabled: true, reason: input.unavailable };
  return { disabled: input.busy, reason: null };
}

/**
 * *Start the crew*: it needs someone on it, the goal, each builder's place where there are several
 * to choose from, and a crew this viewer may start.
 */
export function crewStartState(input: {
  readonly goal: string;
  /** Someone is on the crew. */
  readonly drafted: boolean;
  /** A builder has nowhere for its copy, among several places: the person picks it. */
  readonly unplaced: boolean;
  /** Something else holds it: a write in flight, a crew standing, a home that doesn't read. */
  readonly blocked: boolean;
  /** Why the Draft its first run works in takes none; `null` where it does, or there is none. */
  readonly draft: string | null;
  /** Why this viewer may not start it (D6); `null` where they may. */
  readonly lock: string | null;
}): CrewSetupPress {
  if (!input.drafted) return { disabled: true, reason: CREW_SETUP_WORDS.pickFirst };
  if (input.goal.trim() === "") return { disabled: true, reason: CREW_SETUP_WORDS.goalFirst };
  if (input.unplaced) return { disabled: true, reason: CREW_SETUP_WORDS.placeFirst };
  if (input.lock !== null) return { disabled: true, reason: input.lock };
  if (input.draft !== null) return { disabled: true, reason: input.draft };
  return { disabled: input.blocked, reason: null };
}

/**
 * The builders drafted with no check, in the crew's order: nothing would send back work of theirs
 * that breaks the build, so the setup says so and offers to add one. It never holds Start.
 */
export const crewUncheckedBuilders = (
  members: ReadonlyArray<CrewMemberSpec>,
): ReadonlyArray<CrewMemberSpec> =>
  members.filter((member) => member.kind === "writer" && (member.check ?? "").trim() === "");

/**
 * *Start the crew* with its first run, following the card and its Draft when they supplied the goal;
 * with no card, from `main`, the Mate's main conversation, which the run reports to as it ends
 * (`crewRunFromMain`), where the server takes it.
 */
export function crewSetupApply(
  source: CrewRunSource | undefined,
  start: Extract<CrewCommand, { readonly _tag: "start" }>,
  main?: CrewRunFrom | undefined,
): Extract<CrewCommand, { readonly _tag: "apply" }> {
  const { _tag, ...options } = start;
  const card =
    source === undefined
      ? main === undefined
        ? {}
        : { from: main }
      : {
          ask: source.key,
          from: source.from,
          ...(source.draft === undefined ? {} : { draft: source.draft }),
        };
  return {
    _tag: "apply",
    start: { ...card, options },
  };
}

const isCrewProposalError = Schema.is(CrewProposalError);
const isEnvironmentAuthorizationError = Schema.is(EnvironmentAuthorizationError);

/** Why no crew was proposed, in the row that asked. */
export function crewProposalFailure(cause: unknown, mateName: string): string {
  if (isCrewProposalError(cause))
    return crewProposalFailedWords(mateName, cause.reason, cause.detail);
  if (isEnvironmentAuthorizationError(cause)) return cause.message;
  return crewProposalFailedWords(mateName, "failed", null);
}
