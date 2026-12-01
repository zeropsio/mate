import { expect, it } from "vite-plus/test";
import type {
  ChangeLink,
  ChangeMetadataResponse,
  HqChange,
  HqChangePress,
} from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { changeReadId, changeReadOwner } from "../data/families/hqChangeRead.ts";
import { changeMetadataScope } from "../data/families/hqChangeMetadata.ts";
import { hqChangeMetadata } from "../data/projections/hqChangeMetadata.ts";
import { makeAccountStore, readsOfState } from "../data/store.ts";
import {
  actOnBasePress,
  baseRepairWords,
  changeReviewActions,
  changeReviewReceipt,
} from "./changeAct.ts";
import { changeReviewLook, draftLook } from "./draftLook.ts";
import {
  baseStandingLiterals,
  sitesStandingLiterals,
  standingLiterals as L,
} from "./standingLiterals.ts";
import { standingRow, type StandingRow } from "./standingTable.ts";

const repo = "https://hq.example/git/org/app/web.git";

// witness: packages/client-runtime/src/zerops/draftLook.ts | versions: change.versions ?? [], → versions: change.previewBuild?.origin === "work" && change.previewBuild.state === "passed" ? [{ number: 1, head: change.previewBuild.head, title: change.title, acceptedAt: change.previewBuild.at }] : (change.versions ?? []),
it("ZV332: A passed work build supplies no Accepted version and adds nothing to the Versions fold for any reader; breaks: the work build appears as version 1", () => {
  for (const { change } of [sitesStandingLiterals.work, sitesStandingLiterals.workColleague]) {
    const review = changeReviewLook(change, undefined);
    expect(review.versions).toEqual([]);
    expect(changeReviewLook(change, 1).version).toBeUndefined();
  }
});

const lease = {
  alias: "webpool-1",
  pool: "webpool",
  state: "held",
  branch: "feature",
  acquiredAt: "2026-11-26T12:00:00Z",
  repo,
} as const;
const base = {
  disposition: "open" as const,
  mateGone: false,
  branch: "feature",
  repositoryUrl: repo,
  repositoryRemote: undefined,
  leases: [lease],
  classic: null,
};
const held = {
  kind: "openable",
  copy: {
    kind: "lease",
    alias: "webpool-1",
    acquiredAt: "2026-11-26T12:00:00Z",
    branch: "feature",
  },
};

// witness: packages/client-runtime/src/zerops/draftLook.ts | lease.branch !== input.branch → false
it("ZV200: A change offers Open draft only for a held copy of its branch and repository, regardless of its last server observation; breaks: a review opens another change's copy.", () => {
  const cases = [
    { input: base, answer: held },
    { input: { ...base, classic: undefined }, answer: held },
    {
      input: { ...base, leases: [{ ...lease, branch: "other" }] },
      answer: { kind: "unavailable", why: "none" },
    },
    {
      input: { ...base, leases: [{ ...lease, repo: "https://hq.example/git/org/other/web.git" }] },
      answer: { kind: "unavailable", why: "none" },
    },
    {
      input: { ...base, leases: [{ ...lease, repo: undefined }] },
      answer: { kind: "unavailable", why: "none" },
    },
    {
      input: { ...base, repositoryUrl: undefined, repositoryRemote: repo },
      answer: held,
    },
    {
      input: { ...base, leases: [{ ...lease, state: "lost" }] },
      answer: { kind: "unavailable", why: "none" },
    },
    {
      input: { ...base, leases: [{ ...lease, acquiredAt: undefined }] },
      answer: { kind: "unavailable", why: "none" },
    },
    { input: { ...base, leases: [] }, answer: { kind: "unavailable", why: "none" } },
    {
      input: {
        ...base,
        leases: [
          {
            ...lease,
            devServers: [{ name: "web", status: "stopped", readAt: "2026-11-26T12:00:00Z" }],
          },
        ],
      },
      answer: held,
    },
    {
      input: { ...base, leases: undefined, classic: { hostname: "webdev", branch: "feature" } },
      answer: {
        kind: "openable",
        copy: { kind: "service", hostname: "webdev", branch: "feature" },
      },
    },
    {
      input: { ...base, leases: [], classic: { hostname: "webdev", branch: "other" } },
      answer: { kind: "unavailable", why: "none" },
    },
  ] as const;
  for (const { input, answer } of cases) expect(draftLook(input)).toEqual(answer);
});

// witness: packages/client-runtime/src/zerops/draftLook.ts | lease.branch !== input.branch || → lease.unverified === true || lease.branch !== input.branch ||
it("ZV212: A held copy remains openable when parked, unmounted or unverified; breaks: a person cannot ask zcp to open a held copy that needs its answer.", () => {
  for (const state of ["held", "parked", "unmounted"] as const) {
    for (const unverified of [false, true]) {
      expect(draftLook({ ...base, leases: [{ ...lease, state, unverified }] })).toEqual(held);
    }
  }
});

const at = "2026-11-28T08:15:00Z";
const accepted = {
  number: 2,
  head: "b".repeat(40),
  title: "Earlier colours",
  body: "The accepted description",
  text: "description-2",
  acceptedAt: at,
  main: "a".repeat(40),
  builtTree: "c".repeat(40),
  buildId: "build-2",
  latestBuildId: "build-2",
  snapshot: { services: [], vaultDigest: "vault" },
  headRef: "refs/keep/2",
  builtRef: "refs/keep/built/2",
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const change = {
  appId: "wren",
  repo: "web",
  number: 7,
  mateProjectId: "wren",
  title: "New colours",
  body: "The working description",
  state: "open",
  head: "d".repeat(40),
  mergedSha: null,
  landedHead: null,
  openedAt: at,
  mergedAt: null,
  closedAt: null,
  updatedAt: at,
  mergeability: "clean",
  behind: false,
  comments: 0,
  standing: { draft: null, change: null },
  may: [],
  asks: false,
} satisfies HqChange;

const revision = { head: change.head, text: "description-3", state: "ready" } as const;
const versionList = [
  { number: 2, title: accepted.title, head: accepted.head, acceptedAt: at },
  { number: 1, title: "First colours", head: "e".repeat(40), acceptedAt: at },
] as const;
const review = {
  mergeBase: null,
  files: null,
  filesTruncated: false,
  conflictPaths: [],
  commits: null,
  commitsTruncated: false,
} satisfies ChangeMetadataResponse["review"];

// witness: packages/client-runtime/src/zerops/changeAct.ts | if (change.acceptedVersion !== undefined) { → if (change.acceptedVersion !== undefined && !look.draft) {
it("ZV236: The review keeps the standing, versions and ordered presses HQ answered for its reader and pins Drop to the accepted version when a newer draft is visible; breaks: a colleague sees Merge, a conflicted version appears ready, or Drop sends the draft pin for an accepted change.", () => {
  const cases = [
    [L.working, "working", "none", ["drop"]],
    [L.ready, "ready", "asks", ["accept", "drop"]],
    [L.readyStopped, "ready-stopped", "asks", ["accept", "drop"]],
    [L.blockedNotYourMate, "blocked-not-your-mate", "asks", ["drop"]],
    [L.acceptingBuilding, "accepting-building", "quiet", ["stop", "drop"]],
    [L.acceptingOffline, "accepting-waiting-offline", "quiet", ["stop", "drop"]],
    [L.acceptingStage, "accepting-waiting-stage", "quiet", ["stop", "drop"]],
    [L.acceptingUnavailable, "accepting-unavailable", "quiet", ["stop", "drop"]],
    [L.failed, "failed", "asks", ["accept", "drop"]],
    [L.sendingPending, "sending-pending", "quiet", ["review", "drop"]],
    [L.sendingBehind, "sending-behind", "quiet", ["review", "drop"]],
    [L.sendingDiverged, "sending-diverged", "quiet", ["review", "drop"]],
    [L.mergeableAuthor, "mergeable", "asks", ["review", "merge", "drop"]],
    [L.mergeableOtherMerger, "mergeable", "quiet", ["review", "merge", "drop"]],
    [L.mergeableReader, "mergeable", "quiet", ["review"]],
    [L.mergeableAuthorWaitsForSoleMerger, "mergeable", "quiet", ["review", "drop"]],
    [L.mergeableAuthorMayAsk, "mergeable", "quiet", ["review", "ask", "drop"]],
    [L.mergeableAuthorHasAsked, "mergeable", "quiet", ["review", "ask", "take-back", "drop"]],
    [L.mergeableMainMoved, "mergeable", "asks", ["review", "rebuild", "merge", "drop"]],
    [L.githubWaitChecks, "github-wait-checks", "quiet", ["review", "drop"]],
    [L.githubWaitReview, "github-wait-review", "quiet", ["review", "drop"]],
    [L.conflictAuthor, "conflict", "asks", ["review", "ask-mate", "drop"]],
    [L.conflictWaiting, "conflict", "quiet", ["review", "drop"]],
    [L.conflictTold, "conflict", "quiet", ["review", "drop"]],
    [L.conflictMerger, "conflict", "quiet", ["review", "drop"]],
    [L.conflictReader, "conflict", "quiet", ["review"]],
    [L.rebuildFailedAuthor, "rebuild-failed", "asks", ["review", "rebuild", "drop"]],
    [L.rebuildFailedAcceptAgain, "rebuild-failed", "asks", ["review", "accept", "drop"]],
    [L.rebuildFailedMerger, "rebuild-failed", "quiet", ["review", "drop"]],
    [L.rebuildFailedReader, "rebuild-failed", "quiet", ["review"]],
    [L.newerWorkAuthor, "ready", "asks", ["accept", "drop"]],
    [L.newerWorkAuthorWorking, "working", "none", ["drop"]],
    [L.newerWorkMerger, "newer-work", "quiet", ["review", "drop"]],
    [L.newerWorkReader, "newer-work", "quiet", ["review"]],
    [L.rebuilding, null, "none", ["review", "stop", "drop"]],
    [L.mergingClaimed, "merging-claimed", "quiet", ["review"]],
    [L.mergingUnknown, "merging-unknown", "quiet", ["review"]],
    [L.mergedInMate, "merged-in-mate", "none", ["review"]],
    [L.mergedOnGitHub, "merged-on-github", "none", ["review"]],
    [L.droppedInMate, "dropped-in-mate", "none", ["review"]],
    [L.droppedOnGitHub, "dropped-on-github", "none", ["review"]],
    [L.unknownDraft, "unknown", "none", []],
    [L.unknownChange, "unknown", "none", []],
  ] as const satisfies ReadonlyArray<
    [unknown, StandingRow["phraseKey"], StandingRow["tone"], ReadonlyArray<HqChangePress>]
  >;

  for (const [answer, phraseKey, tone, presses] of cases) {
    const draft = answer.standing.draft !== null;
    const hasVersion = answer.standing.change !== null || answer === L.rebuilding;
    const versions = hasVersion ? versionList : [];
    const record: HqChange = {
      ...change,
      ...answer,
      ...(draft ? { revision } : {}),
      ...(hasVersion ? { acceptedVersion: accepted } : {}),
      versions,
      previewBuild: {
        id: "running",
        repo: change.repo,
        number: change.number,
        head: draft ? revision.head : accepted.head,
        ...(draft
          ? ({ origin: "accept" } as const)
          : ({ origin: "rebuild", version: accepted.number } as const)),
        state: "building",
        at,
      },
      mergeCandidates: ["ada", "sam"],
      ...(answer === L.mergeableAuthorHasAsked ? { asked: { userId: "sam", at } } : {}),
    };
    const look = changeReviewLook(record, undefined);
    expect(look.row).toMatchObject({ phraseKey, tone, presses });
    expect(look.versions).toEqual(versions);
    const actions = changeReviewActions(record, look);
    expect([...new Set(actions.map(({ press }) => press))]).toEqual(presses);
    if (answer === L.conflictAuthor) {
      expect(actions.find(({ press }) => press === "ask-mate")).toEqual({
        press: "ask-mate",
        write: {
          kind: "ask-mate",
          expectedVersion: accepted.number,
          link: { appId: change.appId, repo: change.repo, number: change.number },
        },
      });
    }
    const accept = actions.find(({ press }) => press === "accept");
    if (accept !== undefined) {
      expect(accept).toMatchObject({
        write: {
          kind: "accept-revision",
          expectedHead: draft ? revision.head : accepted.head,
          expectedText: draft ? revision.text : accepted.text,
        },
      });
    }
    const drop = actions.find(({ press }) => press === "drop");
    if (drop !== undefined) {
      expect(drop).toEqual({
        press: "drop",
        write: {
          kind: "close-reviewed-change",
          link: { appId: change.appId, repo: change.repo, number: change.number },
          ...(hasVersion
            ? { expectedVersion: accepted.number }
            : { expectedHead: revision.head, expectedText: revision.text }),
        },
      });
    }
  }
});

const newerWork = {
  revision,
  standing: L.working.standing,
  acceptedVersion: accepted,
  versions: versionList,
};

function stopActions(
  facts: Pick<HqChange, "revision" | "standing" | "acceptedVersion" | "versions">,
  build: Pick<NonNullable<HqChange["previewBuild"]>, "origin" | "version">,
) {
  const record: HqChange = {
    ...change,
    ...facts,
    may: ["stop"],
    previewBuild: {
      id: "running",
      repo: change.repo,
      number: change.number,
      head: change.head,
      state: "building",
      at,
      ...build,
    },
  };
  return changeReviewActions(record, changeReviewLook(record, undefined));
}

const stopWith = (pin: object) => ({
  press: "stop",
  write: {
    kind: "stop-preview-build",
    buildId: "running",
    link: { appId: change.appId, repo: change.repo, number: change.number },
    ...pin,
  },
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | build?.origin === "rebuild" ? rebuilt : described; → build?.origin === "accept" ? described : rebuilt;
it("ZV377: Stop pins the described revision of an Accept's and a work build; breaks: a work build's Stop is missing on a Draft with no version, or answers that the draft moved", () => {
  const onDraft = { revision, standing: L.working.standing };
  const described = stopWith({ expectedHead: revision.head, expectedText: revision.text });
  expect(stopActions(onDraft, { origin: "accept" })).toEqual([described]);
  expect(stopActions(onDraft, { origin: "work" })).toEqual([described]);
  expect(stopActions(newerWork, { origin: "work" })).toEqual([described]);
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | build?.origin === "rebuild" ? rebuilt : described; → build?.origin === "rebuild" ? version : described;
it("ZV378: Stop pins a Rebuild by the build's own version, also while newer work is shown; breaks: a Rebuild under newer work has no Stop, or its Stop answers that the draft moved", () => {
  const build = { origin: "rebuild", version: accepted.number } as const;
  expect(stopActions(newerWork, build)).toEqual([stopWith({ expectedVersion: accepted.number })]);
});

// witness: packages/client-runtime/src/zerops/draftLook.ts | body: version?.body ?? change.body, → body: change.body,
it("ZV237: A reviewed version keeps the title and description it was accepted with after its draft moves; breaks: a version reads the unaccepted description.", () => {
  const record = {
    ...change,
    ...L.newerWorkReader,
    revision,
    acceptedVersion: { ...accepted, ...versionList[1] },
    versions: versionList,
  } satisfies HqChange;
  const look = changeReviewLook(record, 1);
  expect(look).toMatchObject({
    title: versionList[1]?.title,
    body: accepted.body,
    head: versionList[1]?.head,
    draft: false,
    row: { phraseKey: "newer-work", presses: ["review"] },
  });
  expect(look.revision).toBeUndefined();
  expect(changeReviewActions(record, look)).toEqual([{ press: "review", version: 1 }]);
});

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts | fault?.code === "not_found" → fault?.code === "change_unavailable"
it("ZV238: HQ's missing-change answer clears the previously shown change; breaks: a revoked change keeps its presses.", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const owner = changeReadOwner({ link: change });
  const scope = changeMetadataScope(orgId, owner);
  const context = { orgId, owner };
  store.dispatch({ kind: "stream", key: scope, now: 1, event: { kind: "demand", demanded: true } });
  store.dispatch({ kind: "stream", key: scope, now: 2, event: { kind: "handshake" } });
  const generation = readsOfState(store.state()).stream(scope).generation;
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation,
    via: "hq-stream",
    members: [changeReadId(orgId, owner)],
    rows: [
      {
        family: "hqChangeMetadata",
        id: changeReadId(orgId, owner),
        value: { change: { ...change, ...L.ready, revision }, review },
        revision: { kind: "hq", incarnation: "draft", revision: 0 },
      },
    ],
  });
  const read = () => hqChangeMetadata.derive(readsOfState(store.state()), context);
  expect(read()).toMatchObject({ kind: "read", detail: { change: { may: ["accept", "drop"] } } });
  store.dispatch({
    kind: "stream",
    key: scope,
    now: 3,
    event: {
      kind: "fault",
      fault: { outcome: "definitive-refusal", code: "not_found", message: "Missing" },
      jitter: 0,
    },
  });
  expect(read()).toEqual({ kind: "gone" });
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | progress.code === "revision_moved" → progress.code === "head_moved"
it("ZV239: A stale revision press shows the moved refusal and an acknowledgement rereads HQ; breaks: the sheet shows acceptance before HQ accepts a version.", () => {
  expect(
    changeReviewReceipt({ stage: "refused", code: "revision_moved", reason: "Moved" }),
  ).toEqual({ kind: "moved" });
  expect(changeReviewReceipt({ stage: "refused", code: "not_your_mate", reason: "Held" })).toEqual({
    kind: "refused",
    reason: "Held",
  });
  expect(changeReviewReceipt({ stage: "accepted", operationId: "receipt" })).toEqual({
    kind: "read",
  });
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | return [reviewChangeVersion(look.version?.number)]; → return [reviewChangeVersion(undefined)];
it("ZV240: Review opens the selected version with no write intent; breaks: opening the sheet starts a build or opens the working draft.", () => {
  const record = {
    ...change,
    ...L.mergeableReader,
    acceptedVersion: accepted,
    versions: versionList,
  };
  const look = changeReviewLook(record, 2);
  expect(look.row).toMatchObject({ phraseKey: "mergeable", presses: ["review"] });
  expect(changeReviewActions(record, look)).toEqual([{ press: "review", version: 2 }]);
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | baseRepairWords(press.kind, to.mate, to.title, related) → baseRepairWords(press.kind === "keep-base-work" ? "take-out-base-work" : press.kind, to.mate, to.title, related)
it("ZV313: A base repair sends its chosen instruction once to the change's Mate and View only opens the base; breaks: keeping the base's work sends the take-out instruction", () => {
  const { baseFirst, draftBaseDropped, holdsOtherWork, baseNewer, layout } = baseStandingLiterals;
  const titleOf = (number: number) => (number === layout.number ? layout.title : undefined);
  const sent: Array<{ mateProjectId: string; prompt: string; link: ChangeLink }> = [];
  const opened: ChangeLink[] = [];
  const to = {
    title: '"Footer"',
    mate: "Wren",
    titleOf,
    askMate: (mateProjectId: string, prompt: string, link: ChangeLink) => {
      sent.push({ mateProjectId, prompt, link });
    },
    view: (link: ChangeLink) => {
      opened.push(link);
    },
  };
  const link = { appId: "app", repo: "web", number: baseFirst.number };
  const prompts = new Map<string, string>();
  for (const answer of [draftBaseDropped, holdsOtherWork, baseNewer]) {
    for (const press of standingRow(answer, true)?.basePresses ?? []) {
      if (press.kind === "view-base") throw new Error("Expected a repair");
      const { prompt } = baseRepairWords(press.kind, to.mate, to.title, '"Layout"');
      actOnBasePress({ ...answer, ...link }, press, to);
      expect(sent.splice(0)).toEqual([{ mateProjectId: answer.mateProjectId, prompt, link }]);
      prompts.set(press.kind, prompt);
    }
  }
  expect(prompts.size).toBe(5);
  expect(prompts.get("keep-base-work")).not.toBe(prompts.get("take-out-base-work"));
  expect(opened).toEqual([]);
  actOnBasePress({ ...baseFirst, ...link }, standingRow(baseFirst)?.basePresses?.[0]!, to);
  expect(opened).toEqual([{ ...link, number: layout.number }]);
  expect(sent).toEqual([]);
});
