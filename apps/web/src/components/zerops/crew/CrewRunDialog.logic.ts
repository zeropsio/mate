/**
 * The run dialog's choices (PRD §4.8) — *Let the crew work on its own*: what happens to a finished
 * piece of work, and whether crewmates may show their work at the Mate's dev address. A run has no
 * spend or time limit; it stops at the plan's usage its start sets (`crewUsageStop`), and
 * whether its lead asks first is the crew's own setting. Every later run starts from the last one's
 * choices.
 */
import { crewDefaultLanding } from "@t3tools/client-runtime/zerops/crew/crewLanding";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewUsageStop } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_RUN_WORDS, crewLandingWords } from "@t3tools/client-runtime/zerops/crew/phrases";

import type {
  CrewCommand,
  CrewLandingMode,
  CrewRun,
  CrewRunDraftKey,
  CrewRunFrom,
} from "@t3tools/contracts";

export interface CrewRunDraft {
  readonly landing: CrewLandingMode;
  readonly devGrant: boolean;
}

/** Who may land in this crew: the lead only with a lead, the check only without one. */
function crewLandingModes(hasLead: boolean): ReadonlyArray<CrewLandingMode> {
  return hasLead ? ["person", "lead"] : ["person", "check"];
}

/** "When a piece is done": each choice, and the line under it. */
export function crewLandingOptions(
  hasLead: boolean,
  mateName: string,
): ReadonlyArray<{
  readonly mode: CrewLandingMode;
  readonly label: string;
  readonly line: string;
}> {
  return crewLandingModes(hasLead).map((mode) => ({ mode, ...crewLandingWords(mode, mateName) }));
}

/**
 * The dialog's choices as it opens: the last run's, else the crew's default landing
 * (`crewDefaultLanding`: the lead lands with a lead, the person without one).
 */
export function crewRunDraft(lastRun: CrewRun | null, hasLead: boolean): CrewRunDraft {
  const landing = crewDefaultLanding(hasLead);
  if (lastRun === null) return { landing, devGrant: false };
  const { options } = lastRun;
  return {
    landing: crewLandingModes(hasLead).includes(options.landing) ? options.landing : landing,
    devGrant: options.devGrant,
  };
}

/**
 * Why Start can't start the run yet, in the person's words, said beside it; `null` once it can: a
 * crew not read yet, and a crewmate whose plan is used up (`crewPlanUsedUp`, in its words).
 */
export function crewStartBlocker(current: boolean, planUsedUp: string | null): string | null {
  if (!current) return CREW_RUN_WORDS.reading;
  if (planUsedUp !== null) return planUsedUp;
  return null;
}

/** The dialog's *Start*: the crew's usage stop (`crewUsageStop`) with the choices made here. */
export function crewStartCommand(
  draft: CrewRunDraft,
  meter: CrewMeter,
): Extract<CrewCommand, { readonly _tag: "start" }> {
  return {
    _tag: "start",
    stopAtUsagePercent: crewUsageStop(meter),
    landing: draft.landing,
    devGrant: draft.devGrant,
  };
}

/** The card a run starts from: its name, the conversation it stands in and the Draft it names. */
export interface CrewRunSource {
  readonly key: string;
  readonly from: CrewRunFrom;
  readonly draft?: CrewRunDraftKey | undefined;
  /**
   * Where the card chose its Draft itself, the conversation's own (`crewRunBase`), what it says
   * of it ("Builds in Draft · First page"): the dialog offers main instead.
   */
  readonly orMain?: string | undefined;
}

/**
 * Where a run started anywhere but on a card comes from — the Crew tab, the lead's plan, a Finish
 * for a run no card named: the Mate's main conversation, which the run reports to as it ends;
 * none while it has none, and the run's report then goes nowhere.
 */
export const crewRunFromMain = (main: string | undefined): CrewRunFrom | undefined =>
  main === undefined ? undefined : { conversationId: main };

/** A card's press: the run names its card and works in the card's Draft, or on main if picked. */
export const crewStartFromCard = <C extends Extract<CrewCommand, { readonly _tag: "start" }>>(
  start: C,
  { key, from, draft, orMain }: CrewRunSource,
  onMain = false,
) => ({
  ...start,
  ask: key,
  from,
  ...(draft === undefined || (onMain && orMain !== undefined) ? {} : { draft }),
});
