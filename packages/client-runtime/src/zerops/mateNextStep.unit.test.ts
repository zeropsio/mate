import { expect, it } from "vite-plus/test";

import {
  composerLeaseStarts,
  composerStartBase,
  composerStartQuestion,
} from "./__fixtures__/mateStanding.ts";
import { changeStatus } from "./changeStatus.ts";
import {
  changeNextWords,
  changeStandingLine,
  changeStandingWords,
  mateStartQuestion,
  mateStartingFrom,
} from "./mateNextStep.ts";
import {
  navigationStandingLiteral,
  navigationStandingLiterals,
  cutoverPreviewBuild,
  mateWorkLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "./standingLiterals.ts";
import { readerMove, standingRow } from "./standingTable.ts";
import { waitingHead } from "./waitingHead.ts";

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/changeStatus.ts | if (who === "mate") return { name: reader.mateName, plural: false }; → if (who === "mate") return undefined;
it("ZV382: A colleague who cannot stop a Draft's running Preview build sees its build standing in place of the author's name", () => {
  const change = { ...standingLiterals.acceptingBuildingReader, repo: "app", authorUserId: "dana" };
  const colleague = { ...reader, userId: "ada", person: () => "Dana" };
  const row = standingRow(change);
  expect(row?.phraseKey).toBe("accepting-building");
  expect(row?.presses).toEqual([]);
  expect(changeNextWords(change, colleague)).toContain(colleague.mateName);
  expect(changeNextWords(change, colleague)).not.toContain("Dana");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const summary = `${ready}${acceptedSuffix}${task}`; → const summary = taskWords === undefined ? `${ready}${acceptedSuffix}` : accepted + taskWords;
it("ZV365: A task's note joins a change's standing words and never replaces them; breaks: a change ready to merge reads only where its task came from", () => {
  const { task, pullRequest: _pullRequest, ...change } = taskStandingLiterals.mergeableMerger;
  const { byRule: _byRule, ...personVersion } = change.acceptedVersion;
  const author = { ...change, hasHead: true, authorUserId: "dana" };
  const github = { number: 25, url: "https://github.example/postcards/web/pull/25" };
  const openPr = { ...github, state: "open" } as const;
  const asked = { userId: "ada", at: change.updatedAt };
  const ready = "ready to merge · Accepted by your setting";
  const cases = [
    ["author on the Preview", author, "dana", ready],
    [
      "author with passing checks",
      { ...author, pullRequest: { ...openPr, checks: "passing" } },
      "dana",
      ready,
    ],
    [
      "author with failed checks",
      { ...author, pullRequest: { ...openPr, checks: "failing" } },
      "dana",
      ready,
    ],
    [
      "colleague who may merge",
      { ...author, asks: false, may: standingLiterals.mergeableOtherMerger.may },
      "ada",
      "ready to merge",
    ],
    [
      "review-only colleague",
      { ...author, asks: false, may: standingLiterals.mergeableReader.may },
      "ada",
      "ready to merge",
    ],
    ["asked merger", { ...author, asked }, "ada", "ready to merge"],
    [
      "author waiting for a merger",
      { ...author, ...standingLiterals.mergeableAuthorHasAsked, asked },
      "dana",
      "waits for Ada",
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
    ],
    [
      "author who accepted manually",
      { ...author, acceptedVersion: personVersion },
      "dana",
      "ready to merge",
    ],
  ] as const;
  for (const [name, facts, userId, summary] of cases) {
    const viewer = { ...reader, userId, person: (id: string) => (id === "ada" ? "Ada" : "Dana") };
    for (const [taskFacts, suffix] of [
      [{}, ""],
      [{ task }, " · task from GitHub issue #12"],
    ] as const) {
      const row = { ...facts, ...taskFacts };
      const description = `${name} ${suffix.length === 0 ? "without" : "with"} a task`;
      expect(
        changeStandingLine(row, viewer, {
          previews: [
            {
              kind: "version",
              repo: row.repo,
              part: "web",
              number: row.number,
              version: row.acceptedVersion.number,
            },
          ],
        })?.words,
        description,
      ).toBe(summary + suffix);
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
it("ZV334: The composer shows where a lease started only when it differs from main, built on a change or leaving out open changes, and only when HQ confirms the branch has no change; breaks: a start line appears while the change read is unavailable or after a Draft exists, or a plain start from main stays over the composer for the whole work", () => {
  const readChange = (id: { readonly number: number; readonly version: number } | number) => {
    expect(id).toEqual(typeof id === "number" ? 42 : { number: 42, version: 3 });
    return composerStartBase;
  };
  const cases = [
    ["S-start-main", undefined],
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
  expect(mateStartingFrom(excluded, false, readChange, reader.clock, () => false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const actor = changePastActor(build?.stoppedBy, reader); → const actor = changePastActor(reader.userId, reader);
it("ZV245: A Draft names the person HQ offers Accept to and the person HQ records for a Stop; breaks: a reader is credited with another person's Stop or an unrecorded Stop", () => {
  const cases = [
    [standingLiterals.ready, "dana", "ready", "Accept puts this version on the Preview."],
    [
      { ...standingLiterals.ready, asks: false, may: [], next: { who: ["ada"], move: "accept" } },
      "sam",
      "ready",
      "Ada's Accept puts this version on the Preview.",
    ],
  ] as const;
  const person = (id: string) => (id === "dana" ? "Dana" : "Ada");
  for (const [answer, userId, state, sentence] of cases) {
    const change = { ...answer, authorUserId: "dana" };
    const words = changeStandingWords(change, standingRow(change), {
      ...reader,
      userId,
      person,
    });
    expect(words[state]).toBe(sentence);
    expect(words.draftLabel).toBe("Draft");
  }
  const draft = {
    ...standingLiterals.readyStopped,
    title: "Colours",
    repo: "web",
    number: cutoverPreviewBuild.number,
    authorUserId: "dana",
  };
  const build = { ...cutoverPreviewBuild, origin: "accept", state: "stopped" } as const;
  for (const [userId, stoppedBy, expected] of [
    ["ada", "ada", "You stopped it"],
    ["dana", "ada", "Ada stopped it"],
    ["dana", undefined, "stopped"],
  ] as const) {
    const change = {
      ...draft,
      previewBuild: { ...build, ...(stoppedBy === undefined ? {} : { stoppedBy }) },
    };
    expect(changeStatus(change, { ...reader, userId, person }).short).toBe(expected);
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

// witness: packages/client-runtime/src/zerops/standingTable.ts | ? "none" : asks ? "asks" : "quiet"; → ? "none" : "asks";
it("ZV228: A colleague's Draft keeps quiet standing when HQ asks its author", () => {
  const author = navigationStandingLiteral(1, "Colours", standingLiterals.ready);
  const colleague = { ...author, asks: false, may: [] };
  expect(standingRow(author)?.tone).toBe("asks");
  expect(standingRow(colleague)?.tone).toBe("quiet");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: canViewChange(row) ? standingButton(row, words) : undefined, → button: canViewChange(row) && row.phraseKey !== "working" ? standingButton(row, words) : undefined,
it("ZV367: A working Draft offers View without asking for review", () => {
  for (const change of mateWorkLiterals.workingDrafts) {
    expect(changeStandingLine(change, reader)).toMatchObject({
      workKind: "draft",
      tone: "none",
      button: "View",
    });
  }
});

// witness: packages/client-runtime/src/zerops/waitingHead.ts | const count = asking.length; → const count = things.length;
it("ZV402: The waiting list counts reader asks, offers Review for one change and Review all for several, and counts all rows when no one asks", () => {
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
    [[question, changeAsks], { count: 2, asks: true, press: "review" }],
    [[question], { count: 1, asks: true, press: undefined }],
    [[moving, moving, waits], { count: 3, asks: false, press: undefined }],
  ] as const) {
    expect(waitingHead(things)).toMatchObject(head);
  }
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
