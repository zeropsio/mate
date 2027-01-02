import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeReviewLook } from "./draftLook.ts";
import { changeSheetVerdict } from "./work/changeSheetWords.ts";
import { mateTaskSourceLabel, type MateTaskSource } from "@t3tools/contracts";
import { HqChange } from "@t3tools/shared/hqChanges";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import {
  baseStandingLiterals as B,
  changeNoticeLiterals,
  readyNoteColleagueLiterals,
  standingLiterals as baseLiterals,
  taskStandingLiterals as T,
} from "./standingLiterals.ts";
import { baseRepairWords, repairRelated } from "./changeAct.ts";
import { changeNumberLabel, changeRow } from "./standingTable.ts";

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
    expect(changeNumberLabel(10, changeRow(answer))).toBe(label);
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | draft && !value.acceptedVersion → draft
it("ZV369: An Accepted change with a newer revision stays a numbered Change while its Draft still supplies the review standing", () => {
  const row = changeRow({ ...standingLiterals.newerWorkAuthor, acceptedVersion: { number: 1 } });
  expect(row).toMatchObject({ draft: true, workKind: "change" });
  expect(changeNumberLabel(12, row)).toBe("Change #12");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | said?.may.map((item) => item.act) → said?.may.toReversed().map((item) => item.act)
it("ZV231: The row keeps the exact presses in the order HQ offers them so Drop stays after the offered action", () => {
  for (const name of names) {
    const answer = standingLiterals[name];
    expect(changeRow(answer)?.presses, name).toEqual("may" in answer ? answer.may : []);
  }
  expect(
    changeRow({ ...standingLiterals.ready, may: ["accept", "send-back", "drop", "end-task"] })
      ?.presses,
  ).toEqual(["accept", "send-back", "drop"]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | asks ? "asks" : "quiet" → asks ? "quiet" : "asks"
it("ZV232: A visible standing counts in Needs you only when HQ says it waits on this reader, so two mergers can see the same presses and different counts", () => {
  for (const name of names) {
    if (withoutTone.has(name)) continue;
    const answer = standingLiterals[name];
    expect(changeRow(answer)?.tone, name).toBe("asks" in answer && answer.asks ? "asks" : "quiet");
  }
});

function remedies(
  answer: Pick<HqChange, "base" | "holds" | "mergeRefusal"> &
    Partial<Pick<HqChange, "standing" | "may">>,
  word: string,
  reason?: string,
  asks = true,
) {
  const offers = (answer.may ?? []).filter((act) => act !== "end-task");
  const change = {
    ...changeNoticeLiterals.accepted,
    ...answer,
    said: {
      ...handOffers(...offers),
      now: { ...now, word },
      facts: {
        side: answer.standing?.draft ? "draft" : "change",
        related: B.layout.number,
        ...(reason && { reason }),
      },
    },
  };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, asks), {
    canViewBase: true,
    conflictCount: 0,
    mateName: "Mate",
    nameOf: () => undefined,
    now: 0,
    clock: () => "",
    parts: [],
    relatedChange: () => ({ title: "Base", mateProjectId: change.mateProjectId }),
  });
  expect(sheet.buttons.map(({ press }) => press)).toEqual(offers.filter((act) => act !== "review"));
  return sheet.basePresses.map(({ press }) => press);
}

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | offer === "remove_work" → offer === "remove"
it("ZV514: A change HQ did not merge carries the keep-work and remove-work recoveries HQ offers on its refusal, each naming every change HQ lists, and none where HQ offers none; breaks: the author has no way to recover the dropped work HQ named", () => {
  const dropped = { reason: "held_work_dropped", changes: [7, 9] };
  const offered = { ...dropped, offers: ["keep_work", "remove_work"] };
  expect(remedies({ mergeRefusal: offered }, "not-merged", dropped.reason)).toEqual([
    { kind: "keep-work", numbers: [7, 9] },
    { kind: "remove-work", numbers: [7, 9] },
  ]);
  expect(remedies({ mergeRefusal: dropped }, "not-merged", dropped.reason)).toEqual([]);
  expect(remedies({ mergeRefusal: offered }, "not-merged", dropped.reason, false)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | now.word === "waits-base" → now.word === "base-first"
it("ZV308: A change waiting to merge behind its base offers View of the base to each reader and only the Drop HQ offers; breaks: a merger is sent to the wrong change or offered Merge too soon", () => {
  for (const asks of [true, false])
    expect(remedies(B.baseFirst, "waits-base", undefined, asks)).toEqual([
      { kind: "view-base", number: B.layout.number },
    ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | base?.behind && now.word !== "base-not-accepted" → base?.behind
it("ZV309: A draft on a base still waiting to be accepted has no repair or Accept press; breaks: the author is offered a repair while its base draft waits", () => {
  expect(
    remedies(
      { ...B.baseNotAccepted, base: B.baseNewer.base },
      "base-not-accepted",
      "base_not_accepted",
    ),
  ).toEqual([{ kind: "view-base", number: B.layout.number }]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | { kind: "keep-base-work", number }, → { kind: "take-out-base-work", number },
it("ZV310: A dropped base offers its Mate's reader both ways to repair the child and follows HQ for Drop; breaks: the reader cannot choose to keep the dropped base's work", () => {
  for (const child of [B.draftBaseDropped, B.changeBaseDropped]) {
    expect(remedies(child, "base-dropped", "base_dropped")).toEqual([
      { kind: "keep-base-work", number: B.layout.number },
      { kind: "take-out-base-work", number: B.layout.number },
    ]);
    expect(remedies(child, "base-dropped", "base_dropped", false)).toEqual([]);
  }
});

// witness: packages/client-runtime/src/zerops/baseNote.ts | admitted === "none" → admitted === "base"
it("ZV311: A blocked draft holding other work offers a choice about every unadmitted change to its Mate's reader, and keeping it as one names them all; breaks: the repair uses another change, names only the first held Draft, or offers Accept", () => {
  const two = {
    ...B.holdsOtherWork,
    holds: [...B.holdsOtherWork.holds, { number: 9, admitted: "none" as const }],
  };
  const both = [B.layout.number, 9];
  expect(remedies(two, "holds-other-work", "holds_other_work")).toEqual([
    { kind: "keep-held-work", numbers: both },
    { kind: "take-out-held-work", numbers: both },
  ]);
  const related = repairRelated({ kind: "keep-held-work", numbers: both }, () => undefined);
  expect(baseRepairWords("keep-held-work", "Mate", "#7", related).prompt).toContain(
    `combines #${B.layout.number} and #9, together with every Draft it already combines`,
  );
  expect(remedies(two, "holds-other-work", "holds_other_work", false)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | { kind: "bring-base-in", number: base.number } → { kind: "keep-base-work", number: base.number }
it("ZV312: A newer accepted base version offers to bring it in alongside HQ's ordinary draft presses; breaks: the Mate is asked to choose a new base", () => {
  expect(remedies(B.baseNewer, "ready")).toEqual([
    { kind: "bring-base-in", number: B.layout.number },
  ]);
  expect(remedies(B.baseNewer, "ready", undefined, false)).toEqual([]);
});

const decodeChange = Schema.decodeUnknownSync(HqChange);

function expectSourceNamed(source: MateTaskSource) {
  const label = mateTaskSourceLabel(source);
  const row = changeRow({ ...T.mergeableMerger, task: { ...T.mergeableMerger.task, source } });
  expect(row?.taskWords).toBe(`task from ${label}`);
}

// witness: packages/client-runtime/src/zerops/standingTable.ts | said?.may.map((item) => item.act) → said?.may.toReversed().map((item) => item.act)
it("ZV336: HQ asks the merger to review an automated Mate's accepted task; breaks: the accepted task disappears from the merger's waiting list.", () => {
  expect(changeRow(T.mergeableMerger)).toMatchObject({
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | asks ? "asks" : "quiet" → task || asks ? "asks" : "quiet"
it("ZV337: An automated Mate's accepted task stays quiet when HQ does not ask the reader; breaks: every teammate gets a merger's waiting row.", () => {
  expect(changeRow(T.mergeableReader)).toMatchObject({ tone: "quiet", presses: ["review"] });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | said?.may.map((item) => item.act) → said?.may.toReversed().map((item) => item.act)
it("ZV338: A rule-stopped automated draft keeps HQ's Try again before Accept and Drop; breaks: the merger loses the recovery press.", () => {
  expect(changeRow(T.ruleStopped)).toMatchObject({
    tone: "asks",
    presses: ["try-again", "accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | said?.may.map((item) => item.act) → said?.may.toReversed().map((item) => item.act)
it("ZV339: An automated Mate's first draft or one with automation Off waits with HQ's Accept and Drop; breaks: a merger cannot accept the draft when the rule cannot.", () => {
  expect(changeRow(T.firstVersion)).toMatchObject({
    tone: "asks",
    presses: ["accept", "send-back", "drop"],
  });
  expect(changeRow(T.automaticOff)).toMatchObject({
    tone: "asks",
    presses: ["accept", "send-back", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | `GitHub issue #${source.number}` → `GitHub issue ${source.repo}`
it("ZV340: An accepted GitHub task names its issue number on the rule line; breaks: a merger cannot identify the issue the change answers.", () => {
  const { source } = T.mergeableMerger.task;
  expect(changeRow(T.mergeableMerger)?.taskWords).toBe(`task from GitHub issue #${source.number}`);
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
  const row = changeRow(decodeChange(unknown));
  expect(row).toMatchObject({
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
  expect(row?.taskWords).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | ...(source && { taskWords: → ...(true && { taskWords:
it("ZV348: A person who takes a task keeps their ordinary change standing and a change of no task names none; breaks: the task link falsely credits the rule.", () => {
  const taken = changeRow(T.taken);
  expect(taken).toMatchObject({ tone: "asks", presses: T.taken.may });

  expect(changeRow(T.withoutTask)?.taskWords).toBeUndefined();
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
