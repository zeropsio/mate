import type {
  ChangePart,
  ChangePlace,
  ChangeSites,
} from "@t3tools/client-runtime/zerops/changeSites";
import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";

import { DraftOpeningStill } from "~/components/zerops/process/__fixtures__/draftOpening";
import { SitesArrivingStill } from "~/components/zerops/process/__fixtures__/sitesArriving";
import { ChangeCard, type ChangeCardProps } from "~/components/zerops/process/ChangeCard";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import { at, crew, dana, hqStep, lark, readerAt } from "./work.fixtures";
import states from "./change-card.states";
import { NOW } from "./time.fixtures";

/** Dana reads every state at 16:40, so its clock reads the same on every look. */
const reader = readerAt("16:40");
const work = { process: "work", mate: lark, owner: dana } as const;
const TITLE = "Simple weather dashboard";
const NUMBER = 2;
const you = { kind: "person", person: dana } as const;

const facts = (extra: Partial<ChangeCardFacts> = {}): ChangeCardFacts => ({
  number: NUMBER,
  app: "t1",
  production: false,
  ...extra,
});

interface CardState {
  readonly process: WorkProcess;
  readonly facts?: ChangeCardFacts;
  readonly minimised?: boolean;
  /** No Draft yet: what it is known by, and in what words. */
  readonly making?: { readonly knownBy: "task" | "request"; readonly words: string };
  /** No Draft yet, until the press under the card opens one: the moment its number arrives. */
  readonly opens?: boolean;
  /** Its side panel is open. */
  readonly picked?: boolean;
  /** Where it runs once a press stands for a part's address arriving, in place. */
  readonly arrives?: ChangeSites;
}

/** Where a part runs for it, at a made-up address of its Mate's. */
const part = (
  name: string,
  host: string | undefined,
  extra: Partial<Pick<ChangePart, "mark" | "words" | "build">> = {},
): ChangePart => ({
  key: `${name}:${host ?? "none"}`,
  name,
  mark: "running",
  words: "Running",
  ...extra,
  ...(host === undefined
    ? {}
    : { address: { url: `https://${host}`, host, groupId: "weather", mateProjectId: lark.id } }),
});

const ASLEEP = { mark: "asleep", words: "Asleep" } as const;
const BUILDING = { mark: "busy", words: "Building" } as const;
/** Its build as the platform runs it, `secondsIn` before the kit's clock (`NOW`), at step `step` of three. */
const builtSoFar = (secondsIn: number, step: number) =>
  ({
    ...BUILDING,
    build: {
      since: new Date(NOW - secondsIn * 1000).toISOString(),
      at: step,
      steps: 3,
      usualMs: 120_000,
    },
  }) as const;
/** 46 seconds in, at its build commands. */
const BUILT_SO_FAR = builtSoFar(46, 1);
/** 92 seconds in, deploying. */
const DEPLOYING = builtSoFar(92, 2);
const WAKING = { mark: "busy", words: "Waking" } as const;
const FAILED = { mark: "failed", words: "Didn’t build" } as const;
/** Merged into an application with no Production: it runs on its Mate's main's preview. */
const noProduction: WorkProcess = {
  ...work,
  step: hqStep("merged", "in main"),
  at: "merged",
  inMainAt: at("16:31"),
  noProduction: true,
};
/** Merged into an application with a Production, its next release counted by HQ. */
const mergedWith: WorkProcess = {
  ...work,
  step: hqStep("merged", "in main"),
  at: "merged",
  inMainAt: at("16:31"),
};
/** Live in the release that carried it. */
const liveIn: WorkProcess = {
  ...work,
  step: hqStep("live", "live in v0.1.4"),
  at: "live",
  inMainAt: at("16:31"),
  live: { tag: "v0.1.4" },
};
/** A colleague who merges. */
const jana = { id: "jana", name: "Jana" } as const;
/** Where a change runs: a tile per part, named by its service. */
const placedSites = (
  place: ChangePlace,
  changed: ReadonlyArray<ChangePart>,
  unchanged: ReadonlyArray<ChangePart>,
): ChangeSites => ({ place, changed, unchanged });
/** Parts a change changed in one place, with none running as on main beside them. */
const changedIn =
  (place: ChangePlace) =>
  (...parts: ReadonlyArray<ChangePart>) =>
    placedSites(place, parts, []);
const inDraft = changedIn("draft");
const inPreview = changedIn("preview");
const onMain = changedIn("main");

/** An address opens beside the conversation through the viewer's session: the state hands one in. */
const signedIn = (state: CardState) => ({
  kind: "evidence" as const,
  evidence: organizationEvidence,
  props: state,
});

/** The other Draft a card may name. */
const OTHER = { number: 1, title: "Show opening hours" };

const ready: WorkProcess = {
  ...work,
  step: hqStep("making", "ready to accept", { waits: true }),
  at: "draft",
  draft: NUMBER,
  tookMs: 193_000,
  accepts: [
    { act: "accept-draft", label: "Accept" },
    { act: "accept-merge", label: "Accept and merge" },
  ],
};

const nothing = () => {};

/** Lark makes it and no Draft holds it yet. */
const makingIt: WorkProcess = { ...work, at: "building", tookMs: 64_000 };
/** Asked in the chat: the work is known only by Dana's own words. */
const REQUEST = { knownBy: "request", words: "feel free to do the weather dashboard" } as const;

/**
 * The ready Draft as `changeWorkProcess` stands it while a run of Lark's known to work on it is at
 * work (`draftAtWork`: its conversation's row says a run at work is about it, as a message aimed
 * at it from its card makes it): HQ still offers its Accept, and the card says Lark is changing it.
 */
const atWork: WorkProcess = { ...ready, changing: true };

/** The ready Draft for a colleague HQ asks nothing of: no Accept is theirs. */
const watched: WorkProcess = {
  ...ready,
  step: hqStep("making", "ready to accept"),
  accepts: [],
};

/** A state's card as the conversation hands it to `ChangeCard`. */
function cardProps({
  process,
  facts: given = facts(),
  minimised = false,
  making,
  picked = false,
}: Omit<CardState, "opens">): ChangeCardProps {
  return {
    facts: making === undefined ? given : { ...given, number: undefined },
    knownBy: making?.knownBy,
    minimised,
    nowMs: Date.parse(at("16:40")),
    number: making === undefined ? NUMBER : undefined,
    onDrop: nothing,
    onCopyLink: nothing,
    onFixMain: nothing,
    onMinimised: nothing,
    onOpen: nothing,
    onPress: nothing,
    onStop: nothing,
    process,
    reader,
    onRelated: nothing,
    // HQ asks Dana for the step where its Work step is hers.
    waits: "step" in process && process.step.waits,
    picked,
    title: making?.words ?? TITLE,
  };
}

function ChangeCardView({ opens = false, arrives, ...state }: CardState) {
  // Before its Draft, the request it is known by; opened, the Draft its Mate goes on changing.
  if (opens)
    return (
      <DraftOpeningStill
        after={cardProps({ process: atWork })}
        before={cardProps({ process: makingIt, making: REQUEST })}
      />
    );
  if (arrives !== undefined) {
    const given = state.facts ?? facts();
    return (
      <SitesArrivingStill
        after={cardProps({ ...state, facts: { ...given, sites: arrives } })}
        before={cardProps(state)}
      />
    );
  }
  return <ChangeCard {...cardProps(state)} />;
}

const checked: WorkProcess = {
  ...work,
  step: hqStep("checked", "accepted by Dana Novak", { summary: "ready to merge", waits: true }),
  at: "checked",
  accepted: { by: dana, at: at("16:31") },
  checkTookMs: 160_000,
  checkParts: 1,
  merger: you,
  mayMerge: true,
};

/** Checked, then held by GitHub's lost connection (HQ's C13). */
const githubDisconnected = (
  who: NonNullable<Extract<WorkProcess, { at: "checked" }>["hold"]>["who"],
) =>
  ({
    ...checked,
    step: hqStep("checked", "can’t merge · GitHub disconnected", {
      waits: who.kind === "person",
    }),
    hold: {
      word: "can’t merge · GitHub disconnected",
      failed: false,
      who,
      ...(who.kind === "person"
        ? { press: { act: "reconnect-github", label: "Reconnect GitHub…", look: "primary" } }
        : {}),
    },
  }) as const satisfies WorkProcess;

/** Its Accept's check failed; HQ asks Dana to have Lark fix it. */
const failed = {
  ...work,
  step: hqStep("making", "Preview build failed", { tone: "failed", waits: true }),
  at: "checking",
  accepted: { by: dana, at: at("16:31") },
  check: [{ name: "app", state: "failed" }],
  hold: {
    word: "Preview build failed",
    failed: true,
    who: you,
    press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
    reason: "2 tests failed",
  },
} as const satisfies WorkProcess;

/** Accepted, its Preview beside its Draft: each part where it runs, the Draft's as the Mate's work. */
const twoCopies = ({
  ahead = false,
  asleep = false,
  wakes = true,
  behind,
}: {
  readonly ahead?: boolean;
  readonly asleep?: boolean;
  readonly wakes?: boolean;
  readonly behind?: string;
} = {}): ChangeSites => ({
  ...inPreview(part("web", "webc2-a001-3000.prg1.zerops.app")),
  draft: {
    changed: [
      asleep
        ? part("web", wakes ? "webpool-2-a001-3000.prg1.zerops.app" : undefined, ASLEEP)
        : part("web", "webpool-2-a001-3000.prg1.zerops.app"),
    ],
    unchanged: [],
    ahead,
    asleep,
    wakes,
    version: 1,
    ...(behind === undefined ? {} : { behind }),
  },
});

/** Behind main: Update and merge with Update Preview beside it for a merger, Update Preview alone for its author. */
const behindMain = (merger: boolean): WorkProcess => ({
  ...checked,
  step: hqStep("checked", "behind main", { summary: "behind main", waits: true }),
  hold: {
    word: "behind main",
    failed: false,
    who: you,
    press: merger
      ? { act: "update-merge", label: "Update and merge", look: "primary" }
      : { act: "update-preview", label: "Update Preview", look: "primary" },
    ...(merger
      ? { also: { act: "update-preview", label: "Update Preview", look: "secondary" } }
      : {}),
  },
});

export default defineFlow(states, {
  view: ChangeCardView,
  frame: "conversation",
  states: {
    ready: { process: ready },
    "ready-no-merge": {
      process: { ...ready, accepts: [{ act: "accept-draft", label: "Accept" }] },
    },
    "ready-long-name": { process: { ...ready, mate: { ...lark, name: "Bartholomew-Maximilian" } } },
    "crew-draft": { process: { ...ready, crew } },
    "changed-after-accept": { process: { ...ready, changedSinceAccept: { by: dana } } },
    includes: { process: { ...ready, includes: [OTHER] } },
    // Lark retries the refused hand-over: its turn names this Draft, HQ has heard of no push.
    "at-work": { process: atWork },
    // Lark's turn names #1: this Draft keeps HQ's Accept.
    "at-work-other": { process: ready },
    // Free feedback after the hand-over, in the conversation whose copy stays bound to this Draft:
    // its edits land here, so Accept waits, though nothing says Lark is changing it.
    "at-work-copy": { process: { ...atWork, mateWait: { on: "work" } } },
    // Lark's rework on it hit a usage limit that resets at 19:00: Accept waits until it resumes.
    "at-work-paused": {
      process: { ...atWork, mateWait: { on: "resume", at: Date.parse(at("19:00")) } },
    },
    // Lark's run ended without a push: HQ's standing again.
    "at-work-ended": { process: ready },
    "ready-watcher": { process: watched },
    "at-work-watcher": { process: { ...watched, changing: true } },
    changing: {
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
    },
    // Not handed over yet: its Mate shows the working copy, which opens; nothing to accept.
    "working-draft": signedIn({
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
      facts: facts({ sites: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app")) }),
    }),
    // Ready, but HQ withholds its Accept until its Mate is updated (`D12`): it says so, no Accept.
    "mate-update": {
      process: { ...ready, step: hqStep("making", "needs a Mate update"), accepts: [] },
    },
    "stage-check": {
      // HQ checks that the described revision still builds on its stage: Accept waits for it.
      process: {
        ...ready,
        step: hqStep("making", "checking its stage"),
        accepts: [],
        stageCheck: {
          check: [
            { name: "api", state: "done" },
            { name: "web", state: "running" },
          ],
          checkFrom: at("16:33"),
          mayStop: true,
        },
      },
    },
    "making-request": { process: makingIt, making: REQUEST },
    "making-request-long": {
      process: makingIt,
      making: {
        knownBy: "request",
        words:
          "can you make the dashboard show the next five days too, with the rain chance for each day and a small icon, and keep today's card the biggest one",
      },
    },
    "making-task": { process: makingIt, making: { knownBy: "task", words: TITLE } },
    "making-picked": { process: makingIt, making: REQUEST, picked: true },
    opening: { process: { ...work, at: "opening", tookMs: 64_000 }, making: REQUEST },
    "draft-opens": { process: makingIt, opens: true },
    checking: {
      process: {
        ...work,
        step: hqStep("making", "checking · 1 of 2", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "app", state: "running" },
          { name: "db", state: "queued" },
        ],
      },
      facts: facts({ checkUsualMs: 300_000 }),
    },
    "checking-one": {
      process: {
        ...work,
        step: hqStep("making", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:36") },
        check: [{ name: "app", state: "running" }],
      },
      facts: facts({ checkUsualMs: 540_000 }),
    },
    // Accepted long before; HQ checks it again because main moved: its clock runs from the recheck.
    rechecking: {
      process: {
        ...work,
        step: hqStep("making", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("15:10") },
        check: [{ name: "app", state: "running" }],
        checkFrom: at("16:39"),
        mainMoved: "shop",
      },
      facts: facts({ checkUsualMs: 120_000 }),
    },
    "checking-first": {
      process: {
        ...work,
        step: hqStep("making", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [{ name: "app", state: "running" }],
      },
    },
    checked: { process: checked },
    "try-draft": signedIn({
      process: ready,
      facts: facts({ sites: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app")) }),
    }),
    "try-draft-asleep": signedIn({
      process: ready,
      facts: facts({
        sites: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app", ASLEEP)),
      }),
    }),
    "try-checking": signedIn({
      process: {
        ...work,
        step: hqStep("making", "checking · 2 of 4", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "api", state: "done" },
          { name: "admin", state: "running" },
          { name: "worker", state: "queued" },
          { name: "web", state: "queued" },
        ],
      },
      facts: facts({
        checkUsualMs: 300_000,
        // Its Draft's one copy runs web; the check builds every part, each tile flat until it passes.
        sites: inPreview(
          part("api", undefined),
          part("admin", undefined, BUILDING),
          part("worker", undefined, BUILDING),
          part("web", undefined, BUILDING),
        ),
      }),
    }),
    "try-preview": signedIn({
      process: checked,
      facts: facts({
        sites: placedSites(
          "preview",
          [part("api", "apic2-a001-8080.prg1.zerops.app")],
          [part("web", "webc2-a001-3000.prg1.zerops.app", ASLEEP)],
        ),
      }),
    }),
    "try-preview-building": signedIn({
      process: checked,
      facts: facts({
        sites: placedSites(
          "preview",
          [part("api", undefined, BUILDING)],
          [part("web", "webc2-a001-3000.prg1.zerops.app")],
        ),
      }),
    }),
    "try-preview-many": signedIn({
      process: checked,
      facts: facts({
        sites: placedSites(
          "preview",
          [
            part("api", "apic2-a001-8080.prg1.zerops.app"),
            part("worker", "workerc2-a001.prg1.zerops.app"),
            part("billing", undefined, BUILDING),
          ],
          [
            part("web", "webc2-a001-3000.prg1.zerops.app"),
            part("admin", "adminc2-a001-3000.prg1.zerops.app", ASLEEP),
            part("auth", "authc2-a001-8080.prg1.zerops.app"),
            part("search", "searchc2-a001-7700.prg1.zerops.app", ASLEEP),
            part("mail", "mailc2-a001-8025.prg1.zerops.app"),
            part("docs", "docsc2-a001.prg1.zerops.app", ASLEEP),
            part("cron", "cronc2-a001.prg1.zerops.app"),
          ],
        ),
      }),
    }),
    "try-waking": signedIn({
      process: ready,
      facts: facts({
        sites: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app", WAKING)),
      }),
    }),
    "try-failed": signedIn({
      process: checked,
      facts: facts({
        sites: inPreview(
          part("web", "webc2-a001-3000.prg1.zerops.app"),
          part("api", undefined, FAILED),
        ),
      }),
    }),
    // After Accept: the Preview (version 1 on main) and beside it the Draft, Lark's current work.
    "two-copies": signedIn({
      process: checked,
      facts: facts({ sites: twoCopies() }),
    }),
    "two-copies-ahead-asleep": signedIn({
      process: ready,
      facts: facts({ sites: twoCopies({ ahead: true, asleep: true, wakes: true }) }),
    }),
    "two-copies-asleep-no-wake": signedIn({
      process: checked,
      facts: facts({ sites: twoCopies({ asleep: true, wakes: false }) }),
    }),
    // Main moved since its Preview was built: a merger updates and merges in one press.
    "behind-main": signedIn({
      process: behindMain(true),
      facts: facts({ sites: twoCopies({ behind: "app" }) }),
    }),
    "behind-main-author": signedIn({
      process: behindMain(false),
      facts: facts({ sites: twoCopies({ behind: "app" }) }),
    }),
    "try-ten": signedIn({
      process: { ...checked, checkParts: 10 },
      facts: facts({
        sites: inPreview(
          part("web", "webc2-a001-3000.prg1.zerops.app"),
          part("admin", "adminc2-a001-3000.prg1.zerops.app"),
          part("api", "apic2-a001-8080.prg1.zerops.app"),
          part("auth", "authc2-a001-8080.prg1.zerops.app"),
          part("billing", "billingc2-a001-8080.prg1.zerops.app"),
          part("search", undefined, BUILDING),
          part("notify", "notifyc2-a001-8080.prg1.zerops.app", ASLEEP),
          part("docs", "docsc2-a001.prg1.zerops.app"),
          part("status", "statusc2-a001.prg1.zerops.app"),
          part("gateway", "gatewayc2-a001-8080.prg1.zerops.app"),
        ),
      }),
    }),
    "checked-colleague": signedIn({
      process: {
        ...checked,
        step: hqStep("checked", "accepted by Dana Novak"),
        merger: { kind: "person", person: jana },
        mayMerge: undefined,
      },
      facts: facts({ sites: inPreview(part("web", "webc2-a001-3000.prg1.zerops.app")) }),
    }),
    "main-failed": { process: checked, facts: facts({ mainFailed: { parts: ["api"] } }) },
    "main-failed-draft": {
      process: { ...watched, owner: { id: "rhea", name: "Rhea" } },
      facts: facts({ mainFailed: { parts: ["api", "web"] } }),
    },
    "built-on": {
      process: {
        ...checked,
        step: hqStep("checked", "waits for Show opening hours"),
        waitsOn: OTHER,
      },
    },
    "checked-any-merger": {
      process: {
        ...checked,
        step: hqStep("checked", "accepted by Dana Novak"),
        merger: { kind: "role", words: "a merger" },
      },
    },
    "github-disconnected": { process: githubDisconnected(you) },
    "github-disconnected-member": {
      process: githubDisconnected({ kind: "role", words: "an Owner or Admin" }),
    },
    failed: { process: failed },
    "failed-told": {
      process: {
        ...work,
        step: hqStep("making", "Preview build failed", { tone: "failed" }),
        at: "checking",
        accepted: { by: dana, at: at("16:31") },
        check: [{ name: "app", state: "failed" }],
        hold: {
          word: "Preview build failed",
          failed: true,
          who: you,
          reason: "2 tests failed",
          told: true,
        },
      },
    },
    merged: {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
    },
    "merged-main-building": {
      process: noProduction,
      facts: facts({ sites: onMain(part("app", undefined, BUILT_SO_FAR)) }),
    },
    "merged-main-queued": {
      process: noProduction,
      facts: facts({ sites: onMain(part("app", undefined, BUILDING)) }),
    },
    "merged-main-runs": signedIn({
      process: noProduction,
      facts: facts({ sites: onMain(part("app", "appstage-a001-3000.prg1.zerops.app")) }),
    }),
    "merged-main-failed": {
      process: noProduction,
      facts: facts({
        sites: onMain(part("app", undefined, FAILED)),
        mainFailed: { parts: ["app"] },
      }),
    },
    "merged-parts-building": {
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", undefined, DEPLOYING),
          part("admin", undefined, BUILT_SO_FAR),
          part("api", undefined, BUILDING),
          part("web", undefined, BUILDING),
        ),
      }),
    },
    "merged-outside": {
      process: { ...mergedWith, outsideProduction: true },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", undefined, DEPLOYING),
          part("admin", undefined, BUILT_SO_FAR),
          part("api", undefined, BUILDING),
          part("web", undefined, BUILDING),
        ),
      }),
    },
    "merged-one-failed": signedIn({
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", "appstage-a001-3000.prg1.zerops.app"),
          part("api", undefined, FAILED),
          part("admin", "adminstage-a001-3000.prg1.zerops.app"),
        ),
      }),
    }),
    "merged-arrives": signedIn({
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", "appstage-a001-3000.prg1.zerops.app"),
          part("admin", undefined, DEPLOYING),
          part("api", undefined, BUILT_SO_FAR),
          part("web", "webstage-a001-3000.prg1.zerops.app"),
        ),
      }),
      arrives: onMain(
        part("app", "appstage-a001-3000.prg1.zerops.app"),
        { ...part("admin", "adminstage-a001-3000.prg1.zerops.app"), key: "admin:none" },
        part("api", undefined, BUILT_SO_FAR),
        part("web", "webstage-a001-3000.prg1.zerops.app"),
      ),
    }),
    "merged-built": signedIn({
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", undefined, DEPLOYING),
          part("worker", undefined, BUILT_SO_FAR),
          part("api", undefined, BUILT_SO_FAR),
        ),
      }),
      arrives: onMain(
        { ...part("app", "appstage-a001-3000.prg1.zerops.app"), key: "app:none" },
        part("worker", undefined),
        part("api", undefined),
      ),
    }),
    "merged-next": {
      process: { ...mergedWith, others: 2 },
    },
    live: signedIn({
      process: {
        ...work,
        step: hqStep("live", "live in v0.2.0"),
        at: "live",
        inMainAt: at("16:31"),
        live: { tag: "v0.2.0" },
      },
      facts: facts({
        production: true,
        productionSites: placedSites("production", [part("app", "app-a001.prg1.zerops.app")], []),
      }),
    }),
    "stops-progress-one": signedIn({
      process: ready,
      facts: facts({ sites: inDraft(part("app", "appdev-a001-3000.prg1.zerops.app")) }),
    }),
    "stops-progress-three": signedIn({
      process: ready,
      facts: facts({
        sites: inDraft(
          part("app", "appdev-a001-3000.prg1.zerops.app"),
          part("api", "apidev-a001-8080.prg1.zerops.app"),
          part("admin", "admindev-a001-3000.prg1.zerops.app"),
        ),
      }),
    }),
    "stops-review-one": signedIn({
      process: checked,
      facts: facts({ sites: inPreview(part("app", "appc23-a001-3000.prg1.zerops.app")) }),
    }),
    "stops-review-three": signedIn({
      process: checked,
      facts: facts({
        sites: inPreview(
          part("app", "appc23-a001-3000.prg1.zerops.app"),
          part("api", "apic23-a001-8080.prg1.zerops.app"),
          part("admin", undefined, BUILDING),
        ),
      }),
    }),
    "stops-merged-one": signedIn({
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(part("app", "appstage-a001-3000.prg1.zerops.app")),
      }),
    }),
    "stops-merged-three": signedIn({
      process: { ...mergedWith, others: 2 },
      facts: facts({
        production: true,
        sites: onMain(
          part("app", "appstage-a001-3000.prg1.zerops.app"),
          part("api", "apistage-a001-8080.prg1.zerops.app"),
          part("admin", undefined, BUILT_SO_FAR),
        ),
      }),
    }),
    "stops-live-one": signedIn({
      process: liveIn,
      facts: facts({
        production: true,
        productionSites: placedSites("production", [part("app", "weather.example.com")], []),
      }),
    }),
    "stops-live-three": signedIn({
      process: liveIn,
      facts: facts({
        production: true,
        productionSites: placedSites(
          "production",
          [
            part("app", "weather.example.com"),
            part("api", "api.weather.example.com"),
            part("admin", "admin.weather.example.com"),
          ],
          [],
        ),
      }),
    }),
    minimised: {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
      minimised: true,
    },
    "minimised-ready": { process: ready, minimised: true },
    "minimised-at-work": { process: atWork, minimised: true },
    picked: { process: ready, picked: true },
    "minimised-picked": { process: ready, minimised: true, picked: true },
    "minimised-failed": { process: failed, minimised: true },
    "minimised-told": {
      process: {
        ...failed,
        step: { ...failed.step, waits: false },
        hold: {
          word: failed.hold.word,
          failed: true,
          who: you,
          reason: "2 tests failed",
          told: true,
        },
      },
      minimised: true,
    },
    "minimised-changing": {
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
      minimised: true,
    },
    // HQ's stage check had to wait: its Mate is offline, or Zerops did not answer.
    "stage-check-waiting": {
      process: {
        ...ready,
        step: hqStep("making", "checking its stage"),
        accepts: [],
        stageCheck: { check: [{ name: "Preview", state: "queued" }], mayStop: true },
      },
    },
    // HQ's stage check failed: its Mate was told once, and Accept waits for a version that passes.
    "stage-check-failed": {
      process: {
        ...ready,
        step: hqStep("making", "Preview build failed", { tone: "failed" }),
        accepts: [],
        hold: {
          word: "Preview build failed",
          failed: true,
          who: { kind: "mate" },
          reason: "gunicorn: command not found",
          told: true,
        },
      },
    },
    "minimised-stage-check": {
      // HQ checks that the described revision still builds on its stage: Accept waits for it.
      process: {
        ...ready,
        step: hqStep("making", "checking its stage"),
        accepts: [],
        stageCheck: {
          check: [
            { name: "api", state: "done" },
            { name: "web", state: "running" },
          ],
          checkFrom: at("16:33"),
          mayStop: true,
        },
      },
      minimised: true,
    },
    "minimised-making": { process: makingIt, minimised: true, making: REQUEST },
    "minimised-making-task": {
      process: makingIt,
      minimised: true,
      making: { knownBy: "task", words: TITLE },
    },
  },
});
