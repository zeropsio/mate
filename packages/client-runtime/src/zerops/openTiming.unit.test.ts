import { expect, it } from "vite-plus/test";
import {
  makeOpenTiming,
  OPEN_TIMING_START,
  openStep,
  type OpenMark,
  type OpenPlace,
  type OpenRecord,
} from "./openTiming.ts";

const A = { environmentId: "e1", threadId: "a" };
const B = { environmentId: "e1", threadId: "b" };
const C = { environmentId: "e1", threadId: "c" };
const D = { environmentId: "e2", threadId: "d" };
const route = "/_chat/$environmentId/$threadId";
const on = (conversation: typeof A): OpenPlace => ({ route, conversation });
const HOME: OpenPlace = { route: "/_chat/" };
const MATE: OpenPlace = { route: "/_chat/mate/$projectId", leads: true };
const ticket = (environmentId: string, projectId: string): OpenMark => ({
  kind: "ticket",
  environmentId,
  orgId: "o1",
  projectId,
});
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

// witness: packages/client-runtime/src/zerops/openTiming.ts | state.linked.has(environmentId) ? "held" : state.reached.has(environmentId) → state.reached.has(environmentId)
it("ZV-OPENKIND: An open is timed from the page's start or its route change to its messages' first paint, cold or warm for the page's own conversation, held, back or first in the page as its Mate is linked, was linked or never was, with the ticket, dial and synchronized history it waited on, 0 when reached before; breaks: HQ's open p50 and p90 by kind mix a held switch with a first link", () => {
  expect(
    told([
      [{ kind: "page", load: "cold", at: on(A) }, 30],
      [ticket("e1", "p1"), 900],
      [linked("e1", "p1"), 1400],
      [{ kind: "synchronized", ...A }, 2100],
      [{ kind: "paint", ...A }, 3815],
      [{ kind: "route", at: on(B) }, 5000],
      [{ kind: "paint", ...B }, 5123],
      [{ kind: "route", at: HOME }, 6000],
      [{ kind: "disconnected", environmentId: "e1" }, 7000],
      [{ kind: "route", at: on(C) }, 8000],
      [ticket("e1", "p1"), 8100],
      [linked("e1", "p1"), 8400],
      [{ kind: "paint", ...C }, 8627],
      [{ kind: "route", at: on(D) }, 9000],
      [linked("e2", "p2"), 9900],
      [{ kind: "synchronized", ...D }, 10_100],
      [{ kind: "paint", ...D }, 10_194],
    ]),
  ).toEqual([
    {
      orgId: "o1",
      route,
      projectId: "p1",
      kind: "cold",
      ms: 3815,
      ticketMs: 900,
      dialMs: 1400,
      syncMs: 2100,
    },
    { orgId: "o1", route, projectId: "p1", kind: "held", ms: 123, ticketMs: 0, dialMs: 0 },
    { orgId: "o1", route, projectId: "p1", kind: "back", ms: 627, ticketMs: 100, dialMs: 400 },
    { orgId: "o1", route, projectId: "p2", kind: "first", ms: 1194, dialMs: 900, syncMs: 1100 },
  ]);
  expect(
    told([
      [{ kind: "page", load: "warm", at: on(A) }, 10],
      [linked("e1", "p1"), 700],
      [{ kind: "paint", ...A }, 2010],
    ]),
  ).toEqual([{ orgId: "o1", route, projectId: "p1", kind: "warm", ms: 2010, dialMs: 700 }]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | if (ms > OPEN_MAX_MS) return null; →
it("ZV-OPENDROP: An open is told only when its own conversation paints in sight, within ten minutes, of a Mate the page linked: a hidden page, a route away, another conversation's paint or a repeated route of the same conversation tell nothing or restart nothing; breaks: a background tab or a stray paint reads as a slow or a fast open", () => {
  expect(
    told([
      [{ kind: "page", load: "cold", at: HOME }, 0],
      [linked("e1", "p1"), 50],
      [{ kind: "route", at: on(A) }, 100],
      [{ kind: "hidden" }, 200],
      [{ kind: "paint", ...A }, 300],
      [{ kind: "shown" }, 900],
      [{ kind: "route", at: on(B) }, 1000],
      [{ kind: "paint", ...A }, 1010],
      [{ kind: "route", at: HOME }, 1020],
      [{ kind: "paint", ...B }, 1030],
      [{ kind: "route", at: on(C) }, 2000],
      [{ kind: "paint", ...C }, 602_001],
      [{ kind: "route", at: on(D) }, 700_000],
      [{ kind: "paint", ...D }, 700_100],
    ]),
  ).toEqual([]);
  expect(
    told([
      [{ kind: "page", load: "cold", at: HOME }, 0],
      [linked("e1", "p1"), 50],
      [{ kind: "route", at: on(A) }, 100],
      [{ kind: "route", at: on(A) }, 400],
      [{ kind: "paint", ...A }, 500],
    ]),
  ).toEqual([
    { orgId: "o1", route, projectId: "p1", kind: "held", ms: 400, ticketMs: 0, dialMs: 0 },
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | const led = way === null ? null : fromWay(state, way, mark.at); → const led = null;
it("ZV-OPENDOOR: A door pressed for a Mate that is up times its open from the press, through the Mate's page, to its conversation's first paint, first, back or held as its Mate was at the press, with the ticket, dial and synchronized history its page waited on; a conversation of another Mate starts its own open; breaks: a menu open reads as a held switch of a few hundred ms while the person waited for the link", () => {
  expect(
    told([
      [{ kind: "page", load: "cold", at: HOME }, 0],
      [linked("e1", "p1"), 50],
      [{ kind: "door", projectId: "p2" }, 1000],
      [{ kind: "route", at: MATE }, 1010],
      [ticket("e2", "p2"), 1100],
      [linked("e2", "p2"), 1400],
      [{ kind: "synchronized", ...D }, 1450],
      [{ kind: "route", at: on(D) }, 1500],
      [{ kind: "paint", ...D }, 1700],
      [{ kind: "door", projectId: "p1" }, 3000],
      [{ kind: "route", at: MATE }, 3010],
      [{ kind: "route", at: on(A) }, 3200],
      [{ kind: "paint", ...A }, 3300],
      [{ kind: "door", projectId: "p3" }, 4000],
      [{ kind: "route", at: on(B) }, 4100],
      [{ kind: "paint", ...B }, 4150],
      [{ kind: "disconnected", environmentId: "e2" }, 4500],
      [{ kind: "door", projectId: "p2" }, 5000],
      [{ kind: "route", at: MATE }, 5010],
      [ticket("e2", "p2"), 5050],
      [linked("e2", "p2"), 5300],
      [{ kind: "route", at: on(D) }, 5400],
      [{ kind: "paint", ...D }, 5600],
    ]),
  ).toEqual([
    {
      orgId: "o1",
      route,
      projectId: "p2",
      kind: "first",
      ms: 700,
      ticketMs: 100,
      dialMs: 400,
      syncMs: 450,
    },
    { orgId: "o1", route, projectId: "p1", kind: "held", ms: 300, ticketMs: 0, dialMs: 0 },
    { orgId: "o1", route, projectId: "p1", kind: "held", ms: 50, ticketMs: 0, dialMs: 0 },
    { orgId: "o1", route, projectId: "p2", kind: "back", ms: 600, ticketMs: 50, dialMs: 300 },
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | return { state: { ...state, open: { ...open, paintAt: now } }, told: null }; → return { state: { ...state, open: null }, told: null };
it("ZV-OPENEARLY: Words painted before the page knew whose conversation it is are told once a ticket names its Mate, timed to their paint and from the press or the address that led there, and without a project when none ever does; breaks: the fastest openings, whose words come before the link, are told nowhere", () => {
  expect(
    told([
      [{ kind: "page", load: "warm", at: MATE }, 5],
      [{ kind: "route", at: on(A) }, 300],
      [{ kind: "paint", ...A }, 420],
      [ticket("e1", "p1"), 700],
      [linked("e1", "p1"), 900],
      [{ kind: "door", projectId: "p2" }, 2000],
      [{ kind: "route", at: MATE }, 2010],
      [{ kind: "route", at: on(D) }, 2100],
      [{ kind: "paint", ...D }, 2150],
      [{ kind: "route", at: HOME }, 2500],
    ]),
  ).toEqual([
    { orgId: "o1", route, projectId: "p1", kind: "warm", ms: 420 },
    { orgId: null, route, kind: "first", ms: 150 },
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | ? a.route === b.route && a.path === b.path → ? a.route === b.route
it("ZV-OPENTWO: Another page of the same route starts an opening of its own, and the same address with another search does not; breaks: going from one project to the next is told nowhere", () => {
  const of = (group: string): OpenPlace => ({
    route: "/_chat/group/$groupId/settings",
    path: group,
  });
  expect(
    told([
      [{ kind: "page", load: "cold", at: of("/group/a/settings") }, 0],
      [{ kind: "words", route: of("").route }, 700],
      [{ kind: "route", at: of("/group/a/settings") }, 1000],
      [{ kind: "words", route: of("").route }, 1100],
      [{ kind: "route", at: of("/group/b/settings") }, 2000],
      [{ kind: "words", route: of("").route }, 2090],
    ]).map(({ kind, ms }) => [kind, ms]),
  ).toEqual([
    ["cold", 700],
    ["first", 90],
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | projectId: place.projectId ?? null → projectId: null
it("ZV-OPENOWN: A Mate's own page gives its start and its wait to that Mate's conversation alone, whether an address, a press or a link led there, and signing in ends what was timed; breaks: minutes on a stopped Mate's page, or spent typing a password, are told as an overview that opened slowly", () => {
  const mateOf = (projectId: string): OpenPlace => ({
    ...MATE,
    path: `/mate/${projectId}`,
    projectId,
  });
  expect(
    told([
      [{ kind: "page", load: "cold", at: mateOf("p1") }, 0],
      [{ kind: "route", at: HOME }, 180_000],
      [{ kind: "words", route: HOME.route }, 180_200],
      [{ kind: "organization", orgId: "o1" }, 180_300],
      [{ kind: "menu", orgId: "o1" }, 180_300],
      [{ kind: "route", at: mateOf("p2") }, 190_000],
      [ticket("e2", "p2"), 190_100],
      [linked("e2", "p2"), 190_400],
      [{ kind: "route", at: on(D) }, 190_500],
      [{ kind: "paint", ...D }, 190_700],
      [{ kind: "route", at: HOME }, 200_000],
      [{ kind: "sign-in" }, 200_100],
      [{ kind: "words", route: HOME.route }, 250_000],
    ]).map(({ kind, ms, ticketMs, dialMs }) => [kind, ms, ticketMs, dialMs]),
  ).toEqual([
    ["first", 200, undefined, undefined],
    ["first", 700, 100, 400],
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | if (open.place.route !== mark.route) return same; →
it("ZV-OPENPAGE: A page that is no conversation is timed to its own words, cold or warm as the document, held once its organization's menu stands, first or back when another organization is shown, with when the app could draw, the menu stood and which part of the page stood last; breaks: only conversations are measured and an overview that grows slow is seen by nobody", () => {
  const SETTINGS: OpenPlace = { route: "/settings/team" };
  expect(
    told([
      [{ kind: "page", load: "cold", at: HOME }, 20],
      [{ kind: "draw" }, 400],
      [{ kind: "organization", orgId: "o1" }, 600],
      [{ kind: "words", route: SETTINGS.route }, 650],
      [{ kind: "menu", orgId: "o1" }, 900],
      [{ kind: "words", route: HOME.route, last: "project-spend" }, 1500],
      [{ kind: "route", at: SETTINGS }, 2000],
      [{ kind: "words", route: SETTINGS.route }, 2080],
      [{ kind: "organization", orgId: "o2" }, 3000],
      [{ kind: "menu", orgId: "o2" }, 3400],
      [{ kind: "words", route: SETTINGS.route }, 3500],
      [{ kind: "organization", orgId: "o1" }, 4000],
      [{ kind: "words", route: SETTINGS.route }, 4100],
    ]),
  ).toEqual([
    {
      orgId: "o1",
      route: HOME.route,
      kind: "cold",
      ms: 1500,
      drawMs: 400,
      menuMs: 900,
      last: "project-spend",
    },
    { orgId: "o1", route: SETTINGS.route, kind: "held", ms: 80, drawMs: 0, menuMs: 0 },
    { orgId: "o2", route: SETTINGS.route, kind: "first", ms: 500, drawMs: 0, menuMs: 400 },
    { orgId: "o1", route: SETTINGS.route, kind: "back", ms: 100, drawMs: 0, menuMs: 0 },
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | if (state.hidden) return { open: null, way: null }; →
it("ZV-OPENHIDDEN: A page out of sight starts no opening, whether it was loaded there, went there or changed its route there; one starts again once it is seen; breaks: a tab opened in the background is told as an opening of minutes", () => {
  expect(
    told([
      [{ kind: "hidden" }, 0],
      [{ kind: "page", load: "cold", at: HOME }, 10],
      [{ kind: "route", at: { route: "/usage" } }, 100],
      [{ kind: "shown" }, 90_000],
      [{ kind: "words", route: "/usage" }, 90_010],
      [{ kind: "route", at: HOME }, 91_000],
      [{ kind: "words", route: HOME.route }, 91_050],
    ]),
  ).toEqual([{ orgId: null, route: HOME.route, kind: "first", ms: 50 }]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | ask.at >= from && ask.at <= to → ask.at <= to
it("ZV-OPENASKS: An opening counts what was asked of HQ, Zerops, a Mate and the web between its start and its words, one the browser reports only afterwards included; breaks: a page that asks ever more before its words looks the same in HQ's line", () => {
  let now = 0;
  const waiting: Array<() => void> = [];
  const timing = makeOpenTiming(
    () => now,
    (then) => void waiting.push(then),
  );
  const heard: unknown[] = [];
  timing.tell(({ hqAsks, zeropsAsks, mateAsks, files }) =>
    heard.push([hqAsks, zeropsAsks, mateAsks, files]),
  );
  timing.mark({ kind: "page", load: "cold", at: HOME });
  now = 100;
  timing.asked("hq", 3);
  now = 200;
  timing.mark({ kind: "words", route: HOME.route });
  now = 250;
  timing.asked("hq");
  timing.asked("file", 1, 150);
  waiting.shift()?.();
  now = 1000;
  timing.mark({ kind: "route", at: { route: "/usage" } });
  timing.asked("zerops", 2);
  timing.asked("mate");
  timing.mark({ kind: "words", route: "/usage" });
  waiting.shift()?.();
  expect(heard).toEqual([
    [3, 0, 0, 1],
    [0, 2, 1, 0],
  ]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | ? Math.min(sum + ask.times, COUNT_MAX) → ? sum + ask.times
it("ZV-OPENMOST: A count is told at the most HQ takes, however many questions were asked; breaks: HQ closes the socket on the page's own measurement and the page loses its live data", () => {
  const timing = makeOpenTiming(
    () => 5,
    (then) => then(),
  );
  const heard: number[] = [];
  timing.tell(({ hqAsks }) => heard.push(hqAsks));
  timing.mark({ kind: "page", load: "cold", at: HOME });
  timing.asked("hq", 99_999);
  timing.asked("hq", 99_999);
  timing.mark({ kind: "words", route: HOME.route });
  expect(heard).toEqual([100_000]);
});

// witness: packages/client-runtime/src/zerops/openTiming.ts | mark.load, mark.start ?? 0) → mark.load, 0)
it("ZV-OPENPASSEDOVER: A page that took the place of one the person already waited on is timed from that one's start; breaks: the first load after a deploy reads faster than it was.", () => {
  const [open] = told([
    [{ kind: "page", load: "cold", at: on(A), start: -140 }, 30],
    [ticket("e1", "p1"), 100],
    [{ kind: "paint", ...A }, 400],
  ]);
  expect(open).toMatchObject({ kind: "cold", ms: 540, ticketMs: 240 });
});
