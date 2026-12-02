import { ThreadId, type CrewRun } from "@t3tools/contracts";
import { CREW_REPORT_OPENER } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { crewStartFromCard } from "../zerops/crew/CrewRunDialog.logic";
import { crewSetupApply, crewStartState } from "../zerops/crew/CrewSetup.logic";
import { crewDraftLine, parseCrewAsk } from "./crewAsk.logic";
import {
  crewReportOf,
  crewRunAskState,
  crewRunFrom,
  crewRunTell,
  parseCrewRunAsk,
} from "./crewRunAsk.logic";

const runOf = (state: CrewRun["state"], ask?: string) =>
  ({ state, ...(ask === undefined ? {} : { ask }) }) as CrewRun;

const stateOf = (status: "off" | "none" | "applied" | null, run: CrewRun | null) =>
  crewRunAskState({ status, run, hasLead: true }, "card-a", "Fen");

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts | if (run?.ask === key) { → if (run !== null) {
it("AK4: A crew run card says it started the crew only once the crew's latest run names that card, and then what became of that run; another run under way took its place, and a Mate with no crew, or crews off, has nothing to start; breaks: a card nobody pressed says the crew is on it, or a card offers Start while another run works", () => {
  expect(
    [
      stateOf("applied", runOf("running", "card-a")),
      stateOf("applied", runOf("finished", "card-a")),
      stateOf("applied", runOf("running", "card-b")),
      stateOf("applied", runOf("paused")),
      stateOf("applied", runOf("stopped", "card-b")),
      stateOf("applied", null),
      stateOf(null, null),
      stateOf("none", null),
      stateOf("off", null),
    ].map((state) => ("words" in state ? `${state.kind}: ${state.words}` : state.kind)),
  ).toEqual([
    "done: The crew is on it",
    "done: The crew's run is over",
    "replaced: The crew is already at work",
    "replaced: The crew is already at work",
    "waiting",
    "waiting",
    "waiting",
    "failed: Fen has no crew yet.",
    "failed: Crews are turned off for Fen.",
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts | if (crew.hasLead === false) { → if (crew.hasLead === null) {
it("AK5: A crew run card's Start tells the crew's lead to plan the new goal once the run is on, and a crew with no lead has nobody to plan it, so its card offers no Start; breaks: the run starts and nobody works, its clock never moving", () => {
  const ask = { goal: "Show one quiet line above the form.\n\n## Done when\n- It shows." };
  const lead = (hasLead: boolean | null) =>
    crewRunAskState({ status: "applied", run: null, hasLead }, "card-a", "Fen");
  expect([crewRunTell(ask), lead(true), lead(false), lead(null)]).toEqual([
    {
      _tag: "tell",
      text: "Plan and run the crew's new goal: Show one quiet line above the form",
      mentions: [],
    },
    { kind: "waiting" },
    { kind: "failed", words: "Fen's crew has no lead to plan it." },
    { kind: "waiting" },
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts | return text.trimStart().slice(CREW_REPORT_OPENER.length).trim(); → return text.trimStart().trim();
it("AK6: The crew's report on a run a card started reads as the crew's words alone, its opener left out, and a person's message, one that only mentions the opener included, is no report; breaks: the report shows as the person's own message, or with the crew's bookkeeping in front of its words", () => {
  const words = "The crew's run finished. Landed: “Sign-in form”.";
  expect([
    crewReportOf(`${CREW_REPORT_OPENER}\n${words}`),
    crewReportOf(words),
    crewReportOf(`Look at the ${CREW_REPORT_OPENER} above.`),
  ]).toEqual([words, null, null]);
});

// witness: apps/web/src/components/zerops/crew/CrewSetup.logic.ts | start: { ...card, options }, → start: { options },
it("AK12: A crew run and a crew setup card hand the Draft their fence names to the start, and a fence whose Draft does not read is no card; breaks: the crew builds on main while its card names a Draft", () => {
  const run = { title: "Run the crew", goal: "Add a map." };
  const setup = { ...run, crew: [{ name: "Theo", role: "builder", part: "Builds the map." }] };
  const runOf = (draft: object) => parseCrewRunAsk(JSON.stringify({ ...run, ...draft }));
  const setupOf = (draft: object) => parseCrewAsk(JSON.stringify({ ...setup, ...draft }));
  const draft = { repo: "app", number: 3 };
  expect([
    runOf({ draft })?.draft,
    setupOf({ draft })?.draft,
    runOf({})?.draft,
    runOf({ draft: 3 }),
    setupOf({ draft: { number: "three" } }),
  ]).toEqual([draft, draft, undefined, null, null]);

  const options = {
    budgetUsd: 5,
    timeLimitHours: 1,
    stopAtUsagePercent: null,
    landing: "lead",
    devGrant: false,
    leadMayStart: true,
  } as const;
  const start = { _tag: "start", ...options } as const;
  const card = { key: "card-a", from: { conversationId: ThreadId.make("chat") } };
  expect([
    crewStartFromCard(start, { ...card, draft }),
    crewStartFromCard(start, card),
    crewSetupApply({ ...card, draft }, start),
    crewSetupApply(card, start),
    crewSetupApply(undefined, start),
  ]).toEqual([
    { ...start, ask: card.key, from: card.from, draft },
    { ...start, ask: card.key, from: card.from },
    { _tag: "apply", start: { ask: card.key, from: card.from, options, draft } },
    { _tag: "apply", start: { ask: card.key, from: card.from, options } },
    { _tag: "apply", start: { options } },
  ]);
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts | if (open !== null && found === undefined) { → if (found === undefined) {
it("AK13: A card names the Draft its run works in by HQ's title now, and once HQ lists the Mate's open Drafts without it the card says so and its Start is off; breaks: a crew is started in a Draft already merged, or a card calls a Draft closed before HQ was read", () => {
  const open = [{ repo: "app", number: 3, title: "First page" }];
  const line = (draft: Parameters<typeof crewDraftLine>[0], drafts: typeof open | null) => {
    const said = crewDraftLine(draft, drafts);
    return said === null ? null : [said.closed, said.words.includes("First page")];
  };
  expect([
    line({ number: 3 }, open),
    line({ number: 3, repo: "api" }, open),
    line({ number: 3 }, []),
    line({ number: 3 }, null),
  ]).toEqual([
    [false, true],
    [true, false],
    [true, false],
    [false, false],
  ]);
  expect(
    crewStartState({
      goal: "Add a map.",
      drafted: true,
      unplaced: false,
      blocked: false,
      draft: crewDraftLine({ number: 3 }, [])?.words ?? null,
      lock: null,
    }).disabled,
  ).toBe(true);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts | if (chapter === null || capabilities.crewRunTask !== true) { → if (chapter === null) {
it("AK22: A crew run card in a taken Board task's chapter starts its run for that task only on a server that keeps it, and a card in no task's chapter starts a run for none; breaks: an older server drops the task while the card says the run is for it, or a chat's run is pinned to a task nobody took there", () => {
  const chapter = { taskId: "task-7", title: "Fix the sign-in redirect" };
  expect([
    crewRunFrom("conversation-1", chapter, { crewRunTask: true }),
    crewRunFrom("conversation-1", chapter, {}),
    crewRunFrom("conversation-1", null, { crewRunTask: true }),
  ]).toEqual([
    { from: { conversationId: "conversation-1", task: "task-7" }, forTask: chapter },
    { from: { conversationId: "conversation-1" }, forTask: null },
    { from: { conversationId: "conversation-1" }, forTask: null },
  ]);
});
