import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { WorkProcess } from "@t3tools/client-runtime/zerops/work/processSteps";

import { ChangeCard } from "~/components/zerops/process/ChangeCard";

import { defineFlow } from "./mount";
import { at, dana, hqStep, lark, readerAt } from "./process-block.fixtures";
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
  again: false,
  ...extra,
});

interface Drawn {
  readonly process: WorkProcess;
  readonly facts?: ChangeCardFacts;
  readonly number?: number;
  readonly title?: string;
}

interface CardState {
  /** The cards the conversation holds, oldest first; none while it only talks. */
  readonly cards: ReadonlyArray<Drawn>;
}

const ready: WorkProcess = {
  ...work,
  step: hqStep("making", "ready to accept", { waits: true, readyDraft: true }),
  at: "draft",
  draft: NUMBER,
  tookMs: 193_000,
  accepts: [
    { act: "accept-draft", label: "Accept" },
    { act: "accept-merge", label: "Accept and merge" },
  ],
};

/** The card's token as HQ's Work would make it at the state drawn. */
function faceOf(process: WorkProcess, number: number, title: string): ChangeTokenFace {
  if (!("step" in process))
    return { state: "reading", stop: 0, number, title: undefined, said: "Reading" };
  if (process.step.tone === "failed")
    return { state: "failed", stop: 1, number, title, said: "Failed" };
  const [stop, said] = PHASE_FACE[process.step.state];
  return { state: "phase", stop, number, title, said };
}
const PHASE_FACE = {
  making: [1, "In progress"],
  checked: [2, "In review"],
  merged: [3, "Merged"],
  live: [4, "Live"],
} as const;

const making: WorkProcess = { ...ready, step: hqStep("making", "building") };

const checking: WorkProcess = {
  ...work,
  step: hqStep("making", "checking · 1 of 2", { tone: "busy" }),
  at: "checking",
  accepted: { by: dana, at: at("16:39") },
  check: [
    { name: "app", state: "running" },
    { name: "db", state: "queued" },
  ],
};

const checked: WorkProcess = {
  ...work,
  step: hqStep("checked", "accepted by Dana Novak", { summary: "ready to merge", waits: true }),
  at: "checked",
  accepted: { by: dana, at: at("16:31") },
  checkTookMs: 160_000,
  checkParts: 1,
  merger: you,
};

const failed: WorkProcess = {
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
};

const merged: WorkProcess = {
  ...work,
  step: hqStep("merged", "in main"),
  at: "merged",
  inMainAt: at("16:31"),
};

const live: WorkProcess = {
  ...work,
  step: hqStep("live", "live in v0.1.0"),
  at: "live",
  inMainAt: at("16:31"),
  live: { tag: "v0.1.0", at: at("16:36") },
};

const nothing = () => {};

function Card({ process, facts: given = facts(), number = NUMBER, title = TITLE }: Drawn) {
  return (
    <ChangeCard
      facts={given}
      face={faceOf(process, number, title)}
      onClose={nothing}
      onCopyLink={nothing}
      onOffer={nothing}
      onOpen={nothing}
      onPress={nothing}
      onStop={nothing}
      process={process}
      reader={reader}
      sites={{ draft: { url: SITE, onOpen: nothing }, preview: { url: SITE, onOpen: nothing } }}
      title={title}
    />
  );
}

function ChangeCardView({ cards }: CardState) {
  return (
    <div className="grid gap-4">
      {cards.map((card) => (
        <Card key={card.number ?? NUMBER} {...card} />
      ))}
    </div>
  );
}

const again = facts({ again: true });
const three = { number: 3, title: "Hourly forecast" } as const;

export default defineFlow(states, {
  view: ChangeCardView,
  frame: "conversation",
  states: {
    talk: { cards: [] },
    "first-build": { cards: [{ process: ready }] },
    "how-far": { cards: [{ process: ready }] },
    iterating: { cards: [{ process: ready, facts: again }] },
    working: { cards: [{ process: making, facts: again }] },
    checking: { cards: [{ process: checking }] },
    checked: { cards: [{ process: checked }] },
    failed: { cards: [{ process: failed }] },
    playing: {
      cards: [{ process: { ...merged, release: { tag: "v0.1.0", state: "running" } } }],
    },
    merged: { cards: [{ process: merged }] },
    live: { cards: [{ process: live, facts: facts({ production: true, release: undefined }) }] },
    "after-live": {
      cards: [
        { process: live, facts: facts({ production: true, release: undefined }) },
        {
          ...three,
          process: { ...ready, draft: 3 },
          facts: facts({ number: 3, production: true, release: undefined }),
        },
      ],
    },
    "in-flight": {
      cards: [
        { process: checking },
        { ...three, process: { ...ready, draft: 3 }, facts: facts({ number: 3, again: true }) },
      ],
    },
  },
});
