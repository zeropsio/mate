import { actOnBasePress } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  baseStandingLiterals as B,
  changeNoticeLiterals,
  cutoverPreviewBuild,
  standingLiterals as S,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { runVersionLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { HqChange, type ChangeLink } from "@t3tools/shared/hqChanges";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";
import { changeSheetVerdict, reviewRunTarget } from "./review/ZeropsChangeReview.logic";

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | changePastActor(version?.acceptedBy, reader) → changePastActor(authorId ?? undefined, reader)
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
        parts: [],
        viewerId,
      },
    );
  };
  const acceptedByLee = { ...version, acceptedBy: "lee" };
  expect(verdict(null, "lee", acceptedByLee).body).toContain("You accepted this version");
  expect(verdict(null, "sam", acceptedByLee).body).toContain("Lee accepted this version");
  expect(verdict("dana", "dana", acceptedByLee).body).toContain("Lee accepted this version");
  expect(verdict("dana", "dana", version).body).not.toContain("accepted this version");
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | repo: change.repo, → repo: change.title,
it("MN248: The version check and run address the selected change's repository and its accepted tree", () => {
  const { change, version } = runVersionLiterals;
  expect(reviewRunTarget({ ...change, repo: "appdev" }, version)).toEqual({
    repo: "appdev",
    change: change.number,
    version: version.number,
    builtRef: version.builtRef,
    builtTree: version.builtTree,
  });
  expect(reviewRunTarget(change, { ...version, builtTree: null })).toBeUndefined();
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | look.row?.phraseKey === "preview-not-yet" && firstAccept !== undefined → false
it("MN224: A sheet that offers Accept calls its work a draft and a blocked one opens its base", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const { base, number, title } = B.baseNotAccepted;
  const draft = {
    ...record,
    number,
    title,
    base,
    revision: { head: acceptedVersion.head, text: "draft-text", state: "ready" },
  } as const;
  const blocked = { ...draft, ...S.blockedBaseNotAccepted };
  const blockedReader = { ...blocked, asks: false, may: [] };
  const cutover = { ...record, acceptedVersion, previewBuild: cutoverPreviewBuild };
  const baseLink = { appId: "app", repo: "web", number: 6 };
  const repairs = ["keep-base-work", "take-out-base-work", "drop"] as const;
  const rows = [
    {
      change: blocked,
      phrase: "blocked-base-not-accepted",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base", "drop"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      phrase: "blocked-base-not-accepted",
      author: false,
      baseVisible: true,
      heading: "Draft",
      work: undefined,
      presses: ["view-base"],
      opens: [baseLink],
    },
    {
      change: blockedReader,
      phrase: "blocked-base-not-accepted",
      author: false,
      baseVisible: false,
      heading: "Draft",
      work: undefined,
      presses: [],
      opens: [],
    },
    {
      change: { ...draft, ...S.blockedBaseDropped },
      phrase: "blocked-base-dropped",
      author: true,
      baseVisible: true,
      heading: "Draft",
      work: "draft",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...record, number, title, base, ...S.baseDropped, acceptedVersion },
      phrase: "base-dropped",
      author: true,
      baseVisible: true,
      heading: "Change",
      work: "change",
      presses: repairs,
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedAcceptAgain },
      phrase: "preview-not-yet",
      author: true,
      baseVisible: false,
      heading: "Draft",
      work: "draft",
      presses: ["accept", "drop"],
      opens: [],
    },
    {
      change: { ...cutover, ...S.rebuildFailedReader },
      phrase: "preview-not-yet",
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
    expect(look.row?.phraseKey).toBe(row.phrase);
    const sheet = changeSheetVerdict(row.change, look, {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
      parts: [],
      relatedChange,
      viewerId: row.author ? "dana" : "sam",
    });
    expect(sheet.kindLabel, row.phrase).toBe(row.heading);
    expect(sheet.body.match(/\b(?:draft|change)\b/u)?.[0], row.phrase).toBe(row.work);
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | firstAccept === "accept-merge" → firstAccept === "accept"
it("MN243: The sheet's primary Accept is the first Accept HQ offers, and plain Accept reads Accept only where Accept and merge comes first; breaks: the primary button and Accept only invert against HQ's order", () => {
  const { acceptedVersion, versions: _versions, ...record } = changeNoticeLiterals.accepted;
  const draft = {
    ...record,
    revision: { head: acceptedVersion.head, text: "draft-text", state: "ready" },
  } as const;
  const rows = [
    { answer: S.readyMergeFirst, first: "accept-merge", label: "Accept only" },
    { answer: S.readyAcceptFirst, first: "accept", label: "Accept" },
  ] as const;
  for (const { answer, first, label } of rows) {
    const change = { ...draft, ...answer };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, true), {
      canViewBase: true,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => "Dana",
      now: Date.parse("2026-01-15T08:30:00Z"),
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

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | const writes = actions.filter((action) => action.press !== "review"); → const writes = watching ? [] : actions.filter((action) => action.press !== "review");
it("MN244: A watcher gets the change presses HQ offers even when they cannot write in the conversation", () => {
  for (const [answer, expected] of [
    [S.mergeableOtherMerger, ["merge", "drop"]],
    [S.mergeableReader, []],
  ] as const) {
    const change = { ...changeNoticeLiterals.accepted, ...answer };
    const sheet = changeSheetVerdict(change, changeReviewLook(change, undefined, false), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Wren",
      nameOf: () => undefined,
      now: Date.parse(change.updatedAt),
      parts: [],
      watching: true,
    });
    expect(sheet.writes.map(({ press }) => press)).toEqual(expected);
  }
});
