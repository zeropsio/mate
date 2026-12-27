/** A Mate's crews in the menu, from its crews' standing. */
import { crewLights, type CrewLightsModel } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewPulsePaused } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import {
  crewPiecesCounted,
  crewRunStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewsSaid } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewStatus } from "@t3tools/contracts";
import type { CrewDigest } from "@t3tools/shared/mateLink";

/**
 * A crew handed to the menu instead of HQ's (a harness): its status for the Mate's menu and its
 * digest for the minis.
 */
export interface SidebarCrewRead {
  readonly status: CrewStatus | null;
  readonly crew: CrewDigest | null;
}

/** What a Mate's crew row is read from: HQ's view of it (`MateCrewRead`) or a fixture's. */
export interface CrewRowRead {
  readonly crew: CrewDigest | null;
  /** What the crew does is HQ's answer now; otherwise its faces stand at rest. */
  readonly current: boolean;
  /** Its Mate is the viewer's own (HQ's `waitsOnViewer`): only then does the crew need them. */
  readonly mine: boolean;
  /** Its Mate's name, as its crews' words say them (`crewsSaid`). */
  readonly mateName: string;
}

/** How many crewmates stand by face on a row; the rest are counted. */
const FACES = 6;

export interface CrewRowFacts {
  /**
   * The crew at work, else its first, as lights (`crewLights`), and after them any crewmate of its
   * other crews who works or asks: who works now stands out, and nobody changes place.
   */
  readonly lights: CrewLightsModel;
  /** How far that crew's run is, in pieces; absent with no run, or one of a single piece. */
  readonly progress: { readonly done: number; readonly total: number } | undefined;
  /** Its run is paused: nobody goes on by itself. */
  readonly paused: boolean;
  /**
   * Whether the states are read now: otherwise they stand at rest from memory, and a change is
   * no arrival to greet.
   */
  readonly known: boolean;
  /**
   * Its crew asks the viewer something — something of a crewmate broken, or a question — never
   * finished work to land, which Needs you holds; only under their own Mate. It ranks its Mate among
   * those that ask the viewer.
   */
  readonly asks: boolean;
  /** Its crews in words, as the app bar says them, for the Mate row's accessible name. */
  readonly words: string;
  /**
   * Since when one of its crews works, as its pulse says it (`CrewPulse.since`), while what it does
   * is HQ's answer now; absent while none works. The crew at work comes first in the digest.
   */
  readonly works: string | undefined;
  /** Its crewmates' newest finished message (`CrewDigest.said`): whose, by name, and when. */
  readonly said: CrewRowSaid | undefined;
}

/** A crewmate's newest finished message, as a Mate's row may say it. */
export interface CrewRowSaid {
  readonly name: string;
  readonly words: string;
  readonly at: string;
}

/** What the menu draws. */
export function crewRowFacts(read: CrewRowRead): CrewRowFacts | undefined {
  const { crew, current, mine, mateName } = read;
  if (crew === null) return undefined;
  const standing = crewRunStanding({ overview: crew, current, mine }, null);
  if (standing === undefined) return undefined;
  const crews = current ? (crew.crews ?? []) : [];
  const working = crews.find(({ pulse }) => pulse.kind === "works")?.pulse;
  // The Mate sends the crew at work first; one up next behind another has not begun.
  const runs = crews.filter(({ pulse }) => pulse.kind !== "unknown" && pulse.on !== "crew");
  const run = runs[0];
  const first = new Set(crew.crewmates.map((mate) => mate.handle));
  return {
    lights: crewLights(
      standing.crewmates.filter((mate) => first.has(mate.handle) || mate.state !== "idle"),
      { on: run !== undefined, room: FACES },
    ),
    progress:
      // Several runs at once are no one count: the bar and the card say each.
      runs.length > 1 || run?.progress === undefined
        ? undefined
        : (crewPiecesCounted(run.progress.done, run.progress.total, run.progress.review) ??
          undefined),
    paused: crewPulsePaused(run?.pulse),
    known: standing.known,
    asks: standing.need?.kind === "ask",
    words: crewsSaid(mateName, standing.crewmates),
    works: working?.since,
    said:
      crew.said === undefined
        ? undefined
        : { name: crew.said.name, words: crew.said.words, at: crew.said.at },
  };
}
