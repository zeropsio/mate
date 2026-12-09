import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";

import { ChangeCard } from "~/components/zerops/process/ChangeCard";

import { defineFlow } from "./mount";
import { at, crew, dana, hqStep, lark, readerAt } from "./process-block.fixtures";
import states from "./change-card.states";

/** Dana reads every state at 16:40, so its clock reads the same on every look. */
const reader = readerAt("16:40");
const work = { process: "work", mate: lark, owner: dana } as const;
const TITLE = "Simple weather dashboard";
const NUMBER = 2;
const you = { kind: "person", person: dana } as const;

/** The Draft's site, as a page of its own: a still stand-in for the address its frame loads. */
const SITE = `data:text/html,${encodeURIComponent(
  "<meta charset='utf-8'><body style='margin:0;font:16px system-ui;display:grid;place-items:center;height:100vh;background:#fff;color:#111'><div style='text-align:center'><div style='font-size:64px'>🌧️</div><div style='font-size:72px;font-weight:700'>1°C</div><div>Rain · Prague</div></div></body>",
)}`;

const facts = (extra: Partial<ChangeCardFacts> = {}): ChangeCardFacts => ({
  number: NUMBER,
  app: "t1",
  production: false,
  release: "put-live",
  stage: true,
  ...extra,
});

interface CardState {
  readonly process: WorkProcess;
  readonly facts?: ChangeCardFacts;
  readonly minimised?: boolean;
  /** Its review read and no address found for it. */
  readonly siteless?: boolean;
}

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

/** The card's token as HQ's Work would make it at each of the states drawn here. */
const face = (state: ChangeTokenFace["state"], stop: ChangeTokenFace["stop"], said: string) =>
  ({ state, stop, number: NUMBER, title: state === "reading" ? undefined : TITLE, said }) as const;
const FACES = {
  reading: face("reading", 0, "Reading"),
  making: face("phase", 1, "In progress"),
  checked: face("phase", 2, "In review"),
  merged: face("phase", 3, "Merged"),
  live: face("phase", 4, "Live"),
  failed: face("failed", 1, "Failed"),
} satisfies Record<string, ChangeTokenFace>;

const nothing = () => {};
const NO_SITE = {};

function ChangeCardView({
  process,
  facts: given = facts(),
  minimised = false,
  siteless = false,
}: CardState) {
  return (
    <ChangeCard
      facts={given}
      face={
        "step" in process
          ? FACES[process.step.tone === "failed" ? "failed" : process.step.state]
          : FACES.reading
      }
      minimised={minimised}
      nowMs={Date.parse(at("16:40"))}
      onClose={nothing}
      onCopyLink={nothing}
      onMinimised={nothing}
      onOffer={nothing}
      onOpen={nothing}
      onPress={nothing}
      onStop={nothing}
      process={process}
      reader={reader}
      site={siteless ? NO_SITE : { url: SITE, onOpen: nothing }}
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
    "no-site": {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
      siteless: true,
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
    },
    held: {
      process: { ...ready, step: hqStep("making", "ready to accept"), accepts: [], heldBy: 5 },
    },
    checked: { process: checked },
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
    failed: {
      process: {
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
        },
      },
    },
    merged: {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
    },
    "merged-production": {
      process: {
        ...work,
        step: hqStep("merged", "in main"),
        at: "merged",
        inMainAt: at("16:31"),
        stage: "done",
        release: { tag: "v0.2.0", state: "ready" },
      },
      facts: facts({ production: true, release: "release" }),
    },
    "merged-releasing": {
      process: {
        ...work,
        step: hqStep("merged", "in main"),
        at: "merged",
        inMainAt: at("16:31"),
        release: { tag: "v0.2.0", state: "running" },
      },
      facts: facts({ production: true, release: undefined }),
    },
    "merged-release-failed": {
      process: {
        ...work,
        step: hqStep("merged", "in main"),
        at: "merged",
        inMainAt: at("16:31"),
        release: { tag: "v0.2.0", state: "failed" },
      },
      facts: facts({ production: true, release: undefined }),
    },
    live: {
      process: {
        ...work,
        step: hqStep("live", "live in v0.2.0"),
        at: "live",
        inMainAt: at("16:31"),
        live: { tag: "v0.2.0" },
      },
      facts: facts({ production: true, release: undefined }),
    },
    minimised: {
      process: { ...work, step: hqStep("merged", "in main"), at: "merged", inMainAt: at("16:31") },
      minimised: true,
    },
  },
});
