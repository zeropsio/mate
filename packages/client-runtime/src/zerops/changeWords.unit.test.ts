import { changeNoticeRows } from "./changeNotices.ts";
import { gitChangesStatus } from "./gitOverview.ts";
import { expect, it } from "vite-plus/test";
import type { ChangeAdditions, ChangeOffer } from "@t3tools/shared/hqChangeSaid";
import { wordsOfChange, type ChangeContext } from "./changeWords.ts";
import { changeStandingLine, flowStandingLine, markedLine } from "./mateNextStep.ts";
import { currentWorkLine } from "./mateLine.ts";
import { flowNavigationChange } from "./projectFlow.ts";
import {
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "./standingLiterals.ts";
import { checkWords } from "./work/checkWords.ts";
import { examples } from "./__fixtures__/changeWords.ts";

// These are hand examples, not recordings.
const now = {
  word: "ready",
  label: "Wait",
  line: "A new condition applies.",
  tone: "warning",
  moving: true,
  since: null,
  seen: null,
} as const;
const facts = { side: "draft" };
const may = [{ act: "accept", basis: "target" }, { act: "review" }] as const;
const said = { now, facts, may: [...may], seat: "accept" } as const;
const since = "2026-12-30T12:00:00Z";
const context: ChangeContext = {
  mate: "Mate",
  reader: "a",
  person: (id) => (id === "hidden" ? undefined : id),
  now: Date.parse(since),
  when: () => "2 minutes ago",
  related: () => ({ title: "Base", accept: true }),
};

// witness: packages/client-runtime/src/zerops/changeWords.ts | next.why && !knownWhy.has(next.why) → next.why === ""
it("ZV-FUTURE: A new word or reason shows the supplied label, line, tone, motion and known offers.", () => {
  for (const [word, reason] of [
    ["ready", "future"],
    ["making", "future"],
    ["future", ""],
  ] as const) {
    const input = { ...said, now: { ...now, word }, facts: { ...facts, reason } };
    const change = {
      ...navigationStandingLiteral(3, "Title", standingLiterals.ready),
      said: input,
      next: null,
    };
    const line = flowStandingLine(flowNavigationChange(change));
    expect.soft(line).toMatchObject({
      status: { word: now.label, sentence: now.line, display: input.now },
      presses: ["accept", "review"],
    });
    expect(wordsOfChange({ said: input, next: null }, context)).toEqual({ ...input, next: null });
  }
  const request = {
    ...said,
    now: { ...now, word: "github-checks-people" },
    facts: { side: "change", checks: ["CI"] },
    may: [{ act: "send-back", basis: "target" }],
    seat: "send-back",
  } as const;
  const future = { said: request, next: { move: "review", who: ["a"], why: "future" } } as const;
  expect(wordsOfChange(future, context)).toEqual({ ...request, next: future.next });
  const direct = {
    ...navigationStandingLiteral(4, "Title", standingLiterals.ready),
    said,
    mateWork: { at: "changing", seen: null },
    next: future.next,
  };
  expect(changeStandingLine(direct)?.status.display).toEqual(now);
  const waits = { ...said, now: { ...now, word: "failed-mate" }, facts: { side: "change" } };
  const answer = {
    said: waits,
    next: { move: "wait-mate", who: null, waitsAnswer: true },
  } as const;
  expect(wordsOfChange(answer, context)?.now).toEqual(waits.now);
  expect(wordsOfChange({}, context)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "base-not-accepted base_not_accepted": → case "base-not-accepted base_not_accepted": if (!draft) return say("Its base was dropped.");
it("ZV-ONELINE: Every list and conversation result gives the reader the same turn and explanation.", () => {
  for (const [legacy, word, label, expected] of [
    [standingLiterals.baseDropped, "base-not-accepted", "waits for #2", "Waits for #2."],
    [
      standingLiterals.newerWorkReader,
      "newer-work",
      "newer version to accept",
      "A newer version waits.",
    ],
  ] as const) {
    const change = {
      ...navigationStandingLiteral(3, "Title", legacy),
      said: {
        now: { ...now, word, label, line: expected },
        facts:
          word === "base-not-accepted"
            ? { side: "change", reason: "base_not_accepted", related: 2 }
            : { side: "change" },
        may: [{ act: "review" }],
        seat: null,
      },
      next: { move: "review", who: ["a"] },
    } as const;
    const line = changeStandingLine(change)!;
    const pull = flowNavigationChange(change);
    for (const reading of [
      line,
      flowStandingLine(pull),
      markedLine(line, { stop: 2, rung: "busy", word: "unfinished", now: "said" }),
    ]) {
      expect.soft(reading?.status.word, word).toBe(label);
      expect.soft(reading?.status.sentence, word).toBe(expected);
    }
    const work = {
      ...change,
      key: "c:3",
      state: "checked",
      liveTag: null,
      busy: [],
      failed: [],
    } as const;
    expect.soft(currentWorkLine({ work }, [change], {})?.word, word).toBe(label);
  }
  for (const row of examples) {
    const offers: ChangeOffer[] = (row.acts ?? []).map((act) => ({ act, basis: "target" }));
    const next = row.next ?? null;
    const input: ChangeAdditions = {
      said: {
        now: { ...now, word: row.word, since: row.since ?? null },
        facts: row.facts,
        seat: null,
        may: offers,
      },
      next,
      ...(row.work && { mateWork: row.work }),
    };
    const reading = wordsOfChange(input, { ...context, ...row.edge });
    expect(reading?.next, row.word).toEqual(next);
    expect.soft(row.label ? reading?.now.label : reading?.now.line, row.word).toBe(row.expected);
  }
  const attempt = {
    ...said,
    facts: { side: "change", repos: ["api"] },
    now: { ...now, word: "merging-asked", since },
  };
  expect(
    wordsOfChange({ said: attempt }, { ...context, now: context.now + 300_000 })?.now.word,
  ).toBe("merge-not-known");
  const merging = {
    ...navigationStandingLiteral(4, "Title", standingLiterals.mergeableAuthor),
    said: attempt,
  };
  const reader = {
    mateName: "Mate",
    userId: "a",
    person: context.person,
    clock: (at: string) => at,
  };
  expect(changeStandingLine(merging, { ...reader, now: context.now + 300_000 })?.status.word).toBe(
    "merge not confirmed",
  );
  const timed = flowNavigationChange(merging);
  expect(
    gitChangesStatus(
      [{ pull: timed, line: "", standing: flowStandingLine(timed) }],
      {},
      context.now + 300_000,
    )?.words,
  ).toBe("merge not confirmed");
  const other = {
    ...navigationStandingLiteral(5, "Title", standingLiterals.ready),
    said,
    asks: false,
    next: { move: "accept", who: ["b"] },
  } as const;
  expect(changeStandingLine(other, reader)?.people.holder).toMatchObject({
    kind: "person",
    person: { id: "b" },
  });
  const check = checkWords(
    {
      id: "b",
      origin: "rebuild",
      version: 2,
      check: { says: { ...now, word: "checking_again" }, reason: "taken", done: null, total: null },
    },
    context,
  );
  const two = { ...said, beside: { ...now, word: "rechecking" }, besideFacts: { side: "change" } };
  const input = { said: two, next: { move: "wait-build", who: null } } as const;
  expect(wordsOfChange(input, { ...context, check, selectedVersion: 2 })).toMatchObject({
    now,
    beside: { label: "Checking again" },
    seat: "accept",
    may,
  });
  expect(wordsOfChange(input, { ...context, check, selectedVersion: 1 })?.beside?.label).not.toBe(
    "Checking again",
  );
  const held = {
    ...navigationStandingLiteral(4, "Title", standingLiterals.ready),
    ...input,
    atWork: "changing" as const,
  };
  expect(changeStandingLine(held, reader)?.status).toMatchObject({
    word: "Mate is changing it",
    beside: two.beside,
  });
  const request = {
    ...said,
    now: { ...now, word: "github-checks-people" },
    facts: { side: "change", checks: ["CI"], review: "<raw>" },
    may: [],
  };
  const review = {
    ...merging,
    said: request,
    next: { who: ["a"], move: "review", why: "checks_failed" },
  } as const;
  expect(changeStandingLine(review, reader)?.status.sentence).toBe("“CI” failed on GitHub.");
  expect(changeStandingLine(review, { ...reader, userId: "b" })?.status.sentence).toBe(
    "“CI” failed on GitHub. a looks at it.",
  );
  expect(
    wordsOfChange(
      { said: request, next: { who: ["a"], move: "review", why: "checks_failed" } },
      context,
    ),
  ).toMatchObject({
    facts: { review: "<raw>" },
    now: { line: "“CI” failed on GitHub." },
  });
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | one && label.length + one.length + 2 <= LINE_HOLDS → one
it("ZV-TWOLINES: A sentence whose names would pass two lines of a phone's card gives way to its shorter form, and stays whole; breaks: a phone cuts the sentence in the middle", () => {
  const long = { ...context, mate: "Montgomery Ray", continuingMerge: true };
  const line = (word: string, mate = long.mate) =>
    wordsOfChange(
      {
        said: {
          ...said,
          now: { ...now, word },
          facts: { side: "change", checks: ["build-and-deploy"] },
          may: [],
        },
        next: null,
      },
      { ...long, mate },
    )?.now.line;
  expect([
    line("github-checks-mate", "Lark"),
    line("github-checks-mate"),
    line("github-optional-mate"),
  ]).toEqual([
    "Lark is fixing it. It merges once “build-and-deploy” passes.",
    "Montgomery Ray is fixing it. Then it merges.",
    "Montgomery Ray is fixing it. GitHub doesn’t require it.",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | reading?.now.label ?? standingLabel(standing) → standingLabel(standing) || reading?.now.label || ""
it("ZV-NOCELLS: A contradictory legacy cell cannot change the new reading.", () => {
  const change = {
    ...navigationStandingLiteral(4, "Title", standingLiterals.mergeableAuthor),
    said,
  };
  const line = changeStandingLine(change);
  expect(line?.step.word).toBe(now.label);
  expect(line?.draft).toBe(true);
  expect(line?.presses).toEqual(["accept", "review"]);
  expect(changeStandingLine({ ...change, said: undefined })?.presses).toEqual([]);
  const merged = {
    ...changeNoticeLiterals.merged,
    standing: standingLiterals.unknownChange.standing,
  };
  expect(changeNoticeRows([merged], merged.mateProjectId)).toMatchObject([{ phraseKey: "merged" }]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | return can("accept") || mine ? says : observer(); → return says;
it("ZV-READYWATCHED: A ready Draft tells a reader who may not accept it whom it waits for; breaks: a colleague with no Accept is told to look and accept", () => {
  const hq = { ...now, moving: false };
  const reading = (who: readonly string[], offers: readonly ChangeOffer[]) =>
    wordsOfChange(
      { said: { ...said, now: hq, may: [...offers] }, next: { who: [...who], move: "accept" } },
      context,
    )?.now.line;
  expect.soft(reading(["Jana"], [{ act: "review" }])).toBe("Jana looks at it.");
  expect.soft(reading(["a"], may)).toBe(hq.line);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts |       if (atIt) →       if (false)
it("ZV-MERGEWORKED: An accepted change its Mate is known to change says so beside its Merge, which takes the accepted version; one its Mate is not at, or only holds a copy of, says its check passed; breaks: a person merges the accepted version not knowing that a newer one is being made", () => {
  const merge = {
    said: {
      ...said,
      now: { ...now, word: "mergeable", moving: false },
      facts: { side: "change", by: "a" },
      may: [{ act: "merge", basis: "target" }],
      seat: "merge",
    },
    next: { move: "merge", who: ["a"] },
  } as const;
  const worked = wordsOfChange({ ...merge, mateWork: { at: "changing", seen: null } }, context);
  expect(worked).toMatchObject({
    now: {
      label: "Mate is changing it",
      line: "Mate is changing it. Merge takes the accepted version.",
      moving: true,
    },
    may: merge.said.may,
    seat: "merge",
  });
  for (const at of ["idle", "holds"])
    expect(
      wordsOfChange({ ...merge, mateWork: { at, seen: null } }, context)?.now,
      at,
    ).toMatchObject({ line: "You accepted it, and its check passed.", moving: false });
});

// witness: packages/client-runtime/src/zerops/changeWords.ts |             moving: false, →             moving: true,
it("ZV-NEWERRESTS: Newer work a Mate has not handed over moves only while the Mate is known to be at it, and rests otherwise; breaks: a spinner says an idle Mate works on a Draft", () => {
  const newer = { ...said, now: { ...now, word: "newer-not-ready" } };
  const reading = (at: string) =>
    wordsOfChange({ said: newer, next: null, mateWork: { at, seen: null } }, context)?.now;
  expect(reading("idle")).toMatchObject({ label: "newer version not ready", moving: false });
  expect(reading("changing")).toMatchObject({ label: "Mate is changing it", moving: true });
});
