import type { HqWork } from "@t3tools/shared/hqWork";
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
  type MergedGateRelease,
} from "./mergedGate.ts";

/** The reader's clock: two days after Production's v0.4.1 landed. */
const NOW = Date.parse("2026-12-03T10:00:00Z");
const READS = { clock: "24-hour", nowMs: NOW } as const;

/** HQ's release offer to the reader, as `projectRelease` reads it: open, three changes. */
const open: MergedGateRelease = {
  merged: true,
  known: true,
  offered: true,
  refused: false,
  mayRelease: true,
  reading: false,
  count: 3,
  inFlight: null,
  suggestion: "v0.4.2",
  failed: null,
  says: null,
  halves: null,
  releasers: null,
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

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.moved === true) return { g: "outside", moved: true }; →   if (release.moved === true) return { g: "outside" };
it("WSA-GATEMOVED: The Merged gate of a Production another organization has says it moved and offers no press; breaks: it says those changes go live with the reader's own deploy", () => {
  expect(gate({ moved: true, offered: false, refused: true, mayRelease: false })).toEqual({
    head: "Production moved to another organization",
    detail: "Nothing goes live there from here",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered) →   if (release.known)
it("WSA197: The Merged gate offers Release only where HQ's gate lets the reader release: open, it says Ready to release with its press; closed over merged work, what waits with HQ's why and no press; closed with nothing merged, nothing new to release; breaks: a reader HQ refuses is offered Release, or merged work reads as nothing new", () => {
  const closed = {
    offered: false,
    refused: true,
    mayRelease: false,
    says: "Only a releaser may release.",
  };
  expect({
    open: gate({}),
    refused: gate(closed),
    nothing: gate({ ...closed, count: 0, says: null }, "nothing-new"),
  }).toEqual({
    open: {
      head: "Ready to release v0.4.2",
      detail: "3 changes",
      presses: ["Release v0.4.2…"],
    },
    refused: {
      head: "3 changes merged, waiting for a release",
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

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (closed && release.refused → if (count > 0 && closed && release.refused
it("WSA-CLOSEDGATE: A closed release gate shows HQ's reason even with no changes or a named releaser", () => {
  const closed = { offered: false, refused: true };
  const setup = "The setup has no Production tier.";
  const token = "A repository has no usable token. Replace the token before releasing.";
  const empty = gate({ ...closed, merged: false, count: 0, says: setup }, "no-group-main");
  const waiting = gate(
    { ...closed, mayRelease: false, releasers: ["u1"], says: token },
    "git-credential",
  );
  expect([empty?.head, waiting?.detail]).toEqual([setup, token]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (release.reading || behind) return { g: "reading", runs, yours: release.mayRelease }; → if (behind) return { g: "nothing", runs };
it("WSA-READINGCANDIDATE: While HQ reads what the next release carries, the Merged gate says so with no press; breaks: a change merged a moment ago reads as nothing new to release beside the pill's Release", () => {
  expect(
    gate({
      offered: false,
      refused: true,
      mayRelease: false,
      reading: true,
      count: 0,
      says: "Reading what a release would carry…",
    }),
  ).toEqual({
    head: "Reading what the next release carries…",
    detail: "Production runs v0.4.1",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |     work?.release.gate === "open"; →     false;
it("WSA-OFFERBEHIND: Where HQ's Work already opens the next release and its offer to a reader who may release still refuses them, the offer is from before the merge and reads as still being read; one who may not release is told who can; breaks: a change merged a moment ago reads as nothing new to release", () => {
  const refused = { offered: false, refused: true, count: 0 };
  const said = (mayRelease: boolean) => mergedGateOf({ ...open, ...refused, mayRelease }, work()).g;
  expect([said(true), said(false)]).toEqual(["reading", "nothing"]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |     release.keyless !== true && →
it("WSA-KEYLESS: While Production has no deploy key that works, the Merged gate says so over the changes that wait, with no press, though HQ's Work opens the release; breaks: the gate reads as still being read until somebody renews the key", () => {
  const says = "Zerops refused Production's deploy key. Renew the key on Production's page.";
  expect(gate({ offered: false, refused: true, keyless: true, says })).toEqual({
    head: "3 changes merged, waiting for a release",
    detail: says,
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (inFlight !== null) return →   if (inFlight !== null && release.failed === null) return
it("WSA198: A release on its way outranks the last one that failed; a failed release says in red that it didn't go live with See why and, where the reader may release again, the next version; with no Production and nothing merged it says what the first release does and offers nothing; breaks: a release under way reads as failed, or a failed one offers no way to see why", () => {
  expect({
    going: gate({ inFlight: "v0.4.3", failed: "v0.4.2", offered: false })?.head,
    failed: gate({ failed: "v0.4.2", suggestion: "v0.4.3" }),
    noProduction: gate(
      { offered: false, refused: true, mayRelease: false, count: 0 },
      "first-setup",
    ),
  }).toEqual({
    going: "Releasing v0.4.3",
    failed: {
      head: "v0.4.2 didn't go live",
      detail: "Production still runs v0.4.1 · You can release v0.4.3 once it's fixed · 3 changes",
      presses: ["See why", "Release v0.4.3…"],
    },
    noProduction: {
      head: "Nothing to release yet",
      detail: "Merge a change into main first",
      presses: [],
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |           presses: [{ press: "setUp", label: FIRST_PRESS, primary: true }], →           presses: [],
it("WSA-FIRSTRELEASE: Before Production, the gate offers Put live, the first release as its own step since it makes Production, only where HQ's Put live verdict lets the reader, even where the count leaves the changes out; merged work whose first release is someone else's says the same head and offers nothing; breaks: the card offers to set up an empty Production at zero merged, or hides the first release the reader may make", () => {
  expect({
    yours: gate(
      { offered: false, refused: true, mayRelease: false, count: 2, putLive: true },
      "first-setup",
    ),
    uncounted: gate(
      { offered: false, refused: true, mayRelease: false, count: 0, putLive: true },
      "first-setup",
    ),
    team: gate({ offered: false, refused: true, mayRelease: false, count: 2 }, "first-setup"),
  }).toEqual({
    yours: {
      head: "Ready to put live",
      detail: "2 changes merged",
      presses: ["Put live…"],
    },
    uncounted: {
      head: "Ready to put live",
      detail: null,
      presses: ["Put live…"],
    },
    team: {
      head: "Ready to put live",
      detail: "2 changes merged",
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
const reader: MergedGateReader = { id: "u-mara", nameOf: (id) => NAMES[id] ?? id };
/** HQ's gate closed for Mara over three merged changes, Ben and Ana releasing. */
const refused: Partial<MergedGateRelease> = {
  offered: false,
  refused: true,
  mayRelease: false,
  says: "Only Ben and Ana release here.",
  releasers: ["u-ben", "u-ana"],
};

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | releaseAfterMerge(facts.releaseGate) → releaseAfterMerge(undefined)
it("WSA-RELEASERBEFOREMERGE: Before Merge the Production step names who can release even when nothing else waits, or leaves the name out when unknown", () => {
  const named = { ...refused, releasers: ["u-1"], says: null };
  const empty = { ...named, count: 0, merged: false };
  for (const [offer, reason, expected] of [
    [open, null, "you"],
    [named, null, "Reviewer"],
    [empty, "nothing-new", "Reviewer"],
    [{ ...named, putLiveByOthers: true }, "first-setup", "Reviewer"],
    [{ ...empty, releasers: null }, "nothing-new", null],
  ] as const) {
    const releaseGate = mergedGateOf({ ...open, ...offer }, work(reason), {
      ...reader,
      nameOf: (id) => (id === "u-1" ? "Reviewer" : undefined),
    });
    const facts = { number: 7, app: "app", releaseGate };
    const tips = phaseTips({ mate: { id: "m", name: "mate", tint: "violet" } }, 1, facts, []);
    expect(tips[3]?.foot?.match(/\b(you|Reviewer) can\b/u)?.[1] ?? null).toBe(expected);
  }
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | if (empty) return { kind: "waits", empty, releasers }; → if (empty) return { kind: "waits", empty };
it("WSA-FIRSTMERGE: Before the first merge, Production names who can put the app live while the release still waits.", () => {
  for (const [releasers, expected] of [
    [["u-1"], "Reviewer"],
    [[], null],
    [null, null],
  ] as const) {
    const releaseGate = mergedGateOf(
      {
        ...open,
        ...refused,
        merged: false,
        count: 0,
        putLive: false,
        putLiveByOthers: true,
        putLiveEmpty: true,
        releasers,
      },
      { ...work("first-setup"), live: null },
      { ...reader, nameOf: (id) => (id === "u-1" ? "Reviewer" : undefined) },
    );
    const tips = phaseTips(
      { mate: { id: "m", name: "mate", tint: "violet" } },
      1,
      { number: 7, app: "app", appProduction: "none", releaseGate },
      [],
    );
    expect(tips[3]?.foot?.match(/(\w+) can put it live/u)?.[1] ?? null).toBe(expected);
    expect(releaseCardLine(releaseGate, READS)?.who).toBe("Merge a change into main first");
  }
});

/** What the gate says, offers and puts in the pill, for Mara. */
function gateFor(release: Partial<MergedGateRelease>) {
  const view = mergedGateView(
    mergedGateOf({ ...open, ...release }, work(), reader),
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

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (releasers?.length === 0) return { g: "noReleaser", count, runs, ...asks }; →   if (releasers === null) return { g: "noReleaser", count, runs, ...asks };
it("WSA199: Where HQ's gate refuses the reader, the Merged gate names who may release, for any number of them, and offers no press: nobody is asked from the gate; a limit that names nobody who may release says so; breaks: a reader HQ refuses is offered a press, or a limit naming nobody reads as HQ's sentence", () => {
  const many = ["u-ben", "u-ana", "u-cy", "u-dee", "u-eve"];
  expect({
    named: gateFor(refused),
    noLimit: gateFor({ ...refused, releasers: null }),
    many: gateFor({ ...refused, releasers: many }),
    nobody: gateFor({ ...refused, releasers: [] }),
  }).toEqual({
    named: { detail: "Ben or Ana can release", presses: [], pill: null },
    noLimit: { detail: "Only Ben and Ana release here.", presses: [], pill: null },
    many: { detail: "Ben, Ana and 3 others can release", presses: [], pill: null },
    nobody: {
      detail: "An Owner or Admin can release",
      presses: [],
      pill: null,
    },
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
    refused: pill({ offered: false, refused: true, mayRelease: false }),
    nothing: pill({ offered: false }, "nothing-new"),
  }).toEqual({
    open: { word: "Release v0.4.2", tone: "neutral", pulse: false, press: "release" },
    going: { word: "Releasing v0.4.2", tone: "info", pulse: true, press: "log" },
    failed: { word: "v0.4.2 failed", tone: "danger", pulse: false, press: "log" },
    refused: null,
    nothing: null,
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |       ...(release.failedUnknown === true ? { unknown: true as const } : {}), →       ...{},
it("WSA-NOTKNOWNGATE: A release whose end HQ cannot tell reads as unknown on the gate, its pill and its card; breaks: the list says unknown where the gate says the same release failed", () => {
  const unknown = { failed: "v0.4.2", failedUnknown: true, offered: false } as const;
  expect({
    head: gate(unknown)?.head,
    pill: pill(unknown)?.word,
    card: releaseCardLine(mergedGateOf({ ...open, ...unknown }, work()), READS)?.who,
  }).toEqual({
    head: "Deploy status unknown for v0.4.2",
    pill: "Deploy status unknown",
    card: "Deploy status unknown for v0.4.2",
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered && release.fromRoot) →   if (release.offered && release.hidden)
it("WSA202: Where HQ records nothing some Production part runs, the gate says everything merged goes live and that some of the merged changes may be live already, still with its Release press; where Production is hidden from the reader it says so with no press; breaks: an unknown Production reads as a plain release of the merged changes, or a reader who cannot see Production is told what it runs", () => {
  expect({
    unknown: gate({ fromRoot: true }),
    hidden: gate({ hidden: true, offered: false, refused: true, mayRelease: false }),
  }).toEqual({
    unknown: {
      head: "Ready to release v0.4.2",
      detail: "Everything merged goes live · some of these 3 changes may be live already",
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

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |         detail: withHalves(`${EVERYTHING_GOES} · ${someLive(gate)}`, gate.halves), →         detail: withHalves(`${EVERYTHING_GOES} · ${someLive(gate)}`, null),
it("WSA-HALVES: HQ's words on a change merged in only some of its repositories stand in the gate's detail wherever its gate is open: beside everything merged going live, and after how many changes on a plain open gate; breaks: an unknown Production drops \"#5 merged in web, not in api\"", () => {
  const halves = "#5 merged in web, not in api";
  expect({
    unknown: gate({ fromRoot: true, halves })?.detail,
    ready: gate({ halves })?.detail,
  }).toEqual({
    unknown: `Everything merged goes live · some of these 3 changes may be live already · ${halves}`,
    ready: `3 changes · ${halves}`,
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts | const RELEASED_FOR_MS = 24 * 60 * 60 * 1000; → const RELEASED_FOR_MS = 60 * 60 * 1000;
it("WSA203: For a day after Production's latest release landed, with nothing new to release, the gate names that release as live with the changes it took; after that it says what Production runs and that nothing is new; breaks: a release from weeks ago reads as just released", () => {
  const state = mergedGateOf(
    { ...open, offered: false, refused: true, mayRelease: false, count: 0 },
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
  // Production's own line, for a place that says it rather than the release, ages without turning.
  const own = (nowMs: number) => mergedGateView(state, nowMs, "24-hour")?.production;
  expect(own(NOW)).toEqual({
    head: "Production",
    detail: expect.stringMatching(/^v0\.4\.1 live since /),
  });
  expect(own(Date.parse("2026-12-01T20:00:00Z"))).toEqual(own(NOW));
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (names.length <= NAMED_AT_MOST) return { words: listWords(names, "or") }; →   if (names.length > 0) return { words: listWords(names, "or") };
it("WSA-CARDLINE: The Release card's line says permission only where it is missing: a reader who may release reads what Production runs (the press says the rest), one who can't reads You can't release, then who can, by name for a few and past three two names and a count with everyone listed; before Production the same of putting it live, and HQ's why where it waits for more than a merge (its setup not merged); a release on its way or stopped names its version first, a landed one its version and when it landed; breaks: a reader HQ refuses reads as one who may release, many releasers run on as one long line, or a landed release says no version", () => {
  const line = (release: Partial<MergedGateRelease>, reader?: MergedGateReader, live?: boolean) => {
    const gateOf = mergedGateOf(
      { ...open, ...release },
      live === true
        ? { ...work("nothing-new"), live: { tag: "v0.4.2", at: "2026-12-03T09:59:00Z" } }
        : work(),
      reader,
    );
    const said = releaseCardLine(gateOf, READS);
    return said === null
      ? null
      : [said.who, said.then, ...(said.everyone === undefined ? [] : [said.everyone])];
  };
  const NAMED: Readonly<Record<string, string>> = {
    ana: "Ana",
    bo: "Bo",
    cy: "Cy",
    dee: "Dee",
    eve: "Eve",
  };
  const ana: MergedGateReader = { id: "you", nameOf: (id) => NAMED[id] ?? id };
  const closed = { offered: false, refused: true, mayRelease: false, releasers: ["ana"] };
  const first = (putLive: boolean, others: Partial<MergedGateRelease> = {}) => {
    const said = releaseCardLine(
      mergedGateOf(
        { ...open, offered: false, refused: true, mayRelease: false, putLive, ...others },
        work("first-setup"),
        ana,
      ),
      READS,
    );
    return said === null ? null : [said.who, said.then];
  };
  expect({
    yours: line({}),
    ana: line(closed, ana),
    three: line({ ...closed, releasers: ["ana", "bo", "cy"] }, ana),
    five: line({ ...closed, releasers: ["ana", "bo", "cy", "dee", "eve"] }, ana),
    going: line({ inFlight: "v0.4.2" }),
    failed: line({ failed: "v0.4.2", offered: false, refused: true, mayRelease: false }),
    landed: line(
      { offered: false, refused: true, mayRelease: false, count: 0 },
      undefined,
      true,
    )?.[0],
    firstYours: first(true),
    firstTeam: first(false),
    firstTheirs: first(false, { putLiveByOthers: true, releasers: ["ana"] }),
    firstNobody: first(false, { putLiveByOthers: true, releasers: [] }),
    firstEmptyOthers: first(false, {
      putLiveByOthers: true,
      putLiveEmpty: true,
      count: 0,
      releasers: ["ana"],
    }),
    firstEmpty: first(false, { putLiveByOthers: false, putLiveEmpty: true, count: 0 }),
    firstSetup: first(false, {
      putLiveEmpty: false,
      count: 0,
      putLiveSays: "Waits for Lark's setup to be merged into main",
    }),
    unknown: line({ fromRoot: true }),
  }).toEqual({
    yours: ["Production runs v0.4.1", null],
    ana: ["You can't release", "Ana can"],
    three: ["You can't release", "Ana, Bo or Cy can"],
    five: ["You can't release", "Ana, Bo and 3 others can", ["Ana", "Bo", "Cy", "Dee", "Eve"]],
    going: ["v0.4.2", "Your users stay on v0.4.1 until it's live"],
    failed: ["v0.4.2 didn't go live", "last full release v0.4.1"],
    landed: "v0.4.2",
    firstYours: null,
    firstTeam: ["You can't put it live", null],
    firstTheirs: ["You can't put it live", "Ana can"],
    firstNobody: ["You can't put it live", "an Owner or Admin can"],
    firstEmptyOthers: ["Merge a change into main first", null],
    firstEmpty: ["Merge a change into main first", null],
    firstSetup: ["Waits for Lark's setup to be merged into main", null],
    unknown: ["Everything merged goes live", "some of these 3 changes may be live already"],
  });
});

/** Kim reads the card; Ana is who answers. Nobody's name is known for `ghost`. */
const KIM: MergedGateReader = {
  id: "kim",
  nameOf: (id) => ({ kim: "Kim", ana: "Ana", ada: "Ada", bo: "Bo", cy: "Cy" })[id],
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
it("WSA-ASKRELEASE: One who can't release picks whom to ask, whoever released here last first and never somebody unnamed, then reads each person's own answer: who said not now, who hasn't answered, who can no longer release; whoever owes no answer can be asked, one who said not now last and never suggested; a stopped release keeps its own line first with the ask beside it; breaks: one person's not now reads as everyone's, or somebody who said it can't be asked again", () => {
  const closed = {
    offered: false,
    refused: true,
    mayRelease: false,
    releasers: ["ada", "ana", "bo", "ghost"],
    releasedBy: [
      { id: "ada", at: "2026-11-01T08:00:00Z" },
      { id: "bo", at: "2026-11-20T08:00:00Z" },
    ],
    mayRequest: true,
  };
  const of = (release: Partial<MergedGateRelease>, reason: HqWork["release"]["reason"] = null) => {
    const state = mergedGateOf({ ...open, ...closed, ...release }, work(reason), KIM);
    const line = releaseCardLine(state, READS);
    const request = "request" in state ? state.request : undefined;
    const choices = request?.choices ?? [];
    return [
      request?.kind,
      line?.who,
      line?.then,
      choices.map(({ name }) => name).join(),
      suggestedChoice(choices)?.name,
    ];
  };
  const no = { declinedAt: "2026-12-02T14:05:00Z" };
  const ask = (...from: Parameters<typeof askAt>) => ({ requests: [askAt(...from)] });
  expect({
    before: of({}),
    noDoor: of({ mayRequest: false }),
    asked: of(ask("kim", 12, ["bo"])),
    two: of(ask("kim", 12, ["bo", "ana"])),
    one: of(ask("kim", 12, ["bo", "ana"], { bo: no })),
    all: of(ask("kim", 12, ["bo", "ana"], { bo: no, ana: no })),
    lost: of({ ...ask("kim", 12, ["bo"], { bo: { lost: true } }), releasers: ["ana"] }),
    failed: of({ ...ask("kim", 12, ["bo"]), failed: "v0.4.2" }),
    first: of(
      { ...ask("kim", 12, ["bo"]), putLive: false, putLiveByOthers: true, count: 1 },
      "first-setup",
    ),
    someoneElse: of(ask("ada", 10, ["bo"])),
    onlyUnnamed: of({ releasers: ["ghost"] }).slice(0, 2),
  }).toEqual({
    before: ["mayAsk", "You can't release", "Bo, Ada and 2 others can", "Bo,Ada,Ana", "Bo"],
    noDoor: [undefined, "You can't release", "Bo, Ada and 2 others can", "", undefined],
    asked: ["asked", "You asked Bo", expect.stringMatching(/^\d\d:12$/), "Ada,Ana", "Ada"],
    two: ["asked", "You asked Bo and Ana", expect.stringMatching(/^\d\d:12$/), "Ada", "Ada"],
    one: [
      "asked",
      "Bo said not now",
      expect.stringMatching(/^Dec 2, \d\d:05 · Ana hasn't answered$/),
      "Ada,Bo",
      "Ada",
    ],
    all: [
      "asked",
      "Bo and Ana said not now",
      expect.stringMatching(/^Dec 2, \d\d:05$/),
      "Ada,Bo,Ana",
      "Ada",
    ],
    lost: ["asked", "Bo can no longer release", null, "Ana", "Ana"],
    failed: [
      "asked",
      "v0.4.2 didn't go live",
      expect.stringMatching(/^you asked Bo · \d\d:12$/),
      "Ada,Ana",
      "Ada",
    ],
    first: ["asked", "You asked Bo", expect.stringMatching(/^\d\d:12$/), "Ada,Ana", "Ada"],
    someoneElse: ["mayAsk", "You can't release", "Bo, Ada and 2 others can", "Bo,Ada,Ana", "Bo"],
    onlyUnnamed: [undefined, "You can't release"],
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (release.offered || release.putLive === true) return {}; →   if (release.offered) return {};
it("WSA-ASKEDSAME: A release reads the same for whoever can make it, before Production too, whether somebody asked them, asked somebody else or was told not now, or they asked before they could; breaks: the card says who asked, which Needs you says already, or offers its reader an ask", () => {
  const no = { ana: { declinedAt: "2026-12-03T09:00:00Z" } };
  const requests = [
    askAt("kim", 12, ["ana", "bo"]),
    askAt("ada", 13, ["bo"]),
    askAt("bo", 14, ["ana"], no),
    // Asked before the right came.
    askAt("ana", 15, ["bo"]),
  ];
  const first = { offered: false, putLive: true, count: 1 };
  const of = (release: Partial<MergedGateRelease>, reason: HqWork["release"]["reason"] = null) =>
    mergedGateOf({ ...open, ...release }, work(reason), { ...KIM, id: "ana" });
  expect([
    of({ requests }),
    of({ requests, fromRoot: true }),
    of({ ...first, requests }, "first-setup"),
  ]).toEqual([of({}), of({ fromRoot: true }), of(first, "first-setup")]);
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |           askedWords(gate.request, { nowMs, clock }) ?? →           null ??
it("WSA-ASKEDHEAD: Where the release stands under a head of its own (the work panel, the Board), the head says whom the reader asked and what they answered, a first release's too; breaks: whoever asked reads only who can release, and nothing of their ask", () => {
  const requests = [askAt("kim", 12, ["bo"])];
  const closed = {
    offered: false,
    refused: true,
    mayRelease: false,
    releasers: ["bo"],
    mayRequest: true,
    count: 2,
  };
  const of = (release: Partial<MergedGateRelease>, reason: HqWork["release"]["reason"] = null) =>
    mergedGateView(
      mergedGateOf({ ...open, ...closed, ...release }, work(reason), KIM),
      READS.nowMs,
      READS.clock,
    )?.detail;
  const asked = expect.stringMatching(/^You asked Bo · \d\d:12$/);
  expect({
    before: of({}),
    asked: of({ requests }),
    first: of({ requests, putLive: false, putLiveByOthers: true }, "first-setup"),
  }).toEqual({ before: "Bo can release", asked, first: asked });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   return own === shown ? releaseCardLine(gate, reads) : null; →   return releaseCardLine(gate, reads);
it("WSA-PASTLINE: A past release's card says no line of the gate's own release: v0.4.0's card, with v0.4.2 live, says nothing under its title, while v0.4.2's card and the next release's say v0.4.2 and when it landed; breaks: an older release's sheet reads as the live one (Release v0.4.0 · v0.4.2 Today)", () => {
  const gate = mergedGateOf(open, {
    ...work("nothing-new"),
    live: { tag: "v0.4.2", at: "2026-12-03T09:59:00Z" },
  });
  const words = (shown: string | undefined) => {
    const said = releaseCardLineFor(gate, shown, READS);
    return said === null ? null : said.who;
  };
  expect({ past: words("v0.4.0"), live: words("v0.4.2"), next: words(undefined) }).toEqual({
    past: null,
    live: "v0.4.2",
    next: "v0.4.2",
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   const own = "version" in gate ? gate.version : null; →   const own = gate.g === "released" ? gate.version : null;
it("WSA-STOPPEDLINE: A release that stopped says on its own card that it didn't go live, and when the reader had asked for it; breaks: whoever asked opens Release failed and reads nothing of their request", () => {
  const gate = mergedGateOf(
    {
      ...open,
      offered: false,
      refused: true,
      mayRelease: false,
      failed: "v0.4.2",
      requests: [
        {
          by: "u-me",
          at: "2026-12-03T09:12:00Z",
          changes: [12],
          asked: [{ id: "u-ana", at: "2026-12-03T09:12:00Z" }],
        },
      ],
    },
    work(),
    { id: "u-me", nameOf: () => "Ana" },
  );
  expect(releaseCardLineFor(gate, "v0.4.2", READS)).toEqual({
    who: "v0.4.2 didn't go live",
    then: expect.stringMatching(/^you asked Ana · \d\d:12$/),
  });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |   if (work === "reading") return { g: "unread" }; →   if (work === "reading") return { g: "nothing", runs: null };
it("WSA-WORKFIRST: While the Work answer is still coming, the gate says nothing, though HQ's offer already counts nine merged changes the reader may not release; breaks: a project whose nine changes all run in Production opens on '9 changes wait' and takes it back", () => {
  const offer = { ...open, offered: false, refused: true, mayRelease: false, count: 9 };
  expect(mergedGateOf(offer, "reading")).toEqual({ g: "unread" });
});

// witness: packages/client-runtime/src/zerops/work/mergedGate.ts |  && gate.next !== sent.offered); → );
it("WSA-SENTSTANDS: A release sent from a card stays that card's own while HQ takes it, while it runs and once it is live, also where the card is then opened on it by its tag, under the version HQ offered or one the reader typed over it, until HQ offers another or the card is opened on another; breaks: a release slid as v2.0.0 while HQ still offers v0.4.2 gets its slide back mid-press, and the list the reader watched goes and comes back", () => {
  const offers = mergedGateOf(open, work());
  const runs = mergedGateOf({ ...open, inFlight: "v0.4.2" }, work());
  const next = mergedGateOf({ ...open, suggestion: "v0.4.3" }, work());
  const sent = { tag: "v0.4.2", offered: "v0.4.2" };
  const typed = { tag: "v2.0.0", offered: "v0.4.2" };
  expect([
    sentStands(offers, undefined, undefined),
    sentStands(offers, sent, undefined),
    sentStands(offers, typed, undefined),
    sentStands(runs, sent, undefined),
    sentStands(runs, sent, "v0.4.2"),
    sentStands(next, sent, undefined),
    sentStands(next, typed, undefined),
    sentStands(runs, sent, "v0.4.0"),
  ]).toEqual([false, true, true, true, true, false, false, false]);
});
