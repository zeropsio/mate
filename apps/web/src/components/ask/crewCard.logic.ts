/**
 * The conversation's crew card as the crew itself: the crew it proposes, its line-up with Create
 * crew, Edit and Not now; once created, its set-up's steps; then one row saying it was created, once
 * the crew's work has its own card. These are its decisions; `CrewAsk.tsx` draws them.
 */
import {
  crewCluster,
  type CrewCluster,
  type CrewLineUpSeat,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  CREW_WORDS,
  crewAloneWord,
  crewRefusalSentence,
  crewRunsOnLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewCommand,
  CrewLaneState,
  Crewmate,
  CrewMemberKind,
  ServerProvider,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import {
  type CrewDefinition,
  type CrewMemberSpec,
  type CrewPlaces,
  crewTints,
  unplacedBuilders,
  withBuildersPlaced,
} from "@t3tools/shared/crewHome";
import { type CrewAskSeat, crewFromAsk } from "@t3tools/shared/crewTemplates";

import { withBrief } from "../../zerops/crew/crewHome";
import type { CrewFailureCause } from "../../zerops/crew/useCrewCommand";
import { crewRunsOn } from "../zerops/crew/CrewEditors.logic";
import { crewGoalFields, crewGoalMarkdown, crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { CREW_DEFAULT_LOGIN } from "../zerops/crew/CrewSeats.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import { NOT_NOW, type AskState } from "./ask.logic";
import {
  type CrewAsk,
  type CrewAskStanding,
  type CrewDraftLine,
  crewAskState,
} from "./crewAsk.logic";

/**
 * What the card stands at: the crew it proposes, while no crew stands; that crew held by the Crew
 * tab (`edited`), where the person shapes it, so the card offers nothing the tab offers; the crew
 * that stands, to use for this work, when another one does; its set-up while the copies of the crew
 * it created are made; one row once they stand. Put off (Not now, or the Mate alone instead of the
 * crew that stands), or crews off, it says so.
 */
export type CrewCardStep =
  | { readonly kind: "propose" }
  | { readonly kind: "edited" }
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
  /** Edit wrote the crew it proposes into the crew home, and the Crew tab shows it now. */
  readonly inCrewTab: boolean;
}): CrewCardStep {
  const asked = crewAskState(input.standing, input.mateName);
  if (asked.kind === "done") return input.copiesStand ? { kind: "created" } : { kind: "setup" };
  const offered = asked.kind === "replaced" && input.standing?.from === "mate";
  if (input.notNow) {
    return { kind: "told", words: offered ? crewAloneWord(input.mateName ?? "The Mate") : NOT_NOW };
  }
  if (asked.kind === "waiting") return input.inCrewTab ? { kind: "edited" } : { kind: "propose" };
  if (offered) return { kind: "use" };
  return { kind: "told", words: "words" in asked ? asked.words : "" };
}

const making = (state: CrewLaneState | undefined): boolean =>
  state === "creating" || state === "setting-up";

/** Seats in the order the work flows: a crew's lead first. */
const SEAT_ORDER: Readonly<Record<CrewMemberKind, number>> = { lead: 0, writer: 1, reader: 2 };

/**
 * Who the card's line-up seats: the standing crew it offers, each at what it is at (its copy being
 * made, or a builder with a task while the crew works); else the crew it proposes, at rest, where a
 * crewmate none of the Mate's crews seats (`mateHas`) is new to the Mate.
 */
export function crewCardSeats(input: {
  /** The standing crew the card offers; `null` while it proposes one. */
  readonly standing: {
    readonly crewmates: ReadonlyArray<Crewmate>;
    readonly atWork: boolean;
  } | null;
  readonly members: ReadonlyArray<CrewMemberSpec>;
  readonly mateTint: MateTintId | undefined;
  readonly mateHas: ReadonlySet<string>;
}): ReadonlyArray<CrewLineUpSeat> {
  const { standing } = input;
  if (standing !== null) {
    return standing.crewmates.map((row) => ({
      handle: row.handle,
      name: row.displayName,
      tint: row.tint,
      kind: row.kind,
      state:
        making(row.lane?.state) ||
        (standing.atWork && row.kind === "writer" && row.openTaskId !== null)
          ? "working"
          : "idle",
    }));
  }
  const tints = crewTints(input.members, input.mateTint);
  return input.members.map((member) => ({
    handle: member.handle,
    name: member.displayName,
    tint: member.tint ?? tints.get(member.handle) ?? "slate",
    kind: member.kind,
    state: "idle",
    note: input.mateHas.has(member.handle) ? undefined : CREW_WORDS.proposedNew,
  }));
}

/**
 * The Mate's cluster on the card's folded row: every crewmate its crews seat, each once, the first
 * crew's lead first, then each crew's seats in the order the work flows.
 */
export function crewCardCluster(
  crews: ReadonlyArray<ReadonlyArray<Pick<Crewmate, "handle" | "tint" | "kind">>>,
): CrewCluster {
  return crewCluster(
    crews.flatMap((crewmates) =>
      crewmates
        .toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind])
        .map((row) => ({ handle: row.handle, tint: row.tint, state: "idle" as const })),
    ),
  );
}

/** A proposed crewmate's job, opened under the line-up: its words and what it runs on. */
export interface CrewCardJob {
  readonly text: string;
  /** Its agent's driver, for its mark; `undefined` draws none. */
  readonly driver: ServerProvider["driver"] | undefined;
  readonly runsOn: string;
}

/** Each proposed crewmate's job by its handle, what it runs on named as its login's catalog names it. */
export function crewCardJobs(
  members: ReadonlyArray<CrewMemberSpec>,
  providers: ReadonlyArray<ServerProvider>,
): ReadonlyMap<string, CrewCardJob> {
  return new Map(
    members.map((member) => {
      const loginId = member.login ?? CREW_DEFAULT_LOGIN;
      const provider = providers.find((candidate) => candidate.instanceId === loginId);
      const runsOn = crewRunsOn(
        {
          login: { id: loginId, label: provider?.displayName ?? loginId },
          model: member.model ?? null,
          effort: member.effort ?? null,
        },
        providers,
      );
      return [
        member.handle,
        { text: member.job.trim(), driver: provider?.driver, runsOn: crewRunsOnLine(runsOn) },
      ];
    }),
  );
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
