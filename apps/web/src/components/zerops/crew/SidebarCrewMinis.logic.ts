/** The menu's mini faces from a Mate's Crew standing. */
import {
  crewRunStanding,
  type CrewOverviewStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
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
}

export type CrewMini = CrewOverviewStanding["minis"][number];

export interface CrewRowFacts {
  /** Up to 4 shown whole, the rest as "+N" (5 or fewer: all whole). */
  readonly minis: ReadonlyArray<CrewMini>;
  readonly more: number;
  /** A crewmate folded into "+N" needs the viewer: the "+N" wears the need's mark. */
  readonly moreNeeds: boolean;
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
  /** The crew's whole state in words, for the Mate row's accessible name. */
  readonly words: string;
}

/** What the menu draws. */
export function crewRowFacts(read: CrewRowRead): CrewRowFacts | undefined {
  const { crew, current, mine } = read;
  if (crew === null) return undefined;
  const standing = crewRunStanding({ overview: crew, current, mine }, null);
  if (standing === undefined) return undefined;
  return {
    minis: standing.minis,
    more: standing.more,
    moreNeeds: standing.moreNeeds,
    known: standing.known,
    asks: standing.need?.kind === "ask",
    words: standing.words,
  };
}
