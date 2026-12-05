/** The menu's mini faces and review links from a Mate's Crew standing. */
import { crewTaskReviewable } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewRunStanding,
  type CrewOverviewStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { CrewStatus, EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { CrewDigest, OverviewLogins } from "@t3tools/shared/mateLink";

/**
 * A crew handed to the menu instead of HQ's (a harness): its status for the Mate's menu, its
 * digest for the minis, whose its logins are, and — for its Review items — the Mate's
 * environment.
 */
export interface SidebarCrewRead {
  readonly status: CrewStatus | null;
  readonly crew: CrewDigest | null;
  readonly logins: OverviewLogins;
  readonly environmentId?: EnvironmentId | undefined;
}

/** What a Mate's crew row is read from: HQ's view of it (`MateCrewRead`) or a fixture's. */
export interface CrewRowRead {
  readonly crew: CrewDigest | null;
  readonly logins: OverviewLogins;
  /** What the crew does is HQ's answer now; otherwise its faces stand at rest. */
  readonly current: boolean;
  /** The Mate's environment, where its crew's review opens. */
  readonly environmentId: EnvironmentId | undefined;
  /** Its Mate is the viewer's own (HQ's `waitsOnViewer`): only then does the crew need them. */
  readonly mine: boolean;
  /** Who is looking, for whose a crewmate's login is. */
  readonly viewerSubject: ZeropsUserId | undefined;
}

export type CrewMini = CrewOverviewStanding["minis"][number];

export interface CrewReviewItem {
  /** `crew:<environmentId>:<taskId>` */
  readonly key: string;
  readonly target: {
    readonly kind: "crew-task";
    readonly environmentId: EnvironmentId;
    readonly taskId: string;
  };
  readonly title: string;
  readonly crewmate: {
    readonly name: string;
    readonly tint: MateTintId;
    readonly shape: MateShapeId;
  };
}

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
   * finished work to land, which Review holds; only under their own Mate. It ranks its Mate among
   * those that ask the viewer.
   */
  readonly asks: boolean;
  /** Finished work the viewer may land from here, for the project's Review tag. */
  readonly reviews: ReadonlyArray<CrewReviewItem>;
  /** The crew's whole state in words, for the Mate row's accessible name. */
  readonly words: string;
}

/** What the menu draws and where the viewer can open a review. */
export function crewRowFacts(read: CrewRowRead): CrewRowFacts | undefined {
  const { crew, current, mine, environmentId } = read;
  if (crew === null) return undefined;
  const standing = crewRunStanding({ overview: crew, current, mine }, null);
  if (standing === undefined) return undefined;
  const reviewable = crewTaskReviewable(crew, read.logins, read.viewerSubject);
  const reviews =
    environmentId === undefined
      ? []
      : standing.ready
          .filter((task) => reviewable(task.id))
          .map((task): CrewReviewItem => ({
            key: `crew:${environmentId}:${task.id}`,
            target: { kind: "crew-task", environmentId, taskId: task.id },
            title: task.words,
            crewmate: { name: task.seat.name, tint: task.seat.tint, shape: task.seat.shape },
          }));
  return {
    minis: standing.minis,
    more: standing.more,
    moreNeeds: standing.moreNeeds,
    known: standing.known,
    asks: standing.need?.kind === "ask",
    reviews,
    words: standing.words,
  };
}
