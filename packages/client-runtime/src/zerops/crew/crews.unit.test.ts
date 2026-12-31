import type { CrewRun, CrewTask } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewGone,
  crewHoldOf,
  crewOnTaskSheet,
  crewNameFor,
  crewOnTask,
  crewAskCrewOf,
  crewRunCrewOf,
  crewSeatCandidates,
  crewTaskCardHeld,
  crewTaskCardHold,
  crewWorkDroppedWith,
  crewWorkDroppedWithCrew,
  type CrewAskChoice,
  type CrewAskSeatOf,
  crewCopiesLetGo,
  crewCopiesNamed,
  crewDropsLetGo,
} from "./crews.ts";
import { crewNeedAct, crewRemoveHeldConfirm, crewRemoveQuestion } from "./phrases.ts";
import { crewSnapshotFixture } from "./testing/fixtures.ts";

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | return input.last || input.from === "page" ? → return input.from === "page" ?
it("CA-LASTSEAT: Taking a crewmate off the last crew that seats it asks first in the same words from its crew's card as from its page, and the card's mark takes one another crew still seats off at once; breaks: one press on the card loses the crewmate's name, face and persona without a question", () => {
  const ask = (last: boolean, from: "page" | "card") =>
    crewRemoveQuestion({
      name: "Ivy",
      work: [],
      unlanded: false,
      mateName: "Opal",
      last,
      from,
    });
  expect(ask(true, "card")).toBe("Remove Ivy for good? Ivy is in no other crew.");
  expect(ask(true, "page")).toBe(ask(true, "card"));
  expect(ask(false, "card")).toBeNull();
  expect(ask(false, "page")).toBe("Remove Ivy from the crew?");
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewmates.filter((crewmate) => !seated.includes(crewmate.handle)); → return crewmates;
it("CA47: A crew's + seat offers the Mate's crewmates not seated in this crew yet, in the Mate's order; breaks: a crewmate is offered twice to one crew", () => {
  const crewmates = [
    { handle: "nell" },
    { handle: "theo" },
    { handle: "edda" },
    { handle: "vale" },
  ];
  expect(crewSeatCandidates(crewmates, ["nell", "vale"]).map((row) => row.handle)).toEqual([
    "theo",
    "edda",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |       crew.standing.name.trim().toLowerCase() === called && →       crew.standing.name.trim().toLowerCase() !== called &&
it("CA-ASKCREW: A crew ask's card offers a standing crew only where its fence names that crew with the line-up it stands in; a fence naming a crew that does not stand, or a standing crew's name with another line-up, proposes its own crew, new beside the Mate's crews; the crew its press made is its crew whatever it is called; breaks: a Mate asked for a new crew shows a standing crew's Start, and the proposed crew cannot be created", () => {
  const credits: CrewAskChoice = {
    crewId: "crew",
    standing: {
      name: "README Credits",
      ask: "card-old",
      seats: [
        { kind: "lead", login: "claude" },
        { kind: "writer", login: "codex" },
      ],
    },
  };
  const written: CrewAskChoice = { crewId: "crew2", standing: null };
  const footer: ReadonlyArray<CrewAskSeatOf> = [
    { kind: "lead", login: "codex" },
    { kind: "writer", login: "codex" },
  ];
  const of = (crews: ReadonlyArray<CrewAskChoice>, name: string | undefined, seats = footer) =>
    crewAskCrewOf(crews, { key: "card-new", name, seats });
  expect([
    of([credits], "Footer crew"),
    of([credits, written], "Footer crew"),
    of([credits], "readme credits", credits.standing!.seats),
    of([credits], "README Credits"),
    of([credits], undefined, credits.standing!.seats),
    crewAskCrewOf([credits], { key: "card-old", name: "Renamed since", seats: footer }),
  ]).toEqual([
    { kind: "new", home: null },
    { kind: "new", home: "crew2" },
    { kind: "standing", crewId: "crew" },
    { kind: "new", home: null },
    { kind: "new", home: null },
    { kind: "made", crewId: "crew" },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | return crewRunActive(run) && run.from?.task === taskId ? { kind: "run", runId: run.id } : null; → return crewRunActive(run) ? { kind: "run", runId: run.id } : null;
it("CA55: A crew holds a Board task up next while its start up next is for it, and by its run while that run is on and is for it; a run that ended, or a start or run for another task, holds nothing; breaks: undoing a refused Give stops another task's run, or Put back leaves a crew to start a task no longer on its Mate", () => {
  const fixture = crewSnapshotFixture();
  const working = crewSnapshotFixture({
    run:
      fixture.run === null ? null : { ...fixture.run, from: { conversationId: "c", task: "b-7" } },
  });
  const ended = crewSnapshotFixture({
    run: working.run === null ? null : { ...working.run, state: "stopped" },
  });
  const waiting = crewSnapshotFixture({
    run: null,
    upNext: { at: "2026-12-06T09:00:00.000Z", from: { conversationId: "c", task: "b-9" } },
  });
  expect([
    crewHoldOf(working, "b-7"),
    crewHoldOf(working, "b-9"),
    crewHoldOf(ended, "b-7"),
    crewHoldOf(waiting, "b-9"),
    crewHoldOf(waiting, "b-7"),
  ]).toEqual([{ kind: "run", runId: "run-3" }, null, null, { kind: "up-next" }, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   if (starting?.task === taskId && starting.run !== undefined) { →   if (starting?.task === "" && starting.run !== undefined) {
it("CA-START-HOLDS: A crew holds a Board task by its start while that start, for the task, still brings its copies to its code or waits on its Mate to clear one, and the task's sheet names no run for it yet; breaks: a Give whose start waits shows its task held by nobody, and letting it go stops nothing", () => {
  const fixture = crewSnapshotFixture();
  const starting = crewSnapshotFixture({
    run: fixture.run === null ? null : { ...fixture.run, state: "finished" },
    starting: {
      run: "run-9",
      task: "b-7",
      waiting: 1,
      held: [{ handle: "backend", text: "Backend's copy holds work that is in no Draft yet." }],
    },
  });
  expect([
    crewHoldOf(starting, "b-7"),
    crewHoldOf(starting, "b-9"),
    crewOnTaskSheet([starting], "b-7")?.run,
  ]).toEqual([{ kind: "run", runId: "run-9" }, null, null]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | if (!held.has(name.toLowerCase())) return name; → return name;
it("CA72: A crew made without a name is called Crew, and the Mate's next ones Crew 2 and Crew 3: the first of those no other crew of the Mate holds, however it is cased; breaks: every crew made without a name is called the same, and the Mate's crews cannot be told apart", () => {
  expect([
    crewNameFor([]),
    crewNameFor(["Guestbook crew"]),
    crewNameFor(["Crew"]),
    crewNameFor(["crew ", "Crew 2"]),
    crewNameFor(["Crew 2"]),
  ]).toEqual(["Crew", "Crew", "Crew 2", "Crew 3", "Crew"]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | const working = crews.find((other) => crewRunActive(other.run)); → const working = crews.find((other) => other.run !== null);
it("CA-ON-TASK: A Board task names the crew of its Mate that holds it: the crew whose run is on and works it, with the first thing it waits on the reader for, a finished piece as its builder's work to accept; or the crew it waits up next in, behind the crew of the Mate at work, none once no run is on; a task no crew holds names none; breaks: the Board row and the chat's Up next row say Up next without the crew, or name a crew whose run ended as the one it waits behind", () => {
  const fixture = crewSnapshotFixture();
  const run = fixture.run!;
  const check = crewSnapshotFixture({
    crew: { ...fixture.crew!, name: "Check" },
    run: { ...run, from: { conversationId: "c", task: "b-7" } },
    attention: [
      {
        id: "ready-to-land:task-12",
        kind: "ready-to-land",
        handle: "backend",
        taskId: "task-12",
        text: null,
        paths: [],
        host: null,
        at: "2026-12-11T08:20:00.000Z",
      },
    ],
  });
  const docs = crewSnapshotFixture({
    crew: { ...fixture.crew!, name: "Docs" },
    run: null,
    upNext: { at: "2026-12-11T08:21:00.000Z", from: { conversationId: "c", task: "b-9" } },
  });
  const ended = { ...check, run: { ...run, state: "finished" as const } };
  expect([
    crewOnTask([docs, check], "b-7"),
    crewOnTask([docs, check], "b-9"),
    crewOnTask([ended, docs], "b-9"),
    crewOnTask([docs, check], "b-1"),
  ]).toEqual([
    { kind: "works", crew: "Check", need: crewNeedAct("Backend", { kind: "ready" }).phrase },
    { kind: "up-next", crew: "Docs", after: "Check" },
    { kind: "up-next", crew: "Docs", after: null },
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |     .filter((task) => task.owner === handle && !CREW_FINISHED_TASK_STATES.has(task.state)) →     .filter((task) => task.owner === handle && task.state === "working")
it("CA-DROPPED: Taking a crewmate off its crew names its pieces not finished, a queued review among them, in the board's order, and never one landed, dropped or another crewmate's; breaks: removing a reviewer silently drops its queued review", () => {
  const piece = (title: string, owner: string, state: CrewTask["state"]) => ({
    title,
    owner,
    state,
  });
  expect(
    crewWorkDroppedWith(
      [
        piece("Review pot size", "kip", "queued"),
        piece("Pot size", "theo", "working"),
        piece("Tidy copy", "kip", "landed"),
        piece("Hint", "kip", "working"),
        piece("Old idea", "kip", "discarded"),
      ],
      "kip",
    ),
  ).toEqual(["Review pot size", "Hint"]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | (lane?.ahead ?? 0) > 0 ? [{ → pieces.length === 0 && (lane?.ahead ?? 0) > 0 ? [{
it("CA-CREWDROPS: Removing a crew names the work that goes with it: each crewmate's pieces not finished, and beside them, by name, a builder whose copy holds commits not landed or can't be read, in the crew's order; breaks: a yes to a queued piece takes older commits nobody was told of", () => {
  const piece = (title: string, owner: string, state: CrewTask["state"]) => ({
    title,
    owner,
    state,
  });
  const shown = (handle: string) => ({ handle, conversationId: `${handle}-1` });
  expect(
    crewWorkDroppedWithCrew(
      [
        { handle: "theo", displayName: "Theo", currentThreadId: "theo-1", lane: { ahead: 2 } },
        { handle: "bram", displayName: "Bram", currentThreadId: "bram-1", lane: { ahead: 3 } },
        { handle: "mira", displayName: "Mira", currentThreadId: "mira-1", lane: null },
        { handle: "pip", displayName: "Pip", currentThreadId: "pip-1", lane: { ahead: 0 } },
        { handle: "kip", displayName: "Kip", currentThreadId: "kip-1", lane: { ahead: 1 } },
      ],
      [
        piece("Pot size", "theo", "working"),
        piece("Old", "bram", "landed"),
        piece("Hint", "pip", "queued"),
      ],
      ["pip", "kip"].map((handle) => ({ kind: "interrupted", handle, retry: true })),
    ),
  ).toEqual([
    { kind: "piece", name: "Pot size", copy: shown("theo") },
    { kind: "copy", name: "Theo", copy: shown("theo") },
    { kind: "copy", name: "Bram", copy: shown("bram") },
    { kind: "piece", name: "Hint", copy: shown("pip") },
    { kind: "copy", name: "Pip", copy: shown("pip"), unread: true },
    { kind: "copy", name: "Kip", copy: shown("kip") },
    { kind: "copy", name: "Kip", copy: shown("kip"), unread: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | drop.kind === "copy" && drop.unread !== true → drop.unread !== true
it("CA-LETGO: A removal's press lets go of what its questions named: the files of a refused copy by name, its unlanded work only where a question named it, of an unread copy too, each copy once; breaks: a yes to dropping uploads takes commits nobody was told of, or the same question comes back after each yes", () => {
  const seat = (handle: string) => ({ handle, currentThreadId: `${handle}-1`, lane: null });
  const shown = (handle: string) => ({ handle, conversationId: `${handle}-1` });
  const drops = crewDropsLetGo([
    { kind: "piece", name: "Hint", copy: shown("pip") },
    { kind: "copy", name: "Pip", copy: shown("pip"), unread: true },
    { kind: "copy", name: "Bram", copy: shown("bram") },
    { kind: "copy", name: "Una", copy: shown("una"), unread: true },
    { kind: "piece", name: "Review pot size", copy: shown("ada") },
    { kind: "piece", name: "Tidy copy", copy: shown("lea") },
    { kind: "copy", name: "Lea", copy: shown("lea") },
  ]);
  const una = { ...shown("una"), files: null, filesOnly: true };
  const pip = { ...shown("pip"), files: null, filesOnly: true };
  // A piece alone names no commits: those left from before it stay.
  const ada = { ...shown("ada"), filesOnly: true };
  expect(drops).toEqual([pip, shown("bram"), una, ada, shown("lea")]);
  const letGo = crewCopiesLetGo(
    drops,
    [
      { handle: "bram", files: ["uploads/"] },
      { handle: "theo", files: ["dev.db"] },
      { handle: "mira", files: ["dev.db"], unlanded: true },
      { handle: "kip", files: null },
    ],
    ["bram", "theo", "mira", "kip"].map(seat),
  );
  expect(letGo).toEqual([
    pip,
    una,
    ada,
    shown("lea"),
    { ...shown("bram"), files: ["uploads/"] },
    { ...shown("theo"), files: ["dev.db"], filesOnly: true },
    { ...shown("mira"), files: ["dev.db"] },
    { ...shown("kip"), files: null, filesOnly: true },
  ]);
  const again = crewCopiesLetGo(letGo, [{ handle: "theo", files: ["dev.db", "a"] }], []);
  expect(again.at(-1)).toEqual({ ...shown("theo"), files: ["dev.db", "a"], filesOnly: true });
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | if (copy === undefined || (unlanded === true && copy.filesOnly === true)) return false; → if (copy === undefined || copy !== null) return false;
it("CA-ASKEDALREADY: A refusal that names only what the press let go is not asked again, while a new file, new work or a file read since is; breaks: a copy rebuilt while its question stood brings the same question back after every yes", () => {
  const copy = { handle: "bram", conversationId: "bram-1" };
  const refused = (files: ReadonlyArray<string> | null, unlanded?: true) => [
    { handle: "bram", files, ...(unlanded === undefined ? {} : { unlanded }) },
  ];
  const named = [{ ...copy, files: ["dev.db"], filesOnly: true as const }];
  expect([
    crewCopiesNamed(named, refused(["dev.db"])),
    crewCopiesNamed([{ ...copy, files: null }], refused(null, true)),
    crewCopiesNamed(named, refused(["dev.db", "a"])),
    crewCopiesNamed(named, refused(["dev.db"], true)),
    crewCopiesNamed(named, refused(null)),
    crewCopiesNamed([{ ...copy, files: null }], refused(["dev.db"])),
    crewCopiesNamed([], refused(["dev.db"])),
  ]).toEqual([true, true, false, false, false, false, false]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | ...(input.unlanded ? → ...(input.unlanded && input.work.length === 0 ?
it("CA-REMOVENAMES: Taking a builder off names its work not landed beside its pieces, and alone where it has none; breaks: a yes to a queued piece takes older commits the question never named", () => {
  const ask = (work: ReadonlyArray<string>, unlanded: boolean) =>
    crewRemoveQuestion({
      name: "Kip",
      work,
      unlanded,
      mateName: "Opal",
      last: false,
      from: "card",
    });
  expect([
    ask(["Review pot size"], true),
    ask(["Review pot size"], false),
    ask([], true),
    ask([], false),
  ]).toEqual([
    "Review pot size and work that isn't in Opal's code go with Kip. Remove Kip from the crew?",
    "Review pot size goes with Kip. Remove Kip from the crew?",
    "Work that isn't in Opal's code goes with Kip. Remove Kip from the crew?",
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts | ...(many ? { description: lists.join("\n\n") } : {}), → ...{},
it("CA-HELDCOPIES: The question of a removal names each copy's files, every one where they are many, says which nobody could read, and names the work not in the Mate's code beside them; breaks: Drop is pressed without the uploads it deletes", () => {
  expect(
    crewRemoveHeldConfirm([{ name: "Uno", files: ["uploads/", "dev.db"] }], "Uno", "Opal"),
  ).toEqual({
    title: "Uno's copy holds uploads/ and dev.db, saved nowhere else. Drop them and remove Uno?",
  });
  const many = { name: "Uno", files: ["dev.db", "dev.db-shm", "dev.db-wal", "uploads/"] };
  expect(crewRemoveHeldConfirm([many], "Uno", "Opal")).toEqual({
    title:
      "Uno's copy holds dev.db, dev.db-shm and 2 others, saved nowhere else. Drop them and remove Uno?",
    description: "dev.db\ndev.db-shm\ndev.db-wal\nuploads/",
  });
  // Several copies' few names together would fill the screen.
  expect(
    crewRemoveHeldConfirm(
      [
        { name: "Lea", files: ["a", "b"], unlanded: true },
        { name: "Dov", files: null },
        { name: "Uno", files: ["c", "d"] },
      ],
      "this crew",
      "Opal",
    ),
  ).toEqual({
    title:
      "Lea's and Uno's copies hold work saved nowhere else. Dov's copy of the code can't be read, so what it holds isn't known. Drop them and remove this crew?",
    description: "Lea's copy:\na\nb\nwork that isn't in Opal's code\n\nUno's copy:\nc\nd",
  });
  expect(
    crewRemoveHeldConfirm(
      [
        { name: "Uno", files: ["uploads/"], unlanded: true },
        { name: "Lea", files: null, unlanded: true },
      ],
      "this crew",
      "Opal",
    ),
  ).toEqual({
    title:
      "Uno's copy holds uploads/, saved nowhere else, and work that isn't in Opal's code. Lea's copy of the code can't be read, so what it holds isn't known, and it has work that isn't in Opal's code. Drop them and remove this crew?",
  });
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   if (shown === null) return null; →   if (shown === null) return false;
it("CA-GONEUNREAD: A crew a report names is gone only once the Mate's list of its crews is read and leaves it out; unread, the answer is unknown, and a Mate of one crew lists none and has lost none; breaks: a removed crew's report draws the crew's card and swaps it for the ended run's row under the reader as the list arrives", () => {
  const { crew } = crewSnapshotFixture();
  expect([
    crewGone(null, "crew-2"),
    crewGone({ crews: ["crew-1"], crew }, "crew-2"),
    crewGone({ crews: ["crew-1", "crew-2"], crew }, "crew-2"),
    crewGone({ crews: [], crew }, "crew-2"),
  ]).toEqual([null, true, false, false]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   return shown.crews.length > 0 ? !shown.crews.includes(crewId) : shown.crew === null; →   return shown.crews.length > 0 && !shown.crews.includes(crewId);
it("CA-GONE-LAST: A Mate whose only crew was removed has lost the crew its run's report names, so the report stands as an ended run with nothing to open; breaks: the removed crew's run record keeps Open crew run, a press that opens nothing", () => {
  expect(crewGone({ crews: [], crew: null }, "crew-1")).toBe(true);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |       : standing.find((crew) => crew.name.trim().toLowerCase() === named)); →       : standing[0]);
it("CA-RUNCREW: A crew-run card nobody holds yet offers the crew the person picked, else the crew its fence names, in any case; one naming none is for the crew at work, else the only crew that stands; with none standing it is for none, and with several, or none of that name, the person picks among those that stand, never a home that was never made; breaks: the card offers a crew the Mate never meant, or says the Mate has no crew while one stands", () => {
  const idle: CrewRun = { ...crewSnapshotFixture().run!, state: "finished" };
  const crew = (crewId: string, name: string, run = idle) => ({
    crewId,
    snapshot: crewSnapshotFixture({ crewId, crew: { ...crewSnapshotFixture().crew!, name }, run }),
  });
  // A Mate's crews as found live: crew4 a home whose Create was refused, crew5 made.
  const ghost = {
    crewId: "crew4",
    snapshot: crewSnapshotFixture({ crewId: "crew4", status: "none", crew: null, run: null }),
  };
  const credits = crew("crew5", "Release Notes");
  const docs = crew("crew6", "Docs");
  const docsAtWork = crew("crew6", "Docs", { ...idle, state: "running" });
  const of = (
    crews: Parameters<typeof crewRunCrewOf>[0],
    named: string | undefined,
    picked: string | null = null,
  ) => {
    const answer = crewRunCrewOf(crews, { crew: named }, picked);
    return answer.kind === "crew"
      ? answer.crewId
      : answer.kind === "pick"
        ? answer.crews.map((each) => each.name)
        : null;
  };
  expect([
    of([ghost, docs, credits], "release notes"),
    of([ghost, credits], undefined),
    of([ghost, credits, docsAtWork], undefined),
    of([credits, docs], undefined, "crew6"),
    of([ghost, credits, docs], undefined),
    of([credits, docs], "Gone crew"),
    of([ghost], undefined),
  ]).toEqual([
    "crew5",
    "crew5",
    "crew6",
    "crew6",
    ["Release Notes", "Docs"],
    ["Release Notes", "Docs"],
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   if (runs !== undefined && (report === null || runs.snapshot?.run?.id !== report.run)) →   if (runs !== undefined)
it("CA-TASKHOLD: A task's card is held by a crew's start or run that names it, else settled by its end report whatever crews stand or took other tasks since, else, made by the card with nothing naming it, offers that crew to start, else it is an offer; a new run on what was left follows the card past its old report; breaks: a card whose crew took another task, or was removed, offers itself again, or one whose start never took spins forever", () => {
  const done: CrewRun = { ...crewSnapshotFixture().run!, state: "finished" };
  const crew = (
    crewId: string,
    fields: {
      readonly run?: Partial<CrewRun> | null;
      readonly made?: string;
      readonly starts?: string;
    } = {},
  ) => ({
    crewId,
    snapshot: crewSnapshotFixture({
      crewId,
      crew: {
        ...crewSnapshotFixture().crew!,
        ...(fields.made === undefined ? {} : { ask: fields.made }),
      },
      run: fields.run === null || fields.run === undefined ? null : { ...done, ...fields.run },
      ...(fields.starts === undefined
        ? {}
        : { starting: { ask: fields.starts, draft: { number: 4 }, waiting: 1 } }),
    }),
  });
  const hold = (
    crews: Parameters<typeof crewTaskCardHold>[0],
    report: Parameters<typeof crewTaskCardHold>[2] = null,
  ) => {
    const answer = crewTaskCardHold(crews, "card", report, false);
    return "crewId" in answer ? `${answer.kind}:${String(answer.crewId)}` : answer.kind;
  };
  expect([
    // Its run, on the crew at work for it among others.
    hold([crew("docs"), crew("catalogue", { run: { id: "r1", ask: "card", state: "running" } })]),
    // Its start, waiting on its copies.
    hold([crew("catalogue", { starts: "card" })]),
    // Ended, and its crew took another task since.
    hold([crew("catalogue", { run: { id: "r2", ask: "other" } })], {
      run: "r1",
      crew: "catalogue",
    }),
    // Ended, and its crew was removed.
    hold([crew("docs")], { run: "r1", crew: "catalogue" }),
    // Ended, its crew's run still the one its report ended.
    hold([crew("catalogue", { run: { id: "r1", ask: "card", state: "stopped" } })], {
      run: "r1",
      crew: "catalogue",
    }),
    // A new run on what was left, after its report.
    hold([crew("catalogue", { run: { id: "r3", ask: "card", state: "running" } })], {
      run: "r1",
      crew: "catalogue",
    }),
    // The crew it created stands, its start never took.
    hold([crew("docs"), crew("catalogue", { made: "card", run: null })]),
    // Nobody names it.
    hold([crew("docs", { run: { id: "r4", ask: "other", state: "running" } })]),
  ]).toEqual([
    "taken:catalogue",
    "taken:catalogue",
    "ended:catalogue",
    "ended:catalogue",
    "ended:catalogue",
    "taken:catalogue",
    "made:catalogue",
    "offer",
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   const waits = crews.find(({ snapshot }) => snapshot?.upNext?.ask === key); →   const waits = crews.find(({ snapshot }) => snapshot?.upNext?.ask === "");
it("CA-UPNEXTHOLD: A task's card whose start waits up next is held by the crew it waits in, behind the crew whose turn it is as the Mate names it; breaks: the card offers its crew again after a reload, or spins as starting while its crew only waits its turn", () => {
  const waiting = crewSnapshotFixture({
    crewId: "docs",
    run: null,
    upNext: { at: "2026-12-13T06:08:19.000Z", ask: "card", behind: "Catalogue crew" },
  });
  expect([
    crewTaskCardHold([{ crewId: "docs", snapshot: waiting }], "card", null, false),
    crewTaskCardHold([{ crewId: "docs", snapshot: waiting }], "other", null, false).kind,
  ]).toEqual([{ kind: "upNext", crewId: "docs", behind: "Catalogue crew" }, "offer"]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts |   if (crews.some((crew) => crew.unread === true)) return { kind: "unread" }; →   if (crews.every((crew) => crew.unread === true)) return { kind: "unread" };
it("CA-HOLDUNREAD: A task's card no crew read so far holds offers nothing while another crew of its Mate is still unread, and is held by the one that holds it as soon as that crew is read; breaks: each open of a Mate of several crews flashes a taken card as Start with its crew, and a press then starts the task twice", () => {
  const docs = { crewId: "docs", snapshot: crewSnapshotFixture({ crewId: "docs", run: null }) };
  const catalogue = {
    crewId: "catalogue",
    snapshot: crewSnapshotFixture({
      crewId: "catalogue",
      run: { ...crewSnapshotFixture().run!, ask: "card", state: "running" },
    }),
  };
  expect([
    crewTaskCardHold(
      [docs, { crewId: "catalogue", snapshot: null, unread: true }],
      "card",
      null,
      false,
    ),
    crewTaskCardHold([docs, catalogue], "card", null, false),
  ]).toEqual([{ kind: "unread" }, { kind: "taken", crewId: "catalogue" }]);
});

// witness: packages/client-runtime/src/zerops/crew/crews.ts | ): CrewTaskCardHold => (now.kind === "unread" && stood !== null ? stood : now); → ): CrewTaskCardHold => (now.kind === "unread" && stood === null ? now : now);
it("CA-NEWCREW: While a crew the Mate only just made is on its list and its own feed has not answered, a task's card stands as it stood and offers the crew it offered, never the unread one as a home to write; with nothing read before it offers nothing, and what the new crew holds is taken as soon as it is read; breaks: the card a person pressed Create on vanishes for the moment its crew's feed takes to answer, and comes back", () => {
  const offer = { kind: "offer" } as const;
  const unread = { kind: "unread" } as const;
  const taken = { kind: "taken", crewId: "crew7" } as const;
  const asked = { key: "card", name: "Notes crew", seats: [] };
  expect([
    crewTaskCardHeld(offer, unread),
    crewTaskCardHeld(null, unread),
    crewTaskCardHeld(offer, taken),
    crewAskCrewOf([{ crewId: "crew7", standing: null, unread: true }], asked),
    crewAskCrewOf([{ crewId: "crew7", standing: null }], asked),
  ]).toEqual([offer, unread, taken, { kind: "new", home: null }, { kind: "new", home: "crew7" }]);
});
