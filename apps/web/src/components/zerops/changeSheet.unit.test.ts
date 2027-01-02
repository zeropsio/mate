import {
  handOffers,
  handDecline,
  now,
  withHandOffers,
} from "@t3tools/shared/__fixtures__/changeOffers";
import { waitingRowOf } from "../../zerops/waitingRow";
import { mergeAskedOf } from "../../zerops/waiting.logic";
import { HqNavigationAsk } from "@t3tools/shared/hqStream";

import { actOnBasePress, changeStandingLine } from "@t3tools/client-runtime/zerops";
import { changeReviewLook, versionHeads } from "@t3tools/client-runtime/zerops/draftLook";
import {
  baseStandingLiterals as B,
  changeNoticeLiterals,
  cutoverPreviewBuild,
  readyNoteColleagueLiterals,
  standingLiterals as S,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { HqChange, type ChangeLink } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";
import { changeSheetVerdict } from "@t3tools/client-runtime/zerops/work/changeSheetWords";

/** A sheet reader's clock in tests: the UTC hour and minute. */
const TEST_CLOCK = (iso: string): string => iso.slice(11, 16);

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | title: display.label, → title: display.line,
it("MN520: The sheet and strip name each open standing with the same word.", () => {
  const L = { ...S, ...readyNoteColleagueLiterals };
  type Name = {
    [K in keyof typeof L]: (typeof L)[K] extends { readonly standing: unknown } ? K : never;
  }[keyof typeof L];
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const read = Schema.decodeUnknownSync(HqChange);
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const titles = (answer: (typeof L)[Name], previewBuild?: typeof cutoverPreviewBuild) => {
    const { standing } = answer;
    // A setup change has no Draft side: HQ sends it no accepted version.
    const setup = "repos" in answer && answer.repos.some(({ repo }) => repo === RECIPE_REPO);
    const change = read({
      ...record,
      ...(standing.change == null || setup ? {} : { acceptedVersion }),
      ...(standing.draft == null
        ? {}
        : {
            revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
          }),
      ...answer,
      ...(previewBuild === undefined ? {} : { previewBuild }),
    });
    const line = changeStandingLine(change, { ...reader, clock: (iso: string) => iso });
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: reader.mateName,
      nameOf: reader.person,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: reader.userId,
    });

    return { sheet: sheet.title, strip: line!.step.word };
  };
  for (const [name, answer] of Object.entries(L)) {
    if (["merged", "dropped"].includes(answer.standing.change?.kind ?? "")) continue;
    const { sheet, strip } = titles(answer);
    expect(sheet, name).toBe(strip);
  }
  expect(titles(S.rebuildFailedAcceptAgain, cutoverPreviewBuild).sheet).toBe(
    "Not on the Preview yet",
  );
});
// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | related(n)?.mateProjectId === change.mateProjectId → related(n) !== undefined
it("MN-HELD-ONE: A Draft holding work it was not started from names that problem in its sheet's title, and offers Keep it as one Draft only where the held Draft is its own Mate's open change, which HQ alone combines; another Mate's gets Rebuild without and the reason; breaks: a person presses Keep it as one Draft and HQ refuses combine_not_own", () => {
  const { acceptedVersion: _a, versions: _v, ...record } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...B.holdsOtherWork,
    said: {
      ...withHandOffers(B.holdsOtherWork).said,
      now: { ...now, word: "holds-other-work" },
      facts: { side: "draft", reason: "holds_other_work", related: B.layout.number },
    },
    repos: record.repos,
  });
  const sheetOf = (mateProjectId: string) =>
    changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id) => (id === "u-sam" ? "Sam R." : undefined),
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      relatedChange: (number) =>
        number === B.layout.number
          ? { title: "Layout", authorUserId: "u-sam", mateProjectId }
          : undefined,
      viewerId: "dana",
    });
  const own = sheetOf(change.mateProjectId);
  expect(own.title).toBe(`Contains #${B.layout.number} "Layout", not started from it`);
  expect(own.basePresses.map(({ label }) => label)).toEqual([
    "Keep it as one Draft",
    'Rebuild without "Layout"',
  ]);
  const other = sheetOf("another-mate");
  expect(other.title).toBe(own.title);
  expect(other.body).toBe(
    "It can't be combined with Sam R.'s Draft. Wren can rebuild it without that work.",
  );
  expect(other.basePresses.map(({ label }) => label)).toEqual(['Rebuild without "Layout"']);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | (facts.repos?.length ?? 0) > 1 && `In ${repo}.` → false
it("MN-SHEETCLASH: A Draft that clashes with the merged code says so in its sheet, in which repositories where it touches several, and a Draft that does not says nothing of it; breaks: a person opens a Draft that cannot land and reads only that it is ready to accept", () => {
  const change = {
    ...changeNoticeLiterals.accepted,
    ...S.ready,
    said: {
      ...handOffers("accept", "send-back"),
      now: { ...now, word: "clash-people" },
      facts: { side: "draft", repos: ["api", "web"] },
    },
    next: { who: ["reader"], move: "review" },
  } as const;
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: "Mate",
    nameOf: () => undefined,
    viewerId: "reader",
    clock: TEST_CLOCK,
    now: 0,
    parts: [],
  });
  expect(verdict).toMatchObject({ title: "Clashes with merged code", body: "In api and web." });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | if (beside) notes.push(beside.line); → void beside;
it("MN-SHEETBOTH: A newer Draft over an accepted version that clashes says its own clash alone in its sheet, where it clashes and that its Mate has yet to pick it up, and nothing of a clash it settled; breaks: a person opens it and reads only Ready to accept, or that a Draft ready to land clashes", () => {
  const change = {
    ...changeNoticeLiterals.accepted,
    repos: ["web", "api"].map((repo) => ({ ...changeNoticeLiterals.accepted.repos[0]!, repo })),
    said: {
      ...S.ready.said,
      beside: { ...now, word: "clash-mate" },
      besideFacts: { side: "change", repos: ["api"] },
    },
  };
  const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: "Mate",
    nameOf: () => undefined,
    clock: TEST_CLOCK,
    now: 0,
    parts: [],
  });
  expect(verdict.body).toBe(S.ready.said.now.line);
  expect(verdict.notes).toEqual(["Mate is fixing a clash. Then it’s checked again.", "In api."]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "clash-asks": → case "other":
it("MN-SHEETTURN: A clash of an accepted version says once in its sheet that its Mate brings main in, and beside the press that asks the Mate again it orders nothing else; breaks: its author reads Ask Wren to fix it and Review it as two different next steps", () => {
  for (const [word, line] of [
    ["clash-asks", "Mate waits for an answer."],
    ["clash-mate", "Then it’s checked again."],
  ] as const) {
    const change = {
      ...changeNoticeLiterals.accepted,
      said: { ...S.conflictAuthor.said, now: { ...now, word } },
    };
    const verdict = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Mate",
      nameOf: () => undefined,
      clock: TEST_CLOCK,
      now: 0,
      parts: [],
    });
    expect(verdict.body).toBe(line);
    expect(verdict.notes).not.toContain(line);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | display.word !== "queued" → true
it("MN-QUEUED-ONCE: A check queued for its build is said once, by the moment's running check, while one waiting on its offline Mate also says why under it; breaks: the sheet repeats Checking and Putting it on the Preview beneath the check already running", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const read = Schema.decodeUnknownSync(HqChange);
  const {
    reason: _reason,
    version: _version,
    ...queuedBuild
  } = { ...cutoverPreviewBuild, origin: "accept" };
  const speaks = (
    answer: typeof S.acceptingBuilding | typeof S.acceptingOffline,
    state: string,
  ) => {
    const change = read({
      ...record,
      revision: { heads: { web: "a".repeat(40) }, text: "draft-text", state: "ready" },
      ...answer,
      previewBuild: {
        ...queuedBuild,
        state,
        check: {
          says: { ...now, word: answer === S.acceptingOffline ? "mate_offline" : "queued" },
          reason: answer === S.acceptingOffline ? "queued" : "waiting",
          done: null,
          total: null,
        },
      },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: (id: string) => id,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).speaks;
  };
  expect([speaks(S.acceptingBuilding, "queued"), speaks(S.acceptingOffline, "queued")]).toEqual([
    false,
    true,
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | receipt?.cell !== "setup-merged" → true
it("MN-SETUP-MERGED: A merged setup change says Merged once, by the step that says when, and its sheet says nothing more under it; breaks: the sheet repeats Merged and Merged 4 minutes ago under the step that already says it merged", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...S.mergedInMate,
    repos: S.mergeWaitsSetup.repos,
    state: "merged",
    mergedAt: "2026-01-15T08:26:00.000Z",
  });
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: reader.mateName,
    nameOf: reader.person,
    now: Date.parse("2026-01-15T08:30:00Z"),
    clock: TEST_CLOCK,
    parts: [],
    viewerId: reader.userId,
  });
  expect({
    cell: changeStandingLine(change, { ...reader, clock: TEST_CLOCK })?.step.cell,
    speaks: sheet.speaks,
  }).toEqual({ cell: "setup-merged", speaks: false });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | receipt?.cell === "M20" → false
it("MN-PUTLIVE-STOPPED: The sheet of a merged change whose Merge and put live stopped says why under its title; breaks: a person who asked to put it live opens the change and reads nothing but Merged", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...record
  } = changeNoticeLiterals.accepted;
  const change = Schema.decodeUnknownSync(HqChange)({
    ...record,
    ...S.mergedInMate,
    work: {
      key: "c:25",
      title: "Postcards",
      state: "merged",
      stands: null,
      goal: { step: "stopped", tag: null, end: "needs_review" },
    },
    state: "merged",
    mergedAt: "2026-01-15T08:26:00.000Z",
  });
  const reader = { mateName: "Wren", userId: "dana", person: (id: string) => id };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
    canViewBase: true,
    conflictCount: 0,
    mateName: reader.mateName,
    nameOf: reader.person,
    now: Date.parse("2026-01-15T08:30:00Z"),
    clock: TEST_CLOCK,
    parts: [],
    viewerId: reader.userId,
  });
  expect([sheet.speaks, sheet.body]).toEqual([
    true,
    "It didn’t go live by itself: its release waits for a person’s review.",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "mergeable": → case "other":
it("MN338: The sheet credits the selected version's recorded acceptor after a hand-over and uses You only for that person; breaks: a version is credited to the current author or an unrecorded acceptor", () => {
  const { accepted } = changeNoticeLiterals;
  const version = accepted.acceptedVersion;
  const read = Schema.decodeSync(HqChange);
  const names: Readonly<Record<string, string>> = { lee: "Lee", dana: "Dana" };
  const verdict = (
    authorUserId: string | null,
    viewerId: string,
    acceptedVersion: NonNullable<HqChange["acceptedVersion"]>,
  ) => {
    const change = read({
      ...accepted,
      ...(viewerId === "lee" ? S.mergeableAutomatedMate : S.mergeableReader),
      said: {
        ...S.mergeableReader.said,
        now: { ...now, word: "mergeable", line: "Checked." },
        facts: {
          side: "change",
          ...(acceptedVersion.acceptedBy && { by: acceptedVersion.acceptedBy }),
        },
      },
      authorUserId,
      acceptedVersion,
    });
    return changeSheetVerdict(
      change,
      changeReviewLook(change, undefined, authorUserId === viewerId),
      {
        canViewBase: true,
        conflictCount: 0,
        mateName: "Wren",
        nameOf: (id) => names[id],
        now: Date.parse("2026-01-15T08:30:00Z"),
        clock: TEST_CLOCK,
        parts: [],
        viewerId,
      },
    );
  };
  const acceptedByLee = { ...version, acceptedBy: "lee" };
  expect(verdict(null, "lee", acceptedByLee).body).toContain("You accepted it");
  expect(verdict(null, "sam", acceptedByLee).body).toContain("Lee accepted it");
  expect(verdict("dana", "dana", acceptedByLee).body).toContain("Lee accepted it");
  expect(verdict("dana", "dana", version).body).not.toContain("accepted");
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | facts.side === "draft" ? ("Draft" as const) : ("Change" as const) → look.draft ? ("Draft" as const) : ("Change" as const)
it("MN224: A sheet that offers Accept calls its work a draft and a blocked one opens its base", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const { base, number, title } = B.baseNotAccepted;
  const draft = {
    ...record,
    number,
    title,
    base,
    revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
  } as const;
  const blocked = { ...draft, ...S.blockedBaseNotAccepted };
  const blockedReader = { ...blocked, asks: false, may: [] };
  const cutover = { ...record, acceptedVersion, previewBuild: cutoverPreviewBuild };
  const baseLink = { appId: "app", number: 6 };
  const repairs = ["keep-base-work", "take-out-base-work", "drop"] as const;
  const rows = [
    {
      change: blocked,
      word: "blocked",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base", "drop"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      word: "blocked",
      author: false,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      word: "blocked",
      author: false,
      baseVisible: false,
      heading: "Draft",
      work: undefined,
      presses: [],
      opens: [],
    },
    {
      change: { ...draft, ...S.blockedBaseDropped },
      word: "blocked",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: "draft",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...record, number, title, base, ...S.baseDropped, acceptedVersion },
      word: "base-dropped",
      author: true,
      baseVisible: true,
      heading: "Change",
      work: "change",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedAcceptAgain },
      word: "never-checked",
      author: true,
      baseVisible: false,
      heading: "Draft",
      work: "draft",
      presses: ["accept", "drop"],
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedReader },
      word: "never-checked",
      author: false,
      baseVisible: false,
      heading: "Change",
      work: "change",
      presses: [],
      opens: [],
    },
  ] as const;

  for (const row of rows) {
    const relatedChange = (number: number) =>
      row.baseVisible && number === B.layout.number ? B.layout : undefined;
    const look = changeReviewLook(row.change, undefined, row.author);
    const offered = withHandOffers(row.change);
    const reason = row.work === undefined ? "base_not_accepted" : "base_dropped";
    const side =
      row.change.standing.draft || offered.said.may.some(({ act }) => act === "accept")
        ? "draft"
        : "change";
    const said = {
      ...offered.said,
      now: {
        ...offered.said.now,
        word: row.word === "never-checked" ? "never-checked" : reason.replaceAll("_", "-"),
      },
      facts:
        row.word === "never-checked"
          ? { side }
          : { side, reason, ...(row.baseVisible && { related: base.number }) },
    };
    const sheet = changeSheetVerdict({ ...offered, said }, look, {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      relatedChange,
      viewerId: row.author ? "dana" : "sam",
    });
    expect(sheet.reading?.now.word).toBe(said.now.word);
    expect(sheet.kindLabel, row.word).toBe(row.heading);
    if (!row.baseVisible) expect(sheet.body).not.toContain(`#${base.number}`);
    expect([
      ...sheet.basePresses.map(({ press }) => press.kind),
      ...sheet.writes.map(({ press }) => press),
    ]).toEqual(row.presses);

    const opened: ChangeLink[] = [];
    for (const { press } of sheet.basePresses) {
      if (press.kind !== "view-base") continue;
      actOnBasePress(row.change, press, {
        mate: "Wren",
        title: look.title,
        titleOf: (number) => relatedChange(number)?.title,
        view: (link) => opened.push(link),
        askMate: () => {
          throw new Error("Reviewing a base should only open its sheet");
        },
      });
    }
    expect(opened).toEqual(row.opens);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | firstAccept === "accept-merge" → firstAccept === "accept"
it("MN243: The work sheet's Accept under Now presses the first Accept HQ offers, and plain Accept reads Accept only where Accept and merge comes first; breaks: the Accept under Now and Accept only invert against HQ's order", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const draft = {
    ...record,
    revision: { heads: versionHeads(acceptedVersion), text: "draft-text", state: "ready" },
  } as const;
  const rows = [
    { answer: S.readyMergeFirst, first: "accept-merge", label: "Accept only" },
    { answer: S.readyAcceptFirst, first: "accept", label: "Accept" },
    { answer: S.failed, first: "accept", label: "Check again" },
  ] as const;
  for (const { answer, first, label } of rows) {
    const offered = withHandOffers(answer);
    const change = {
      ...draft,
      ...offered,
      said: { ...offered.said, now: { ...offered.said.now, word: answer.said.now.word } },
    };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    });
    const accept = sheet.writes.find(({ press }) => press === "accept");
    expect([sheet.writes.map(({ press }) => press), sheet.firstAccept, accept?.label]).toEqual([
      answer.may,
      first,
      label,
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | notes.push(PREVIEW_BUILD_MAY_FINISH); → notes.push("");
it("MN-STOPNOTE: A stopped accept says in the sheet's notes, which its moment never hides, that a build already started may still finish; breaks: after Stop the sheet offers Accept again and holds back that the build goes on", () => {
  const change = { ...changeNoticeLiterals.accepted, ...S.readyStopped };
  const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, false), {
    canViewBase: true,
    conflictCount: 0,
    mateName: "Wren",
    nameOf: () => undefined,
    now: Date.parse(change.updatedAt),
    clock: TEST_CLOCK,
    parts: [],
  });
  expect(sheet.notes).toEqual(["A build already started may still finish."]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | notes.push(check.says.line); → notes.push("");
it("MN-NOTCHECKED: The sheet of a Draft whose check could not be done gives HQ's reason, in words where HQ gives a code, also over an accepted version; breaks: a person accepts it again without knowing what did not answer", () => {
  const {
    acceptedVersion: _accepted,
    versions: _versions,
    ...draft
  } = changeNoticeLiterals.accepted;
  const { reason: _reason, version: _v, check: _check, ...unsaid } = cutoverPreviewBuild;
  const notes = (reason: string | undefined, over: object = draft, standing: object = {}) => {
    const change = Schema.decodeUnknownSync(HqChange)({
      ...over,
      ...S.readyCouldNotBuild,
      standing: { ...S.readyCouldNotBuild.standing, ...standing },
      previewBuild: {
        ...unsaid,
        origin: "accept",
        state: "unavailable",
        ...(reason === undefined
          ? {}
          : {
              reason,
              check: {
                says: { ...now, word: "not_checked", line: "A Preview stage did not answer." },
                reason,
                total: null,
                done: null,
              },
            }),
      },
    });
    return changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse("2026-01-15T08:30:00Z"),
      clock: TEST_CLOCK,
      parts: [],
      viewerId: "dana",
    }).notes;
  };
  expect(notes("a Preview stage did not answer")).toEqual(["A Preview stage did not answer."]);
  expect(notes("not_taken")).toEqual(["Wren didn’t take it in two hours."]);
  expect(notes("no_report")).toEqual(["Wren stopped reporting."]);
  expect(notes(undefined)).toEqual([]);
  expect(
    notes("no_report", changeNoticeLiterals.accepted, { change: { kind: "newer-work" } }),
  ).toEqual(["Wren stopped reporting."]);
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | const offered = changeButtons(change, look, context); → const offered = changeButtons({ ...change, ...(watching && { said: { ...change.said!, may: [] } }) }, look, context);
it("MN244: A watcher gets the change presses HQ offers even when they cannot write in the conversation", () => {
  for (const [answer, expected] of [
    [S.mergeableOtherMerger, ["merge", "drop"]],
    [S.mergeableReader, []],
  ] as const) {
    const change = { ...changeNoticeLiterals.accepted, ...withHandOffers(answer) };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, false), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(change.updatedAt),
      clock: TEST_CLOCK,
      parts: [],
      watching: true,
    });
    expect(sheet.writes.map(({ press }) => press)).toEqual(expected);
  }
});

// witness: apps/web/src/zerops/waitingRow.ts | decline: item.ask.decline → decline: undefined
it("MN-DECLINE: Two recipients each decline only the ask they saw in Needs you.", () => {
  const rows = ["first", "second", "again"].map((basis) =>
    mergeAskedOf(
      waitingRowOf(
        {
          kind: "work",
          appId: "app",
          sourceKey: "c:2",
          projectId: null,
          ask: Schema.decodeUnknownSync(HqNavigationAsk)(handDecline(basis)),
          by: { called: "A", avatarUrl: null },
        },
        {
          mates: new Map(),
          crews: new Map(),
          sharedAccounts: new Set(),
          appNames: new Map(),
          faceOf: () => {
            throw new Error("Missing Mate");
          },
        },
      ),
    ),
  );
  expect(rows.map((row) => row?.decline?.basis)).toEqual(["first", "second", "again"]);
});
