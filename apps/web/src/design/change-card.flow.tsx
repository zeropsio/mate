import type { ChangeCardLinks, ChangePart } from "@t3tools/client-runtime/zerops/changeSites";
import type { CardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessMergeAsk } from "@t3tools/client-runtime/zerops/work/mergeAsk";
import {
  noProductionGate,
  readyGate,
  releasingGate,
} from "@t3tools/client-runtime/zerops/work/__fixtures__/mergedGate";

import { ComposerAim } from "~/components/chat/ComposerAim";
import { DraftOpeningStill } from "~/components/zerops/process/__fixtures__/draftOpening";
import {
  ChangeCanvasHost,
  ChangeOnCanvas,
} from "~/components/zerops/designs/review/ChangeOnCanvas";
import { ReviewCanvas } from "~/components/zerops/designs/review/ReviewCanvas";
import { PRESS_SAID } from "~/components/zerops/process/__fixtures__/pressSaid";
import { ChangeCard, type ChangeCardProps } from "~/components/zerops/process/ChangeCard";
import type { QuotedRequestPictures } from "~/components/zerops/process/QuotedRequest";

import { organizationEvidence } from "./add-mate.fixtures";
import {
  exampleProcess,
  type ExampleWork as WorkProcess,
} from "@t3tools/client-runtime/zerops/work/__fixtures__/exampleWork";
import { sentences } from "@t3tools/client-runtime/zerops/work/__fixtures__/cardSentences";
import { sketches } from "./request-pictures.fixtures";
import { defineFlow } from "./mount";
import { at, crew, dana, hqStep, lark, readerAt } from "./work.fixtures";
import states from "./change-card.states";

/** Dana reads every state at 16:40, so its clock reads the same on every look. */
const reader = readerAt("16:40");
/** HQ offers Dana its Send back on each of its Drafts and accepted changes: Ask Lark to change it. */
const work = { process: "work", mate: lark, owner: dana, maySendBack: true } as const;
const TITLE = "Simple weather dashboard";
const NUMBER = 2;
const you = { kind: "person", person: dana } as const;

/**
 * A state's facts: its parts read, none unless it gives them (`reading` draws them still read);
 * HQ's release offer lets Dana release v0.2.1 unless the state says otherwise.
 */
const facts = (extra: Partial<CardFacts> = {}): CardFacts => ({
  app: "t1",
  links: { kind: "none" },
  releaseGate: readyGate(3, "v0.2.1"),
  ...extra,
});

interface CardState {
  readonly process: WorkProcess;
  readonly facts?: CardFacts;
  readonly minimised?: boolean;
  /** No Draft yet: what it is known by, in what words, and a request's pictures. */
  readonly making?: {
    readonly knownBy: "task" | "request";
    readonly words: string;
    readonly pictures?: QuotedRequestPictures;
  };
  /** No Draft yet, until the press under the card opens one: the moment its number arrives. */
  readonly opens?: boolean;
  /** Its side panel is open. */
  readonly picked?: boolean;
  /** Its presses cannot be sent yet: HQ's record of it is still read. */
  readonly held?: boolean;
  /** What its last press came to, where it says something. */
  readonly said?: ChangeCardProps["said"];
  /** Its title, where it is not the usual one. */
  readonly title?: string;
  /** Ask pressed, the composer under it aimed at the change. */
  readonly aimed?: boolean;
  /** Every sentence a card can carry, a card each. */
  readonly sentences?: boolean;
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
const STOPPED = { mark: "stopped", words: "Stopped" } as const;
const BUILDING = { mark: "busy", words: "Building" } as const;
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
  way: {
    accepted: { by: dana, at: at("16:12") },
    pullRequest: { number: 2, url: "https://github.com/example/weather/pull/2", at: at("16:12") },
    checkParts: 1,
  },
};
/** A colleague who merges. */
const jana = { id: "jana", name: "Jana" } as const;

/** Whom Dana, who may not merge, may ask for the merge: Jana merged here last. */
const mayAsk = (...names: ReadonlyArray<"Jana Dvorak" | "Kim Park" | "Ada Lind">) =>
  names.map((name) => ({ id: name, name, picture: null, last: false, declined: false }));
const waitsToAsk = (mergeAsking: ProcessMergeAsk): WorkProcess => ({
  ...(checked as Extract<WorkProcess, { readonly at: "checked" }>),
  step: hqStep("checked", "accepted by Dana Novak", { cell: "change" }),
  merger: { kind: "role", words: "a merger" },
  mayMerge: undefined,
  mergeAsking,
});
/**
 * The card's links to a copy of the change: a tile per part, its changed parts, then those that
 * run as on main beside them (in the report's order, the entry part first).
 */
const placedSites = (
  place: "draft" | "preview",
  changed: ReadonlyArray<ChangePart>,
  unchanged: ReadonlyArray<ChangePart>,
): ChangeCardLinks => ({
  kind: "copy",
  place,
  parts: [
    ...unchanged.map((one) => ({ ...one, changed: false })),
    ...changed.map((one) => ({ ...one, changed: true })),
  ],
});
/**
 * A Draft across twelve parts, in the report's order: its front door and two more it changed, five
 * it runs beside, and four with no address (a worker, a cron, a database, a cache), which draw no
 * tile.
 */
const TWELVE_PARTS: ChangeCardLinks = {
  kind: "copy",
  place: "draft",
  parts: (
    [
      ["app", true],
      ["admin", false],
      ["api", true],
      ["docs", false],
      ["auth", false],
      ["billing", true],
      ["search", false],
      ["mail", false],
    ] as const
  ).map(([name, changed]) => ({
    ...part(name, `${name}dev-a001-3000.prg1.zerops.app`),
    changed,
  })),
};
/** A change of the app alone, the parts it uses running beside it unchanged. */
const besideIt = (...unchanged: ReadonlyArray<ChangePart>): ChangeCardLinks => ({
  kind: "copy",
  place: "draft",
  parts: [
    { ...part("app", APP_DEV), changed: true },
    ...unchanged.map((one) => ({ ...one, changed: false })),
  ],
});
const LONG_TITLE =
  "Star Wars theme for the landing page: yellow and lightsaber blue on a starfield, condensed headings, squarer cards";
/** Parts a change changed in one place, with none running as on main beside them. */
const changedIn =
  (place: "draft" | "preview") =>
  (...parts: ReadonlyArray<ChangePart>) =>
    placedSites(place, parts, []);
const inDraft = changedIn("draft");
const inPreview = changedIn("preview");
/**
 * Its preview's build under way, or done with a part that did not build: every part in its seat,
 * the entry part that comes along unchanged first, each a link only where its copy still runs.
 */
const ofBuild = (
  kind: "building" | "failed",
  unchanged: ChangePart,
  changed: ChangePart,
  place: "draft" | "preview" = "preview",
): ChangeCardLinks => ({
  kind,
  place,
  parts: [
    { ...unchanged, changed: false },
    { ...changed, changed: true },
  ],
});
/** A change of one part, which did not build. */
const ONE_FAILED: ChangeCardLinks = {
  kind: "failed",
  place: "preview",
  parts: [{ ...part("docs", undefined, { mark: "failed", words: "Didn’t build" }), changed: true }],
};
/** The entry part `app` that comes along unchanged, and the `api` the change changed. */
const APP_DEV = "appdev-a001-3000.prg1.zerops.app";
const API_DEV = "apidev-a001-8080.prg1.zerops.app";
const APP_PREVIEW = "appc2-a001-3000.prg1.zerops.app";
const API_PREVIEW = "apic2-a001-8080.prg1.zerops.app";
const OFF = { mark: "unknown", words: "" } as const;
/** A check's tiles: each part the build makes, none of them open yet. */
const buildingParts = (...names: ReadonlyArray<string>): ChangeCardLinks => ({
  kind: "building",
  place: "preview",
  parts: names.map((name) => ({ ...part(name, undefined, BUILDING), changed: true })),
});
/** Its Mate's main running the merged change, the same two parts. */
const MAIN_SITES: ChangeCardLinks = {
  kind: "copy",
  place: "main",
  parts: [
    { ...part("app", "appstage-a001-3000.prg1.zerops.app"), changed: false },
    { ...part("api", "apistage-a001-8080.prg1.zerops.app"), changed: true },
  ],
};
/** Merged, main not running it: its preview's two parts keep opening. */
const untilMain = (main: "building" | "failed"): ChangeCardLinks => ({
  kind: "copy",
  place: "preview",
  main,
  parts: [
    { ...part("app", APP_PREVIEW), changed: false },
    { ...part("api", API_PREVIEW), changed: true },
  ],
});
/** Six parts it changed, the fifth of which did not build. */
const FAILED_FIFTH: ChangeCardLinks = {
  kind: "failed",
  place: "preview",
  parts: ["app", "api", "admin", "auth", "billing", "search"].map((name) => ({
    ...part(name, undefined, name === "billing" ? FAILED : OFF),
    changed: true,
  })),
};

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
    { act: "force-merge", label: "Merge now, unchecked" },
  ],
};

const nothing = () => {};

/** Lark makes it and no Draft holds it yet. */
const makingIt: WorkProcess = { ...work, at: "building", tookMs: 64_000 };
/** Asked in the chat: the work is known only by Dana's own words. */
const REQUEST = { knownBy: "request", words: "feel free to do the weather dashboard" } as const;
/** Asked with a sketch alone: the request is the picture. */
const PICTURE_ONLY = {
  knownBy: "request",
  words: "",
  pictures: sketches(1),
} as const;

/**
 * The ready Draft as `changeWorkProcess` stands it while a run of Lark's known to work on it is at
 * work (`draftAtWork`: its conversation's row says a run at work is about it, as a message aimed
 * at it from its card makes it): HQ still offers its Accept, and the card says Lark is changing it.
 */
const atWork: WorkProcess = { ...ready, changing: true };

/** Nova, whose Draft Dana reads without a step of hers in it. */
const nova = { id: "nova", name: "Nova" } as const;

/** The ready Draft whose clash with main its Mate was told of: HQ offers no Accept while it repairs. */
const clashFixing: WorkProcess = {
  ...ready,
  step: hqStep("making", "ready to accept"),
  accepts: [],
};

/** The ready Draft for a colleague HQ asks nothing of: no Accept is theirs; Nova accepts it. */
const watched: WorkProcess = {
  ...ready,
  owner: nova,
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
  held = false,
  title = TITLE,
  said,
}: Omit<CardState, "opens">): ChangeCardProps {
  return {
    said,
    // Its last press waits for HQ's answer: every act of the change waits with it.
    standingOf: held
      ? () => ({ held: "Reconnecting…" })
      : said === undefined
        ? undefined
        : () => "waits",
    facts: given,
    knownBy: making?.knownBy,
    pictures: making?.pictures,
    minimised,
    nowMs: Date.parse(at("16:40")),
    number: making === undefined ? NUMBER : undefined,
    onDrop: nothing,
    onCopyLink: nothing,
    onMinimised: nothing,
    onOpen: nothing,
    onPress: nothing,
    process: exampleProcess(process),
    reader,
    onRelated: nothing,
    // HQ asks Dana for the step where its Work step is hers.
    waits: "step" in process && process.step.waits,
    picked,
    title: making?.words ?? title,
  };
}

function ChangeCardView({
  opens = false,
  aimed = false,
  sentences: all = false,
  ...state
}: CardState) {
  if (all)
    return (
      <div className="grid gap-3">
        {sentences(ready, checked).map((process) => {
          const { label, line } = process.offered?.reading.now ?? {};
          return <ChangeCard key={`${label} ${line}`} {...cardProps({ process })} />;
        })}
      </div>
    );
  if (aimed)
    return (
      <div className="grid gap-3">
        <ChangeCard {...cardProps(state)} />
        {/* The composer's stand-in, aimed at the change as Ask's press leaves it. */}
        <div className="grid min-h-28 content-between rounded-sheet border border-border bg-card p-3 shadow-sm">
          <ComposerAim draft={{ appId: "t1", number: NUMBER }} onClear={nothing} />
          <span className="text-body text-muted-foreground">{`What should ${lark.name} change?`}</span>
        </div>
      </div>
    );
  // Before its Draft, the request it is known by; opened, the Draft its Mate goes on changing.
  if (opens)
    return (
      <DraftOpeningStill
        after={cardProps({ process: atWork })}
        before={cardProps({ process: makingIt, making: REQUEST })}
      />
    );
  // As its conversation stands it: its ··· offers its pages on the canvas.
  return (
    <>
      <ChangeCanvasHost addresses={[]} canvas={ReviewCanvas} />
      <ChangeOnCanvas
        appId="t1"
        links={state.facts?.links}
        mate={lark.name}
        mateProjectId={lark.id}
        number={NUMBER}
        title={state.title ?? TITLE}
      >
        <ChangeCard {...cardProps(state)} />
      </ChangeOnCanvas>
    </>
  );
}

const waitsForLark: WorkProcess = {
  ...work,
  step: hqStep("checked", "checking", { tone: "busy" }),
  at: "checking",
  accepted: { by: dana, at: at("16:39") },
  check: [{ name: "app", state: "queued" }],
  waitsForMate: true,
};

const checked: WorkProcess = {
  ...work,
  step: hqStep("checked", "accepted by Dana Novak", { summary: "ready to merge", waits: true }),
  at: "checked",
  accepted: { by: dana, at: at("16:31") },
  checkParts: 1,
  merger: you,
  mayMerge: true,
};

/** Accepted, then a clash with the merged code that HQ told Lark: no Merge until it is repaired. */
const clashInReview: WorkProcess = {
  ...checked,
  step: hqStep("checked", "clashes with main", { tone: "busy", cell: "change" }),
  mayMerge: undefined,
  clashes: "mate",
};

/** Checked, then held by GitHub's lost connection (HQ's C13). */
const githubDisconnected = (
  who: NonNullable<Extract<WorkProcess, { at: "checked" }>["hold"]>["who"],
) =>
  ({
    ...checked,
    step: hqStep("checked", "can’t merge · GitHub disconnected", {
      waits: who.kind === "person",
      cell: "change",
    }),
    hold: {
      word: "can’t merge · GitHub disconnected",
      failed: false,
      who,
      github: "reconnect",
      ...(who.kind === "person"
        ? { press: { act: "reconnect-github", label: "Reconnect GitHub…", look: "primary" } }
        : {}),
    },
  }) as const satisfies WorkProcess;

/** Checked, then GitHub refused the accepted version's push (HQ's publicationRefusal), in its own words. */
const githubRefused = {
  ...checked,
  step: hqStep("checked", "GitHub refused the push", {
    tone: "failed",
    waits: true,
    cell: "change",
  }),
  hold: {
    word: "GitHub refused the push",
    failed: true,
    who: you,
    press: { act: "check-github", label: "Check again", look: "primary", target: "app" },
    reason:
      "Fix it on GitHub, then Check again. GitHub said “push declined due to repository rule violations”.",
  },
} as const satisfies WorkProcess;

/** Its Accept's check failed; HQ asks Dana to have Lark fix it. */
const failed = {
  ...work,
  step: hqStep("checked", "check didn’t pass", { tone: "failed", waits: true }),
  at: "checked",
  accepted: { by: dana, at: at("16:31") },
  checkParts: 1,
  checkNotPassed: true,
  merger: you,
  hold: {
    word: "check didn’t pass",
    failed: true,
    who: you,
    press: { act: "ask-to-fix", label: "Ask Lark to fix it", look: "primary" },
    reason: "2 tests failed",
  },
} as const satisfies WorkProcess;

/** The same failure, which HQ told Lark: nobody asks for its fix. */
const failedTold: WorkProcess = {
  ...failed,
  step: { ...failed.step, waits: false },
  hold: {
    word: failed.hold.word,
    failed: true,
    who: you,
    reason: "2 tests failed",
    told: true,
  },
};
const FAILED_APP: ChangeCardLinks = {
  kind: "failed",
  place: "preview",
  parts: [{ ...part("app", undefined, FAILED), changed: true }],
};

/** Its preview's build failed and HQ told Lark: Lark on it, or about to be. */
const LONG_WHY = "npm run build exited with 1: Module not found ./map.css";
const buildFailed = (changing: boolean, reason?: string): WorkProcess => ({
  ...work,
  step: hqStep("checked", "check didn’t pass", { tone: "failed" }),
  at: "checked",
  accepted: { by: dana, at: at("16:31") },
  checkParts: 2,
  checkNotPassed: true,
  merger: you,
  hold: { word: "check didn’t pass", failed: true, who: you, told: true, reason },
  ...(changing ? { changing: true } : {}),
});

/** Behind main: Check again, and for a merger Check again and merge under its arrow. */
const behindMain = (merger: boolean): WorkProcess => ({
  ...checked,
  step: hqStep("checked", "behind main", {
    summary: "behind main",
    waits: true,
    cell: "change",
  }),
  hold: {
    word: "behind main",
    failed: false,
    who: you,
    press: { act: "update-preview", label: "Check again", look: "primary" },
    ...(merger
      ? { also: { act: "update-merge", label: "Check again and merge", look: "secondary" } }
      : {}),
  },
});

export default defineFlow(states, {
  view: ChangeCardView,
  frame: "conversation",
  edge: "column",
  states: {
    ready: { process: ready },
    "ready-no-merge": {
      process: { ...ready, accepts: [{ act: "accept-draft", label: "Accept" }] },
    },
    "press-checking": {
      process: ready,
      said: PRESS_SAID.checking,
    },
    "press-unanswered": {
      process: ready,
      said: PRESS_SAID.unanswered,
    },
    sentences: { process: ready, sentences: true },
    "ready-long-name": { process: { ...ready, mate: { ...lark, name: "Bartholomew-Maximilian" } } },
    "crew-draft": {
      process: {
        ...ready,
        crew: { ...crew, run: { environmentId: "wren", crewId: "main" } },
        changing: true,
      },
    },
    "changed-after-accept": { process: { ...ready, changedSinceAccept: true } },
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
      facts: facts({ links: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app")) }),
    }),
    // Ready, but HQ withholds its Accept until its Mate is updated (`D12`): it says so, no Accept.
    "mate-update": {
      process: {
        ...ready,
        step: hqStep("making", "needs a Mate update", { cell: "change" }),
        accepts: [],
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
    "making-request-picture": { process: makingIt, making: PICTURE_ONLY },
    "making-request-pictures": {
      process: makingIt,
      making: {
        knownBy: "request",
        words: "make the dashboard look like this",
        pictures: sketches(2),
      },
    },
    "making-request-many-pictures": {
      process: makingIt,
      making: {
        knownBy: "request",
        words: "these five are what the dashboard should feel like",
        pictures: sketches(3, 2),
      },
    },
    "making-task": { process: makingIt, making: { knownBy: "task", words: TITLE } },
    "making-picked": { process: makingIt, making: REQUEST, picked: true },
    "draft-opens": { process: makingIt, opens: true },
    checking: {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "app", state: "running" },
          { name: "api", state: "queued" },
        ],
      },
      facts: facts({ checkUsualMs: 300_000, links: buildingParts("app", "api") }),
    },
    "checking-one": {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:36") },
        check: [{ name: "app", state: "running" }],
      },
      facts: facts({ checkUsualMs: 540_000, links: buildingParts("app") }),
    },
    // Accept and merge: its build runs, then it merges; its Stop is the way back, so no Ask.
    "checking-merges": {
      process: {
        ...work,
        maySendBack: undefined,
        merges: true,
        step: hqStep("checked", "checking", { tone: "busy", cell: "change" }),
        at: "checking",
        accepted: { by: dana, at: at("16:36") },
        check: [{ name: "app", state: "running" }],
      },
      facts: facts({ checkUsualMs: 540_000, links: buildingParts("app") }),
    },
    // Accepted long before; HQ checks it again because main moved: its clock runs from the recheck.
    rechecking: {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("15:10") },
        check: [{ name: "app", state: "running" }],
        checkFrom: at("16:39"),
        rebuilding: true,
      },
      facts: facts({ checkUsualMs: 120_000, links: buildingParts("app") }),
    },
    "checking-first": {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [{ name: "app", state: "running" }],
      },
      facts: facts({ links: buildingParts("app") }),
    },
    // Accepted after another merge: zcp takes its build once Lark's main runs main.
    "checking-waits-main": {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [{ name: "app", state: "queued" }],
      },
      facts: facts({ links: buildingParts("app") }),
    },
    // HQ keeps the build queued for Lark, two hours at most.
    "checking-mate-offline": {
      process: waitsForLark,
      facts: facts({ links: buildingParts("app"), mainBuilding: true }),
    },
    "checking-mate-stopped": {
      process: {
        ...waitsForLark,
        mate: { ...lark, stopped: true },
        merges: true,
        step: hqStep("checked", "checking", { cell: "change", tone: "busy" }),
      },
      facts: facts({ links: buildingParts("app") }),
    },
    "minimised-mate-offline": {
      process: {
        ...waitsForLark,
        merges: true,
        step: hqStep("checked", "checking", { cell: "change", tone: "busy" }),
      },
      minimised: true,
    },
    // A preview did not answer its build: Lark tries again at a time, nothing moves, no clock.
    "preview-no-answer": {
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [{ name: "app", state: "running" }],
        retry: { at: at("16:45") },
      },
      facts: facts({ checkUsualMs: 300_000, links: buildingParts("app") }),
    },
    checked: { process: checked },
    "checked-changing": { process: { ...checked, changing: true } },
    "minimised-checked-changing": { process: { ...checked, changing: true }, minimised: true },
    "try-draft": signedIn({
      process: ready,
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    asked: signedIn({
      process: ready,
      aimed: true,
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    // Accept pressed, HQ's record not moved yet: it turns in its seat, the path drawn on.
    "accept-pressed": signedIn({
      process: { ...ready, accepting: true },
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    "try-draft-twelve": signedIn({ process: ready, facts: facts({ links: TWELVE_PARTS }) }),
    // Its Mate's runs not read yet: its presses stand without Open.
    "try-draft-reading": signedIn({ process: ready, facts: facts({ links: undefined }) }),
    "try-draft-long-title": signedIn({
      process: ready,
      facts: facts({ links: TWELVE_PARTS }),
      title: LONG_TITLE,
    }),
    // Lark works on it: nothing to press, its status says so.
    "try-changing": signedIn({
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    // Other work reached main and clashes with this handed-over Draft: HQ told Lark at once, and
    // nothing is the author's to press while Lark brings main in.
    "clash-draft": signedIn({
      process: { ...clashFixing, clashes: "mate" },
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    // The same clash where its Mate takes no notice of it (an older Mate, or a recipe-only clash):
    // the clash said plainly beside the author's lit Accept, nobody claimed to be fixing it.
    "clash-draft-plain": signedIn({
      process: { ...ready, clashes: "people", clashIn: "api" },
      facts: facts({
        links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]),
      }),
    }),
    "try-draft-asleep": signedIn({
      process: ready,
      facts: facts({
        links: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app", ASLEEP)),
      }),
    }),
    // A worker-only Draft whose worker stopped: nothing to open wakes it, its button starts it.
    "try-draft-stopped": signedIn({
      process: ready,
      facts: facts({
        links: inDraft({
          ...part("worker", undefined, STOPPED),
          start: { appId: "weather", number: 15 },
        }),
      }),
    }),
    // Its first build: no usual time yet, a clock only; the Draft's copy runs until its Preview is
    // up, so each part's tile keeps opening it.
    "try-checking": signedIn({
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "app", state: "running" },
          { name: "api", state: "queued" },
        ],
      },
      facts: facts({
        links: ofBuild("building", part("app", APP_DEV), part("api", API_DEV), "draft"),
      }),
    }),
    // A later build knows its usual length, its copy no longer serving: each part in its build, a
    // meter and a clock; the part that is built says so.
    "try-building": signedIn({
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:38") },
        check: [
          { name: "app", state: "done" },
          { name: "api", state: "running" },
        ],
      },
      facts: facts({
        checkUsualMs: 160_000,
        links: ofBuild("building", part("app", undefined), part("api", undefined, BUILDING)),
      }),
    }),
    // Other work reached main: its preview builds again on it by itself, Merge waits.
    "try-rebuilding": signedIn({
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("15:10") },
        check: [
          { name: "app", state: "running" },
          { name: "api", state: "queued" },
        ],
        checkFrom: at("16:39"),
        rebuilding: true,
      },
      // Its Preview runs on until the new build is up: its Open keeps opening it.
      facts: facts({
        checkUsualMs: 120_000,
        links: ofBuild("building", part("app", APP_PREVIEW), part("api", API_PREVIEW)),
      }),
    }),
    "try-preview": signedIn({
      process: checked,
      facts: facts({
        links: placedSites(
          "preview",
          [part("api", API_PREVIEW)],
          [part("app", APP_PREVIEW, ASLEEP)],
        ),
      }),
    }),
    // Its preview's head clashes with today's main: HQ told Lark at once, Lark is fixing it,
    // nothing to press.
    "clash-review": signedIn({
      // HQ asks nobody while Lark repairs it.
      process: clashInReview,
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    // Accepted to merge, stopped by a clash or by GitHub's checks: Lark's fix merges by itself.
    "clash-merges": signedIn({
      process: { ...clashInReview, fixMerges: true },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    "checks-merges": signedIn({
      process: {
        ...checked,
        step: hqStep("checked", "not merged", { tone: "failed", cell: "change" }),
        mayMerge: undefined,
        mateFixes: true,
        fixMerges: true,
        hold: {
          word: "not merged",
          failed: true,
          merge: true,
          who: { kind: "mate" },
          reason: "GitHub's checks failed.",
        },
      },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    // Checks GitHub doesn't require failed: Lark fixes them, and HQ lets the reader merge it now.
    "checks-merge-now": signedIn({
      process: {
        ...checked,
        step: hqStep("checked", "not merged", { tone: "failed", cell: "change" }),
        mateFixes: true,
        fixMerges: true,
        hold: {
          word: "not merged",
          failed: true,
          merge: true,
          who: { kind: "mate" },
          reason: "GitHub's checks failed.",
        },
      },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    // That fix handed over: checked again, and merged by itself.
    "again-merges": signedIn({
      process: {
        ...work,
        merges: true,
        step: hqStep("checked", "checking", { tone: "busy", cell: "change" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "app", state: "running" },
          { name: "api", state: "queued" },
        ],
        checkFrom: at("16:39"),
        rebuilding: true,
      },
      facts: facts({
        checkUsualMs: 120_000,
        links: ofBuild("building", part("app", APP_PREVIEW), part("api", API_PREVIEW)),
      }),
    }),
    // The same clash of a change across repositories: it says in which ones.
    "clash-repos": signedIn({
      process: { ...clashInReview, clashIn: "api and web" },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    "moved-repo": signedIn({
      process: { ...behindMain(true), movedIn: "web" },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    // Its accepted version clashes with main and its Mate takes no notice of it (gone, or the notice
    // ended without a repair): HQ hands it to Dana's review, the clash said plainly,
    // and Ask Lark to change it the way on.
    "clash-plain": signedIn({
      process: {
        ...checked,
        step: hqStep("checked", "clashes with main", { waits: true }),
        mayMerge: undefined,
        maySendBack: true,
        clashes: "people",
        clashIn: "api",
      },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    // Merge pressed: it runs in its seat, Ask steps away.
    merging: signedIn({
      process: { ...checked, merging: true },
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    "try-preview-building": signedIn({
      process: checked,
      facts: facts({
        links: placedSites(
          "preview",
          [part("api", undefined, BUILDING)],
          [part("web", "webc2-a001-3000.prg1.zerops.app")],
        ),
      }),
    }),
    "try-preview-many": signedIn({
      process: checked,
      facts: facts({
        links: placedSites(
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
        links: inDraft(part("web", "webpool-2-a001-3000.prg1.zerops.app", WAKING)),
      }),
    }),
    // Its preview's api did not build: Lark is told at once; nothing is Dana's to press.
    "try-failed": signedIn({
      process: buildFailed(false),
      facts: facts({
        links: ofBuild("failed", part("app", undefined, OFF), part("api", undefined, FAILED)),
      }),
    }),
    // The one of six that did not build stands in the row, not behind +N.
    "try-failed-many": signedIn({
      process: buildFailed(true),
      facts: facts({ links: FAILED_FIFTH }),
    }),
    // A reason longer than the card's one line, said whole under the path and nowhere else.
    "try-fixing-why": signedIn({
      process: buildFailed(true, LONG_WHY),
      facts: facts({ links: ONE_FAILED }),
    }),
    "try-told-why": signedIn({
      process: buildFailed(false, LONG_WHY),
      facts: facts({ links: ONE_FAILED }),
    }),
    // The same card while Lark fixes it.
    "try-fixing": signedIn({
      process: buildFailed(true),
      facts: facts({
        links: ofBuild("failed", part("app", undefined, OFF), part("api", undefined, FAILED)),
      }),
    }),
    // Main moved since its Preview was built: a merger updates and merges in one press.
    "behind-main": signedIn({
      process: behindMain(true),
      facts: facts({
        links: placedSites("preview", [part("api", API_PREVIEW)], [part("app", APP_PREVIEW)]),
      }),
    }),
    "behind-main-author": signedIn({
      process: behindMain(false),
      facts: facts({ links: inPreview(part("web", "webc2-a001-3000.prg1.zerops.app")) }),
    }),
    "try-ten": signedIn({
      process: { ...checked, checkParts: 10 },
      facts: facts({
        links: inPreview(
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
      facts: facts({ links: inPreview(part("web", "webc2-a001-3000.prg1.zerops.app")) }),
    }),
    "built-on": {
      process: {
        ...checked,
        step: hqStep("checked", "waits for Show opening hours"),
        waitsOn: { number: OTHER.number },
      },
    },
    "checked-any-merger": {
      process: {
        ...checked,
        step: hqStep("checked", "accepted by Dana Novak", { cell: "change" }),
        merger: { kind: "role", words: "a merger" },
        mayMerge: undefined,
      },
    },
    "merge-ask": signedIn({
      process: waitsToAsk({ choices: mayAsk("Jana Dvorak", "Kim Park", "Ada Lind"), asked: [] }),
      facts: facts({ lastMerger: "Jana Dvorak" }),
    }),
    "merge-ask-one": signedIn({
      process: waitsToAsk({ choices: mayAsk("Jana Dvorak"), asked: [] }),
    }),
    "merge-asked": signedIn({
      process: waitsToAsk({
        choices: mayAsk("Kim Park", "Ada Lind"),
        asked: mayAsk("Jana Dvorak"),
        mine: true,
      }),
    }),
    "merge-asked-by-other": signedIn({
      process: waitsToAsk({ choices: [], asked: mayAsk("Jana Dvorak") }),
    }),
    "merge-ask-row": signedIn({
      process: waitsToAsk({ choices: mayAsk("Jana Dvorak", "Kim Park"), asked: [] }),
      minimised: true,
    }),
    "merge-asked-row": signedIn({
      process: waitsToAsk({
        choices: mayAsk("Kim Park"),
        asked: mayAsk("Jana Dvorak"),
        mine: true,
      }),
      minimised: true,
    }),
    "checked-nothing": {
      process: {
        ...checked,
        step: hqStep("checked", "accepted by Dana Novak", { cell: "change" }),
        merger: { kind: "role", words: "a merger" },
        mayMerge: undefined,
        nothingToMerge: true,
        mayDrop: true,
      },
    },
    "github-disconnected": { process: githubDisconnected(you) },
    "github-refused": { process: githubRefused },
    "github-disconnected-member": {
      process: githubDisconnected({ kind: "role", words: "an Owner or Admin" }),
    },
    failed: signedIn({ process: failed, facts: facts({ links: FAILED_APP }) }),
    "failed-why": signedIn({
      process: { ...failed, hold: { ...failed.hold, reason: LONG_WHY } },
      facts: facts({ links: FAILED_APP }),
    }),
    "failed-told": signedIn({ process: failedTold, facts: facts({ links: FAILED_APP }) }),
    merged: {
      process: { ...mergedWith, release: { tag: "v0.2.1", state: "ready" } },
    },
    "merged-unread": {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
    },
    // No Production yet: its first release's dialog sets one up.
    "merged-first-release": {
      process: noProduction,
      facts: facts({ releaseGate: noProductionGate(1) }),
    },
    // Merged, its Mate's main not running it yet: its own copy keeps opening.
    "merged-main-building": signedIn({
      process: { ...mergedWith, release: { tag: "v0.2.1", state: "ready" } },
      facts: facts({ links: untilMain("building") }),
    }),
    // Its Mate's main runs it: main's tiles, the addresses that stay.
    "merged-main-address": signedIn({
      process: { ...mergedWith, release: { tag: "v0.2.1", state: "ready" } },
      facts: facts({ links: MAIN_SITES }),
    }),
    // Main did not build it: its own copy still opens.
    "merged-main-failed": signedIn({
      process: { ...mergedWith, release: { tag: "v0.2.1", state: "ready" } },
      facts: facts({ links: untilMain("failed") }),
    }),
    "merged-outside": {
      process: { ...mergedWith, outsideProduction: true },
    },
    "merged-next": {
      process: { ...mergedWith, others: 2, release: { tag: "v0.2.1", state: "ready" } },
    },
    // Two of its four steps done, as HQ counts a release's press and the steps before Production answers.
    "merged-releasing": {
      process: {
        ...mergedWith,
        others: 2,
        release: { tag: "v0.2.1", state: "running", done: 2, total: 4 },
      },
      facts: facts({
        releaseGate: releasingGate("v0.2.1"),
      }),
    },
    // HQ's offer lets Jana release, not Dana: no Release, the Release card's line of who can.
    "merged-not-yours": {
      process: { ...mergedWith, others: 2, release: { tag: "v0.2.1", state: "ready" } },
      facts: facts({
        releaseGate: {
          g: "noRelease",
          count: 3,
          says: null,
          releasers: [{ id: jana.id, name: jana.name, you: false }],
          runs: "v0.2.0",
        },
      }),
    },
    "try-main-beside": signedIn({
      process: ready,
      facts: facts({ links: besideIt(part("api", "apistage-a001-8080.prg1.zerops.app")) }),
    }),
    "try-main-many": signedIn({
      process: ready,
      facts: facts({
        links: besideIt(
          part("api", "apistage-a001-8080.prg1.zerops.app"),
          part("admin", "adminstage-a001-3000.prg1.zerops.app"),
          part("docs", "docsstage-a001-3000.prg1.zerops.app"),
        ),
      }),
    }),
    // Its Mate pushes the repair of its clash, the Accept kept: HQ keeps it at Pull request.
    "clash-repair": signedIn({
      process: {
        ...checked,
        step: { ...checked.step, waits: false },
        mayMerge: undefined,
        changing: true,
      },
      facts: facts({ links: placedSites("draft", [part("api", API_DEV)], [part("app", APP_DEV)]) }),
    }),
    "stops-progress-one": signedIn({
      process: ready,
      facts: facts({ links: inDraft(part("app", "appdev-a001-3000.prg1.zerops.app")) }),
    }),
    "stops-progress-three": signedIn({
      process: ready,
      facts: facts({
        links: inDraft(
          part("app", "appdev-a001-3000.prg1.zerops.app"),
          part("api", "apidev-a001-8080.prg1.zerops.app"),
          part("admin", "admindev-a001-3000.prg1.zerops.app"),
        ),
      }),
    }),
    "stops-review-one": signedIn({
      process: checked,
      facts: facts({ links: inPreview(part("app", "appc23-a001-3000.prg1.zerops.app")) }),
    }),
    "stops-review-three": signedIn({
      process: checked,
      facts: facts({
        links: inPreview(
          part("app", "appc23-a001-3000.prg1.zerops.app"),
          part("api", "apic23-a001-8080.prg1.zerops.app"),
          part("admin", undefined, BUILDING),
        ),
      }),
    }),
    // Lark asked which of the two should stay: its question stands in the conversation.
    "clash-asks": {
      process: { ...clashFixing, clashes: "mate-asks" },
    },
    // Lark is offline: HQ's notice of the clash still waits for it.
    "clash-away": {
      process: { ...clashFixing, clashes: "mate-away" },
    },
    // Its turn ended with work it has not handed over, and nothing says a turn runs.
    unfinished: {
      process: {
        ...ready,
        step: hqStep("making", "working"),
        accepts: [],
        changing: true,
        mateWait: { on: "finish" },
      },
    },
    "rule-stopped": {
      process: { ...ready, step: hqStep("making", "", { cell: "change" }), mayTryAgain: true },
    },
    "check-stopped": { process: exampleProcess(ready, "stopped") },
    "not-checked": { process: exampleProcess(ready, "not_checked") },
    "held-by-draft": {
      process: { ...ready, step: hqStep("making", "waits"), accepts: [], heldBy: OTHER.number },
    },
    "github-checks": {
      process: {
        ...checked,
        step: hqStep("checked", "waits for GitHub checks", { cell: "change" }),
        merger: { kind: "mate" },
        mayMerge: undefined,
      },
    },
    // Accepted to merge: HQ merges it by itself, and lets the reader merge it sooner.
    "github-checks-merges": {
      process: {
        ...checked,
        step: hqStep("checked", "GitHub checks running", { cell: "change" }),
        mayMerge: true,
        mergesItself: true,
      },
    },
    "setup-merge": {
      process: {
        ...work,
        step: hqStep("checked", "", { waits: true }),
        at: "setup",
        by: "merger",
        merger: you,
        mayMerge: true,
      },
      facts: facts({ appProduction: "stands" }),
    },
    "setup-merged": {
      process: { ...mergedWith, setup: true },
      facts: facts({ appProduction: "stands", releaseGate: undefined }),
    },
    "design-merging": {
      title: "Design: Checkout",
      process: {
        ...work,
        step: hqStep("checked", "merging by itself", { tone: "busy", cell: "change" }),
        at: "setup",
        by: "hq",
        merger: { kind: "mate" },
        setup: true,
        design: true,
      },
      facts: facts({ appProduction: "stands" }),
    },
    "design-merged": {
      title: "Design: Checkout",
      process: { ...mergedWith, setup: true, design: true, way: {} },
      facts: facts({ appProduction: "stands", releaseGate: undefined }),
    },
    "stage-failed": {
      process: { ...mergedWith, stage: "failed", release: { tag: "v0.2.1", state: "ready" } },
    },
    "release-failed": {
      process: { ...mergedWith, release: { tag: "v0.2.1", state: "failed" } },
    },
    "minimised-merges": {
      process: {
        ...checked,
        step: hqStep("checked", "GitHub checks running", { cell: "change" }),
        mayMerge: true,
        mergesItself: true,
      },
      minimised: true,
    },
    minimised: {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
      minimised: true,
    },
    "minimised-ready": { process: ready, minimised: true },
    "minimised-held": { process: ready, minimised: true, held: true },
    "ready-held": { process: ready, held: true },
    "minimised-at-work": { process: atWork, minimised: true },
    picked: { process: ready, picked: true },
    "minimised-picked": { process: ready, minimised: true, picked: true },
    "minimised-failed": signedIn({
      process: failed,
      facts: facts({ links: FAILED_APP }),
      minimised: true,
    }),
    "minimised-told": signedIn({
      process: failedTold,
      facts: facts({ links: FAILED_APP }),
      minimised: true,
    }),
    "minimised-changing": {
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
      minimised: true,
    },
    "minimised-building": signedIn({
      process: {
        ...work,
        step: hqStep("checked", "checking", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana, at: at("16:39") },
        check: [
          { name: "app", state: "running" },
          { name: "api", state: "queued" },
        ],
      },
      facts: facts({ links: buildingParts("app", "api") }),
      minimised: true,
    }),
    "minimised-fixing": signedIn({
      process: buildFailed(true),
      facts: facts({
        links: ofBuild("failed", part("app", undefined, OFF), part("api", undefined, FAILED)),
      }),
      minimised: true,
    }),
    "minimised-clash-draft": { process: { ...clashFixing, clashes: "mate" }, minimised: true },
    "minimised-clash-repos": {
      process: { ...clashInReview, clashIn: "api and web" },
      minimised: true,
    },
    "minimised-clash-review": {
      process: clashInReview,
      minimised: true,
    },
    "minimised-merging": { process: { ...checked, merging: true }, minimised: true },
    "minimised-making": { process: makingIt, minimised: true, making: REQUEST },
    "minimised-making-picture": { process: makingIt, minimised: true, making: PICTURE_ONLY },
    "minimised-making-pictures": {
      process: makingIt,
      minimised: true,
      making: {
        knownBy: "request",
        words: "can you make the dashboard look like these, with the rain chance for each day",
        pictures: sketches(3, 1),
      },
    },
    "minimised-making-task": {
      process: makingIt,
      minimised: true,
      making: { knownBy: "task", words: TITLE },
    },
  },
});
