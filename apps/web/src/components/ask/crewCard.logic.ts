/**
 * The conversation's crew card as the crew itself: the crew it proposes, Start pressed in place,
 * each crewmate's copy coming, then the crew at work — one card whose state changes, never a
 * detour through the Crew tab. These are its decisions; `CrewAsk.tsx` draws them.
 */
import {
  crewShowsMoney,
  crewShowsPlan,
  type CrewMeter,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  CREW_COPIES_READYING,
  CREW_COPY_READYING,
  crewBrokenCopyWord,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, CrewTask, Crewmate } from "@t3tools/contracts";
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
import { crewRunDraft, crewStartCommand } from "../zerops/crew/CrewRunDialog.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import type { AskState } from "./ask.logic";
import {
  type CrewAsk,
  type CrewAskStanding,
  type CrewDraftLine,
  crewAskState,
} from "./crewAsk.logic";

/** What the card's Start saves as the crew home, and the press that starts it. */
export type CrewCardStart =
  | {
      readonly kind: "ready";
      readonly definition: CrewDefinition;
      readonly apply: Extract<CrewCommand, { readonly _tag: "apply" }>;
    }
  /** Start waits for the setup: the person chooses there (Edit). */
  | { readonly kind: "edit"; readonly reason: string };

export const CREW_CARD_WORDS = {
  start: "Start the crew",
  edit: "Edit",
  starting: "Starting the crew",
  readying: CREW_COPIES_READYING,
  retry: "Try again",
  open: "Open crew",
  chooseWhere: "Choose where each builder works: Edit",
  /** A press the Mate never answered: a restart or a lost connection cut it. */
  cut: "The Mate restarted or went away before it answered. Check the crew's line, then press again.",
} as const;

/**
 * *Start the crew* from the card, on the defaults its quiet line says: the crew the Mate proposed
 * on this Mate's sign-ins (`seats`), its goal as the brief, each builder on the Mate's one place;
 * with a lead, its first run with no spend limit, eight hours and your review of each piece, in
 * the card's Draft. Among several places a builder the card placed nowhere is the person's to
 * place, in the setup. `from` is the card's conversation, which waits while the crew starts.
 */
export function crewCardStart(input: {
  readonly ask: CrewAsk;
  readonly seats: ReadonlyArray<CrewAskSeat>;
  readonly places: CrewPlaces;
  readonly mateTint: MateTintId | undefined;
  readonly conversationId: string;
  /** What the Mate's server reads: a crew named by its card, a first run on Start. */
  readonly capabilities: {
    readonly crewCardAsk?: boolean | undefined;
    readonly crewSetupRun?: boolean | undefined;
  };
}): CrewCardStart {
  const { ask } = input;
  const crew = crewFromAsk({
    seats: input.seats,
    ask: input.capabilities.crewCardAsk === true ? ask.key : undefined,
    crew: "crew",
    ...input.places,
    ...(input.mateTint === undefined ? {} : { mateTint: input.mateTint }),
  });
  const goal = crewGoalMarkdown({
    ...crewGoalFields(crew.brief),
    body: ask.goal,
    title: crewGoalTitleOf(ask.goal),
  });
  const definition = withBuildersPlaced(withBrief(crew, goal.title, goal.text), input.places);
  if (unplacedBuilders(definition).length > 0) {
    return { kind: "edit", reason: CREW_CARD_WORDS.chooseWhere };
  }
  const from = { conversationId: input.conversationId };
  const hasLead = definition.members.some((member) => member.kind === "lead");
  // The first run names the card, so it goes only to a server that keeps the crew's card too.
  const firstRun =
    hasLead && input.capabilities.crewSetupRun === true && input.capabilities.crewCardAsk === true
      ? crewStartCommand({ ...crewRunDraft(null, true), budget: "unlimited" }, true, false)
      : null;
  if (firstRun === null) return { kind: "ready", definition, apply: { _tag: "apply", from } };
  const source = {
    key: ask.key,
    from,
    ...(ask.draft === undefined ? {} : { draft: ask.draft }),
  };
  const apply = crewSetupApply(source, { ...firstRun, leadMayStart: true });
  return { kind: "ready", definition, apply: { ...apply, from } };
}

/**
 * The defaults Start goes with, in one quiet line: money only where the crew's logins cost money,
 * the plan's stop where a plan limits it (`crewMetered`), then the hours and the review.
 */
export function crewCardDefaults(hasLead: boolean, meter: CrewMeter, plan: string): string {
  if (!hasLead) return "Waits for your review · you give it work in the Crew tab";
  const first = crewRunDraft(null, true);
  return [
    crewShowsMoney(meter) ? "No spend limit" : null,
    crewShowsPlan(meter) && first.usageStop ? `stops at ${first.usagePercent} % of ${plan}` : null,
    `up to ${first.timeText} hours`,
    "waits for your review",
  ]
    .filter((part) => part !== null)
    .join(" · ")
    .replace(/^./u, (first) => first.toUpperCase());
}

/** A crewmate's row once the crew stands: its copy coming, what it does, or what it asks. */
export interface CrewCardRow {
  readonly words: string;
  readonly tone: "working" | "waiting" | "failed" | "quiet";
  /** Its copy is being made or set up: the crew is still starting. */
  readonly readying: boolean;
  /** Its copy could not be made: *Try again* asks for it once more. */
  readonly retry: boolean;
}

const AT_WORK: Readonly<Record<Crewmate["kind"], string>> = {
  writer: "Building",
  reader: "Reviewing",
  lead: "Planning",
};

/**
 * A started crewmate's row: its copy first while it is being made or broke, then a question its
 * open task waits on — the person sees what a builder asked, whoever answers it — then the task
 * it works on, else its part.
 */
export function crewCardRow(
  crewmate: Pick<Crewmate, "kind" | "lane" | "openTaskId" | "jobFirstLine">,
  input: {
    readonly working: boolean;
    readonly tasks: ReadonlyArray<Pick<CrewTask, "id" | "state" | "title" | "question">>;
    readonly mateName: string;
  },
): CrewCardRow {
  const lane = crewmate.lane;
  const row = (words: string, tone: CrewCardRow["tone"]): CrewCardRow => ({
    words,
    tone,
    readying: false,
    retry: false,
  });
  if (lane?.state === "creating") return { ...row(CREW_COPY_READYING, "working"), readying: true };
  if (lane?.state === "setting-up") {
    return { ...row("Setting up its copy", "working"), readying: true };
  }
  const broken = lane === null ? null : crewBrokenCopyWord(lane, input.mateName);
  if (broken !== null) return { ...row(broken, "failed"), retry: lane?.state === "failed" };
  const task = input.tasks.find((candidate) => candidate.id === crewmate.openTaskId);
  if (task?.state === "blocked" && task.question !== null && task.question.trim() !== "") {
    return row(`Asks: ${task.question.trim()}`, "waiting");
  }
  if (input.working) {
    const doing = AT_WORK[crewmate.kind];
    return row(task === undefined ? doing : `${doing} “${task.title}”`, "working");
  }
  return row(crewmate.jobFirstLine, "quiet");
}

/**
 * The card's state, its one place for what became of the crew: waiting for Start, the press
 * under way, the copies being made, then that it is set up. Once the crew's run this card started
 * stands, the card is that run's (`crewRunCard`). Another crew, or crews off, as `crewAskState`
 * says.
 */
export function crewCardState(input: {
  readonly standing: CrewAskStanding;
  readonly mateName: string | undefined;
  readonly pressing: boolean;
  /** A crewmate's copy is still being made. */
  readonly readying: boolean;
}): AskState {
  const asked = crewAskState(input.standing, input.mateName);
  if (asked.kind === "waiting") {
    return input.pressing
      ? { kind: "working", words: CREW_CARD_WORDS.starting, pressed: "main" }
      : asked;
  }
  if (asked.kind !== "done") return asked;
  if (input.readying) return { kind: "working", words: CREW_CARD_WORDS.readying, pressed: null };
  return asked;
}

/** The card's own Start can still be pressed: it waits, or its press is on its way. */
export const crewCardStarts = (state: AskState): boolean =>
  state.kind === "waiting" || (state.kind === "working" && state.pressed !== null);

/**
 * The line under the card's title: where its own Start would build (`crewDraftLine`), said only
 * while that Start can still be pressed. A card whose crew is set up has no Start, and its crew's
 * runs say where they build themselves, so it has no line.
 */
export const crewCardLine = (state: AskState, draft: CrewDraftLine | null): string | undefined =>
  crewCardStarts(state) ? draft?.words : undefined;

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
