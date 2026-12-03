import { expect, it } from "vite-plus/test";

import { currentWorkLine, mateDot, mateLineWords } from "./mateLine.ts";
import {
  menuStandingLiterals,
  overviewStandingLiterals,
  standingLiterals as standing,
  navigationStandingLiteral,
} from "./standingLiterals.ts";
import { mateStandingRows } from "./mateNextStep.ts";

type Answer = Parameters<typeof navigationStandingLiteral>[2];

/** HQ's answers as a Mate's changes, oldest first. */
const titled = (...answers: ReadonlyArray<Answer>) =>
  answers.map((answer, index) =>
    navigationStandingLiteral(index + 1, `Change ${index + 1}`, answer),
  );

function selectedWorkLine(
  changes: ReadonlyArray<Omit<Parameters<typeof currentWorkLine>[1][number], "hasHead">>,
) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.repo}:${change.number}`;
  return currentWorkLine(
    { work: { key, state: "making", standing: change.standing } },
    changes.map((item) => ({ ...item, hasHead: true })),
    change.asks ? { [key]: { kind: "review", since: change.updatedAt } } : {},
  );
}

// witness: packages/client-runtime/src/zerops/mateLine.ts | tag: standing.liveTag → tag: undefined
it("ZV512: A Mate's menu uses the title and proved release tag of HQ's selected Work", () => {
  const change = {
    ...navigationStandingLiteral(7, "An older title", standing.mergeableAuthor),
    hasHead: true,
  };
  const work = {
    key: `c:${change.repo}:${change.number}`,
    state: "live",
    standing: null,
    title: "Refresh the welcome page",
    liveTag: "v2",
  };
  const line = currentWorkLine({ work }, [change], {});
  expect(line).toBeDefined();
  const words = mateLineWords(line!);
  expect(words).toContain(work.title);
  expect(words).toContain(work.liveTag);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | standing?.change?.kind === "rebuilding" → standing?.change?.kind === "rebuild-failed"
it("ZV418: A change that is being rebuilt keeps a progress line in its Mate's menu", () => {
  const answer = selectedWorkLine(titled(standing.rebuilding));
  expect(answer).toMatchObject({ key: "rebuilding", asks: false });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const who = item.next?.move === "merge" ? item.next.who : undefined; → const who = item.next?.move === "review" ? item.next.who : undefined;
it("ZV296: A quiet mergeable change names the merger HQ records, and a change waiting on checks names GitHub", () => {
  const heron = menuStandingLiterals.rows.find((mate) => mate.projectId === "heron")!;
  expect(selectedWorkLine([...heron.changes, ...titled(standing.githubWaitChecks)])).toMatchObject({
    key: "waits-for-person",
    userId: "ada",
  });
  expect(selectedWorkLine(titled(standing.githubWaitChecks))).toMatchObject({
    key: "waits-for-checks",
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | may?.includes("merge") === true → may?.includes("ask") === true
it("ZV366: HQ's quiet merger gets Ready to merge and Review while a reader sees who can merge and gets View", () => {
  const names = new Map([
    ["dana", "Dana"],
    ["ada", "Ada"],
  ]);
  const reader = {
    mateName: "Wren",
    userId: "sam",
    person: (id: string) => names.get(id),
    clock: (at: string) => at,
  };
  const change = {
    ...navigationStandingLiteral(1, "Colours", standing.mergeableOtherMerger),
    authorUserId: "dana",
    mergeCandidates: ["ada"],
  };
  const readOnly = {
    ...change,
    ...standing.mergeableReader,
    next: { who: ["ada"], move: "merge" },
  } as const;
  expect(selectedWorkLine([change])).toEqual({
    key: "mergeable",
    asks: false,
    title: "Colours",
    state: "making",
    repo: "web",
    number: 1,
  });
  expect(selectedWorkLine([readOnly])).toMatchObject({ key: "waits-for-person", userId: "ada" });
  expect(mateStandingRows([change], reader)[0]).toMatchObject({
    asks: false,
    button: "Review",
    words: { title: "Dana's change is ready to merge" },
  });
  expect(mateStandingRows([readOnly], reader)[0]).toMatchObject({
    asks: false,
    button: "View",
    words: { detail: "It is a change now · Ada can merge it" },
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | item.standing.draft?.kind === "ready" → item.standing.draft?.kind === "ready" && item.asks === true
it("ZV300: A described newer Draft has the same Mate line for its author and a colleague", () => {
  const answer = { key: "newer-work" };
  expect(selectedWorkLine(overviewStandingLiterals.newerWork)).toMatchObject(answer);
  expect(selectedWorkLine(overviewStandingLiterals.newerWorkColleague)).toMatchObject(answer);
  expect(selectedWorkLine(titled(standing.newerWorkReader))?.key).toBe("work");
  expect(selectedWorkLine(titled(standing.newerWorkAuthorWorking))?.key).toBe("work");
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line !== undefined && standingBroke(line)) return "failed"; → if (line?.asks === true) return "failed";
it("ZV315: A failed Draft gives a red dot to the author and a colleague even with an unseen reply", () => {
  for (const answer of [standing.failed, menuStandingLiterals.colleague.failed]) {
    expect(mateDot(selectedWorkLine(titled(answer)), true)).toBe("failed");
  }
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV316: A ready Draft asking its author gives amber before an unseen reply", () => {
  expect(mateDot(selectedWorkLine(titled(standing.ready)), true)).toBe("attention");
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV317: A mergeable change gives amber to the merger HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(selectedWorkLine(titled(standing.mergeableMergerAsked)), false)).toBe("attention");
  expect(mateDot(selectedWorkLine(titled(standing.mergeableOtherMerger)), false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV318: A conflict gives amber to the author HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(selectedWorkLine(titled(standing.conflictAuthor)), false)).toBe("attention");
  const colleague = selectedWorkLine(titled(standing.conflictReader));
  expect(colleague?.key).toBe("conflict");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV319: A blocked Draft gives amber to the person HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(selectedWorkLine(titled(standing.blockedBaseNotAccepted)), false)).toBe(
    "attention",
  );
  const colleague = selectedWorkLine(titled(menuStandingLiterals.colleague.blocked));
  expect(colleague?.key).toBe("blocked");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV320: Newer work gives amber to the author HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(selectedWorkLine(titled(standing.newerWorkAuthor)), false)).toBe("attention");
  const colleague = selectedWorkLine(titled(menuStandingLiterals.colleague.newerWork));
  expect(colleague?.key).toBe("newer-work");
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | return unseen ? "unread" : undefined; → return unseen && line === undefined ? "unread" : undefined;
it("ZV321: Accepting, merging and waiting give blue for an unseen reply and otherwise no dot", () => {
  const heron = menuStandingLiterals.rows.find((mate) => mate.projectId === "heron")!;
  for (const changes of [
    titled(standing.acceptingBuilding),
    titled(standing.mergingClaimed),
    heron.changes,
    titled(standing.githubWaitChecks),
    [],
  ]) {
    const line = selectedWorkLine(changes);
    expect([mateDot(line, true), mateDot(line, false)]).toEqual(["unread", undefined]);
  }
});
