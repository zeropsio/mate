import type { HqWork } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import { mateBarRelease } from "../mateBar.ts";
import {
  mergedGateOf,
  mergedGateRuns,
  mergedGateView,
  releaseCardLine,
  type MergedGateReader,
  type MergedGateRelease,
} from "./mergedGate.ts";

/** The reader's clock: two days after Production's v0.4.1 landed. */
const NOW = Date.parse("2026-12-03T10:00:00Z");

/** HQ's release offer to the reader, as `projectRelease` reads it: open, three changes. */
const open: MergedGateRelease = {
  known: true,
  offered: true,
  refused: false,
  count: 3,
  inFlight: null,
  suggestion: "v0.4.2",
  failed: null,
  says: null,
  halves: null,
  releasers: null,
  asked: null,
  fromRoot: false,
  hidden: false,
};

/** The application's Work answer: Production runs v0.4.1, its gate says nothing more. */
const work = (
  reason: HqWork["release"]["reason"] = null,
): Pick<HqWork, "release" | "live" | "phases"> => ({
  phases: { making: [], checked: [], live: ["c:app:7", "c:app:8"] },
  release: {
    candidate: null,
    carries: null,
    gate: reason === null ? "open" : "closed",
    reason,
    tag: null,
    inFlight: null,
    outside: null,
  },
  live: { tag: "v0.4.1", at: "2026-12-01T10:00:00Z" },
});

/** What the gate says and offers. */
function gate(release: Partial<MergedGateRelease>, reason?: HqWork["release"]["reason"]) {
  const view = mergedGateView(mergedGateOf({ ...open, ...release }, work(reason)), NOW, "24-hour");
  return view === null
    ? null
    : { head: view.head, detail: view.detail, presses: view.presses.map(({ label }) => label) };
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered) →   if (release.known)
it("WSA197: The Merged gate offers Release only where HQ's gate lets the reader release: open, it says You can release with its press; closed over merged work, what waits with HQ's why and no press; closed with nothing merged, nothing new to release; breaks: a reader HQ refuses is offered Release, or merged work reads as nothing new", () => {
  const closed = { offered: false, refused: true, says: "Only a releaser may release." };
  expect({
    open: gate({}),
    refused: gate(closed),
    nothing: gate({ ...closed, count: 0, says: null }, "nothing-new"),
  }).toEqual({
    open: {
      head: "You can release v0.4.2 · 3 changes",
      detail: "to Production, which runs v0.4.1",
      presses: ["Release v0.4.2…"],
    },
    refused: {
      head: "3 changes in main wait for a release",
      detail: "Only a releaser may release.",
      presses: [],
    },
    nothing: {
      head: "Nothing new to release",
      detail: "Production runs v0.4.1",
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | return { g: "reading", runs }; → return { g: "nothing", runs };
it("WSA-READINGCANDIDATE: While HQ reads what the next release carries, the Merged gate says so with no press; breaks: a change merged a moment ago reads as nothing new to release beside the pill's Release", () => {
  expect(
    gate(
      { offered: false, refused: true, count: 0, says: "Reading what a release would carry…" },
      "pending",
    ),
  ).toEqual({
    head: "Reading what the next release carries…",
    detail: "Production runs v0.4.1",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (inFlight !== null) return →   if (inFlight !== null && release.failed === null) return
it("WSA198: A release on its way outranks the last one that failed; a failed release says in red that it didn't go live with See why and, where the reader may release again, the next version; with no Production and nothing merged it says what the first release does and offers nothing; breaks: a release under way reads as failed, or a failed one offers no way to see why", () => {
  expect({
    going: gate({ inFlight: "v0.4.3", failed: "v0.4.2", offered: false })?.head,
    failed: gate({ failed: "v0.4.2", suggestion: "v0.4.3" }),
    noProduction: gate({ offered: false, refused: true, count: 0 }, "first-setup"),
  }).toEqual({
    going: "v0.4.3 is going to Production · 3 changes",
    failed: {
      head: "v0.4.2 didn't go live · Production still runs v0.4.1",
      detail: "You can release v0.4.3 once it's fixed · 3 changes",
      presses: ["See why", "Release v0.4.3…"],
    },
    noProduction: {
      head: "Nothing to release yet",
      detail: "Merge a change into main first · the first release creates Production",
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |       if (gate.putLive) → if (gate.count > 0)
it("WSA-FIRSTRELEASE: Before Production, the gate offers Put it live, the one way the first release makes it, only where HQ's Put it live verdict lets the reader, even where the count leaves the changes out; merged work whose first release is someone else's says HQ's why and offers nothing; breaks: the card offers to set up an empty Production at zero merged, or hides the first release the reader may make", () => {
  expect({
    yours: gate({ offered: false, refused: true, count: 2, putLive: true }, "first-setup"),
    uncounted: gate({ offered: false, refused: true, count: 0, putLive: true }, "first-setup"),
    team: gate(
      { offered: false, refused: true, count: 2, says: "Ben or Ana can release" },
      "first-setup",
    ),
  }).toEqual({
    yours: {
      head: "Ready for your first release",
      detail: "2 changes in main · the first release creates Production",
      presses: ["Put it live…"],
    },
    uncounted: {
      head: "Ready for your first release",
      detail: "Your first release creates Production",
      presses: ["Put it live…"],
    },
    team: {
      head: "Waiting for the first release",
      detail: "2 changes in main · Ben or Ana can release",
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (inFlight !== null) return { g: "releasing", version: inFlight, count, runs }; →   if (inFlight !== null) return { g: "releasing", version: inFlight, count, runs: inFlight };
it("WSA-RUNS-ONCE: While a release is on its way the project's label names the version Production ran before as live, and the released one only as the Release button stops saying Releasing; breaks: the label says v0.4.2 is live while the button still says Releasing for the release's last step", () => {
  const ends = (inFlight: string | null, live: string, reason: HqWork["release"]["reason"]) => {
    const state = mergedGateOf(
      { ...open, offered: false, inFlight },
      { ...work(reason), live: { tag: live, at: "2026-12-03T09:59:00Z" } },
    );
    return {
      live: mergedGateRuns(state),
      button: mateBarRelease(state, mergedGateView(state, NOW, "24-hour"), {})?.look,
    };
  };
  expect({
    going: ends("v0.4.2", "v0.4.1", null),
    landed: ends(null, "v0.4.2", "nothing-new"),
  }).toEqual({
    going: { live: "v0.4.1", button: "releasing" },
    landed: { live: "v0.4.2", button: "released" },
  });
});

/** Mara reads the gate; Ben and Ana are who the limit lets release. */
const NAMES: Readonly<Record<string, string>> = {
  "u-mara": "Mara",
  "u-ben": "Ben",
  "u-ana": "Ana",
};
const reader = (develops: boolean): MergedGateReader => ({
  id: "u-mara",
  nameOf: (id) => NAMES[id],
  develops,
});
/** HQ's gate closed for Mara over three merged changes, Ben and Ana releasing. */
const refused: Partial<MergedGateRelease> = {
  offered: false,
  refused: true,
  says: "Only Ben and Ana release here.",
  releasers: ["u-ben", "u-ana"],
};

/** What the gate says, offers and puts in the pill, for Mara. */
function gateFor(release: Partial<MergedGateRelease>, develops = true) {
  const view = mergedGateView(
    mergedGateOf({ ...open, ...release }, work(), reader(develops)),
    NOW,
    "24-hour",
  );
  return view === null
    ? null
    : {
        detail: view.detail,
        presses: view.presses.map(({ press, label, primary }) => ({ press, label, primary })),
        pill: view.pill?.word ?? null,
      };
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   return { g: reader.develops ? "ask" : "noRelease", → return { g: "ask",
it("WSA199: Where HQ's gate refuses the reader, the Merged gate names who may release: a developer gets a quiet Ask naming them, a reader who does not develop gets no press, and a limit that names nobody who may release says so with no press; breaks: a reader HQ would refuse is offered Ask, or an ask nobody can answer is offered", () => {
  expect({
    developer: gateFor(refused),
    reader: gateFor(refused, false),
    noLimit: gateFor({ ...refused, releasers: null }),
    nobody: gateFor({ ...refused, releasers: [] }),
  }).toEqual({
    developer: {
      detail: "Ben or Ana can release",
      presses: [{ press: "ask", label: "Ask Ben or Ana", primary: false }],
      pill: null,
    },
    reader: { detail: "Ben or Ana can release", presses: [], pill: null },
    noLimit: {
      detail: "Only Ben and Ana release here.",
      presses: [{ press: "ask", label: "Ask to release", primary: false }],
      pill: null,
    },
    nobody: {
      detail: "Nobody can release this now · an Owner or Admin can change who releases here",
      presses: [],
      pill: null,
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (asked !== null) return { g: "asked", → if (asked !== null && reader.develops) return { g: "asked",
it("WSA200: An ask to release reads the same to every reader while its candidate stands: You asked for the asker, the asker's name for anyone else, with no second Ask; a releaser's open gate says who asked for the release; breaks: a second person is offered Ask over a standing ask, or a releaser cannot tell someone asked", () => {
  const byMara = { by: "u-mara", at: "2026-12-09T17:00:00.000Z" };
  expect({
    asker: gateFor({ ...refused, asked: byMara }),
    reader: gateFor({ ...refused, asked: { ...byMara, by: "u-ana" } }, false),
    other: gateFor({ ...refused, asked: { ...byMara, by: "u-ana" } }),
    releaser: gateFor({ asked: { ...byMara, by: "u-ana" } })?.detail,
  }).toEqual({
    asker: { detail: "You asked Ben or Ana to release", presses: [], pill: null },
    reader: { detail: "Ana asked Ben or Ana to release", presses: [], pill: null },
    other: { detail: "Ana asked Ben or Ana to release", presses: [], pill: null },
    releaser: "Ana asked for this release",
  });
});

/** The pill's Release segment for a gate state. */
function pill(release: Partial<MergedGateRelease>, reason?: HqWork["release"]["reason"]) {
  return (
    mergedGateView(mergedGateOf({ ...open, ...release }, work(reason)), NOW, "24-hour")?.pill ??
    null
  );
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   word: `Release ${next}`, →   word: "Release",
it("WSA201: The pill's Release segment says the Merged gate's state: Release with the next version, opening the release, where the reader may release; Releasing with the version, breathing and opening its log, while one runs; the version failed, in red with its log; no segment where the gate offers no press, so a project with nothing to release ends at its version; breaks: the pill offers Release to a reader HQ refuses, still says Release over a release that failed, or stands a word that does nothing", () => {
  expect({
    open: pill({}),
    going: pill({ inFlight: "v0.4.2", offered: false }),
    failed: pill({ failed: "v0.4.2", offered: false }),
    refused: pill({ offered: false, refused: true }),
    nothing: pill({ offered: false }, "nothing-new"),
  }).toEqual({
    open: { word: "Release v0.4.2", tone: "neutral", pulse: false, press: "release" },
    going: { word: "Releasing v0.4.2", tone: "info", pulse: true, press: "log" },
    failed: { word: "v0.4.2 failed", tone: "danger", pulse: false, press: "log" },
    refused: null,
    nothing: null,
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered && release.fromRoot) →   if (release.offered && release.hidden)
it("WSA202: Where HQ records nothing some Production part runs, the gate says a release takes all of main and that Mate can't tell which of the merged changes Production already has, still with its Release press; where Production is hidden from the reader it says so with no press; breaks: an unknown Production reads as a plain release of the merged changes, or a reader who cannot see Production is told what it runs", () => {
  expect({
    unknown: gate({ fromRoot: true }),
    hidden: gate({ hidden: true, offered: false, refused: true }),
  }).toEqual({
    unknown: {
      head: "You can release v0.4.2 · it takes all of main",
      detail: "Mate can't tell which of these 3 changes Production already has · it runs v0.4.1",
      presses: ["Release v0.4.2…"],
    },
    hidden: {
      head: "You can't see Production",
      detail:
        "What it runs and whether these 3 changes went out are hidden from you · an Owner can give you access",
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |     return { g: "unknown", next: release.suggestion, count, runs, halves: release.halves, asked }; →     return { g: "unknown", next: release.suggestion, count, runs, halves: null, asked };
it("WSA-HALVES: HQ's words on a change merged in only some of its repositories stand in the gate's detail wherever its gate is open: beside Mate can't tell what Production has, beside who asked for the release, and alone on a plain open gate; breaks: an unknown Production or a standing ask drops \"#5 merged in web, not in api\"", () => {
  const halves = "#5 merged in web, not in api";
  const asked = { by: "u-ana", at: "2026-12-09T17:00:00.000Z" };
  expect({
    unknown: gate({ fromRoot: true, halves })?.detail,
    unknownAsked: gate({ fromRoot: true, halves, asked })?.detail,
    ready: gate({ halves })?.detail,
    readyAsked: gate({ halves, asked })?.detail,
  }).toEqual({
    unknown: `Mate can't tell which of these 3 changes Production already has · it runs v0.4.1 · ${halves}`,
    unknownAsked: `Someone asked for this release · ${halves}`,
    ready: halves,
    readyAsked: `Someone asked for this release · ${halves}`,
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | const RELEASED_FOR_MS = 24 * 60 * 60 * 1000; → const RELEASED_FOR_MS = 60 * 60 * 1000;
it("WSA203: For a day after Production's latest release landed, with nothing new to release, the gate names that release as live with the changes it took; after that it says what Production runs and that nothing is new; breaks: a release from weeks ago reads as just released", () => {
  const state = mergedGateOf(
    { ...open, offered: false, refused: true, count: 0 },
    work("nothing-new"),
  );
  const head = (nowMs: number) => {
    const view = mergedGateView(state, nowMs, "24-hour");
    return [view?.head, view?.detail ?? null].join(" | ");
  };
  expect({ today: head(Date.parse("2026-12-01T20:00:00Z")), later: head(NOW) }).toEqual({
    today: expect.stringMatching(/^v0\.4\.1 is live · 2 changes \| In Production since /),
    later: "Nothing new to release | Production runs v0.4.1",
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |       return releasers === null ? gate.says : `${releasers} can release`; →       return gate.says;
it("WSA-CARDLINE: The Release card's line says who may release in one pattern, You can release for the reader and the releasers' names for anyone else; a release on its way or stopped names its version with what Production runs meanwhile, and a stopped one also that its changes still wait; breaks: a reader HQ refuses is told only that they lack access, or a failed release reads as a dead end with nothing waiting", () => {
  const line = (release: Partial<MergedGateRelease>, reader?: MergedGateReader) =>
    releaseCardLine(mergedGateOf({ ...open, ...release }, work(), reader));
  const ana: MergedGateReader = {
    id: "you",
    nameOf: (id) => (id === "ana" ? "Ana" : undefined),
    develops: true,
  };
  const closed = { offered: false, refused: true, releasers: ["ana"] };
  expect({
    yours: line({}),
    ana: line(closed, ana),
    going: line({ inFlight: "v0.4.2" }),
    failed: line({ failed: "v0.4.2", offered: false, refused: true }),
    again: line({ failed: "v0.4.2", suggestion: "v0.4.3" }),
  }).toEqual({
    yours: "You can release · Production runs v0.4.1",
    ana: "Ana can release",
    going: "v0.4.2 · Production runs v0.4.1 until it's live",
    failed: "v0.4.2 · Production still runs v0.4.1 · 3 changes still wait",
    again: "v0.4.2 didn't go live · Production still runs v0.4.1",
  });
});
