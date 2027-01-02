import { readyNext, failedNext } from "../__fixtures__/nextRelease.ts";
import { expect, it } from "vite-plus/test";

import { mateBarRelease } from "../mateBar.ts";
import { phaseTips } from "./changeCard.ts";
import { suggestedChoice } from "./mergeAsk.ts";
import {
  mergedGateOf,
  mergedGateRuns,
  mergedGateView,
  releaseCardLine,
  releaseCardLineFor,
  sentStands,
  type MergedGateReader,
} from "./mergedGate.ts";

/** The reader's clock: two days after Production's v0.4.1 landed. */
const NOW = Date.parse("2026-12-03T10:00:00Z");
const READS = { clock: "24-hour", nowMs: NOW } as const;

const open = {
  known: true,
  merged: true,
  reading: false,
  mayRelease: true,
  suggestion: "v1.0.0",
  fromRoot: false,
  next: readyNext,
};
const wentLive = { tag: "v0.9.0", at: "2026-12-03T08:00:00Z" };
const landed = {
  ...readyNext,
  word: "nothing",
  label: "Nothing new to release",
  wentLive,
  tag: wentLive.tag,
  may: [],
};
const running = {
  ...readyNext,
  word: "releasing",
  label: "Releasing v1.0.0",
  tag: "v1.0.0",
  moving: true,
  wentLive,
  may: [],
};
const viewOf = (state: ReturnType<typeof mergedGateOf>) => mergedGateView(state, NOW, "24-hour");

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | next: review ? release.suggestion : null, → next: review ? next.tag : null,
it("WSA198: A failure opens its log and only an allowed review of the suggested tag", () => {
  const view = (may: typeof readyNext.may | []) =>
    viewOf(mergedGateOf({ ...open, next: { ...failedNext, may } }, undefined));
  expect(view(readyNext.may)?.presses.map((p) => p.label)).toEqual(["See why", "Release v1.0.0…"]);
  expect(view([])?.presses.map((p) => p.press)).toEqual(["log"]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | const runs = next.wentLive?.tag ?? null; → const runs = next.tag ?? null;
it("WSA-RUNS-ONCE: Only a verified previous release appears beside a moving or failed release", () => {
  const going = mergedGateOf({ ...open, next: running }, undefined);
  expect(mergedGateRuns(going)).toBe(wentLive.tag);
  expect(viewOf(going)).toMatchObject({
    detail: "Your users stay on v0.9.0 until it's live.",
    pill: { pulse: true, press: "log" },
  });
  expect(
    viewOf(
      mergedGateOf(
        { ...open, next: { ...failedNext, wentLive: { ...wentLive, tag: "v0.8.0" } } },
        undefined,
      ),
    )?.detail,
  ).toContain("Production still runs v0.8.0.");
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | next.word === "unknown" ? { unknown: true as const } : {} → {}
it("WSA-NOTKNOWNGATE: The pill and card keep an unknown deploy distinct from a failure", () => {
  const next = {
    ...failedNext,
    word: "unknown",
    label: "Deploy status unknown for v0.9.0",
    tone: "warning",
    may: [],
  } as const;
  const gate = mergedGateOf({ ...open, next }, undefined);
  expect(viewOf(gate)?.pill?.word).toBe("Deploy status unknown");
  expect(releaseCardLine(gate, READS)?.who).toBe(next.label);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | const RELEASED_FOR_MS = 24 * 60 * 60 * 1000; → const RELEASED_FOR_MS = 60 * 60 * 1000;
it("WSA203: A recent success uses the local clock for one day and counts only its own live members", () => {
  const state = (tag: string) =>
    mergedGateOf(
      { ...open, next: landed },
      { live: { ...wentLive, tag }, phases: { making: [], checked: [], live: ["c:1"] } },
    );
  const gate = state(wentLive.tag);
  expect(viewOf(gate)?.detail).toMatch(/^v0.9.0 went live .+, and nothing was merged since\.$/);
  expect(mateBarRelease(gate, viewOf(gate), {})?.look).toBe("released");
  expect(mateBarRelease(gate, mergedGateView(gate, NOW + 86400000, "24-hour"), {})?.look).toBe(
    "current",
  );
  expect(state("v0.8.0")).toMatchObject({ count: 0 });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (next === undefined) → if (next === undefined || !work)
it("WSA-WORKFIRST: Navigation alone supplies the headline and only a known action opens a review", () => {
  const next = {
    ...readyNext,
    word: "future",
    label: "Later",
    line: "Wait.",
    may: [{ act: "future" }],
  };
  expect(viewOf(mergedGateOf({ ...open, next }, undefined))).toMatchObject({
    head: "Later",
    detail: "Wait.",
    presses: [],
  });
  expect(viewOf(mergedGateOf({ ...open, next: undefined }, undefined))).toMatchObject({
    head: "Checking what can be released…",
    presses: [],
  });
  expect(viewOf(mergedGateOf({ ...open, next: undefined, known: false }, undefined))).toBeNull();
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (first && gate.first.kind === "yours") → if (first)
it("WSA-FIRSTRELEASE: The first release opens only with permission and names known releasers in HQ order", () => {
  const next = {
    ...readyNext,
    word: "first_ready",
    people: [{ id: "u2" }, { id: "u1" }],
    line: "Someone with permission can put it live.",
    may: [{ act: "put_live", not: "limited" }],
  };
  const read = (reader?: MergedGateReader) =>
    viewOf(mergedGateOf({ ...open, next }, undefined, reader));
  expect(read()).toMatchObject({ detail: next.line, presses: [] });
  expect(read({ id: "u3", nameOf: (id) => id })?.detail).toBe("u2 or u1 can put it live.");
  const allowed = { ...next, may: [{ act: "put_live" }] };
  expect(viewOf(mergedGateOf({ ...open, next: allowed }, undefined))?.presses[0]?.press).toBe(
    "setUp",
  );
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | empty: !release.reading && !release.merged → empty: !release.merged
it("WSA-FIRST-UNREAD: Put live is no empty offer while what is merged is unread", () => {
  const next = { ...readyNext, word: "first_ready", may: [{ act: "put_live" }] };
  const empty = (reading: boolean) => {
    const gate = mergedGateOf({ ...open, merged: false, reading, next }, undefined);
    return gate.g === "noProduction" && gate.first.kind === "yours" ? gate.first.empty : undefined;
  };
  expect([empty(true), empty(false)]).toEqual([false, true]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | next.word === "held" || next.word === "unreadable" → next.word === "held"
it("WSA-HELD: What is merged still waits, with HQ's reason, while nobody can release it", () => {
  const read = (word: string, act: string) => {
    const next = { ...readyNext, word, line: "Wait.", may: [{ act, not: word }] };
    const gate = mergedGateOf({ ...open, next }, undefined);
    return [gate.g, mateBarRelease(gate, viewOf(gate), {})?.waits];
  };
  const waits = { can: false, count: 2 };
  expect([
    read("held", "review_release"),
    read("unreadable", "review_release"),
    read("first_making", "put_live"),
  ]).toEqual([
    ["held", waits],
    ["held", waits],
    ["noProduction", null],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | ? { run: "stopped" as const } → ? {}
it("WSA-FIRST-RUN: A first release that runs or stopped opens its own sheet, where its steps and its Continue are; breaks: its maker reads Continue and finds no press for it", () => {
  const opens = (word: string) => {
    const next = { ...readyNext, word, line: "Wait.", may: [{ act: "continue" }] };
    const gate = mergedGateOf({ ...open, next }, undefined);
    const button = mateBarRelease(gate, viewOf(gate), {});
    return [button?.look, button?.opens?.kind];
  };
  expect([opens("first_making"), opens("first_stopped"), opens("first_failed")]).toEqual([
    ["releasing", "put-live"],
    ["rest", "put-live"],
    ["rest", "card"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | (can === null ? view.detail : `${can.words} can ${act}.`) → view.detail
it("WSA199: A reader who cannot release sees known releasers or HQ's supplied line", () => {
  const next = {
    ...readyNext,
    people: [{ id: "u2" }],
    line: "Someone with permission can release.",
    may: [],
  };
  const read = (name: string | undefined) =>
    viewOf(mergedGateOf({ ...open, next }, undefined, { id: "u3", nameOf: () => name }));
  expect(read(undefined)?.detail).toBe(next.line);
  expect(read("Member")?.detail).toBe("Member can release.");
});

const reader: MergedGateReader = {
  id: "me",
  nameOf: (id) => (id === "ghost" ? undefined : id),
};
const minute = (at: number) => `2026-12-03T08:${String(at)}:00Z`;
/** `by` asked `people` at `at`, each still to answer unless `answers` says otherwise. */
const askAt = (
  by: string,
  at: number,
  people: ReadonlyArray<string>,
  answers: Readonly<Record<string, { readonly declinedAt?: string; readonly lost?: true }>> = {},
) => ({
  by,
  at: minute(at),
  changes: [7],
  asked: people.map((id) => ({ id, at: minute(at), ...answers[id] })),
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |       if (asked !== undefined && owesAnswer(asked)) return []; →       if (asked !== undefined) return [];
it("WSA-ASKRELEASE: Asking again excludes unanswered requests and lists previous releasers first", () => {
  const next = {
    ...readyNext,
    may: [{ act: "ask_release" }],
    people: [{ id: "u3", released: minute(12) }, { id: "u1" }, { id: "u2" }, { id: "ghost" }],
  };
  const requests = [askAt("me", 14, ["u1", "u2"], { u2: { declinedAt: minute(15) } })];
  const state = (mayRequest: boolean) =>
    mergedGateOf({ ...open, next, requests, mayRequest }, undefined, reader);
  const gate = state(true);
  const choices = "request" in gate ? (gate.request?.choices ?? []) : [];
  expect(choices.map((person) => person.id)).toEqual(["u3", "u2"]);
  expect(suggestedChoice(choices)?.id).toBe("u3");
  expect(viewOf(gate)?.detail).toContain("u2 said not now");
  expect(state(false)).toMatchObject({ request: { choices: [] } });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   return own === shown ? releaseCardLine(gate, reads) : null; →   return releaseCardLine(gate, reads);
it("WSA-PASTLINE: A past release's card says no line of the gate's own release: v0.4.0's card, with v0.9.0 live, says nothing under its title, while v0.9.0's card and the next release's say v0.9.0 and when it landed; breaks: an older release's sheet reads as the live one (Release v0.4.0 · v0.9.0 Today)", () => {
  const gate = mergedGateOf({ ...open, next: landed }, undefined);
  const words = (shown: string | undefined) => {
    const said = releaseCardLineFor(gate, shown, READS);
    return said === null ? null : said.who;
  };
  expect({ past: words("v0.4.0"), live: words("v0.9.0"), next: words(undefined) }).toEqual({
    past: null,
    live: "v0.9.0",
    next: "v0.9.0",
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   const own = "version" in gate ? gate.version : null; →   const own = gate.g === "released" ? gate.version : null;
it("WSA-STOPPEDLINE: A failed release keeps the reader's request on its own card", () => {
  const gate = mergedGateOf(
    { ...open, next: { ...failedNext, may: [] }, requests: [askAt("me", 12, ["u1"])] },
    undefined,
    reader,
  );
  expect(releaseCardLineFor(gate, failedNext.tag, READS)).toMatchObject({
    who: failedNext.label,
    then: expect.stringMatching(/^you asked u1 · /),
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |  && gate.next !== sent.offered); → );
it("WSA-SENTSTANDS: A release sent from a card stays that card's own while HQ takes it, while it runs and once it is live, also where the card is then opened on it by its tag, under the version HQ offered or one the reader typed over it, until HQ offers another or the card is opened on another; breaks: a release slid as v2.0.0 while HQ still offers v1.0.0 gets its slide back mid-press, and the list the reader watched goes and comes back", () => {
  const offers = mergedGateOf(open, undefined);
  const runs = mergedGateOf({ ...open, next: running }, undefined);
  const next = mergedGateOf({ ...open, suggestion: "v1.0.1" }, undefined);
  const sent = { tag: "v1.0.0", offered: "v1.0.0" };
  const typed = { tag: "v2.0.0", offered: "v1.0.0" };
  expect([
    sentStands(offers, undefined, undefined),
    sentStands(offers, sent, undefined),
    sentStands(offers, typed, undefined),
    sentStands(runs, sent, undefined),
    sentStands(runs, sent, "v1.0.0"),
    sentStands(next, sent, undefined),
    sentStands(next, typed, undefined),
    sentStands(runs, sent, "v0.4.0"),
  ]).toEqual([false, true, true, true, true, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | head: headline.label, → head: headline.line,
it("WSA-NEXTREAD: Reading wins over a newer Work count", () => {
  const next = {
    ...readyNext,
    word: "reading",
    label: "Reading what the next release carries",
    line: "Mate is reading what the next release carries.",
    moving: true,
    tone: "info",
    changes: 0,
    summaryRead: "pending",
    may: [{ act: "review_release", not: "reading" }],
  } as const;
  const release = { ...open, next, count: 1 };
  const newer = {
    live: null,
    phases: { making: [], checked: [], live: null },
    release: { carries: ["c:1"] },
  };
  const gate = mergedGateOf(release, newer);
  expect(mergedGateView(gate, NOW, "24-hour")).toMatchObject({
    head: next.label,
    detail: next.line,
    presses: [],
    pill: null,
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (release.moved === true) → if (false)
it("WSA-GATEMOVED: The gate of a Production another organization has says it moved and offers no press", () => {
  expect(viewOf(mergedGateOf({ ...open, moved: true }, undefined))).toMatchObject({
    head: "Production moved to another organization",
    detail: "Nothing goes live there from here",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | const open = next.word === "nothing" || next.word === "nothing_here"; → const open = true;
it("WSA-RELEASERBEFOREMERGE: Before Merge the Production step names who can release or put it live, and nobody where HQ names nobody or the gate is held for another reason", () => {
  const people = [{ id: "u-1" }];
  const nothing = { ...readyNext, word: "nothing", changes: 0, may: [] };
  const named: MergedGateReader = {
    id: "me",
    nameOf: (id) => (id === "u-1" ? "Reviewer" : undefined),
  };
  for (const [next, mayRelease, expected] of [
    [readyNext, true, "you can release it"],
    [{ ...readyNext, people, may: [] }, false, "Reviewer can release it"],
    [nothing, true, "you can release it"],
    [{ ...nothing, people }, false, "Reviewer can release it"],
    [{ ...landed, people }, false, "Reviewer can release it"],
    [nothing, false, null],
    [{ ...nothing, word: "held", people }, true, null],
    [{ ...nothing, word: "future", people }, true, null],
    [{ ...readyNext, word: "first_ready", people, may: [] }, false, "Reviewer can put it live"],
    [{ ...readyNext, word: "first_waits", people, may: [] }, false, "Reviewer can put it live"],
    [{ ...readyNext, word: "first_waits", people: [], may: [] }, false, null],
  ] as const) {
    const releaseGate = mergedGateOf({ ...open, next, mayRelease }, undefined, named);
    const facts = { number: 7, app: "app", releaseGate };
    const tips = phaseTips({ mate: { id: "m", name: "mate", tint: "violet" } }, 1, facts, []);
    expect(
      tips[3]?.foot?.match(/\b(?:you|Reviewer) can (?:release it|put it live)/u)?.[0] ?? null,
    ).toBe(expected);
  }
});

// witness: packages/client-runtime/src/zerops/mateBar.ts | if (shown === null || gate.pushes !== true) return shown; → return shown;
it("WSA-GITBAR: The menu says Pushed or Not pushed of a Git production's last release; breaks: a push reads as live, which Mate cannot know of a repository", () => {
  const bar = (over: object) => {
    const gate = mergedGateOf(
      { ...open, pushes: true, ...over },
      { live: wentLive, phases: { making: [], checked: [], live: ["c:1"] } },
    );
    return mateBarRelease(gate, viewOf(gate), {})?.word;
  };
  expect([
    bar({ next: landed }),
    bar({ next: failedNext, missed: "none" }),
    bar({ next: failedNext, missed: "part" }),
  ]).toEqual(["Pushed", "Not pushed", "Partly pushed"]);
});
