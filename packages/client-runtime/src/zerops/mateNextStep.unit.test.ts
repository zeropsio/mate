import { expect, it } from "vite-plus/test";

import { composerStartQuestion } from "./__fixtures__/mateStanding.ts";
import { changeWorkStatus } from "./changeStatus.ts";
import {
  changeNextWords,
  changeStandingLine,
  changeStandingWords,
  mateStartQuestion,
} from "./mateNextStep.ts";
import {
  navigationStandingLiteral,
  navigationStandingLiterals,
  cutoverPreviewBuild,
  mateWorkLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "./standingLiterals.ts";
import { readerMove, standingFacts } from "./standingTable.ts";
import { missedMergeOf } from "./githubWait.ts";

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/work/workCard.ts | if (who === "mate") return { who: { kind: "mate" }, name: reader.mateName, plural: false }; → if (who === "mate") return undefined;
it("ZV382: A colleague who cannot stop a Draft's running Preview build sees its build standing in place of the author's name", () => {
  const change = { ...standingLiterals.acceptingBuildingReader, authorUserId: "dana" };
  const colleague = { ...reader, userId: "ada", person: () => "Dana" };
  expect(changeStandingLine({ ...change, number: 7, title: "Colours" }, colleague)?.step.cell).toBe(
    "C1",
  );
  expect(standingFacts(change)?.presses).toEqual([]);
  expect(changeNextWords(change, colleague)).toContain(colleague.mateName);
  expect(changeNextWords(change, colleague)).not.toContain("Dana");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | [main, row.taskWords] → [main]
it("ZV365: A task's note joins a change's standing words and never replaces them; breaks: a change ready to merge reads only where its task came from", () => {
  const { task, repos: _repos, ...change } = taskStandingLiterals.mergeableMerger;
  const { byRule: _byRule, ...personVersion } = change.acceptedVersion;
  const author = { ...change, repos: [{ repo: "web" }], authorUserId: "dana" };
  const github = { number: 25, url: "https://github.example/postcards/web/pull/25" };
  const openPr = { ...github, state: "open" } as const;
  const asked = { userId: "ada", at: change.updatedAt };
  const cases = [
    ["author on the Preview", author, "dana"],
    [
      "author with passing checks",
      { ...author, repos: [{ repo: "web", pullRequest: { ...openPr, checks: "passing" } }] },
      "dana",
    ],
    [
      "author with failed checks",
      { ...author, repos: [{ repo: "web", pullRequest: { ...openPr, checks: "failing" } }] },
      "dana",
    ],
    [
      "colleague who may merge",
      { ...author, asks: false, may: standingLiterals.mergeableOtherMerger.may },
      "ada",
    ],
    [
      "review-only colleague",
      { ...author, asks: false, may: standingLiterals.mergeableReader.may },
      "ada",
    ],
    ["asked merger", { ...author, asked }, "ada"],
    [
      "author waiting for a merger",
      { ...author, ...standingLiterals.mergeableAuthorHasAsked, asked },
      "dana",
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
    ],
    ["author who accepted manually", { ...author, acceptedVersion: personVersion }, "dana"],
  ] as const;
  for (const [name, facts, userId] of cases) {
    const viewer = { ...reader, userId, person: (id: string) => (id === "ada" ? "Ada" : "Dana") };
    const onPreview = {
      ...facts,
      open: { slot: "preview", address: "https://webc7.example.test", state: "running" },
    } as const;
    const summary = changeStandingLine(onPreview, viewer)?.words;
    expect(summary, name).toBeTruthy();
    expect(changeStandingLine({ ...onPreview, task }, viewer)?.words, name).toBe(
      `${summary} · task from GitHub issue #12`,
    );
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
    const words = changeStandingWords(change, standingFacts(change), {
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
    number: cutoverPreviewBuild.number,
    authorUserId: "dana",
  };
  const build = { ...cutoverPreviewBuild, origin: "accept", state: "stopped" } as const;
  for (const [userId, stoppedBy, expected] of [
    ["ada", "ada", "You stopped it"],
    ["dana", "ada", "Ada stopped it"],
    ["dana", undefined, "Stopped"],
  ] as const) {
    const change = {
      ...draft,
      previewBuild: { ...build, ...(stoppedBy === undefined ? {} : { stoppedBy }) },
    };
    expect(changeWorkStatus(change, { ...reader, userId, person }).sentence).toContain(expected);
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | row.presses.length > 0 || (row.draft && change.standing?.draft?.kind !== "unknown") → row.presses.length > 0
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
        { ...facts, may: [], asks: false, work: { ...facts.work!, ask: null } },
        { ...reader, userId },
      );
      expect(colleague, `${userId}: ${change.title}`).toMatchObject({
        title: change.title,
        draft: author?.draft,
        workKind: author?.workKind,
        step: { waits: false },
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
  expect(standingFacts(author)?.tone).toBe("asks");
  expect(standingFacts(colleague)?.tone).toBe("quiet");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: canViewChange(row, change) ? standingButton(row, words) : undefined, → button: canViewChange(row, change) && step.cell !== "D1" ? standingButton(row, words) : undefined,
it("ZV367: A working Draft offers View without asking for review", () => {
  for (const change of mateWorkLiterals.workingDrafts) {
    expect(changeStandingLine(change, reader)).toMatchObject({
      workKind: "draft",
      tone: "none",
      button: "View",
    });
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

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | return { title, detail: missedFirst(status.sentence), button: "Review" }; → return { title, detail: status.sentence, button: "Review" };
it("ZV-MERGE-MISSED: A Merge the reader pressed that HQ refused for the version that still stands says, on the change's line, that it did not happen, while a refusal of an older version says nothing; breaks: a pressed Merge that did not happen is silent and the line only asks for a new check", () => {
  const { acceptedVersion } = taskStandingLiterals.mergeableMerger;
  const presser = { ...reader, userId: "ada" };
  const refused = (version: number) =>
    ({
      ...standingLiterals.mainMoved,
      number: 7,
      title: "Colours",
      acceptedVersion,
      merge: {
        id: "merge-1",
        version,
        by: "ada",
        state: "refused",
        reason: "main_moved",
        repos: [],
      },
    }) as const;
  const side = standingLiterals.mainMoved.standing.change;
  const missed = missedMergeOf(refused(acceptedVersion.number), side, presser);
  expect(missed).toBeDefined();
  expect(missed?.why).toBeDefined();
  expect(changeStandingLine(refused(acceptedVersion.number), presser)?.review?.detail).toContain(
    missed!.pressed.replace(/\.$/, ""),
  );
  expect(missedMergeOf(refused(acceptedVersion.number + 1), side, presser)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | const failed = required !== undefined && required.failed.length > 0; → const failed = required !== undefined && required.failed.length >= 0;
it("ZV-REQUIRED-CHECKS: A change's line says a check failed only for a required check HQ names as failed, and calls a failed check on a mergeable change optional; breaks: an optional check's failure reads as the change's checks failed", () => {
  const github = { number: 25, url: "https://github.example/postcards/web/pull/25" };
  const failingPr = { ...github, state: "open", checks: "failing" } as const;
  const { task: _task, ...mergeable } = taskStandingLiterals.mergeableMerger;
  const merger = { ...reader, userId: "ada", person: () => "Dana" };
  const ready = JSON.stringify(
    changeStandingLine(
      { ...mergeable, authorUserId: "ada", repos: [{ repo: "web", pullRequest: failingPr }] },
      merger,
    ) ?? {},
  );
  expect(ready).toContain("an optional check failed");
  expect(ready).not.toContain("checks failed");
  const waiting = (
    requiredChecks?: ReadonlyArray<{ repo: string; name: string; state: "failed" | "waiting" }>,
  ) =>
    JSON.stringify(
      changeStandingLine(
        {
          ...standingLiterals.githubWaitChecks,
          number: 7,
          title: "Colours",
          standing: {
            ...standingLiterals.githubWaitChecks.standing,
            change: {
              kind: "github-wait",
              reason: "checks",
              ...(requiredChecks === undefined ? {} : { requiredChecks }),
            },
          },
          repos: [{ repo: "web", pullRequest: failingPr }],
        } as Parameters<typeof changeStandingLine>[0],
        merger,
      )?.review?.detail ?? "",
    );
  expect(waiting([{ repo: "web", name: "build", state: "waiting" }])).toContain(
    "waiting for “build”",
  );
  expect(waiting([{ repo: "web", name: "build", state: "failed" }])).toContain("“build” failed");
  expect(waiting()).toContain("required checks have not passed");
  expect(waiting()).not.toContain("failed");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts |             clashTurn(change) === "mate" →             change.number > 0
it("ZV-CLASHMENU: A ready Draft that clashes with main says in the menu that its Mate is fixing it only while HQ's next move is the Mate's merge-main, else the clash beside whom HQ asks; breaks: the menu says the Mate fixes a clash HQ handed to a person", () => {
  const clash = (next: NonNullable<Parameters<typeof navigationStandingLiteral>[2]["next"]>) =>
    changeStandingLine(
      {
        ...navigationStandingLiteral(15, "Opening hours", {
          ...standingLiterals.ready,
          standing: {
            draft: { kind: "ready", note: "clashes with main", repo: "web" },
            change: null,
          },
          asks: false,
          next,
        }),
        authorUserId: "dana",
      },
      { ...reader, userId: "sam", person: () => "Dana" },
    )?.review;
  expect([
    clash({ who: "mate", move: "merge-main" })?.detail,
    clash({ who: ["dana"], move: "accept" })?.detail,
  ]).toEqual([
    "Opening hours · clashes with the merged code · Theo is fixing it",
    "Opening hours · clashes with the merged code · Dana accepts next",
  ]);
});
