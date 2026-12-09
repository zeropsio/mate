import type { HqWork } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import {
  mergedGateOf,
  mergedGateView,
  type MergedGateReader,
  type MergedGateRelease,
} from "./mergedGate.ts";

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
  releasers: null,
  asked: null,
};

/** The application's Work answer: Production runs v0.4.1, its gate says nothing more. */
const work = (reason: HqWork["release"]["reason"] = null): Pick<HqWork, "release" | "live"> => ({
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
  const view = mergedGateView(mergedGateOf({ ...open, ...release }, work(reason)));
  return view === null
    ? null
    : { head: view.head, detail: view.detail, presses: view.presses.map(({ label }) => label) };
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered) →   if (release.known)
it("WSA185: The Merged gate offers Release only where HQ's gate lets the reader release: open, it says You can release with its press; closed over merged work, what waits with HQ's why and no press; closed with nothing merged, nothing new to release; breaks: a reader HQ refuses is offered Release, or merged work reads as nothing new", () => {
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
      head: "Production runs v0.4.1 · nothing new to release",
      detail: null,
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (inFlight !== null) return →   if (inFlight !== null && release.failed === null) return
it("WSA186: A release on its way outranks the last one that failed; a failed release says in red that it didn't go live with See why and, where the reader may release again, the next version; with no Production the gate offers to set it up; breaks: a release under way reads as failed, or a failed one offers no way to see why", () => {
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
      head: "No Production yet",
      detail: "Production is made once, then each release goes there",
      presses: ["Set up Production"],
    },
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
  const view = mergedGateView(mergedGateOf({ ...open, ...release }, work(), reader(develops)));
  return view === null
    ? null
    : {
        detail: view.detail,
        presses: view.presses.map(({ press, label, primary }) => ({ press, label, primary })),
        pill: view.pill.word,
      };
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   return { g: reader.develops ? "ask" : "noRelease", → return { g: "ask",
it("WSA189: Where HQ's gate refuses the reader, the Merged gate names who may release: a developer gets a quiet Ask naming them, a reader who does not develop gets no press, and a limit that names nobody who may release says so with no press; breaks: a reader HQ would refuse is offered Ask, or an ask nobody can answer is offered", () => {
  expect({
    developer: gateFor(refused),
    reader: gateFor(refused, false),
    noLimit: gateFor({ ...refused, releasers: null }),
    nobody: gateFor({ ...refused, releasers: [] }),
  }).toEqual({
    developer: {
      detail: "Ben or Ana can release",
      presses: [{ press: "ask", label: "Ask Ben or Ana", primary: false }],
      pill: "Release",
    },
    reader: { detail: "Ben or Ana can release", presses: [], pill: "Release" },
    noLimit: {
      detail: "Only Ben and Ana release here.",
      presses: [{ press: "ask", label: "Ask to release", primary: false }],
      pill: "Release",
    },
    nobody: {
      detail: "Nobody can release this now · an Owner or Admin can change who releases here",
      presses: [],
      pill: "Release",
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (asked !== null) return { g: "asked", → if (asked !== null && reader.develops) return { g: "asked",
it("WSA190: An ask to release reads the same to every reader while its candidate stands: You asked for the asker, the asker's name for anyone else, with no second Ask; a releaser's open gate says who asked for the release; breaks: a second person is offered Ask over a standing ask, or a releaser cannot tell someone asked", () => {
  const byMara = { by: "u-mara", at: "2026-12-09T17:00:00.000Z" };
  expect({
    asker: gateFor({ ...refused, asked: byMara }),
    reader: gateFor({ ...refused, asked: { ...byMara, by: "u-ana" } }, false),
    other: gateFor({ ...refused, asked: { ...byMara, by: "u-ana" } }),
    releaser: gateFor({ asked: { ...byMara, by: "u-ana" } })?.detail,
  }).toEqual({
    asker: { detail: "You asked Ben or Ana to release", presses: [], pill: "Release asked" },
    reader: { detail: "Ana asked Ben or Ana to release", presses: [], pill: "Release asked" },
    other: { detail: "Ana asked Ben or Ana to release", presses: [], pill: "Release asked" },
    releaser: "Ana asked for this release",
  });
});

/** The pill's Release segment for a gate state. */
function pill(release: Partial<MergedGateRelease>, reason?: HqWork["release"]["reason"]) {
  return mergedGateView(mergedGateOf({ ...open, ...release }, work(reason)))?.pill ?? null;
}

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | pill: { word: `Release ${next}`, tone: "neutral", pulse: false, press: "release" }, → pill: { word: `Release ${next}`, tone: "neutral", pulse: false, press: null },
it("WSA187: The pill's Release segment says the Merged gate's state: Release with the next version, opening the release, where the reader may release; Releasing with the version, breathing and opening its log, while one runs; the version failed, in red with its log; a quiet word with no press where the reader may not release; breaks: the pill offers Release to a reader HQ refuses, or still says Release over a release that failed", () => {
  expect({
    open: pill({}),
    going: pill({ inFlight: "v0.4.2", offered: false }),
    failed: pill({ failed: "v0.4.2", offered: false }),
    refused: pill({ offered: false, refused: true }),
  }).toEqual({
    open: { word: "Release v0.4.2", tone: "neutral", pulse: false, press: "release" },
    going: { word: "Releasing v0.4.2", tone: "info", pulse: true, press: "log" },
    failed: { word: "v0.4.2 failed", tone: "danger", pulse: false, press: "log" },
    refused: { word: "Release", tone: "neutral", pulse: false, press: null },
  });
});
