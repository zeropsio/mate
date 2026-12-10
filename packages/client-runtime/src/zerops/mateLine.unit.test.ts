import { expect, it } from "vite-plus/test";

import { currentWorkLine, mateDot, mateLineWords } from "./mateLine.ts";
import {
  menuStandingLiterals,
  standingLiterals as standing,
  navigationStandingLiteral,
} from "./standingLiterals.ts";
import { changeStandingLine } from "./mateNextStep.ts";

type Answer = Parameters<typeof navigationStandingLiteral>[2];
const workTitle = "Refresh the welcome page";

/** HQ's answers as a Mate's changes, oldest first. */
const titled = (...answers: ReadonlyArray<Answer>) =>
  answers.map((answer, index) =>
    navigationStandingLiteral(index + 1, `Change ${index + 1}`, answer),
  );

function selectedWorkLine(
  changes: ReadonlyArray<
    Omit<NonNullable<Parameters<typeof currentWorkLine>[1]>[number], "hasHead">
  >,
  person?: (id: string) => string | undefined,
) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.repo}:${change.number}`;
  return currentWorkLine(
    {
      work: {
        key,
        state: "making",
        standing: change.standing,
        title: workTitle,
        liveTag: null,
        busy: [],
        failed: [],
      },
    },
    changes.map((item) => ({ ...item, hasHead: true })),
    change.asks ? { [key]: { kind: "review", since: change.updatedAt } } : {},
    person === undefined ? undefined : { person },
  );
}

// witness: packages/client-runtime/src/zerops/mateLine.ts | liveTag: work.liveTag ?? undefined, → liveTag: undefined,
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
    busy: [],
    failed: [],
  };
  const line = currentWorkLine({ work }, [change], {});
  expect(line).toBeDefined();
  const words = mateLineWords(line!);
  expect(words).toContain(work.title);
  expect(words).toContain(work.liveTag);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | ...work, → ...work, standing: undefined,
it("ZV418: A change that is being rebuilt keeps a progress line in its Mate's menu", () => {
  const answer = selectedWorkLine(titled(standing.rebuilding));
  expect(answer).toMatchObject({ tone: "busy", asks: false });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const reader = { mateName, person, userId }; → const reader = { mateName, person: () => undefined, userId };
it("ZV296: A quiet mergeable change names the merger HQ records, and a change waiting on checks names GitHub", () => {
  const heron = menuStandingLiterals.rows.find((mate) => mate.projectId === "heron")!;
  const { userId, called } = menuStandingLiterals.person;
  expect(
    selectedWorkLine([...heron.changes, ...titled(standing.githubWaitChecks)], (id) =>
      id === userId ? called : undefined,
    ),
  ).toMatchObject({ word: expect.stringContaining(called) });
  expect(selectedWorkLine(titled(standing.githubWaitChecks))).toMatchObject({
    word: expect.stringContaining("GitHub"),
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | const reader = { mateName, person, userId }; → const reader = { mateName, person: () => undefined, userId };
it("ZV366: HQ's merger sees Checked and Review while another reader sees who can merge and gets View", () => {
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
  expect(selectedWorkLine([change])).toMatchObject({
    asks: false,
    title: workTitle,
    repo: "web",
    number: 1,
  });
  expect(selectedWorkLine([readOnly], reader.person)).toMatchObject({
    word: expect.stringContaining("Ada"),
  });
  expect(changeStandingLine(change, reader)).toMatchObject({
    tone: "quiet",
    button: "Review",
  });
  expect(changeStandingLine(readOnly, reader)).toMatchObject({
    tone: "quiet",
    button: "View",
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line !== undefined && standingBroke(line)) return "failed"; → if (line?.asks === true) return "failed";
it("ZV315: A failed Draft gives a red dot to the author and a colleague even with an unseen reply", () => {
  for (const answer of [standing.failed, menuStandingLiterals.colleague.failed]) {
    expect(mateDot(selectedWorkLine(titled(answer)), true)).toBe("failed");
  }
});

// witness: packages/client-runtime/src/zerops/mateLine.ts |     failed: mark === undefined ? tone === "failed" : mark.failed, →     failed: tone === "failed",
it("ZV586: A Mate's menu row marks its selected change failed only where that change's card stands failed (its mark), once the mark is read; breaks: the row wears a red dot over a Draft whose card says its Mate is fixing it, or one brought over before the Preview existed that its card stands In review", () => {
  const [change] = titled(standing.failed);
  if (change === undefined) throw new Error("Missing the failed Draft");
  const key = `c:${change.repo}:${change.number}`;
  const dot = (mark?: { readonly failed: boolean }) =>
    mateDot(
      currentWorkLine(
        {
          work: {
            key,
            state: "making",
            standing: change.standing,
            title: workTitle,
            liveTag: null,
            busy: [],
            failed: ["preview"],
          },
        },
        [{ ...change, hasHead: true }],
        {},
        mark === undefined ? undefined : { mark },
      ),
      false,
    );
  expect([dot({ failed: false }), dot({ failed: true }), dot()]).toEqual([
    undefined,
    "failed",
    "failed",
  ]);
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
  expect(mateDot(colleague, false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line !== undefined && standingBroke(line)) return "failed"; → if (line !== undefined && line.asks && standingBroke(line)) return "failed";
it("ZV319: A blocked Draft shows the failure tone to both the person HQ asks and a colleague", () => {
  for (const answer of [standing.blockedBaseNotAccepted, menuStandingLiterals.colleague.blocked]) {
    const line = selectedWorkLine(titled(answer));
    expect(mateDot(line, false)).toBe("failed");
  }
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | if (line?.asks === true) return "attention"; → if (line?.asks === false) return "attention";
it("ZV320: Newer work gives amber to the author HQ asks and stays quiet for a colleague", () => {
  expect(mateDot(selectedWorkLine(titled(standing.newerWorkAuthor)), false)).toBe("attention");
  const colleague = selectedWorkLine(titled(menuStandingLiterals.colleague.newerWork));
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

// witness: packages/client-runtime/src/zerops/mateLine.ts | waits: keys.some((key) => asks?.[key] !== undefined), → waits: false,
it("ZV597: A Mate's menu row draws its In progress and In review stops as its app bar does, each with how many of its works HQ holds there and marked where one asks the reader, and no stop where it holds none; breaks: the row names one change's #16 while its Mate has three Drafts in review, one waiting on the reader", () => {
  const stopsOf = (
    open:
      | { readonly making: ReadonlyArray<string>; readonly checked: ReadonlyArray<string> }
      | undefined,
    asks: Readonly<Record<string, { readonly kind: "review"; readonly since: string }>>,
  ) =>
    currentWorkLine(
      {
        work: {
          key: "c:shop:7",
          state: "checked",
          standing: { draft: null, change: null },
          title: workTitle,
          liveTag: null,
          busy: [],
          failed: [],
        },
        ...(open === undefined ? {} : { open }),
      },
      [],
      asks,
    )?.stops;
  const asked = { "c:shop:7": { kind: "review", since: "2026-12-10T08:00:00Z" } } as const;
  expect([
    stopsOf({ making: ["c:shop:3", "t:a", "t:b"], checked: ["c:shop:7", "c:shop:8"] }, asked),
    stopsOf({ making: [], checked: ["c:shop:8"] }, {}),
    stopsOf(undefined, asked),
  ]).toEqual([
    [
      { stop: 1, count: 3, waits: false, failed: false },
      { stop: 2, count: 2, waits: true, failed: false },
    ],
    [{ stop: 2, count: 1, waits: false, failed: false }],
    [],
  ]);
});
