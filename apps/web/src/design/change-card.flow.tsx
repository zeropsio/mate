import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";

import { QuietDraftNote } from "~/components/chat/QuietDraftNote";
import { ChangeCard } from "~/components/zerops/process/ChangeCard";

import { defineFlow } from "./mount";
import { at, crew, dana, hqStep, lark, readerAt } from "./work.fixtures";
import states from "./change-card.states";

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
  /** No Draft yet: no number. */
  readonly unsaved?: boolean;
  /** Its side panel is open. */
  readonly picked?: boolean;
  /** One draft's quiet note: closed, its presses shown, or for who may not merge. */
  readonly quiet?: "closed" | "open" | "no-merge";
}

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

/**
 * The ready Draft as `changeWorkProcess` stands it while Lark is at work on it (`draftAtWork`):
 * HQ still offers its Accept, and the card says Lark is changing it.
 */
const atWork: WorkProcess = { ...ready, changing: true };

/** The ready Draft for a colleague HQ asks nothing of: no Accept is theirs. */
const watched: WorkProcess = {
  ...ready,
  step: hqStep("making", "ready to accept"),
  accepts: [],
};

function ChangeCardView({
  process,
  facts: given = facts(),
  minimised = false,
  unsaved = false,
  picked = false,
  quiet,
}: CardState) {
  if (quiet !== undefined)
    return (
      <QuietDraftNote
        mayMerge={quiet !== "no-merge"}
        number={NUMBER}
        onAccept={nothing}
        onMerge={nothing}
        onOpen={nothing}
        onRelease={nothing}
        shown={quiet !== "closed"}
        title={TITLE}
      />
    );
  return (
    <ChangeCard
      facts={given}
      minimised={minimised}
      nowMs={Date.parse(at("16:40"))}
      number={unsaved ? undefined : NUMBER}
      onDrop={nothing}
      onCopyLink={nothing}
      onFixMain={nothing}
      onLatest={nothing}
      onMinimised={nothing}
      onOpen={nothing}
      onPress={nothing}
      onStop={nothing}
      process={process}
      reader={reader}
      onRelated={() => {}}
      // HQ asks Dana for the step where its Work step is hers.
      waits={"step" in process && process.step.waits}
      picked={picked}
      title={TITLE}
    />
  );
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
    // Lark's run ended without a push: HQ's standing again.
    "at-work-ended": { process: ready },
    "ready-watcher": { process: watched },
    "at-work-watcher": { process: { ...watched, changing: true } },
    changing: {
      process: { ...ready, step: hqStep("making", "working"), accepts: [], changing: true },
    },
    unsaved: {
      process: { ...work, at: "building", tookMs: 64_000 },
      unsaved: true,
    },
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
    live: {
      process: {
        ...work,
        step: hqStep("live", "live in v0.2.0"),
        at: "live",
        inMainAt: at("16:31"),
        live: { tag: "v0.2.0" },
      },
      facts: facts({ production: true }),
    },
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
    quiet: { process: ready, quiet: "closed" },
    "quiet-open": { process: ready, quiet: "open" },
    "quiet-no-merge": { process: ready, quiet: "no-merge" },
    "minimised-unsaved": {
      process: { ...work, at: "building", tookMs: 64_000 },
      minimised: true,
      unsaved: true,
    },
  },
});
