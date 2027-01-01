import { expect, it } from "vite-plus/test";

import { composerStartQuestion } from "./__fixtures__/mateStanding.ts";
import { changeStandingLine, mateStartQuestion } from "./mateNextStep.ts";
import {
  navigationStandingLiteral,
  navigationStandingLiterals,
  mateWorkLiterals,
  standingLiterals,
  taskStandingLiterals,
} from "./standingLiterals.ts";
import { changeRow } from "./standingTable.ts";

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/mateNextStep.ts |     words: said, →     words: people.name,
it("ZV382: A colleague who cannot stop a Draft's running Preview build sees its build standing in place of the author's name", () => {
  const change = { ...standingLiterals.acceptingBuildingReader, authorUserId: "dana" };
  const colleague = { ...reader, userId: "ada", person: () => "Dana" };
  const line = changeStandingLine({ ...change, number: 7, title: "Colours" }, colleague);
  expect(line?.words).toBe(change.said.now.label);
  expect(line?.status.sentence).not.toContain("Dana");
  expect(changeRow(change)?.presses).toEqual([]);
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

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | (row.draft && (change.said → (false && (change.said
it("ZV227: A Draft keeps its title and standing for every reader HQ answers, with View and no presses for a colleague; breaks: a colleague loses the Draft or can accept it", () => {
  for (const change of navigationStandingLiterals) {
    if (change.standing?.draft == null) continue;
    const known = change.said !== undefined || change.standing.draft.kind !== "unknown";
    const facts = { ...change, authorUserId: "dana" };
    const author = changeStandingLine(facts, { ...reader, userId: "dana" });
    expect(author, change.title).toMatchObject({
      title: change.title,
      presses: change.said?.may.map((item) => item.act) ?? [],
      button: known ? (change.asks ? "Review" : "View") : undefined,
    });
    for (const userId of ["colleague", "merger"]) {
      const colleague = changeStandingLine(
        {
          ...facts,
          ...(facts.said && { said: { ...facts.said, may: [], seat: null } }),
          may: [],
          asks: false,
          work: { ...facts.work!, ask: null },
        },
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

// witness: packages/client-runtime/src/zerops/standingTable.ts | tone: asks ? "asks" : "quiet" → tone: "asks"
it("ZV228: A colleague's Draft keeps quiet standing when HQ asks its author", () => {
  const author = navigationStandingLiteral(1, "Colours", standingLiterals.ready);
  const colleague = {
    ...author,
    said: { ...standingLiterals.ready.said, may: [], seat: null },
    asks: false,
    may: [],
  };
  expect(changeRow(author)?.tone).toBe("asks");
  expect(changeRow(colleague)?.tone).toBe("quiet");
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | (review ? "Review" : "View") → (review ? "Review" : undefined)
it("ZV367: A working Draft offers View without asking for review", () => {
  for (const change of mateWorkLiterals.workingDrafts) {
    expect(changeStandingLine(change, reader)).toMatchObject({
      workKind: "draft",
      tone: "quiet",
      button: "View",
    });
  }
});
