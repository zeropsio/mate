import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { HqChange, HqChangeComment } from "@t3tools/shared/hqChanges";
import { conversationRows } from "./changeConversation.ts";
import { changeNoticeRows } from "./changeNotices.ts";
import {
  changeNoticeLiterals as N,
  discussionLiterals as D,
  standingLiterals as L,
  taskStandingLiterals as T,
} from "./standingLiterals.ts";
import { standingRow } from "./standingTable.ts";

const acceptance = { key: "app:web#1:accepted:1", phraseKey: "accepted" } as const;

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (accepted.reason === "on GitHub") { → if (accepted.reason === "on GitHub" && author) {
it("ZV280: Every reader sees Acceptance, Merge and GitHub close facts for an admitted change; breaks: a teammate misses a landing or the chat credits someone else's Merge to them.", () => {
  for (const [reader, merged, closed] of [
    [
      "dana",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "your-change-closed-on-github" },
    ],
    ["ada", { phraseKey: "merged-by-you" }, { phraseKey: "closed-on-github", authorId: "dana" }],
    [
      "sam",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "closed-on-github", authorId: "dana" },
    ],
    [
      "lee",
      { phraseKey: "merged-by-person", personId: "ada" },
      { phraseKey: "closed-on-github", authorId: "dana" },
    ],
  ] as const) {
    expect(changeNoticeRows([N.merged], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:merged", ...merged },
    ]);
    expect(changeNoticeRows([N.mergedOnGitHub], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:merged", phraseKey: "merged-on-github" },
    ]);
    expect(changeNoticeRows([N.closedOnGitHub], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:closed", ...closed },
    ]);
  }
  expect(changeNoticeRows([N.accepted], "mate", "dana")).toMatchObject([
    { ...acceptance, mergeHint: { kind: "ready" } },
  ]);
  expect(
    changeNoticeRows(
      [{ ...N.accepted, ...L.mergeableAuthorMayAsk, mergeCandidates: ["ada", "sam"] }],
      "mate",
      "dana",
    ),
  ).toMatchObject([{ ...acceptance, mergeHint: { kind: "candidates", userIds: ["ada", "sam"] } }]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const key = `${prefix}:${fact}`; → const key = `${prefix}:${fact}:${rows.size}`;
it("ZV281: A replay keeps the same notice keys after more facts arrive; breaks: the chat says the same Acceptance or Merge again on reconnect.", () => {
  const one = changeNoticeRows([N.merged], "mate", "dana");
  expect(one.map((row) => row.key)).toEqual(["app:web#1:accepted:1", "app:web#1:merged"]);
  expect(changeNoticeRows([N.merged, N.merged], "mate", "dana")).toEqual(one);
  expect(
    changeNoticeRows([N.accepted, N.merged, N.accepted], "mate", "dana").map((row) => row.key),
  ).toEqual(one.map((row) => row.key));
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) continue; → if (change.repo === RECIPE_REPO) continue;
it("ZV282: A conversation can only show notices from its own reader-visible HQ changes; breaks: another Mate's change or a change the reader no longer sees appears in the chat.", () => {
  const anotherMate = { ...N.merged, mateProjectId: "another-mate" };
  const visible = changeNoticeRows([N.merged, anotherMate], "mate", "dana");
  expect(visible.map((row) => row.changeRef.number)).toEqual([1, 1]);
  expect(changeNoticeRows([anotherMate], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([], "mate", "dana")).toEqual([]);
  expect(changeNoticeRows(undefined, "mate", "dana")).toEqual([]);
  expect(changeNoticeRows([{ ...N.merged, ...L.unknownChange }], "mate", "dana")).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | const recipient = asked.userId === readerId; → const recipient = change.may?.includes("merge");
it("ZV283: A named ask has one shared key and wording for its author, its recipient and other readers; breaks: a teammate misses an ask or is told to merge work assigned to someone else.", () => {
  for (const [reader, standing, phraseKey, mergeHint] of [
    ["dana", L.mergeableAuthorHasAsked, "asked-by-you", undefined],
    ["ada", L.mergeableMergerAsked, "asks-you", { kind: "ready" }],
    ["sam", L.mergeableOtherMerger, "asked-by-person", { kind: "ready" }],
    ["lee", L.mergeableReader, "asked-by-person", undefined],
  ] as const) {
    expect(changeNoticeRows([{ ...N.asked, ...standing }], "mate", reader)).toMatchObject([
      { ...acceptance, mergeHint },
      {
        key: "app:web#1:ask:2026-01-15T08:14:00.000Z",
        phraseKey,
        authorId: "dana",
        recipientId: "ada",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `not-merged:${merge.id}`, → `not-merged:${merge.version}`,
it("ZV284: A later Acceptance, a replaced ask and a second refused Merge each introduce one fact key; breaks: another action on the same change is swallowed or a replay makes another row.", () => {
  const keys = (values: ReadonlyArray<HqChange>) =>
    changeNoticeRows(values, "mate", "dana").map((row) => row.key);
  for (const [earlier, later, nextKey] of [
    [N.accepted, N.laterVersion, "app:web#1:accepted:2"],
    [N.asked, N.askedAgain, "app:web#1:ask:2026-01-15T08:15:00.000Z"],
    [N.refused, N.refusedAgain, "app:web#1:not-merged:merge-refused-2"],
  ] as const) {
    const firstKeys = keys([earlier]);
    expect(firstKeys).not.toContain(nextKey);
    expect(keys([later]).filter((key) => !firstKeys.includes(key))).toEqual([nextKey]);
    expect(keys([earlier, later, earlier, later])).toEqual([...firstKeys, nextKey]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | previous === "accepted-by-your-setting" || → previous === "accepted" ||
it("ZV285: An automatic Acceptance or Merge uses a rule phrase on the same key for each reader; breaks: a replay repeats the action or loses its rule attribution.", () => {
  const automaticMerge = Schema.decodeSync(HqChange)(N.mergedByRule);
  for (const [reader, phraseKey] of [
    ["dana", "accepted-by-your-setting"],
    ["ada", "accepted-by-rule"],
    ["sam", "accepted-by-rule"],
    ["lee", "accepted-by-rule"],
  ] as const) {
    expect(changeNoticeRows([N.acceptedByRule, N.accepted], "mate", reader)).toMatchObject([
      { ...acceptance, phraseKey },
    ]);
    expect(changeNoticeRows([automaticMerge, N.merged], "mate", reader)).toMatchObject([
      acceptance,
      { key: "app:web#1:merged", phraseKey: "merged-by-rule" },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | phraseKey: change.asks ? "not-merged" : "automatic-merge-ended", → phraseKey: change.may?.includes("merge") ? "not-merged" : "automatic-merge-ended",
it("ZV286: A refused automatic Merge has a shared key and reason while HQ names who it waits on; breaks: another eligible merger is addressed or an unknown reason loses the notice.", () => {
  for (const [reason, reasonKey] of [
    ["conflict", "conflict"],
    ["refused", "refused"],
    ["check failed", "check-failed"],
    ["no right", "no-right"],
    ["turned off", "turned-off"],
    ["not now", "not-now"],
    ["future reason", undefined],
  ] as const) {
    for (const [reader, { may, asks }, phraseKey] of [
      ["dana", L.notMergedAuthor, "not-merged"],
      ["ada", L.notMergedRefusedMerger, "not-merged"],
      ["sam", L.notMergedOtherMerger, "automatic-merge-ended"],
      ["lee", L.mergeableReader, "automatic-merge-ended"],
    ] as const) {
      const value = {
        ...N.refused,
        may,
        asks,
        standing: { draft: null, change: { kind: "not-merged", reason } },
      } satisfies HqChange;
      expect(changeNoticeRows([value], "mate", reader)).toMatchObject([
        acceptance,
        { key: "app:web#1:not-merged:merge-refused-1", phraseKey, reasonKey },
      ]);
    }
  }
  const withoutReceipt = { ...N.accepted, standing: N.refused.standing, asks: true };
  expect(changeNoticeRows([withoutReceipt], "mate", "dana")).toMatchObject([acceptance]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | accepted.kind !== "sending"; → accepted.kind !== "conflict";
it("ZV287: Every reader sees a pull request open and update for published Accepted versions; breaks: the chat claims GitHub has code that was accepted on the Preview but is still sending.", () => {
  const opened = { key: "app:web#1:pr:358:opened", phraseKey: "pr-opened", pullNumber: 358 };
  const later = { key: "app:web#1:accepted:2", phraseKey: "version-accepted" };
  for (const [reader, phraseKey] of [
    ["dana", "pr-updated-for-author"],
    ["ada", "pr-updated"],
    ["sam", "pr-updated"],
    ["lee", "pr-updated"],
  ] as const) {
    expect(changeNoticeRows([N.pullOpened], "mate", reader)).toMatchObject([acceptance, opened]);
    expect(changeNoticeRows([N.pullUpdated], "mate", reader)).toMatchObject([
      acceptance,
      opened,
      later,
      { key: "app:web#1:pr:358:updated:2", phraseKey, pullNumber: 358 },
    ]);
    expect(
      changeNoticeRows([{ ...N.pullUpdated, ...L.sendingPending }], "mate", reader),
    ).toMatchObject([acceptance, opened, later]);
  }
});

function standingWithSource(source: NonNullable<HqChange["task"]>["source"]) {
  return standingRow({ ...T.mergeableMerger, task: { ...T.mergeableMerger.task, source } });
}

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks && !(kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV336: HQ asks the merger to review an automated Mate's accepted task; breaks: the accepted task disappears from the merger's waiting list.", () => {
  expect(standingRow(T.mergeableMerger)).toMatchObject({
    phraseKey: "mergeable",
    noteKey: "accepted-by-rule",
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet"; → const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks || (kind === "mergeable" && task) ? "asks" : "quiet";
it("ZV337: An automated Mate's accepted task stays quiet when HQ does not ask the reader; breaks: every teammate gets a merger's waiting row.", () => {
  expect(standingRow(T.mergeableReader)).toMatchObject({ tone: "quiet", presses: ["review"] });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "rule-stopped" && task ? may.filter((press) => press !== "try-again") : may,
it("ZV338: A rule-stopped automated draft keeps HQ's Try again before Accept and Drop; breaks: the merger loses the recovery press.", () => {
  expect(standingRow(T.ruleStopped)).toMatchObject({
    phraseKey: "rule-stopped",
    tone: "asks",
    presses: ["try-again", "accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | presses: may, → presses: kind === "ready" && task ? may.filter((press) => press !== "accept") : may,
it("ZV339: An automated Mate's first draft or one with automation Off waits with HQ's Accept and Drop; breaks: a merger cannot accept the draft when the rule cannot.", () => {
  expect(standingRow(T.firstVersion)).toMatchObject({
    phraseKey: "ready-first-version",
    tone: "asks",
    presses: ["accept", "drop"],
  });
  expect(standingRow(T.automaticOff)).toMatchObject({
    phraseKey: "ready",
    tone: "asks",
    presses: ["accept", "drop"],
  });
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | `GitHub issue #${source.number}` → `GitHub issue ${source.repo}`
it("ZV340: An accepted GitHub task names its issue number on the rule line; breaks: a merger cannot identify the issue the change answers.", () => {
  const row = standingRow(Schema.decodeUnknownSync(HqChange)(T.mergeableMerger));
  expect(row?.taskWords).toContain("GitHub");
  expect(row?.taskWords).toContain("#12");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "slack-thread") return undefined;
it("ZV341: A Slack task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "slack-thread",
    title: "Improve contrast",
    workspace: "Studio",
    channel: "bugs",
    url: "https://example.org/slack",
    author: null,
  })?.taskWords;
  expect(note).toContain("#bugs");
  expect(note).toContain("Slack");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "discord-thread") return undefined;
it("ZV342: A Discord task's rule line identifies the thread's channel; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "discord-thread",
    title: "Improve contrast",
    server: "Studio",
    channel: "review",
    url: "https://example.org/discord",
    author: null,
  })?.taskWords;
  expect(note).toContain("#review");
  expect(note).toContain("Discord");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "webhook") return undefined;
it("ZV343: A webhook task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "webhook",
    title: "Improve contrast",
    name: "Sentry",
    url: null,
    author: null,
  })?.taskWords;
  expect(note).toContain("Sentry");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "schedule") return undefined;
it("ZV344: A schedule task's rule line identifies the configured name; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "schedule",
    title: "Improve contrast",
    name: "Weekly audit",
  })?.taskWords;
  expect(note).toContain("Weekly audit");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "conversation") return undefined;
it("ZV345: A conversation task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "conversation",
    title: "Improve contrast",
    putBy: "sam",
    mateProjectId: "wren",
    conversationId: "thread-1",
  })?.taskWords;
  expect(note).toContain("conversation");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown" || source.kind === "board") return undefined;
it("ZV346: A Board task's rule line identifies its source kind; breaks: a merger cannot identify where the task came from.", () => {
  const note = standingWithSource({
    kind: "board",
    title: "Improve contrast",
    putBy: "sam",
  })?.taskWords;
  expect(note).toContain("Board");
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (source.kind === "unknown") return undefined; → if (source.kind === "unknown") return source.kind;
it("ZV347: An unfamiliar task source keeps the normal ready-to-merge row without source wording; breaks: a new source kind leaves the merger without a row.", () => {
  const unknown = {
    ...T.mergeableMerger,
    task: { ...T.mergeableMerger.task, source: { kind: "other" } },
  };
  const row = standingRow(Schema.decodeUnknownSync(HqChange)(unknown));
  expect(row).toMatchObject({
    phraseKey: "mergeable",
    tone: "asks",
    presses: ["review", "merge", "drop"],
  });
  expect(row?.taskWords).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | const note = itemNote(item); → const note = kind === "mergeable" && task ? "accepted-by-rule" : itemNote(item);
it("ZV348: A person who takes a task keeps their ordinary change standing and an older HQ answer needs no task source; breaks: the task link falsely credits the rule.", () => {
  const taken = standingRow(T.taken);
  expect(taken).toMatchObject({ phraseKey: "mergeable", tone: "asks", presses: T.taken.may });
  expect(taken?.noteKey).toBeUndefined();
  expect(standingRow(T.withoutTask)).toMatchObject({
    phraseKey: "mergeable",
    noteKey: "accepted-by-rule",
  });
  expect(standingRow(T.withoutTask)?.taskWords).toBeUndefined();
});

const names = {
  nameOf: (id: string) =>
    new Map([
      ["dana", "Dana"],
      ["sam", "Sam R."],
    ]).get(id),
  mateNameOf: (id: string) =>
    new Map([
      ["wren", "Wren"],
      ["pax", "Pax"],
    ]).get(id),
};

// witness: packages/client-runtime/src/zerops/changeConversation.ts | mate: mateName(told.mateProjectId) → mate: mateName(change.mateProjectId)
it("ZV349: A comment names the Mate HQ told, even if the change moves to a different Mate; breaks: the fold credits the wrong handoff.", () => {
  const comment = Schema.decodeUnknownSync(HqChangeComment)(D.toldComment);
  for (const userId of ["dana", "sam"]) {
    const { rows } = conversationRows(
      [comment],
      { ...names, userId },
      { ...D.change, mateProjectId: "pax" },
    );
    expect(rows[0]).toMatchObject({ by: "Sam R.", told: { mate: "Wren" } });
  }
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } } → told === undefined && authorUserId === null ? {} : { told: { mate: mateName(told?.mateProjectId ?? change.mateProjectId) } }
it("ZV350: A colleague's comment without a handoff has no told Mate; breaks: the fold claims delivery before HQ hands over the words.", () => {
  const { rows } = conversationRows([D.pendingComment], { ...names, userId: "dana" }, D.change);
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } } → told === undefined && authorMateProjectId === null ? {} : { told: { mate: mateName(told?.mateProjectId ?? change.mateProjectId) } }
it("ZV351: A Mate reply is credited to that Mate without a handoff; breaks: the Mate's own speech is presented as a message sent to it.", () => {
  const { rows } = conversationRows([D.mateReply], { ...names, userId: "sam" }, D.change);
  expect(rows[0]?.by).toBe("Wren");
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId == null || authorUserId === reader.userId → authorUserId == null || authorUserId !== reader.userId
it("ZV352: A colleague's comment field names the author and the Mate; breaks: the comment leaves the colleague unaware that the author reads it.", () => {
  expect(conversationRows([], { ...names, userId: "sam" }, D.change).field.to).toEqual([
    "Dana",
    "Wren",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId === reader.userId → authorUserId === undefined
it("ZV353: The author addresses their Mate; breaks: the comment field says the author is writing to themselves.", () => {
  expect(conversationRows([], { ...names, userId: "dana" }, D.change).field.to).toEqual(["Wren"]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId == null || authorUserId === reader.userId → authorUserId === reader.userId
it("ZV354: An automated Mate's comment field names that Mate alone; breaks: the field adds a person to a change with no human author.", () => {
  expect(conversationRows([], { ...names, userId: "sam" }, T.mergeableMerger).field.to).toEqual([
    "Pax",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | const rows = comments.map → const rows = comments.filter((comment) => reader.userId === change.authorUserId || comment.authorMateProjectId === null).map
it("ZV355: Authors and colleagues read the same HQ conversation in order, including the Mate's reply; breaks: a colleague cannot read the response to their comment.", () => {
  for (const userId of ["dana", "sam"]) {
    const { rows } = conversationRows(D.comments, { ...names, userId }, D.change);
    expect(rows.map((row) => row.comment)).toEqual(D.comments);
  }
});

const isCommented = (row: ReturnType<typeof changeNoticeRows>[number]) =>
  row.phraseKey === "commented";

// witness: packages/client-runtime/src/zerops/changeNotices.ts | if (comment.told === undefined) continue; → if (comment.told === undefined || readerId === comment.authorUserId) continue;
it("ZV356: The comment notice appears for the author, the commenter and other readers once HQ tells the Mate; breaks: a teammate misses the handoff or sees it before it happens.", () => {
  for (const reader of ["dana", "sam", "ada"]) {
    expect(
      changeNoticeRows([D.change], "wren", reader, () => [D.pendingComment, D.mateReply]).filter(
        isCommented,
      ),
    ).toEqual([]);
    expect(
      changeNoticeRows([D.change], "wren", reader, () => D.comments).filter(isCommented),
    ).toMatchObject([
      {
        phraseKey: "commented",
        at: D.toldComment.told.at,
        personId: "sam",
        toldMateProjectId: "wren",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts | `comment:${comment.id}` → `comment:${comment.told.mateProjectId}`
it("ZV357: Each delivered comment introduces one shared notice key across replays; breaks: a second comment is swallowed or every replay repeats the first.", () => {
  const next = {
    ...D.toldComment,
    id: "another-comment",
    told: { ...D.toldComment.told, at: "2026-01-15T08:15:00.000Z" },
  };
  const first = changeNoticeRows([D.change], "wren", "dana", () => D.comments).filter(isCommented);
  const replay = changeNoticeRows([D.change, D.change], "wren", "dana", () => [
    ...D.comments,
    next,
  ]).filter(isCommented);
  expect(replay.map((row) => row.key)).toEqual([
    first[0]?.key,
    "app:web#1:comment:another-comment",
  ]);
});
