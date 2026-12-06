/**
 * The conversation's crew card as the crew itself: the crew it proposes with Create crew, Edit and
 * Not now; once created, its set-up's steps; then one row saying it was created, once the crew's
 * work has its own card. These are its decisions; `CrewAsk.tsx` draws them.
 */
import { crewRefusalSentence } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import {
  type CrewDefinition,
  type CrewPlaces,
  unplacedBuilders,
  withBuildersPlaced,
} from "@t3tools/shared/crewHome";
import { type CrewAskSeat, crewFromAsk } from "@t3tools/shared/crewTemplates";

import { withBrief } from "../../zerops/crew/crewHome";
import type { CrewFailureCause } from "../../zerops/crew/useCrewCommand";
import { crewGoalFields, crewGoalMarkdown, crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import { NOT_NOW, type AskState } from "./ask.logic";
import {
  type CrewAsk,
  type CrewAskStanding,
  type CrewDraftLine,
  crewAskState,
} from "./crewAsk.logic";

/**
 * What the card stands at: the crew it proposes, while no crew stands; the crew that stands, to
 * use for this work, when another one does; its set-up while the copies of the crew it created
 * are made; one row once they stand. Put off (Not now), or crews off, it says so.
 */
export type CrewCardStep =
  | { readonly kind: "propose" }
  | { readonly kind: "use" }
  | { readonly kind: "setup" }
  | { readonly kind: "created" }
  | { readonly kind: "told"; readonly words: string };

export function crewCardStep(input: {
  readonly standing: CrewAskStanding;
  readonly mateName: string | undefined;
  /** Every copy of the crew it created stands, and no run waits for its copies. */
  readonly copiesStand: boolean;
  /** The person put it off here. */
  readonly notNow: boolean;
}): CrewCardStep {
  const asked = crewAskState(input.standing, input.mateName);
  if (asked.kind === "done") return input.copiesStand ? { kind: "created" } : { kind: "setup" };
  if (input.notNow) return { kind: "told", words: NOT_NOW };
  if (asked.kind === "waiting") return { kind: "propose" };
  if (asked.kind === "replaced" && input.standing?.from === "mate") return { kind: "use" };
  return { kind: "told", words: "words" in asked ? asked.words : "" };
}

/** What the card's Create crew saves as the crew home, and the press that creates it. */
export type CrewCardStart =
  | {
      readonly kind: "ready";
      readonly definition: CrewDefinition;
      readonly apply: Extract<CrewCommand, { readonly _tag: "apply" }>;
    }
  /** Create waits for the Crew tab: the person chooses there (Edit). */
  | { readonly kind: "edit"; readonly reason: string };

export const CREW_CARD_WORDS = {
  chooseWhere: "Choose where each builder works: Edit",
  /** A press the Mate never answered: a restart or a lost connection cut it. */
  cut: "The Mate restarted or went away before it answered. Check the crew's line, then press again.",
} as const;

/**
 * The crew the card proposes, as the crew home would hold it: the Mate's proposal on this Mate's
 * sign-ins (`seats`), its goal as the brief, each builder on the Mate's one place. Edit writes it
 * into the crew home, and the card follows that home from then on.
 */
export function crewCardHome(input: {
  readonly ask: CrewAsk;
  readonly seats: ReadonlyArray<CrewAskSeat>;
  readonly places: CrewPlaces;
  readonly mateTint: MateTintId | undefined;
}): CrewDefinition {
  const { ask } = input;
  const crew = crewFromAsk({
    seats: input.seats,
    ask: ask.key,
    crew: "crew",
    ...input.places,
    ...(input.mateTint === undefined ? {} : { mateTint: input.mateTint }),
  });
  const goal = crewGoalMarkdown({
    ...crewGoalFields(crew.brief),
    body: ask.goal,
    title: crewGoalTitleOf(ask.goal),
  });
  return withBuildersPlaced(withBrief(crew, goal.title, goal.text), input.places);
}

/**
 * *Create crew* from the card: the crew (`definition`, the card's or the crew home it follows)
 * with each builder placed, from the card's conversation, which waits while the crew is created;
 * with a lead, its first run on the values row's `options`, in the card's Draft. Among several
 * places a builder placed nowhere is the person's to place, in the Crew tab.
 */
export function crewCardStart(input: {
  readonly ask: CrewAsk;
  readonly definition: CrewDefinition;
  readonly places: CrewPlaces;
  readonly options: Omit<Extract<CrewCommand, { readonly _tag: "start" }>, "_tag">;
  readonly conversationId: string;
}): CrewCardStart {
  const { ask } = input;
  const definition = withBuildersPlaced(input.definition, input.places);
  if (unplacedBuilders(definition).length > 0) {
    return { kind: "edit", reason: CREW_CARD_WORDS.chooseWhere };
  }
  const from = { conversationId: input.conversationId };
  const hasLead = definition.members.some((member) => member.kind === "lead");
  if (!hasLead) return { kind: "ready", definition, apply: { _tag: "apply", from } };
  const source = {
    key: ask.key,
    from,
    ...(ask.draft === undefined ? {} : { draft: ask.draft }),
  };
  const apply = crewSetupApply(source, { _tag: "start", ...input.options });
  return { kind: "ready", definition, apply: { ...apply, from } };
}

/**
 * The line under the card's head: where its own Create crew would build (`crewDraftLine`), said
 * only while it can still be pressed. A card whose crew is created has no press, and its crew's
 * runs say where they build themselves, so it has no line.
 */
export const crewCardLine = (state: AskState, draft: CrewDraftLine | null): string | undefined =>
  state.kind === "waiting" ? draft?.words : undefined;

/**
 * Why a crew press did not take, in words beside it: the crew's refusal, or — with no answer at
 * all — that the Mate restarted or went away before it answered. Never nothing.
 */
export function crewPressFailedWords(failure: CrewFailureCause | null): string {
  if (failure === null) return CREW_CARD_WORDS.cut;
  return failure.reason === null
    ? (failure.detail ?? CREW_CARD_WORDS.cut)
    : crewRefusalSentence(failure.reason, failure.detail);
}
