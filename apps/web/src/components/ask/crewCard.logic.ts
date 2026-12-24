/**
 * The conversation's crew card as the crew itself: the crew it proposes, its line-up with Create
 * crew, Edit and Not now; once created, its set-up's steps; then one row saying it was created, once
 * the crew's work has its own card. These are its decisions; `CrewAsk.tsx` draws them.
 */
import type { CrewAsk } from "@t3tools/shared/agentCards";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import type { CrewLineUpSeat } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewCardSeats } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import {
  CREW_TASK_WORDS,
  crewAloneWord,
  crewRunsOnLine,
  crewRunsOnNote,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, Crewmate, ServerProvider } from "@t3tools/contracts";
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
import type { crewRunFrom } from "./crewRunAsk.logic";
import { crewRunsOn } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { CREW_DEFAULT_LOGIN } from "../zerops/crew/CrewEditors.logic";
import { crewGoalFields, crewGoalMarkdown, crewGoalTitleOf } from "../zerops/crew/CrewGoal.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import { NOT_NOW, type AskState } from "./ask.logic";
import { type CrewAskStanding, type CrewDraftLine, crewAskState } from "./crewAsk.logic";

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
    return { kind: "told", words: offered ? crewAloneWord(input.mateName ?? MATE_WORD) : NOT_NOW };
  }
  if (asked.kind === "waiting") return input.inCrewTab ? { kind: "edited" } : { kind: "propose" };
  if (offered) return { kind: "use" };
  return { kind: "told", words: "words" in asked ? asked.words : "" };
}

/** The proposal card tells no crewmate's question: its crew's own cards do. */
const NOBODY_ASKS: ReadonlySet<string> = new Set();

/**
 * What a crewmate runs on, as its login's catalog names it, and its agent's driver: the login it is
 * set on (a proposed one's, `crewAskSeats`: where the agent the Mate named is not signed in, the
 * one it starts on instead), with its model and effort.
 */
function runsOnOf(
  seat: { readonly login: string; readonly model: string | null; readonly effort: string | null },
  providers: Parameters<typeof crewCardJobs>[1],
) {
  const provider = providers.find((candidate) => candidate.instanceId === seat.login);
  return {
    driver: provider?.driver,
    runsOn: crewRunsOn(
      {
        login: { id: seat.login, label: provider?.displayName ?? seat.login },
        model: seat.model,
        effort: seat.effort,
      },
      providers,
    ),
  };
}

/** A proposed crewmate's login, model and effort, its login's default where it names none. */
const memberSeat = (member: Parameters<typeof crewCardJobs>[0][number]) => ({
  login: member.login ?? CREW_DEFAULT_LOGIN,
  model: member.model ?? null,
  effort: member.effort ?? null,
});

/**
 * Who the proposal card's line-up seats: the standing crew it offers as the Crew tab's card seats
 * it (`crewCardSeats`), each at what it is at; else the crew it proposes, at rest. Under each name
 * it says what that crewmate runs on (`crewRunsOnNote`), before the press that starts it.
 */
export function crewProposalSeats(input: {
  /** The standing crew the card offers; `null` while it proposes one. */
  readonly standing: {
    readonly crewmates: ReadonlyArray<Crewmate>;
    /** Whose turn runs now (`crewCardSeats`). */
    readonly working: ReadonlySet<string>;
  } | null;
  readonly members: ReadonlyArray<CrewMemberSpec>;
  readonly mateTint: MateTintId | undefined;
  /** The Mate's logins and their catalogs, which name each model and effort. */
  readonly providers: Parameters<typeof crewCardJobs>[1];
}): ReadonlyArray<CrewLineUpSeat> {
  const { standing, providers } = input;
  if (standing !== null)
    return crewCardSeats({
      crewmates: standing.crewmates,
      members: [],
      working: standing.working,
      asks: NOBODY_ASKS,
    }).map((seat) => {
      const crewmate = standing.crewmates.find((row) => row.handle === seat.handle);
      return crewmate === undefined
        ? seat
        : {
            ...seat,
            note: crewRunsOnNote(
              runsOnOf(
                { login: crewmate.login.id, model: crewmate.model, effort: crewmate.effort },
                providers,
              ).runsOn,
            ),
          };
    });
  const tints = crewTints(input.members, input.mateTint);
  return input.members.map((member) => ({
    handle: member.handle,
    name: member.displayName,
    tint: member.tint ?? tints.get(member.handle) ?? "slate",
    kind: member.kind,
    state: "idle",
    note: crewRunsOnNote(runsOnOf(memberSeat(member), providers).runsOn),
  }));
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
      const { driver, runsOn } = runsOnOf(memberSeat(member), providers);
      return [member.handle, { text: member.job.trim(), driver, runsOn: crewRunsOnLine(runsOn) }];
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
  | { readonly kind: "edit"; readonly reason: string }
  /** The Mate has no place for a builder at all: nothing on the card makes one. */
  | { readonly kind: "nowhere"; readonly reason: string };

const CREW_CARD_WORDS = {
  chooseWhere: "Choose where each builder works: Edit",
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
  const named = ask.name === undefined ? crew : { ...crew, name: ask.name };
  return withBuildersPlaced(withBrief(named, goal.title, goal.text), input.places);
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
  /** The card's conversation and the item it stands in (`crewRunFrom`). */
  readonly from: ReturnType<typeof crewRunFrom>;
}): CrewCardStart {
  const { ask } = input;
  const definition = withBuildersPlaced(input.definition, input.places);
  if (unplacedBuilders(definition).length > 0) {
    if (input.places.devHosts.length + (input.places.pools ?? []).length === 0) {
      return { kind: "nowhere", reason: CREW_TASK_WORDS.nowhereToBuild };
    }
    return { kind: "edit", reason: CREW_CARD_WORDS.chooseWhere };
  }
  const { from } = input;
  const hasLead = definition.members.some((member) => member.kind === "lead");
  if (!hasLead) return { kind: "ready", definition, apply: { _tag: "apply", from } };
  const source = {
    key: ask.key,
    from,
    ...(ask.draft === undefined || ask.draft === "main" ? {} : { draft: ask.draft }),
  };
  const apply = crewSetupApply(source, { _tag: "start", ...input.options });
  return { kind: "ready", definition, apply: { ...apply, from } };
}

/**
 * How the card's Create crew writes its crew: under the id it holds only where that crew stands
 * (applied); any other crew is new, and the Mate names it. The id the card holds for a Mate with no
 * crew standing is a placeholder the Mate's view names, which can be a removed crew's, and a write
 * naming a removed crew is refused.
 */
export const crewCardWrite = (status: "off" | "none" | "applied" | null): "named" | "new" =>
  status === "applied" ? "named" : "new";

/**
 * The line under the card's head: where its own Create crew would build (`crewDraftLine`), said
 * only while it can still be pressed. A card whose crew is created has no press, and its crew's
 * runs say where they build themselves, so it has no line.
 */
export const crewCardLine = (state: AskState, draft: CrewDraftLine | null): string | undefined =>
  state.kind === "waiting" ? draft?.words : undefined;
