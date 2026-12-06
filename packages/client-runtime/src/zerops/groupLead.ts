/**
 * Which face of a project's Mates stands in front, wherever the project's faces are drawn (the
 * menu's project row, the closed menu's tile, the app bar's project mark): one reading per Mate
 * (`leadReading`), the lead of them (`groupLead`), the faces in their places (`clusterFaces`).
 *
 * Pure: no React, no store, no clock.
 */
import { asksPerson, type ThreadStatusKind } from "@t3tools/shared/threadStatus";

/**
 * One Mate's reading for its project's lead, from what its row reads: its activity, whether HQ
 * says it waits on the viewer, whether its crew asks the viewer, and whether it is an automated
 * Mate with no task. Its own question counts only where it waits on the viewer; work waiting to
 * land never does (Review holds it).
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
  readonly waitsOnViewer: boolean;
  readonly crewAsks: boolean;
  /** An automated Mate with no task: at rest, it never outranks another Mate's news. */
  readonly freeAutomated: boolean;
}): LeadReading {
  const { activity } = input;
  const working = activity?.kind === "working";
  return {
    projectId: input.projectId,
    asksViewer:
      (activity !== undefined && asksPerson(activity.kind) && input.waitsOnViewer) ||
      input.crewAsks,
    at: activity?.at,
    working,
    runSince: activity?.runSince,
    waitsForTask: !working && input.freeAutomated,
  };
}

/** One Mate of a group as its lead is chosen: what it asks of the viewer, and when it acted. */
export interface LeadReading {
  readonly projectId: string;
  /**
   * It asks something the viewer can answer — an approval, an input, a plan, its own or its
   * crew's. A colleague's Mate waiting on its person is not this.
   */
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
  /** The asks the viewer can answer, oldest first: the first leads, the rest are "· N more". */
  readonly asks: ReadonlyArray<string>;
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
  const asks = readings
    .filter((reading) => reading.asksViewer)
    .sort((left, right) => timeOf(left.at) - timeOf(right.at))
    .map((reading) => reading.projectId);
  if (asks.length > 0) return { lead: asks[0], asks };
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
  return { lead: lead?.projectId, asks };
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
