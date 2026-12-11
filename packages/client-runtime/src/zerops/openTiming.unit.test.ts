import { expect, it } from "vite-plus/test";
import { OPEN_TIMING_START, openStep, type OpenMark, type OpenRecord } from "./openTiming.ts";

const A = { environmentId: "e1", threadId: "a" };
const B = { environmentId: "e1", threadId: "b" };
const C = { environmentId: "e1", threadId: "c" };
const D = { environmentId: "e2", threadId: "d" };
const linked = (environmentId: string, projectId: string): OpenMark => ({
  kind: "connected",
  environmentId,
  orgId: "o1",
  projectId,
});

/** The opens a page's marks finish, each mark at its instant. */
function told(marks: ReadonlyArray<readonly [OpenMark, number]>): ReadonlyArray<OpenRecord> {
  let state = OPEN_TIMING_START;
  const records: OpenRecord[] = [];
  for (const [mark, at] of marks) {
    const next = openStep(state, mark, at);
    state = next.state;
    if (next.told !== null) records.push(next.told);
  }
  return records;
}

// witness: packages/client-runtime/src/zerops/openTiming.ts | state.linked.has(environmentId) ? "held" : state.reached.has(environmentId) ? "back" : "first"; → state.reached.has(environmentId) ? "back" : "first";
it("ZV-OPENKIND: An open is timed from the page's start or its route change to its messages' first paint, cold or warm for the page's own conversation, held, back or first in the page as its Mate is linked, was linked or never was, with the ticket, dial and synchronized history it waited on, 0 when reached before; breaks: HQ's open p50 and p90 by kind mix a held switch with a first link", () => {
  expect(
    told([
      [{ kind: "page", load: "cold", at: A }, 30],
      [{ kind: "ticket", environmentId: "e1" }, 900],
      [linked("e1", "p1"), 1400],
      [{ kind: "synchronized", ...A }, 2100],
      [{ kind: "paint", ...A }, 3815],
      [{ kind: "route", at: B }, 5000],
      [{ kind: "paint", ...B }, 5123],
      [{ kind: "route", at: null }, 6000],
      [{ kind: "disconnected", environmentId: "e1" }, 7000],
      [{ kind: "route", at: C }, 8000],
      [{ kind: "ticket", environmentId: "e1" }, 8100],
      [linked("e1", "p1"), 8400],
      [{ kind: "paint", ...C }, 8627],
      [{ kind: "route", at: D }, 9000],
      [linked("e2", "p2"), 9900],
      [{ kind: "synchronized", ...D }, 10_100],
      [{ kind: "paint", ...D }, 10_194],
    ]),
  ).toEqual([
    {
      orgId: "o1",
      projectId: "p1",
      kind: "cold",
      ms: 3815,
      ticketMs: 900,
      dialMs: 1400,
      syncMs: 2100,
    },
    { orgId: "o1", projectId: "p1", kind: "held", ms: 123, ticketMs: 0, dialMs: 0 },
    { orgId: "o1", projectId: "p1", kind: "back", ms: 627, ticketMs: 100, dialMs: 400 },
    { orgId: "o1", projectId: "p2", kind: "first", ms: 1194, dialMs: 900, syncMs: 1100 },
  ]);
  expect(
    told([
      [{ kind: "page", load: "warm", at: A }, 10],
      [linked("e1", "p1"), 700],
      [{ kind: "paint", ...A }, 2010],
    ]),
  ).toEqual([{ orgId: "o1", projectId: "p1", kind: "warm", ms: 2010, dialMs: 700 }]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | if (mate === undefined || ms > OPEN_MAX_MS) return { state: done, told: null }; → if (mate === undefined) return { state: done, told: null };
it("ZV-OPENDROP: An open is told only when its own conversation paints in sight, within ten minutes, of a Mate the page linked: a hidden page, a route away, another conversation's paint or a repeated route of the same conversation tell nothing or restart nothing; breaks: a background tab or a stray paint reads as a slow or a fast open", () => {
  expect(
    told([
      [{ kind: "page", load: "cold", at: null }, 0],
      [linked("e1", "p1"), 50],
      [{ kind: "route", at: A }, 100],
      [{ kind: "hidden" }, 200],
      [{ kind: "paint", ...A }, 300],
      [{ kind: "route", at: B }, 1000],
      [{ kind: "paint", ...A }, 1010],
      [{ kind: "route", at: null }, 1020],
      [{ kind: "paint", ...B }, 1030],
      [{ kind: "route", at: C }, 2000],
      [{ kind: "paint", ...C }, 602_001],
      [{ kind: "route", at: D }, 700_000],
      [{ kind: "paint", ...D }, 700_100],
    ]),
  ).toEqual([]);
  expect(
    told([
      [{ kind: "page", load: "cold", at: null }, 0],
      [linked("e1", "p1"), 50],
      [{ kind: "route", at: A }, 100],
      [{ kind: "route", at: A }, 400],
      [{ kind: "paint", ...A }, 500],
    ]),
  ).toEqual([{ orgId: "o1", projectId: "p1", kind: "held", ms: 400, ticketMs: 0, dialMs: 0 }]);
});
