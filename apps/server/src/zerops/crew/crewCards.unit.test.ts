import { expect, it } from "vite-plus/test";
import type { CrewRunEnd } from "@t3tools/contracts";
import { crewCarriedWords } from "@t3tools/shared/crewPieces";
import { CREW_CARD_OPENER } from "@t3tools/shared/userAsk";
import {
  builderDraftAsk,
  crewLeadMateAsk,
  crewMateAsk,
  crewRunReport,
  crewStartHeldAsk,
} from "./crewCards.ts";
import { carriedCard, continueCard, taskCard, type SentCard } from "./engine/cards.ts";
import type { TaskRecord } from "./engine/state.ts";
import { landingMessage } from "./crewTrailers.ts";

/** A queued piece with this card, as the engine keeps it. */
const taskOf = (card: TaskRecord["card"]): TaskRecord => ({
  id: "task-12",
  number: 12,
  title: "Camera rig",
  owner: "backend",
  state: "queued",
  source: "you",
  createdBy: "user-1",
  createdAt: 0,
  updatedAt: 0,
  dependsOn: [],
  fresh: false,
  card,
  counters: { attempt: 1, reworks: 0, failedRounds: 0, remerges: 0, requeues: 0, rotations: 0 },
  started: false,
  wait: null,
  report: null,
  askedAt: null,
  review: null,
  check: null,
  landedCommit: null,
  landedHost: null,
  landedAt: null,
  cantStart: null,
  midway: null,
  starting: null,
  pressedLand: null,
  nudgedAttempt: null,
  landRetriedAttempt: null,
  checkpointing: false,
  runId: null,
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | [CREW_CARD_OPENER, head, ...body].join("\n"); → [head, CREW_CARD_OPENER, ...body].join("\n");
it("CM59: A task's card and a task carried into a new conversation reach the crewmate under the crew card opener, with the person's brief, Done when and text whole", () => {
  const brief = "Follow the player.";
  const doneWhen = "the camera follows the player; `npm test` passes";
  const task = taskOf({ brief, doneWhen, note: null });
  const card = taskCard(task, null).text;
  expect(card.split("\n")[0]).toBe(CREW_CARD_OPENER);
  expect(card).toContain(brief);
  expect(card).toContain(doneWhen);
  const text = "Now also sort them.";
  const carried = carriedCard(task, "Its job changed", text).text;
  expect(carried.split("\n")[0]).toBe(CREW_CARD_OPENER);
  expect(carried).toContain(text);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | [why, "", text.trim()] → [why, text.trim()]
it("CD-CARRIEDREAD: The conversation reads a person's words back out of the card that carried them into a new session, and none out of the crew's own order to go on; breaks: their message is gone from the screen once the crew has it", () => {
  const task = taskOf({ brief: "Hours.", doneWhen: "They show.", note: null });
  const read = ({ text, card }: SentCard) => crewCarriedWords(card.why, text);
  expect(read(carriedCard(task, "Its job changed", "Sort them.\n\nBy day."))).toBe(
    "Sort them.\n\nBy day.",
  );
  expect(read(continueCard(task, "The run goes on after a pause."))).toBe("");
});

// witness: apps/server/src/zerops/crew/crewCards.ts | : [`Landed: ${quoted(run.landed)}.`]), → : [`Landed: ${quoted(holding.map((entry) => entry.task))}.`]),
it("CM63: A run's report names every task that landed together, and every task that did not apart from them; breaks: the Mate ships, or reports as shipped, work that never landed", () => {
  const report = crewRunReport({
    run: "run-1",
    crew: "main",
    ended: "finished",
    end: {
      kind: "draft",
      drafts: [{ host: "appdev", branch: "ui/camera", head: "abc" }],
      holding: [{ task: "Search", copy: "Rin" }],
    },
    landed: ["Sign-in form", "Footer links"],
  }).text;
  const sentencesNaming = (title: string) =>
    report.split(/(?<=\.)\s/u).filter((sentence) => sentence.includes(title));
  const [landed] = sentencesNaming("Sign-in form");
  const [unlanded] = sentencesNaming("Search");
  expect([
    sentencesNaming("Footer links"),
    sentencesNaming("Search").length,
    landed === undefined || landed.includes("Search"),
    unlanded === undefined || unlanded.includes("Footer links"),
  ]).toEqual([[landed], 1, false, false]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts |       run.ended === "finished" && run.task !== undefined && end.kind === "draft" →       run.ended === "stopped" && run.task !== undefined && end.kind === "draft"
it("CM-BOARD-TASK: A finished run's report names the Board task it was for, for the Draft that holds its work, and a stopped run's names none; breaks: the Mate opens the crew's Draft unlinked and the task stays In progress after its work merged, or names a task HQ ended at the stop", () => {
  const task = "0b0e7d4a-3f43-4f7e-9b2c-5a1f3f0f6c21";
  const report = (ended: "finished" | "stopped") =>
    crewRunReport({
      run: "run-1",
      crew: "main",
      ended,
      end: {
        kind: "draft",
        drafts: [{ host: "appdev", branch: "main", head: "abc" }],
        holding: [],
      },
      landed: ["Footer line"],
      task: { id: task },
    }).text;
  expect([report("finished").includes(`task=${task}`), report("stopped").includes(task)]).toEqual([
    true,
    false,
  ]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts |         end, →         end: end.kind === "not-finished" ? { kind: "no-draft" } : end,
it("CM64: The crew end card carries the run's end decision intact, including the branch and each holding copy, so the conversation draws the right last row", () => {
  const holding = [{ task: "Search box", copy: "Rin" }];
  const ends: ReadonlyArray<CrewRunEnd> = [
    { kind: "draft", drafts: [{ host: "appdev", branch: "ui/nav", head: "abc" }], holding },
    { kind: "no-draft" },
    { kind: "not-finished", holding },
  ];
  const rows = ends.map(
    (end) =>
      crewRunReport({ run: "run-1", crew: "main", ended: "finished", end, landed: [] }).card.runEnd
        ?.end,
  );
  expect(rows).toEqual([
    {
      kind: "draft",
      drafts: [{ host: "appdev", branch: "ui/nav", head: "abc" }],
      holding: [{ task: "Search box", copy: "Rin" }],
    },
    { kind: "no-draft" },
    { kind: "not-finished", holding: [{ task: "Search box", copy: "Rin" }] },
  ]);
});

// witness: apps/server/src/zerops/crew/crewTrailers.ts | return `${subject}\n\n${LANE_TRAILER}: ${lane}\n${ASSIGNMENT_TRAILER}: ${assignment}`; → return `${LANE_TRAILER}: ${lane}\n${ASSIGNMENT_TRAILER}: ${assignment}\n\n${subject}`;
it("CM65: The landing's final paragraph carries both crew trailers in the form HQ's and GitHub's squash retain, so a Mate can find the same assignments on main", () => {
  const landing = landingMessage("Add a camera rig\nDetails", "rin", "task-4-k1");
  const block = landing.split("\n\n").at(-1);
  expect(block).toBe("Crew-Lane: rin\nCrew-Assignment: task-4-k1");
  const messages = [
    `Camera rig\n\nFollow the player.\n\n${block}\nTaken-by: Sam\nMate-Change: project/41`,
    `Camera rig (#14)\n\nFollow the player.\n\n${block}\nCo-authored-by: Rin <rin@example.invalid>`,
  ];
  for (const message of messages) {
    const trailers = message.split("\n\n").at(-1)?.split("\n") ?? [];
    expect(trailers.filter((line) => line.startsWith("Crew-Assignment: "))).toEqual([
      "Crew-Assignment: task-4-k1",
    ]);
  }
});

// witness: apps/server/src/zerops/crew/crewCards.ts |         ? landedWhere(places) →         ? [`Landed: ${quoted(run.landed)}.`]
it("CM75: A stopped run's report says where each landing is: in its Draft, only on a builder's copy the Draft does not hold it from yet, or in a dev service's tree on its branch; breaks: the Mate tells the person stopped work is in the Draft while it sits on a builder's copy", () => {
  const report = crewRunReport({
    run: "run-1",
    crew: "main",
    ended: "stopped",
    end: { kind: "not-finished", holding: [] },
    landed: ["Sign-in form", "Footer links", "Search"],
    places: [
      { task: "Sign-in form", place: { kind: "draft", number: 3, branch: "first-page" } },
      { task: "Footer links", place: { kind: "copy", copy: "Sol", number: 3 } },
      { task: "Search", place: { kind: "tree", host: "appdev", branch: "main" } },
    ],
  }).text;
  const sentenceNaming = (title: string) =>
    report.split(/(?<=\.)\s/u).find((sentence) => sentence.includes(title)) ?? "";
  expect(
    ["Sign-in form", "Footer links", "Search"].map((title) => {
      const sentence = sentenceNaming(title);
      return [
        sentence.includes("Draft #3 (branch"),
        sentence.includes("Sol's copy"),
        sentence.includes("appdev"),
      ];
    }),
  ).toEqual([
    [true, false, false],
    [false, true, false],
    [false, false, true],
  ]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts |     'naming the pages that show the landed work in shoot=[{"path":"/…","caption":"what it shows"}]: '; →     "without shoot: ";
it("CM-SHIPSHOOT: A finished run's report for work pushed to a branch of its own has the Mate describe that Draft with `shoot`, the pages zcp pictures on the dev service that stands at the branch's head; breaks: the crew's Draft reaches the person with no picture of the work its dev service serves", () => {
  const branch = "crew/footer-line";
  const { text } = crewRunReport({
    run: "run-1",
    crew: "main",
    ended: "finished",
    end: { kind: "draft", drafts: [{ host: "appdev", branch, head: "abc" }], holding: [] },
    landed: ["Footer line"],
    shippedTo: branch,
  });
  const describe = text.slice(text.indexOf('action="describe-change"'));
  expect([
    text.includes(`service="appdev" branch="${branch}"`),
    describe.includes("shoot=[{"),
  ]).toEqual([true, true]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts | ? 'action="describe-change" handover=true' → ? 'action="describe-change"'
it("CM-HANDOVERONCE: A finished run's report has the Mate hand its Draft over with handover=true, and a stopped run's report asks only a working note; breaks: a stopped crew's partial work reaches the person's automatic policy as finished, or a finished run's Draft is never handed over", () => {
  const branch = "crew/footer-line";
  const report = (ended: "finished" | "stopped") =>
    crewRunReport({
      run: "run-1",
      crew: "main",
      ended,
      end: { kind: "draft", drafts: [{ host: "appdev", branch, head: "abc" }], holding: [] },
      landed: ["Footer line"],
      shippedTo: branch,
    }).text.includes('action="describe-change" handover=true');
  expect([report("finished"), report("stopped")]).toEqual([true, false]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts | ${run.ended === "finished" ? NEXT_CREW : ""} → ${run.ended === "stopped" ? NEXT_CREW : ""}
it("CM-NEXTCREW: A finished run's report tells its Mate that another crew starts only once the person has pressed its card; breaks: the Mate says the next crew starts by itself, and the person waits for work nobody began", () => {
  const report = (ended: "finished" | "stopped") =>
    crewRunReport({
      run: "run-1",
      crew: "main",
      ended,
      end: { kind: "no-draft" },
      landed: ["Footer line"],
    }).text.includes("only if the person has pressed its card");
  expect([report("finished"), report("stopped")]).toEqual([true, false]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts | const REVIEW_OPENING = 400; → const REVIEW_OPENING = 400_000;
it("CM-REVIEWOPENING: A run's report carries every review by its opening, however long the review is; breaks: a long run's report reaches the Mate as a hundred thousand characters and fills its conversation", () => {
  const { text } = crewRunReport({
    run: "run-1",
    crew: "main",
    ended: "finished",
    end: { kind: "no-draft" },
    landed: ["Footer line"],
    reviews: Array.from({ length: 20 }, (_, at) => ({
      number: at + 1,
      title: "Footer line",
      reader: "Otto",
      verdict: "accept" as const,
      earlier: false,
      found: `Accepted ${at + 1}. ${"Read every line of it. ".repeat(250)}`,
    })),
  });
  expect([
    text.includes("Accepted 1."),
    text.includes("Accepted 20."),
    text.length < 12_000,
  ]).toEqual([true, true, true]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts |       run.ended === "stopped" && run.why === undefined ? PERSON_STOPPED : "" →       run.ended === "stopped" ? PERSON_STOPPED : ""
it("CM-PERSONSTOP: Only a run the person stopped has its Mate offer nothing more, neither a restart nor a pick-up of its task; breaks: the Mate offers to pick a task back up right after the person stopped it, or a run whose plan was dropped silences the Mate's next step", () => {
  const report = (why?: "plan-dropped") =>
    crewRunReport({
      run: "run-1",
      crew: "main",
      ended: "stopped",
      ...(why === undefined ? {} : { why }),
      end: { kind: "no-draft" },
      landed: [],
    }).text.includes("never offer to pick its task up again");
  expect([report(), report("plan-dropped")]).toEqual([true, false]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts | and action="describe-change" for it as a working note, without handover → and action="describe-change" handover=true for it
it("CM-BUILDERNOTE: A builder's own piece that landed with no run on has its Mate open a Draft for it with a working note, and hand it over with handover=true only once the person's ask is done; breaks: each landing of a piece the person built in steps hands a partly built Draft over, and HQ builds a Preview of every step", () => {
  const { text } = builderDraftAsk({
    taskId: "t-1",
    number: 1,
    title: "Footer line",
    builder: "Ada",
    place: "appdev",
    commit: "4f1c2a9e0b7d3c5a8e6f1b2d4c7a9e0f3b5d8c1a",
  });
  const open = text.slice(text.indexOf('action="open-change"'));
  expect([
    open.includes('action="describe-change" for it as a working note'),
    open.slice(0, open.indexOf("Once")).includes("handover=true"),
    open.slice(open.indexOf("Once")).includes("handover=true"),
  ]).toEqual([true, false, true]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | while it works, at ${work.app}; ` + → while it works; ` +
it("CM-REVIEWAPP: A reviewer's card names the address its writer's running app answers at, where the reviewer's browser opens; with that address unknown it says no browser reaches the app, to read its pages with crew_open_app and to name in the verdict what it could not look at; breaks: a reviewer has nowhere to point its browser, or looks for one that cannot reach the app", () => {
  const review = taskOf({ brief: "Check the pricing copy.", doneWhen: "", note: null });
  const reviewed = (app: string | null) =>
    taskCard(review, null, {
      number: 4,
      title: "Pricing copy",
      owner: "Quill",
      copy: null,
      version: 1,
      judged: null,
      opens: true,
      answers: true,
      app,
      answered: undefined,
    }).text;
  const known = reviewed("http://quill-pool-1:3001");
  const unknown = reviewed(null);
  expect([
    known.includes("http://quill-pool-1:3001"),
    unknown.includes("crew_open_app"),
    unknown.includes("no browser"),
    unknown.includes("could not look at"),
  ]).toEqual([true, true, true, true]);
});

// witness: apps/server/src/zerops/crew/crewCards.ts | never commit, merge, reset, check out or rebase in it, also when asked → bring it where the crewmate asks
it("CM-COPYMOVES: What a crewmate asks of its Mate comes with what the Mate may do in its copy: no commit, merge, reset, checkout or rebase, and landed code the crewmate takes in itself; breaks: a Mate rebases a copy the crew saved work in, and the piece stops", () => {
  const { text } = crewMateAsk({
    taskId: "task-2",
    number: 2,
    title: "Catalogue grid",
    handle: "pax",
    builder: "Pax",
    host: "apppool-2",
    question: "Rebase my copy on what landed.",
  });
  expect(text).toContain("never commit, merge, reset, check out or rebase in it, also when asked");
  expect(text).toContain(
    "Pax takes into its copy itself with crew_take_landed, a tool of its own that you don't have: tell it that.",
  );
});

// witness: apps/server/src/zerops/crew/crewCards.ts | there itself, and tells you here if it can't: take nothing in yourself. → there.
it("CM-COPYCOMES: A run's report on its Draft says the crew brings the Mate's copy there itself, and gives the call that is left with the head it is for; breaks: the Mate looks for a tool to take the crew's work in, finds none and never hands the Draft over", () => {
  const report = (ended: "finished" | "stopped") =>
    crewRunReport({
      run: "run-1",
      crew: "main",
      ended,
      end: {
        kind: "draft",
        drafts: [{ host: "apppool-2", branch: "hello", head: "abc1234", number: 3 }],
        holding: [],
      },
      landed: ["Footer line"],
      pools: { "apppool-2": "apppool" },
    }).text;
  for (const text of [report("finished"), report("stopped")]) {
    expect(text).toContain("The crew brings your copy of hello there itself");
    expect(text).toContain("take nothing in yourself");
  }
  expect(report("finished")).toContain('handover=true expectedHead="abc1234"');
  expect(report("stopped")).not.toContain("handover=true");
});

// witness: apps/server/src/zerops/crew/crewCards.ts |   of.crewName === undefined ? "" : → of.crewName !== undefined ? "" :
it("CM-ASKNAMESCREW: What a crew asks of its Mate, a builder's question, its lead's and a start held on a copy alike, gives the call that answers it with the crew's name, and a crew with no name none; breaks: a Mate with two crews answers the other one", () => {
  const ask = {
    taskId: "task-2",
    number: 2,
    title: "Catalogue grid",
    handle: "pax",
    builder: "Pax",
    host: "appdev",
    question: "Set the key.",
  };
  const crewName = "Build crew";
  const held = {
    goal: "Build the shop",
    code: "main",
    handle: "pax",
    builder: "Pax",
    host: "appdev",
    copy: undefined,
    work: "one file",
  };
  expect(crewMateAsk({ ...ask, crewName }).text).toContain('crew_answer crew="Build crew" piece=2');
  expect(crewMateAsk(ask).text).toContain("crew_answer piece=2");
  expect(crewMateAsk({ ...ask, crewName }).into.context).toContain(
    'crew_answer crew="Build crew" piece=2',
  );
  expect(
    crewLeadMateAsk({
      handle: "nell",
      lead: "Nell",
      question: "Which key?",
      crewName,
    }).text,
  ).toContain('crew_tell_lead crew="Build crew"');
  expect(crewStartHeldAsk({ ...held, crewName }).text).toContain(
    'crew_start_again crew="Build crew"',
  );
});

// witness: apps/server/src/zerops/crew/crewCards.ts | is for ${asker}, not for the person → is for the person
it("CM-MATECLOSES: The turn an ask of the Mate opens says its closing words are for who asked, and that what only the person can decide is put to them on its own; breaks: the Mate reports each errand of its crew to the person, or keeps from them what waits on them", () => {
  const piece = crewMateAsk({
    taskId: "task-2",
    number: 2,
    title: "Catalogue grid",
    handle: "pax",
    builder: "Pax",
    host: null,
    question: "Set the mail key.",
  });
  const lead = crewLeadMateAsk({ handle: "nell", lead: "Nell", question: "Which key?" });
  expect(piece.text).toContain("is for Pax, not for the person");
  expect(lead.text).toContain("is for Nell, not for the person");
  for (const { text } of [piece, lead])
    expect(text).toContain("What only the person can decide or do, put to them");
  // One that joins a turn the person opened leaves that turn's words theirs.
  expect(piece.into.context).not.toContain("not for the person");
});

// witness: apps/server/src/zerops/crew/crewCards.ts | A picture it has to see goes with your answer → A picture it has to see you describe
it("CM-MATEDESCRIBES: An ask of the Mate lets it use the tools the person connected, has it send a picture with its answer and describe any other file it opened, and copy none, for a reviewer, a builder and a lead, with a copy's rules only where the asker has a copy; breaks: a look is judged from a description, or a picture meant only for looking at ends in a commit", () => {
  const ask = {
    taskId: "task-3",
    number: 3,
    title: "Review the grid",
    handle: "wren",
    builder: "Wren",
    question: "What does the picture /var/www/.shots/grid.png show?",
  };
  const asks = [
    crewMateAsk({ ...ask, host: null }),
    crewMateAsk({ ...ask, host: "appdev" }),
    crewLeadMateAsk({ ...ask, lead: "Nell" }),
  ];
  expect(
    asks.map(({ text }) => [
      text.includes("A picture it has to see goes with your answer") &&
        text.includes("never copy for it"),
      text.includes("a tool the person connected for you"),
      text.includes("rebase in it"),
    ]),
  ).toEqual([
    [true, true, false],
    [true, true, true],
    [true, true, false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/cards.ts | ? [`@${work.owner}'s copy has no address to open: ${judgeUnseen(work.number)}`] → ? []
it("CM-REVIEWNOAPP: A reviewer of a copy with no address is told to judge its changes and to name what it could not see; breaks: a reviewer stops for an app nobody can open", () => {
  const review = taskOf({ brief: "Check the pricing copy.", doneWhen: "", note: null });
  const { text } = taskCard(review, null, {
    number: 4,
    title: "Pricing copy",
    owner: "Quill",
    copy: null,
    version: 1,
    judged: null,
    opens: false,
    answers: false,
    app: null,
    answered: undefined,
  });
  expect([text.includes("no address to open"), text.includes("could not see")]).toEqual([
    true,
    true,
  ]);
});
