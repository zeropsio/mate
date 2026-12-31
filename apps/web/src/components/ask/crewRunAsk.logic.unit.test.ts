import { agentCard } from "@t3tools/shared/agentCards";
import { crewTaskCardHold } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { type CrewSnapshot, ThreadId } from "@t3tools/contracts";
import { CREW_REPORT_OPENER } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { crewStartFromCard } from "../zerops/crew/CrewRunDialog.logic";
import { crewSetupApply } from "../zerops/crew/CrewSetup.logic";
import { crewDraftLine } from "./crewAsk.logic";
import {
  crewCardAnswers,
  crewCardCrew,
  crewCardCrews,
  crewCardInRoom,
  crewCardKeyAt,
  crewCardKeyOf,
  crewCardProposedAgain,
  crewReportOf,
  crewRunFrom,
} from "./crewRunAsk.logic";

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
  const setup = {
    ...run,
    crew: [
      { name: "Ada", role: "lead", part: "Plans the map." },
      { name: "Theo", role: "builder", part: "Builds the map." },
    ],
  };
  const runOf = (draft: object) => agentCard("crew-run", JSON.stringify({ ...run, ...draft }));
  const setupOf = (draft: object) => agentCard("crew-ask", JSON.stringify({ ...setup, ...draft }));
  const draft = { number: 3 };
  expect([
    runOf({ draft })?.draft,
    setupOf({ draft })?.draft,
    runOf({})?.draft,
    runOf({ draft: 3 }),
    setupOf({ draft: { number: "three" } }),
  ]).toEqual([draft, draft, undefined, null, null]);

  const options = {
    stopAtUsagePercent: null,
    landing: "lead",
    devGrant: false,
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

// witness: packages/shared/src/agentCards.ts | const goal = text(fields.goal); → const goal = text(fields.goal, 4000);
it("AK-WHOLEGOAL: A crew card gives its crew the whole goal its fence holds, however long, under its title in plain words; breaks: the end of a long brief, its rules and when it is done, never reaches the crew and nobody is told", () => {
  const goal = `${"Build the valley. ".repeat(400)}Never release it.`;
  const run = { title: "# Push the game further", goal };
  const setup = {
    ...run,
    crew: [
      { name: "Ada", role: "lead", part: "Plans the map." },
      { name: "Theo", role: "builder", part: "Builds the map." },
    ],
  };
  expect(
    [agentCard("crew-run", JSON.stringify(run)), agentCard("crew-ask", JSON.stringify(setup))].map(
      (ask) => [ask?.title, ask?.goal === goal],
    ),
  ).toEqual([
    ["Push the game further", true],
    ["Push the game further", true],
  ]);
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts | if (open !== null && heads === 0) { → if (heads === 0) {
it("AK13: A card names the Draft its run works in by HQ's title now, and once HQ lists the Mate's open Drafts without it the card says so and its Start is off; breaks: a crew is started in a Draft already merged, or a card calls a Draft closed before HQ was read", () => {
  const open = [{ repos: [{ repo: "app", hasHead: true }], number: 3, title: "First page" }];
  const line = (draft: Parameters<typeof crewDraftLine>[0], drafts: typeof open | null) => {
    const said = crewDraftLine(draft, drafts);
    return said === null ? null : [said.held, said.words.includes("First page")];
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

// witness: apps/web/src/components/ask/crewAsk.logic.ts | if (heads > 1) return → if (heads > 9) return
it("AK-ACROSSREPOS: A card whose Draft has code in several repositories says a crew works in a Draft of one and draws no start, and a Draft with code in one of the repositories it names builds, the recipe's own changes beside it aside; breaks: a person presses Create crew and only then reads that no crew can work there, or a Draft handed over takes no crew", () => {
  const draft = (repo: string, hasHead: boolean) => ({
    repos: [
      { repo: "app", hasHead: true },
      { repo, hasHead },
    ],
    number: 3,
    title: "First page",
  });
  expect(
    [draft("api", true), draft("api", false), draft("group", true)].map((open) =>
      crewDraftLine({ number: 3 }, [open]),
    ),
  ).toEqual([
    {
      words: "That Draft has code in several repositories. A crew works in a Draft of one.",
      held: true,
    },
    { words: "Builds in Draft · First page", held: false },
    { words: "Builds in Draft · First page", held: false },
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |     ...(task === null ? {} : { task }), →     ...{},
it("AK22: A crew card sends Start the conversation and the Board task it is for, and a card for no task sends the conversation alone; breaks: HQ never gets the run's progress on its task, or a chat's run is pinned to a task nobody took there", () => {
  expect([
    crewRunFrom("conversation-1", "task-7", null),
    crewRunFrom("conversation-1", null, null),
  ]).toEqual([
    { conversationId: "conversation-1", task: "task-7" },
    { conversationId: "conversation-1" },
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |     ...(item === null ? {} : { item }), →     ...{},
it("AK-PINITEM: A crew run card's Start names the conversation's item the card stands in, so the conversation keeps the card in view while its run lives; breaks: the live run's card and its Stop fall behind Load earlier turns once its turn leaves the window", () => {
  expect(crewRunFrom("conversation-1", null, "item-42")).toEqual({
    conversationId: "conversation-1",
    item: "item-42",
  });
});

// witness: apps/web/src/components/zerops/crew/CrewRunDialog.logic.ts |   ...(draft === undefined || (onMain && orMain !== undefined) ? {} : { draft }), →   ...(draft === undefined ? {} : { draft }),
it("AK34: A crew run card's Start builds in the Draft the card chose for it, and on main where the person picked main over that Draft; a Draft the fence named has no main to pick; breaks: Start ignores the person's pick and the crew builds in a Draft they turned down", () => {
  const start = {
    _tag: "start",
    stopAtUsagePercent: 80,
    landing: "person",
    devGrant: false,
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

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |   return card.item !== null && answers.includes(card.item) && answers.at(-1) !== card.item; →   return card.item !== null && answers.length > 0 && answers.at(-1) !== card.item;
it("AK-PROPOSEDAGAIN: A crew's card is proposed again where a later answer in its conversation holds a card for the same crew, its name in any case; the newest answer's card, a card for another crew, words still being written and a card outside a conversation change nothing, and a card in an answer still being written is the newest; breaks: an older card keeps offering Start with a crew already at work on the card drawn again below, or the newest card opens folded as proposed again until its Mate's answer ends", () => {
  const fence = (kind: string, card: object) =>
    `\`\`\`crew-${kind}\n${JSON.stringify(card)}\n\`\`\``;
  const setUp = (name: string, model: string) =>
    fence("ask", {
      title: "Set up a crew for the catalogue",
      name,
      goal: "Build the shop catalogue.",
      crew: [
        { name: "Lead", role: "lead", part: "Plans the catalogue.", agent: "claude-code", model },
        { name: "Wren", role: "builder", part: "Builds the catalogue." },
      ],
    });
  const answers = [
    { id: "a1", text: `Here is the crew.\n\n${setUp("Catalogue crew", "claude-opus-5-5")}` },
    {
      id: "a2",
      text: `The docs crew can take it.\n\n${fence("run", { title: "Run the docs", crew: "Docs crew", goal: "Write the docs." })}`,
    },
    { id: "a3", text: `Here it is again.\n\n${setUp("catalogue crew", "claude-fable-5-2")}` },
    { id: "a4", text: '```crew-run\n{"title":"Run the docs","crew":"Docs crew"' },
  ];
  const held = crewCardAnswers(answers.map(({ id, text }) => ({ id, crews: crewCardCrews(text) })));
  const again = (crew: string, item: string | null) =>
    crewCardProposedAgain(held, { crew: crewCardCrew(crew), item });
  expect([
    again("Catalogue crew", "a1"),
    again("catalogue crew", "a3"),
    again("Docs crew", "a2"),
    again("Catalogue crew", null),
    // Its Mate is still writing the answer it stands in.
    again("Catalogue crew", "a5"),
  ]).toEqual([true, false, false, false, false]);
});

/** A crew whose run a card started, its press naming `ask` and, where given, the card's item. */
const startedBy = (ask: string, item?: string): CrewSnapshot => {
  const base = crewSnapshotFixture();
  const { from: _from, ...run } = base.run!;
  return {
    ...base,
    crew: { ...base.crew!, ask },
    run: {
      ...run,
      ask,
      ...(item === undefined ? {} : { from: { conversationId: "main", item } }),
    },
  };
};

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |   item === null ? text : `${text}.${item}`; →   item === null ? text : text;
it("AK-SAMEASK: A crew ask in the very words of an earlier one is a card of its own: the crew the first card's press started holds the first card alone, and the second offers its crew; breaks: a person who wants a new crew for the same goal gets the stopped crew's card again and no way to create one", () => {
  const holds = (crews: ReadonlyArray<CrewSnapshot>, item: string) => {
    const choices = crews.map((snapshot) => ({ crewId: snapshot.crewId, snapshot }));
    const key = crewCardKeyOf({ text: "same", item }, choices, false);
    return crewTaskCardHold(choices, key, null, false).kind;
  };
  const first = startedBy(crewCardKeyAt("same", "answer-1"), "answer-1");
  expect([holds([first], "answer-1"), holds([first], "answer-2"), holds([], "answer-2")]).toEqual([
    "taken",
    "offer",
    "offer",
  ]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |     if (items.length > 0) return item !== null && items.includes(item); →     if (items.length > 0) return item !== null;
it("AK-OLDPRESS: A card pressed before cards had their place in their key keeps its crew: the one its press stood in, or any of its text while nothing says which and no report ended it elsewhere; breaks: a crew at work loses its card, which offers Create crew again, or holds a later card of the same words", () => {
  const keyOf = (crew: CrewSnapshot, item: string | null, reported = false) =>
    crewCardKeyOf({ text: "same", item }, [{ snapshot: crew }], reported);
  const placed = startedBy("same", "answer-1");
  const unplaced = startedBy("same");
  expect([
    keyOf(placed, "answer-1"),
    keyOf(placed, "answer-2"),
    keyOf(unplaced, "answer-1"),
    keyOf(unplaced, "answer-2", true),
    keyOf(unplaced, null),
  ]).toEqual(["same", "same.answer-2", "same", "same.answer-2", "same"]);
});

// witness: apps/web/src/components/ask/crewRunAsk.logic.ts |   card.unread === true && !card.stood && (card.end === null || card.end.tone === "stopped"); →   card.unread === true && (card.end === null || card.end.tone === "stopped");
it("AK-CARDROOM: On a fresh open a crew card's room stands in its place while its crew is unread, a stopped run's too, whose crew alone says what it left; a finished run's row comes from its report at once, and a card once drawn is never an empty room again; breaks: two offers come a second after the words and push them 760 px, or a card pressed empties while its new crew is read", () => {
  const card = { unread: true, stood: false, end: null };
  expect([
    crewCardInRoom(card),
    crewCardInRoom({ ...card, end: { tone: "stopped" } }),
    crewCardInRoom({ ...card, end: { tone: "added" } }),
    crewCardInRoom({ ...card, stood: true }),
    crewCardInRoom({ ...card, unread: undefined }),
  ]).toEqual([true, true, false, false, false]);
});
