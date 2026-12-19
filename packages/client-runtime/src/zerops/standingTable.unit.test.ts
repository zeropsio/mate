import { mateTaskSourceLabel, type MateTaskSource } from "@t3tools/contracts";
import { HqChange } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import {
  baseStandingLiterals as B,
  changeNoticeLiterals,
  cutoverPreviewBuild,
  readyNoteColleagueLiterals,
  standingLiterals as baseLiterals,
  taskStandingLiterals as T,
} from "./standingLiterals.ts";
import { baseRepairWords, repairRelated } from "./changeAct.ts";
import { changeNumberLabel, standingFacts } from "./standingTable.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { changeWorkStep } from "./work/workStep.ts";

const standingLiterals = { ...baseLiterals, ...readyNoteColleagueLiterals };
type LiteralName = keyof typeof standingLiterals;

type StandingName = {
  [K in LiteralName]: (typeof standingLiterals)[K] extends { readonly standing: unknown }
    ? K
    : never;
}[LiteralName];
const names = (Object.keys(standingLiterals) as LiteralName[]).filter(
  (name): name is StandingName => "standing" in standingLiterals[name],
);
const withoutTone = new Set<StandingName>([
  "working",
  "newerWorkAuthorWorking",
  "mergedInMate",
  "mergedByRule",
  "mergedOnGitHub",
  "mergedAsPartOf",
  "droppedInMate",
  "droppedOnGitHub",
  "unknownDraft",
  "unknownChange",
]);

// witness: packages/client-runtime/src/zerops/standingTable.ts | return `${row.workKind === "draft" ? "Draft" : "Change"} ${label}`; → return `Change ${label}`;
it("ZV335: A numbered reference says Draft for the displayed draft and Change for the accepted row; breaks: a draft is called a change before Accept", () => {
  const cases = [
    [standingLiterals.ready, "Draft #10"],
    [standingLiterals.mergeableMergerAsked, "Change #10"],
    [undefined, "#10"],
  ] as const;
  for (const [answer, label] of cases) {
    expect(changeNumberLabel(10, standingFacts(answer))).toBe(label);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | !accepted && (draft || droppedDraft) → draft || droppedDraft
it("ZV369: An Accepted change with a newer revision stays a numbered Change while its Draft still supplies the review standing", () => {
  const row = standingFacts(standingLiterals.newerWorkAuthor);
  expect(row).toMatchObject({ draft: true, workKind: "change" });
  expect(changeNumberLabel(12, row)).toBe("Change #12");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | ["working", "merged", "dropped", "unknown"] → ["working", "merged", "unknown"]
it("ZV230: Working, settled and unknown standings have no tone so a dropped change leaves the strip, and a missing HQ answer yields no row", () => {
  for (const name of withoutTone) {
    expect(standingFacts(standingLiterals[name])?.tone, name).toBe("none");
  }
  expect(standingFacts(undefined)).toBeUndefined();
  expect(standingFacts({})).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: may.toReversed(),
it("ZV231: The row keeps the exact presses in the order HQ offers them so Drop stays after the offered action", () => {
  for (const name of names) {
    const answer = standingLiterals[name];
    expect(standingFacts(answer)?.presses, name).toEqual("may" in answer ? answer.may : []);
  }
  expect(
    standingFacts({ ...standingLiterals.ready, may: ["accept", "drop", "end-task"] })?.presses,
  ).toEqual(["accept", "drop"]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | asks ? "asks" : "quiet" → asks ? "quiet" : "asks"
it("ZV232: A visible standing counts in Needs you only when HQ says it waits on this reader, so two mergers can see the same presses and different counts", () => {
  for (const name of names) {
    if (withoutTone.has(name)) continue;
    const answer = standingLiterals[name];
    expect(standingFacts(answer)?.tone, name).toBe(
      "asks" in answer && answer.asks ? "asks" : "quiet",
    );
  }
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | build.reason === "not on the Preview before go-live" → build.reason !== "not on the Preview before go-live"
it("ZV244: A change brought over before the Preview is waiting for its author and quiet for other readers, while a failed build stays stuck; breaks: a change that never ran tells every reader that its build failed", () => {
  const L = standingLiterals;
  const cases = [
    [L.rebuildFailedAcceptAgain, cutoverPreviewBuild, "C10-not-yet", "asks"],
    [L.rebuildFailedMerger, cutoverPreviewBuild, "C10-not-yet", "quiet"],
    [L.rebuildFailedReader, cutoverPreviewBuild, "C10-not-yet", "quiet"],
    [L.rebuildFailedAuthor, { ...cutoverPreviewBuild, state: "failed" }, "C10", "asks"],
    [
      L.rebuildFailedReader,
      { ...cutoverPreviewBuild, reason: "a stage did not answer" },
      "C10-unavailable",
      "quiet",
    ],
  ] as const;
  for (const [answer, previewBuild, cell, tone] of cases) {
    const change = { ...answer, previewBuild, number: 7 };
    expect(changeWorkStep(change, unnamedStandingReader).cell).toBe(cell);
    expect(standingFacts(change)).toEqual({
      tone,
      presses: answer.may,
      draft: false,
      workKind: "change",
    });
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | item?.kind === "mergeable" && acceptedVersion?.byRule === true → item?.kind === "mergeable" && item.notes?.length
it("ZV278: An acceptance that will merge and a change merged by rule keep HQ's notes, and a change ready to merge names the rule exactly when HQ says the rule accepted its version; breaks: the rule line appears for a person's Accept or in another standing", () => {
  expect(standingFacts(standingLiterals.acceptingThenMerges)?.noteKey).toBe("then-merges");
  expect(standingFacts(standingLiterals.mergedByRule)?.noteKey).toBe("merged-by-rule");
  expect(standingFacts(standingLiterals.acceptingBuilding)?.noteKey).toBeUndefined();

  const { acceptedVersion } = standingLiterals.mergeableWithRule;
  const { byRule: _byRule, ...personVersion } = acceptedVersion;
  const ready = standingLiterals.mergeableAuthor;
  expect(standingFacts({ ...ready, acceptedVersion })?.noteKey).toBe("accepted-by-rule");
  const hqNote = {
    draft: null,
    change: { kind: "mergeable", notes: ["checks state"] },
  } as const;
  expect(
    standingFacts({ ...ready, standing: hqNote, acceptedVersion: personVersion })?.noteKey,
  ).toBeUndefined();
  for (const [name, noteKey] of [
    ["acceptingBuilding", undefined],
    ["acceptingThenMerges", "then-merges"],
    ["sendingPending", undefined],
    ["mergedInMate", undefined],
    ["mergedByRule", "merged-by-rule"],
    ["notMergedAuthor", undefined],
  ] as const) {
    expect(standingFacts({ ...standingLiterals[name], acceptedVersion })?.noteKey, name).toBe(
      noteKey,
    );
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const offered = item.kind === "not-merged" ? offeredRepairs(mergeRefusal) : []; → const offered = item.kind === "not-merged" ? offeredRepairs(undefined) : [];
it("ZV514: A change HQ did not merge carries the keep-work and remove-work recoveries HQ offers on its refusal, each naming every change HQ lists, and none where HQ offers none; breaks: the author has no way to recover the dropped work HQ named", () => {
  const dropped = { reason: "held_work_dropped", changes: [7, 9] };
  const offered = { ...dropped, offers: ["keep_work", "remove_work"] };
  expect(
    standingFacts({ ...standingLiterals.notMergedAuthor, mergeRefusal: offered }, true)
      ?.basePresses,
  ).toEqual([
    { kind: "keep-work", numbers: [7, 9] },
    { kind: "remove-work", numbers: [7, 9] },
  ]);
  expect(
    standingFacts({ ...standingLiterals.notMergedOtherMerger, mergeRefusal: dropped }, true)
      ?.basePresses,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | [{ kind: "view-base", number }] → [{ kind: "view-base", number: number + 1 }]
it("ZV308: A change waiting to merge behind its base offers View of the base to each reader and only the Drop HQ offers; breaks: a merger is sent to the wrong change or offered Merge too soon", () => {
  for (const [answer, mayAskMate, presses] of [
    [B.baseFirst, true, ["review", "drop"]],
    [B.baseFirst, false, ["review", "drop"]],
    [B.baseFirstReader, false, ["review"]],
  ] as const) {
    expect(standingFacts(answer, mayAskMate)).toEqual({
      draft: false,
      workKind: "change",
      tone: "quiet",
      presses,
      basePresses: [{ kind: "view-base", number: B.layout.number }],
    });
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | case "base not accepted": → case "base not accepted": return [{ kind: "bring-base-in", number }];
it("ZV309: A draft on a base still waiting to be accepted has no repair or Accept press; breaks: the author is offered a repair while its base draft waits", () => {
  expect(standingFacts(B.baseNotAccepted, true)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["drop"],
  });
  expect(standingFacts(B.baseNotAcceptedReader)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "quiet",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | { kind: "keep-base-work", number }, → { kind: "take-out-base-work", number },
it("ZV310: A dropped base offers its Mate's reader both ways to repair the child and follows HQ for Drop; breaks: the reader cannot choose to keep the dropped base's work", () => {
  for (const [answer, draft, mayAskMate, tone, presses] of [
    [B.draftBaseDropped, true, true, "asks", ["drop"]],
    [B.draftBaseDroppedReader, true, false, "quiet", []],
    [B.changeBaseDropped, false, true, "asks", ["review", "drop"]],
    [B.changeBaseDroppedMerger, false, false, "quiet", ["review", "drop"]],
    [B.changeBaseDroppedReader, false, false, "quiet", ["review"]],
  ] as const) {
    expect(standingFacts(answer, mayAskMate)).toEqual({
      draft,
      workKind: draft ? "draft" : "change",
      tone,
      presses,
      ...(mayAskMate
        ? {
            basePresses: [
              { kind: "keep-base-work", number: B.layout.number },
              { kind: "take-out-base-work", number: B.layout.number },
            ],
          }
        : {}),
    });
  }
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | admitted === "none" → admitted === "base"
it("ZV311: A blocked draft holding other work offers a choice about every unadmitted change to its Mate's reader, and keeping it as one names them all; breaks: the repair uses another change, names only the first held Draft, or offers Accept", () => {
  expect(standingFacts(B.holdsOtherWork, true)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["drop"],
    basePresses: [
      { kind: "keep-held-work", numbers: [B.layout.number] },
      { kind: "take-out-held-work", numbers: [B.layout.number] },
    ],
  });
  const two = {
    ...B.holdsOtherWork,
    holds: [
      { number: B.layout.number, admitted: "none" as const },
      { number: 9, admitted: "none" as const },
    ],
  };
  const both = [B.layout.number, 9];
  expect(standingFacts(two, true)?.basePresses).toEqual([
    { kind: "keep-held-work", numbers: both },
    { kind: "take-out-held-work", numbers: both },
  ]);
  const related = repairRelated({ kind: "keep-held-work", numbers: both }, () => undefined);
  expect(baseRepairWords("keep-held-work", "Wren", "#7", related).prompt).toContain(
    `combines #${B.layout.number} and #9, together with every Draft it already combines`,
  );
  expect(standingFacts(B.holdsOtherWorkReader, true)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "quiet",
    presses: [],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | { kind: "bring-base-in", number } → { kind: "keep-held-work", number }
it("ZV312: A newer accepted base version offers to bring it in alongside HQ's ordinary draft presses; breaks: the Mate is asked to choose a new base", () => {
  expect(standingFacts(B.baseNewer, true)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["accept", "drop"],
    basePresses: [{ kind: "bring-base-in", number: B.layout.number }],
  });
  expect(standingFacts(B.baseNewer)).toEqual({
    draft: true,
    workKind: "draft",
    tone: "asks",
    presses: ["accept", "drop"],
  });
});

const decodeChange = Schema.decodeUnknownSync(HqChange);

function expectSourceNamed(source: MateTaskSource) {
  const label = mateTaskSourceLabel(source);
  const row = standingFacts({ ...T.mergeableMerger, task: { ...T.mergeableMerger.task, source } });
  expect(row?.taskWords).toBe(`task from ${label}`);
}

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks && !(kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV336: HQ asks the merger to review an automated Mate's accepted task; breaks: the accepted task disappears from the merger's waiting list.", () => {
  expect(standingFacts(T.mergeableMerger)).toMatchObject({
    noteKey: "accepted-by-rule",
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks || (kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV337: An automated Mate's accepted task stays quiet when HQ does not ask the reader; breaks: every teammate gets a merger's waiting row.", () => {
  expect(standingFacts(T.mergeableReader)).toMatchObject({ tone: "quiet", presses: ["review"] });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "rule-stopped" && task ? may.filter((press) => press !== "try-again") : may,
it("ZV338: A rule-stopped automated draft keeps HQ's Try again before Accept and Drop; breaks: the merger loses the recovery press.", () => {
  expect(standingFacts(T.ruleStopped)).toMatchObject({
    tone: "asks",
    presses: ["try-again", "accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "ready" && task ? may.filter((press) => press !== "accept") : may,
it("ZV339: An automated Mate's first draft or one with automation Off waits with HQ's Accept and Drop; breaks: a merger cannot accept the draft when the rule cannot.", () => {
  expect(standingFacts(T.firstVersion)).toMatchObject({
    tone: "asks",
    presses: ["accept", "drop"],
  });
  expect(standingFacts(T.automaticOff)).toMatchObject({
    tone: "asks",
    presses: ["accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | `GitHub issue #${source.number}` → `GitHub issue ${source.repo}`
it("ZV340: An accepted GitHub task names its issue number on the rule line; breaks: a merger cannot identify the issue the change answers.", () => {
  const { source } = T.mergeableMerger.task;
  expect(standingFacts(T.mergeableMerger)?.taskWords).toBe(
    `task from GitHub issue #${source.number}`,
  );
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "slack-thread") return undefined;
it("ZV341: A Slack task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "slack-thread",
    title: "Improve contrast",
    workspace: "Studio",
    channel: "bugs",
    url: "https://example.org/slack",
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "discord-thread") return undefined;
it("ZV342: A Discord task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "discord-thread",
    title: "Improve contrast",
    server: "Studio",
    channel: "review",
    url: "https://example.org/discord",
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "webhook") return undefined;
it("ZV343: A webhook task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "webhook",
    title: "Improve contrast",
    name: "Sentry",
    url: null,
    author: null,
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "schedule") return undefined;
it("ZV344: A schedule task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "schedule",
    title: "Improve contrast",
    name: "Weekly audit",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "conversation") return undefined;
it("ZV345: A conversation task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "conversation",
    title: "Improve contrast",
    putBy: "sam",
    mateProjectId: "wren",
    conversationId: "thread-1",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "board") return undefined;
it("ZV346: A Board task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  expectSourceNamed({
    kind: "board",
    title: "Improve contrast",
    putBy: "sam",
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown") return source.kind;
it("ZV347: An unfamiliar task source keeps the normal ready-to-merge row without source wording; breaks: a new source kind leaves the merger without a row.", () => {
  const unknown = {
    ...T.mergeableMerger,
    task: { ...T.mergeableMerger.task, source: { kind: "other" } },
  };
  const row = standingFacts(decodeChange(unknown));
  expect(row).toMatchObject({
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
  expect(row?.taskWords).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const note = itemNote(item, value.acceptedVersion); → const note = kind === "mergeable" && task ? "accepted-by-rule" : itemNote(item, value.acceptedVersion);
it("ZV348: A person who takes a task keeps their ordinary change standing and an older HQ answer needs no task source; breaks: the task link falsely credits the rule.", () => {
  const taken = standingFacts(T.taken);
  expect(taken).toMatchObject({ tone: "asks", presses: T.taken.may });
  expect(taken?.noteKey).toBeUndefined();
  expect(standingFacts(T.withoutTask)).toMatchObject({
    noteKey: "accepted-by-rule",
  });
  expect(standingFacts(T.withoutTask)?.taskWords).toBeUndefined();
});

// witness: packages/shared/src/hqChanges.ts | versionsNext: Schema.optionalKey(Schema.Union([Schema.String, VersionsCursor])), → versionsNext: Schema.optionalKey(Schema.String),
it("ZV-VERSIONSNEXT: A change with more Accepted versions than one page decodes with HQ's numeric cursor of the next page, read as the word it is asked back with; breaks: past a hundred versions the change's branch answer stops decoding, so its Mate's notices wait on HQ for good and its sheet cannot page", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const cursor = (versionsNext: unknown) =>
    Schema.decodeUnknownOption(HqChange)({ ...record, versionsNext }).pipe(
      Option.map((change) => change.versionsNext),
      Option.getOrElse(() => "undecodable"),
    );
  expect([cursor(2), cursor("2")]).toEqual(["2", "2"]);
});
