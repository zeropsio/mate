import type { TimelineRowsInput } from "./input";
import type { MessagesTimelineRow } from "./row";

/** The line where earlier turns not loaded yet stand, after rows kept from them on their own. */
export const EARLIER_SEAM_ID = "seam:earlier";

function localDayKey(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/**
 * A quiet stretch of the conversation this long draws a time line: minutes
 * apart are one conversation, and a line between them split it in pieces.
 */
const IDLE_SEAM_MS = 60 * 60 * 1000;

/** Writes the lines of time before the rows they date, in the order the rows are drawn. */
export interface SeamWriter {
  readonly before: (at: string, id: string, flow?: boolean) => void;
  /** When what was drawn last ended: the next line of time counts from it. */
  readonly ended: (at: string | null) => void;
}

export function seamWriter(
  rows: MessagesTimelineRow[],
  input: Pick<TimelineRowsInput, "newSince" | "earlierFrom">,
): SeamWriter {
  let lastDay: string | null = null;
  let lastEnd: string | null = null;
  const newSinceMs = input.newSince ? Date.parse(input.newSince) : NaN;
  let newSinceDrawn = !Number.isFinite(newSinceMs);
  const earlierFromMs = input.earlierFrom ? Date.parse(input.earlierFrom) : NaN;
  let earlierPlaced = !Number.isFinite(earlierFromMs);
  const before = (at: string, id: string, flow = false) => {
    if (!earlierPlaced && Date.parse(at) >= earlierFromMs) {
      // Rows before the loaded turns were kept from earlier ones on their own: the line stands
      // where those turns go, in time order, and loads them.
      if (rows.some((row) => row.kind !== "seam")) {
        rows.push({
          kind: "seam",
          id: EARLIER_SEAM_ID,
          createdAt: input.earlierFrom!,
          seam: "earlier",
        });
      }
      earlierPlaced = true;
    }
    const day = localDayKey(at);
    const atMs = Date.parse(at);
    const endMs = lastEnd === null ? NaN : Date.parse(lastEnd);
    // The conversation is dated at its top; after that a line stands only
    // where an hour or a day passed — the day where a new one began, else the
    // time. Midnight between two messages minutes apart is no reason for one.
    const quiet =
      !Number.isFinite(endMs) || (Number.isFinite(atMs) && atMs - endMs >= IDLE_SEAM_MS);
    if (quiet && day !== null && day !== lastDay) {
      rows.push({
        kind: "seam",
        id: `seam:day:${day}`,
        createdAt: at,
        seam: "day",
        ...(flow ? { flow: true as const } : {}),
      });
      lastDay = day;
    } else if (quiet && Number.isFinite(endMs)) {
      rows.push({
        kind: "seam",
        id: `seam:gap:${id}`,
        createdAt: at,
        seam: "gap",
        ...(flow ? { flow: true as const } : {}),
      });
    }
    if (!newSinceDrawn && Number.isFinite(atMs) && atMs > newSinceMs) {
      rows.push({ kind: "seam", id: "seam:new", createdAt: input.newSince!, seam: "new" });
      newSinceDrawn = true;
    }
  };
  return {
    before,
    ended: (at) => {
      lastEnd = at;
    },
  };
}
