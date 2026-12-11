import { ThreadId } from "@t3tools/contracts";
import { CREW_REPORT_OPENER } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { crewStartFromCard } from "../zerops/crew/CrewRunDialog.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import { crewDraftLine, parseCrewAsk } from "./crewAsk.logic";
import { crewReportOf, crewRunDraftOf, crewRunFrom, parseCrewRunAsk } from "./crewRunAsk.logic";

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
  const draft = { number: 3 };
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
  const open = [{ repos: [{ repo: "app", hasHead: true }], number: 3, title: "First page" }];
  const line = (draft: Parameters<typeof crewDraftLine>[0], drafts: typeof open | null) => {
    const said = crewDraftLine(draft, drafts);
    return said === null ? null : [said.closed, said.words.includes("First page")];
  };
  expect([
    line({ number: 3 }, open),
    line({ number: 4 }, open),
    line({ number: 3 }, []),
    line({ number: 3 }, null),
  ]).toEqual([
    [false, true],
    [true, false],
    [true, false],
    [false, false],
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |     ...(chapter === null ? {} : { task: chapter.taskId }), →     ...{},
it("AK22: A crew run card sends the conversation and its chapter's Board task to Start, and a card outside a task's chapter sends the conversation alone; breaks: HQ never gets the run's progress on its task, or a chat's run is pinned to a task nobody took there", () => {
  const chapter = { taskId: "task-7", title: "Fix the sign-in redirect" };
  expect(crewRunFrom("conversation-1", chapter, null)).toEqual({
    conversationId: "conversation-1",
    task: "task-7",
  });
  expect(crewRunFrom("conversation-1", null, null)).toEqual({ conversationId: "conversation-1" });
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |     ...(item === null ? {} : { item }), →     ...{},
it("AK-PINITEM: A crew run card's Start names the conversation's item the card stands in, so the conversation keeps the card in view while its run lives; breaks: the live run's card and its Stop fall behind Load earlier turns once its turn leaves the window", () => {
  expect(crewRunFrom("conversation-1", null, "item-42")).toEqual({
    conversationId: "conversation-1",
    item: "item-42",
  });
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts | const own = [...left].findLast((number) => → const own = [...left].find((number) =>
it("AK34: A crew run card that names no Draft builds in its conversation's own — the newest of the Mate's open Drafts its runs left — and on main where none they left is open or HQ has not said, a Draft the card names stands, and Start builds on main where the person picked main over the Draft the card chose; breaks: the crew builds on main, or on an older Draft, beside the Draft the conversation's work lives in, or Start ignores the person's pick", () => {
  const open = [
    { repos: [{ repo: "app", hasHead: true }], number: 3, title: "First page" },
    { repos: [{ repo: "app", hasHead: true }], number: 5, title: "Opening hours" },
  ];
  const left = new Set([2, 3, 5]);
  expect([
    crewRunDraftOf(undefined, open, left),
    crewRunDraftOf(undefined, open, new Set([2])),
    crewRunDraftOf(undefined, null, left),
    crewRunDraftOf({ number: 3 }, open, left),
  ]).toEqual([
    { draft: { number: 5 }, chosen: true },
    { draft: undefined, chosen: false },
    { draft: undefined, chosen: false },
    { draft: { number: 3 }, chosen: false },
  ]);

  const start = {
    _tag: "start",
    budgetUsd: "unlimited",
    timeLimitHours: 8,
    stopAtUsagePercent: 80,
    landing: "person",
    devGrant: false,
    leadMayStart: false,
  } as const;
  const card = { key: "card-a", from: { conversationId: ThreadId.make("chat") } };
  const draft = { repo: "app", number: 5 };
  expect([
    crewStartFromCard(start, { ...card, draft, orMain: "Builds in Draft · Opening hours" }, true),
    crewStartFromCard(start, { ...card, draft, orMain: "Builds in Draft · Opening hours" }),
    crewStartFromCard(start, { ...card, draft }, true),
  ]).toEqual([
    { ...start, ask: card.key, from: card.from },
    { ...start, ask: card.key, from: card.from, draft },
    { ...start, ask: card.key, from: card.from, draft },
  ]);
});
