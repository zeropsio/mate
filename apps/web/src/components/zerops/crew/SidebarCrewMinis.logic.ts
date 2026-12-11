/** The menu's cluster of a Mate's crewmates, from its crews' standing. */
import type { CrewCluster } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewRunStanding } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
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

export interface CrewRowFacts {
  /** Its crews as one cluster (`mateCrews`): three faces, "+N" for the rest, its corner what needs the viewer. */
  readonly cluster: CrewCluster;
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
}

/** What the menu draws. */
export function crewRowFacts(read: CrewRowRead): CrewRowFacts | undefined {
  const { crew, current, mine, mateName } = read;
  if (crew === null) return undefined;
  const standing = crewRunStanding({ overview: crew, current, mine }, null);
  if (standing === undefined) return undefined;
  return {
    cluster: standing.cluster,
    known: standing.known,
    asks: standing.need?.kind === "ask",
    words: crewsSaid(mateName, standing.crewmates),
  };
}
