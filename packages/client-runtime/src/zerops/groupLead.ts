/**
 * Which face of a project's Mates stands in front, wherever the project's faces are drawn (the
 * menu's project row, the closed menu's tile, the app bar's project mark): one reading per Mate
 * (`leadReading`), the lead of them (`groupLead`), the faces in their places (`clusterFaces`).
 *
 * Pure: no React, no store, no clock.
 */
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

/**
 * One Mate's reading for its project's lead, from what its row reads: its activity, how much of
 * Needs you waits on the reader through it (`needsYou.byMate`), and whether it is an automated
 * Mate with no task.
 */
export function leadReading(input: {
  readonly projectId: string;
  readonly activity:
    | {
        readonly kind: ThreadStatusKind;
        readonly at?: string | undefined;
        readonly runSince?: string | undefined;
      }
    | undefined;
  /** Its Needs-you count (`needsYou.byMate[projectId].count`): its questions, its crew's, its work's. */
  readonly waits: number;
  /** An automated Mate with no task: at rest, it never outranks another Mate's news. */
  readonly freeAutomated: boolean;
}): LeadReading {
  const { activity } = input;
  const working = activity?.kind === "working";
  return {
    projectId: input.projectId,
    asksViewer: input.waits > 0,
    at: activity?.at,
    working,
    runSince: activity?.runSince,
    waitsForTask: !working && input.freeAutomated,
  };
}

/** One Mate of a group as its lead is chosen: what it asks of the viewer, and when it acted. */
export interface LeadReading {
  readonly projectId: string;
  /** Needs you holds something of it for the reader. A colleague's Mate waiting on its person is not this. */
  readonly asksViewer: boolean;
  /** When it last did something (`ZeropsAgentActivity.at`): since when an ask waits. */
  readonly at: string | undefined;
  readonly working: boolean;
  /** When the run it is on started (`runSince`), while it works. */
  readonly runSince: string | undefined;
  /** An automated Mate at rest with no task: it has no news, whatever its last words' time. */
  readonly waitsForTask?: boolean | undefined;
}

interface GroupLead {
  /** Whose face leads the cluster, whose time the row shows and whose words its line says. */
  readonly lead: string | undefined;
  /** The lead waits on the reader: the count beside its line is the application's Needs you less it. */
  readonly asks: boolean;
}

function timeOf(at: string | undefined): number {
  const parsed = at === undefined ? Number.NaN : Date.parse(at);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/**
 * The oldest ask the viewer can answer leads. Then prefer the latest known run start, or the
 * first working Mate in the group's order if no start is known. At rest, prefer the newest words.
 * An automated Mate waiting for a task leads only where no other Mate has words.
 */
export function groupLead(readings: ReadonlyArray<LeadReading>): GroupLead {
  const [oldest] = readings
    .filter((reading) => reading.asksViewer)
    .sort((left, right) => timeOf(left.at) - timeOf(right.at));
  if (oldest !== undefined) return { lead: oldest.projectId, asks: true };
  const newest = (pick: (reading: LeadReading) => number) =>
    readings.reduce<LeadReading | undefined>(
      (best, reading) =>
        pick(reading) > Number.NEGATIVE_INFINITY &&
        (best === undefined || pick(reading) > pick(best))
          ? reading
          : best,
      undefined,
    );
  const working = newest((reading) => (reading.working ? timeOf(reading.runSince) : -Infinity));
  const lead =
    working ??
    readings.find((reading) => reading.working) ??
    newest((reading) => (reading.waitsForTask === true ? -Infinity : timeOf(reading.at))) ??
    newest((reading) => timeOf(reading.at)) ??
    readings[0];
  return { lead: lead?.projectId, asks: false };
}

/** How many faces a group's avatar holds whole; past them, how many more. */
const CLUSTER_ROOM = 3;

/** The faces in a group's avatar: the lead first, then the rest in the group's order. */
export function clusterFaces(
  order: ReadonlyArray<string>,
  lead: string | undefined,
  room = CLUSTER_ROOM,
): { readonly shown: ReadonlyArray<string>; readonly more: number } {
  const led =
    lead === undefined || !order.includes(lead)
      ? order
      : [lead, ...order.filter((projectId) => projectId !== lead)];
  return { shown: led.slice(0, room), more: Math.max(0, led.length - room) };
}
