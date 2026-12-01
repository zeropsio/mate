import { expect, it } from "vite-plus/test";

import {
  composerLeaseStarts,
  composerStandingStates,
  composerStartBase,
  composerStartQuestion,
  standingFixture,
} from "./__fixtures__/mateStanding.ts";
import { buildWords } from "./buildWords.ts";
import { rebuildPreviewWords } from "./changeAct.ts";
import {
  changeNextWords,
  changeStandingLine,
  changeStandingWords,
  changeWaitsOnViewer,
  mateStandingRows,
  mateStandingStrip,
  mateStartQuestion,
  mateStartingFrom,
  readerMoveWords,
} from "./mateNextStep.ts";
import {
  navigationStandingLiteral,
  navigationStandingLiterals,
  mateWorkLiterals,
  rebuildingPreviewLiteral,
  standingLiterals,
  taskStandingLiterals,
} from "./standingLiterals.ts";
import { readerMove, standingRow } from "./standingTable.ts";
import { waitingHead, waitingTone } from "./waitingHead.ts";

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | if (who === "mate") return { name: reader.mateName, plural: false }; → if (who === "mate") return undefined;
it("ZV382: A colleague who cannot stop a Draft's running Preview build sees its build standing in place of the author's name", () => {
  const change = { ...standingLiterals.acceptingBuildingReader, repo: "app", authorUserId: "dana" };
  const colleague = { ...reader, userId: "ada", person: () => "Dana" };
  const row = standingRow(change);
  expect(row?.phraseKey).toBe("accepting-building");
  expect(row?.presses).toEqual([]);
  expect(changeNextWords(change, colleague)).toContain(colleague.mateName);
  expect(changeNextWords(change, colleague)).not.toContain("Dana");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const on = next?.move === "wait-stage" ? next.on : undefined; → const on = next?.move === "wait-mate" ? next.on : undefined;
it("ZV399: The composer strip names the Preview stage holder from HQ's next move", () => {
  const scenario = composerStandingStates["S-waiting-stage"]!;
  const change = scenario.changes[0]!;
  expect(standingFixture(scenario).strip?.facts).toContain(`#${change.next!.on!.number}`);
  const { next: _missing, ...withoutHolder } = change;
  expect(standingFixture({ ...scenario, changes: [withoutHolder] }).strip?.facts).toBe("");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | offeredButton === "Stop" && lead.stop === undefined → offeredButton === "Stop" && lead.stop !== undefined
it("ZV411: The strip offers Stop for the pinned Preview build and falls back to View without a pin.", () => {
  const scenario = composerStandingStates["S-accepting"]!;
  const change = scenario.changes[0]!;
  expect(standingFixture(scenario).strip).toMatchObject({
    button: "Stop",
    consequence: "Stops putting it on the Preview. The draft stays.",
    lead: { stop: { buildId: change.previewBuild!.id, expectedHead: change.revision!.head } },
  });
  const { revision: _revision, ...unpinned } = change;
  const view = standingFixture({ ...scenario, changes: [unpinned] }).strip;
  expect(view?.button).toBe("View");
  expect(view?.consequence).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | phrase === "rebuilding" || → phrase === "accepting-building" ||
it("ZV416: A Rebuild keeps the accepted change busy and gives Stop only with HQ's offer and the build's version pin", () => {
  const building = rebuildingPreviewLiteral;
  const { previewBuild } = building;
  const preview = {
    place: "preview",
    origin: "rebuild",
    title: building.acceptedVersion.title,
  } as const;
  const rows = mateStandingRows([building], reader, "strip");
  const { title, detail } = buildWords({
    ...preview,
    state: { kind: "building", step: previewBuild.steps[0] },
  });
  expect(rows[0]).toMatchObject({
    phraseKey: "rebuilding",
    kind: "change",
    tone: "busy",
    busy: true,
    words: { title, detail, button: "Stop" },
  });
  expect(mateStandingStrip(rows, reader.mateName)).toMatchObject({
    title,
    button: "Stop",
    lead: { stop: { buildId: previewBuild.id, expectedVersion: previewBuild.version } },
  });

  const retry = {
    ...building,
    may: ["review"] as const,
    previewBuild: { ...previewBuild, retryAt: "2026-11-28T08:21:00Z" },
  };
  const retryRows = mateStandingRows([retry], reader, "strip");
  expect(retryRows[0]?.stop).toBeUndefined();
  expect(mateStandingStrip(retryRows, reader.mateName)).toMatchObject({ button: "View" });
  const waiting = buildWords({
    ...preview,
    state: { kind: "waiting", reason: { kind: "retry", mate: reader.mateName, at: "08:21" } },
  });
  expect(retryRows[0]?.words).toMatchObject({ title: waiting.title, detail: waiting.detail });
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | return rebuildPreviewWords.label; → return rebuildPreviewWords.sentence;
it("ZV417: A Rebuild has the same press name and consequence wherever a reader is offered it", () => {
  expect(readerMoveWords("rebuild", reader.mateName)).toBe("Try on today's main");
  expect(rebuildPreviewWords).toEqual({
    label: "Try on today's main",
    sentence: "Builds this version again on today's main. Merge does not need it.",
  });
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const summary = `ready to merge${acceptedSuffix}${task}`; → const summary = taskWords === undefined ? `ready to merge${acceptedSuffix}` : accepted + taskWords;
it("ZV365: A task's note joins a change's standing words and never replaces them; breaks: a change ready to merge reads only where its task came from", () => {
  const { task, pullRequest: _pullRequest, ...change } = taskStandingLiterals.mergeableMerger;
  const { byRule: _byRule, ...personVersion } = change.acceptedVersion;
  const author = { ...change, hasHead: true, authorUserId: "dana" };
  const github = { number: 25, url: "https://github.example/postcards/web/pull/25" };
  const openPr = { ...github, state: "open" } as const;
  const asked = { userId: "ada", at: change.updatedAt };
  const ready = "ready to merge · Accepted by your setting";
  const cases = [
    ["author on the Preview", author, "dana", ready, ""],
    [
      "author with passing checks",
      { ...author, pullRequest: { ...openPr, checks: "passing" } },
      "dana",
      ready,
      { github, after: " · checks passing" },
    ],
    [
      "author with failed checks",
      { ...author, pullRequest: { ...openPr, checks: "failing" } },
      "dana",
      ready,
      { github, after: " · checks failed" },
    ],
    [
      "colleague who may merge",
      { ...author, asks: false, may: standingLiterals.mergeableOtherMerger.may },
      "ada",
      "ready to merge",
      "",
    ],
    [
      "review-only colleague",
      { ...author, asks: false, may: standingLiterals.mergeableReader.may },
      "ada",
      "ready to merge",
      "a merger can merge it",
    ],
    ["asked merger", { ...author, asked }, "ada", "ready to merge", ""],
    [
      "author waiting for a merger",
      { ...author, ...standingLiterals.mergeableAuthorHasAsked, asked },
      "dana",
      "waits for Ada",
      "Accepted by your setting",
    ],
    [
      "author who can ask a merger",
      {
        ...author,
        asks: false,
        may: standingLiterals.mergeableAuthorMayAsk.may,
        mergeCandidates: ["ada"],
        next: { who: ["ada"], move: "merge" },
      },
      "dana",
      ready,
      "Ada can merge it",
    ],
    [
      "author who accepted manually",
      { ...author, acceptedVersion: personVersion },
      "dana",
      "ready to merge",
      "",
    ],
  ] as const;
  for (const [name, facts, userId, summary, detail] of cases) {
    const viewer = { ...reader, userId, person: (id: string) => (id === "ada" ? "Ada" : "Dana") };
    for (const [taskFacts, suffix] of [
      [{}, ""],
      [{ task }, " · task from GitHub issue #12"],
    ] as const) {
      const row = { ...facts, ...taskFacts };
      const description = `${name} ${suffix.length === 0 ? "without" : "with"} a task`;
      expect(changeStandingLine(row, viewer)?.words, description).toBe(summary + suffix);
      // The strip's row says the task once: after its state, or beside whom it asks.
      const strip = mateStandingStrip(mateStandingRows([row], viewer), viewer.mateName);
      const added = strip?.facts;
      const said = [
        strip?.lead.state,
        strip?.lead.origin,
        typeof added === "string" ? added : added?.after,
      ].join(" ");
      expect(said.split("task from GitHub issue #12").length - 1, description).toBe(
        suffix.length === 0 ? 0 : 1,
      );
      if (typeof detail !== "string") expect(added, description).toMatchObject(detail);
      else if (!said.includes("asks you")) expect(added, description).toBe(detail);
    }
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: mayAnswer ? "Answer" : undefined → button: "Answer"
it("ZV333: The Mate's start question is visible to readers and only its owner can Answer; breaks: colleagues cannot see the question or are offered a press into the Mate's chat", () => {
  expect(mateStartQuestion(composerStartQuestion.pendingAsk, true)).toMatchObject({
    kind: "question",
    button: "Answer",
  });
  expect(mateStartQuestion(composerStartQuestion.pendingAsk, false)).toMatchObject({
    kind: "question",
    button: undefined,
  });
  for (const state of [undefined, null, "key"] as const)
    expect(mateStartQuestion(state, true)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | start === undefined || hasChange !== false → start === undefined || hasChange
it("ZV334: The composer shows where a lease started only when HQ confirms the branch has no change; breaks: a start line appears while the change read is unavailable or after a Draft exists", () => {
  const readChange = (id: { readonly number: number; readonly version: number } | number) => {
    expect(id).toEqual(typeof id === "number" ? 42 : { number: 42, version: 3 });
    return composerStartBase;
  };
  const cases = [
    ["S-start-main", "main"],
    ["S-start-base", "base"],
    ["S-start-without", "without"],
  ] as const;
  for (const [state, kind] of cases) {
    const start = composerLeaseStarts[state];
    for (const [hasChange, expected] of [
      [false, kind],
      [true, undefined],
      [undefined, undefined],
    ] as const) {
      const line = mateStartingFrom(start, hasChange, readChange, reader.clock);
      expect(line?.kind, `${state}, hasChange=${hasChange}`).toBe(expected);
    }
  }
  expect(mateStartingFrom(undefined, false, readChange, reader.clock)).toBeUndefined();
  const excluded = composerLeaseStarts["S-start-without"];
  expect(mateStartingFrom(excluded, false, readChange, reader.clock, () => false)).toEqual({
    kind: "main",
    title: "Starting from main.",
  });
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | stopped: authorId == null ? "It was stopped." : `${authorSubject} stopped it.`, → stopped: "You stopped it.",
it("ZV245: A Draft names the person who can Accept it or who stopped it for each reader; breaks: a colleague is told they stopped the author's Draft", () => {
  const cases = [
    [standingLiterals.ready, "dana", "ready", "Accept puts this version on the Preview."],
    [
      { ...standingLiterals.ready, asks: false, may: [], next: { who: ["ada"], move: "accept" } },
      "sam",
      "ready",
      "Ada's Accept puts this version on the Preview.",
    ],
    [standingLiterals.readyStopped, "dana", "stopped", "You stopped it."],
    [
      { ...standingLiterals.readyStopped, asks: false, may: [] },
      "ada",
      "stopped",
      "Dana stopped it.",
    ],
  ] as const;
  for (const [answer, userId, state, sentence] of cases) {
    const change = { ...answer, authorUserId: "dana" };
    const words = changeStandingWords(change, standingRow(change), {
      ...reader,
      userId,
      person: (id) => (id === "dana" ? "Dana" : "Ada"),
    });
    expect(words[state]).toBe(sentence);
    expect(words.draftLabel).toBe("Draft");
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | holder?.working === true → holder !== undefined
it("ZV374: A Draft's words name its Mate as working in its chat, with what Accept takes, exactly while that chat is said to work; breaks: a person accepts a Draft of a resting chat as one still being worked on", () => {
  const sentence =
    "Wren is still working in this draft's chat. Accept takes the version shown here; what it pushes later becomes the next version.";
  const change = { ...standingLiterals.ready, authorUserId: "dana" };
  const told = { mateName: "Wren", working: true } as const;
  for (const userId of ["dana", "ada"])
    for (const [holder, expected] of [
      [told, sentence],
      [{ mateName: "Wren", working: undefined }, undefined],
      [undefined, undefined],
    ] as const) {
      const person = { ...reader, userId };
      const words = changeStandingWords(change, standingRow(change), person, holder);
      expect(words.chatWorking, userId).toBe(expected);
    }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | row.presses.length > 0 || (row.draft && row.phraseKey !== "unknown") → row.presses.length > 0
it("ZV227: A Draft keeps its title and standing for every reader HQ answers, with View and no presses for a colleague; breaks: a colleague loses the Draft or can accept it", () => {
  for (const change of navigationStandingLiterals) {
    if (change.standing?.draft == null) continue;
    const known = change.standing.draft.kind !== "unknown";
    const facts = { ...change, authorUserId: "dana" };
    const author = changeStandingLine(facts, { ...reader, userId: "dana" });
    expect(author, change.title).toMatchObject({
      title: change.title,
      presses: change.may,
      button: known ? (change.asks ? "Review" : "View") : undefined,
    });
    for (const userId of ["colleague", "merger"]) {
      const colleague = changeStandingLine(
        { ...facts, may: [], asks: false },
        { ...reader, userId },
      );
      expect(colleague, `${userId}: ${change.title}`).toMatchObject({
        title: change.title,
        phraseKey: author?.phraseKey,
        words: author?.words,
        tone: author?.tone === "none" ? "none" : "quiet",
        presses: [],
        button: known ? "View" : undefined,
      });
    }
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | change.repo !== RECIPE_REPO && standingRow(change)?.tone === "asks" → change.repo !== RECIPE_REPO && (standingRow(change)?.tone === "asks" || standingRow(change)?.draft === true)
it("ZV228: A colleague's Draft adds nothing to Waiting on you or the count behind the menu dot; breaks: the menu tells a colleague a Draft waits on them", () => {
  const author = navigationStandingLiteral(1, "Colours", standingLiterals.ready);
  const colleague = { ...author, asks: false, may: [] };
  for (const [change, waiting] of [
    [author, [1]],
    [colleague, []],
  ] as const) {
    const changes = [change];
    expect(changes.filter(changeWaitsOnViewer).map((row) => row.number)).toEqual(waiting);
    const rows = mateStandingRows(changes, reader);
    expect(mateStandingStrip(rows, reader.mateName)?.asking.map((row) => row.number)).toEqual(
      waiting,
    );
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: standingButton(row, words), → button: "View",
it("ZV233: The composer shows HQ's visible standing for each change and clears the strip when HQ gives no standing", () => {
  for (const change of navigationStandingLiterals) {
    const hq = standingRow(change);
    const strip = mateStandingStrip(mateStandingRows([change], reader), reader.mateName);
    if (hq?.tone === "none" && hq.phraseKey !== "working") {
      expect(strip, change.title).toBeUndefined();
    } else {
      const mayDecide = hq?.presses.includes("merge") || hq?.presses.includes("ask");
      const conflict = change.standing.change;
      const kept = conflict?.kind === "conflict" && conflict.notice !== undefined;
      expect(
        strip?.rows.map((row) => [row.number, row.phraseKey, row.button]),
        change.title,
      ).toEqual([
        [change.number, hq?.phraseKey, change.asks || mayDecide || kept ? "Review" : "View"],
      ]);
      expect(strip?.asking.length, change.title).toBe(Number(change.asks));
    }
    const unread = navigationStandingLiteral(change.number, change.title, {
      standing: { draft: null, change: null },
      may: [],
      asks: false,
    });
    expect(mateStandingStrip(mateStandingRows([unread], reader), reader.mateName)).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const working = row.phraseKey === "working"; → const working = row.phraseKey === "working"; if (working && open.length < 2) return [];
it("ZV367: Working Drafts offer View in both the pill and the strip without asking for review, including when only one is open", () => {
  const changes = mateWorkLiterals.workingDrafts;
  for (const surface of ["pill", "strip"] as const) {
    const rows = mateStandingRows(changes, reader, surface);
    expect(rows.map(({ number, kind, asks, button }) => [number, kind, asks, button])).toEqual([
      [2, "draft", false, "View"],
      [1, "draft", false, "View"],
    ]);
    expect(mateStandingStrip(rows, reader.mateName)?.asking).toEqual([]);
    expect(mateStandingRows(changes.slice(0, 1), reader, surface)).toMatchObject([
      { kind: "draft", asks: false, button: "View" },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: askMate === undefined ? resolvedButton : "Review", → button: askMate === undefined ? resolvedButton : undefined,
it("ZV361: The strip of one conflicting change offers Review both while its author can ask the Mate and after the Mate was told", () => {
  const before = standingFixture(composerStandingStates["S-conflict"]!).strip;
  const waiting = standingFixture(composerStandingStates["S-conflict-waiting"]!).strip;
  const after = standingFixture(composerStandingStates["S-conflict-told"]!).strip;

  expect(before).toMatchObject({ askMate: { expectedVersion: 1 }, button: "Review" });
  expect(waiting).toMatchObject({ askMate: undefined, button: "Review" });
  expect(after).toMatchObject({ askMate: undefined, button: "Review" });
});

// witness: packages/client-runtime/src/zerops/waitingHead.ts | const count = asking.length; → const count = things.length;
it("ZV402: The list of what waits for the reader counts only the things that ask them and offers Review for one asking change, Review all for several and no head press for a question, counts every row where none asks, and marks a change by whether it blocks, asks, moves or waits, in that order; breaks: changes on their way counted as waiting for you, or a conflict marked like a ready draft", () => {
  const draftAsks = { kind: "draft", asks: true, busy: false } as const;
  const changeAsks = { kind: "change", asks: true, busy: false } as const;
  const moving = { kind: "change", asks: false, busy: true } as const;
  const waits = { kind: "change", asks: false, busy: false } as const;
  const question = { kind: "other", asks: true, busy: false } as const;
  for (const [things, head] of [
    [[draftAsks], { count: 1, asks: true, press: "review" }],
    [
      [draftAsks, changeAsks, moving, moving],
      { count: 2, words: "1 draft and 1 change wait for you", asks: true, press: "review-all" },
    ],
    [[changeAsks, moving, waits], { count: 1, asks: true, press: "review" }],
    [[question, changeAsks], { count: 2, asks: true, press: undefined }],
    [[moving, moving, waits], { count: 3, asks: false, press: undefined }],
  ] as const) {
    expect(waitingHead(things)).toMatchObject(head);
  }
  expect(
    (
      [
        { tone: "attention", asks: true, busy: false },
        { tone: "attention", asks: false, busy: false },
        { tone: "quiet", asks: true, busy: false },
        { tone: "busy", asks: false, busy: true },
        { tone: "quiet", asks: false, busy: false },
      ] as const
    ).map(waitingTone),
  ).toEqual(["blocks", "blocks", "asks", "moves", "waits"]);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | heading: heading.asks ? heading : undefined, → heading: undefined,
it("ZV412: A single Draft that asks the reader keeps its count above its own strip press", () => {
  const { strip } = standingFixture(composerStandingStates["S-ready"]!);
  expect(strip).toMatchObject({ heading: { count: 1, asks: true }, more: 0, lines: [] });
  expect(strip?.button).toBeDefined();
  expect(
    standingFixture(composerStandingStates["S-mergeable-colleague"]!).strip?.heading,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const heading = waitingHead(rows, mateName); → const heading = waitingHead(visible, mateName);
it("ZV408: The strip keeps HQ's waiting total and Review all queue while a result card hides its row; breaks: scrolling to a result card subtracts its draft from the strip count", () => {
  const { rows, mateName } = standingFixture(composerStandingStates["S-theo-after"]!);
  const visible = rows.slice(0, 1);
  const strip = mateStandingStrip(rows, mateName, visible);
  expect(strip?.heading).toMatchObject({
    count: 2,
    words: "2 drafts wait for you",
    press: "review-all",
  });
  expect(strip?.asking.map(({ number }) => number)).toEqual(rows.map(({ number }) => number));
  expect(strip?.lines).toEqual(visible);
  expect(strip?.more).toBe(0);
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const notice = changeNoticeWords(row.notice, mateName); → const notice = changeNoticeWords(undefined, mateName);
it("ZV400: A failed Preview in the composer strip distinguishes a waiting notice and a taken notice from no notice", () => {
  const waiting = standingFixture(composerStandingStates["S-failed-waiting"]!);
  const taken = standingFixture(composerStandingStates["S-failed"]!);
  const scenario = composerStandingStates["S-failed"]!;
  const change = scenario.changes[0]!;
  const without = standingFixture({
    ...scenario,
    changes: [{ ...change, ...standingLiterals.failed }],
  });
  const detail = waiting.strip?.facts;
  expect(detail).toContain(waiting.mateName);
  expect(taken.strip?.facts).toContain(waiting.mateName);
  expect(without.strip?.facts).not.toContain(waiting.mateName);
  expect(detail).not.toBe(taken.strip?.facts);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (change.asks !== true) return undefined; → if (change.asks === true) return undefined;
it("ZV403: The reader's move on a change is the press HQ names them for next, else, where the change asks them, the first press they may make that moves it on, never a review, a drop or Not now, and none where it asks someone else; breaks: a row tells a colleague to Accept it, or offers Drop it as the reader's next step", () => {
  const me = "dana";
  for (const [change, move] of [
    [
      { next: { who: [me], move: "merge" }, may: ["review", "accept", "drop"], asks: true },
      "merge",
    ],
    [
      { next: { who: [me], move: "review" }, may: ["review", "merge", "drop"], asks: true },
      "merge",
    ],
    [{ may: ["review", "accept", "drop"], asks: true }, "accept"],
    [{ may: ["review", "ask-mate", "drop"], asks: true }, "ask-mate"],
    [{ may: ["review", "not-now", "drop"], asks: true }, undefined],
    [{ next: { who: ["sam"], move: "accept" }, may: ["review"], asks: false }, undefined],
    [
      { next: { who: "mate", move: "merge-main" }, may: ["review", "drop"], asks: false },
      undefined,
    ],
    [{ may: ["review", "accept", "drop"], asks: false }, undefined],
  ] as const) {
    expect(readerMove(change, me)).toBe(move);
  }
});
