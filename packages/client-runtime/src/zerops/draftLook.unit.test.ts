import { handBuildId, handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { expect, it } from "vite-plus/test";
import type {
  ChangeLink,
  ChangeMetadataResponse,
  HqChange,
  HqChangePress,
} from "@t3tools/shared/hqChanges";
import { AtomRegistry } from "effect/reactivity";
import { hqAppDetailScope } from "../data/families/hqAppDetail.ts";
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
import { changeReviewLook } from "./draftLook.ts";
import { baseStandingLiterals, standingLiterals as L } from "./standingLiterals.ts";

const at = "2026-11-28T08:15:00Z";
const acceptedHead = "b".repeat(40);
const accepted = {
  number: 2,
  repos: [
    {
      repo: "web",
      head: acceptedHead,
      main: "a".repeat(40),
      builtTree: "c".repeat(40),
      headRef: "refs/keep/2",
      builtRef: "refs/keep/built/2",
    },
  ],
  title: "Earlier colours",
  body: "The accepted description",
  text: "description-2",
  acceptedAt: at,
  buildId: "build-2",
  latestBuildId: "build-2",
  snapshot: { services: [], vaultDigest: "vault" },
} satisfies NonNullable<HqChange["acceptedVersion"]>;

const head = "d".repeat(40);
const change = {
  appId: "wren",
  number: 7,
  repos: [
    {
      repo: "web",
      head,
      mergedSha: null,
      landedHead: null,
      mergeability: "clean",
      behind: false,
    },
  ],
  mateProjectId: "wren",
  title: "New colours",
  body: "The working description",
  state: "open",
  openedAt: at,
  mergedAt: null,
  closedAt: null,
  updatedAt: at,
  comments: 0,
  standing: { draft: null, change: null },
  may: [],
  asks: false,
  open: null,
} satisfies HqChange;

const revision = { heads: { web: head }, text: "description-3", state: "ready" } as const;
const firstHead = "e".repeat(40);
const versionList = [
  { number: 2, title: accepted.title, heads: { web: acceptedHead }, acceptedAt: at },
  { number: 1, title: "First colours", heads: { web: firstHead }, acceptedAt: at },
] as const;
const review = {
  mergeBase: null,
  files: null,
  filesTruncated: false,
  conflictPaths: [],
  commits: null,
  commitsTruncated: false,
} satisfies ChangeMetadataResponse["review"];

// witness: packages/client-runtime/src/zerops/changeAct.ts | reading?.may ?? [] → reading?.may.toReversed() ?? []
it("ZV236: The review keeps the standing, versions and ordered presses HQ answered for its reader and pins Drop of an accepted change to its version and to the newer draft on screen; breaks: a colleague sees Merge, a conflicted version appears ready, or Drop of an accepted change drops newer work its presser never saw.", () => {
  const cases = [
    [L.working, ["drop"]],
    [L.ready, ["accept", "drop"]],
    [L.readyStopped, ["accept", "drop"]],
    [L.acceptingBuilding, ["stop", "drop"]],
    [L.acceptingOffline, ["stop", "drop"]],
    [L.acceptingUnavailable, ["stop", "drop"]],
    [L.failed, ["accept", "drop"]],
    [L.sendingPending, ["review", "drop"]],
    [L.sendingBehind, ["review", "drop"]],
    [L.sendingDiverged, ["review", "drop"]],
    [L.mergeableAuthor, ["review", "merge", "drop"]],
    [L.mergeableOtherMerger, ["review", "merge", "drop"]],
    [L.mergeableReader, ["review"]],
    [L.mergeableAuthorWaitsForSoleMerger, ["review", "drop"]],
    [L.mergeableAuthorMayAsk, ["review", "ask", "drop"]],
    [L.mergeableAuthorHasAsked, ["review", "ask", "take-back", "drop"]],
    [L.mainMoved, ["review", "rebuild", "drop"]],
    [L.mainMovedMerger, ["review", "rebuild", "rebuild-merge", "drop"]],
    [L.githubWaitChecks, ["review", "drop"]],
    [L.githubWaitReview, ["review", "drop"]],
    [L.conflictAuthor, ["review", "send-back", "drop"]],
    [L.conflictWaiting, ["review", "drop"]],
    [L.conflictTold, ["review", "drop"]],
    [L.conflictMerger, ["review", "drop"]],
    [L.conflictReader, ["review"]],
    [L.rebuildFailedAuthor, ["review", "rebuild", "drop"]],
    [L.rebuildFailedAcceptAgain, ["review", "accept", "drop"]],
    [L.rebuildFailedMerger, ["review", "drop"]],
    [L.rebuildFailedReader, ["review"]],
    [L.newerWorkAuthor, ["accept", "drop"]],
    [L.newerWorkAuthorWorking, ["drop"]],
    [L.newerWorkMerger, ["review", "drop"]],
    [L.newerWorkReader, ["review"]],
    [L.rebuilding, ["review", "stop", "drop"]],
    [L.mergingClaimed, ["review"]],
    [L.mergingUnknown, ["review"]],
    [L.mergedInMate, ["review"]],
    [L.mergedOnGitHub, ["review"]],
    [L.droppedInMate, ["review"]],
    [L.droppedOnGitHub, ["review"]],
    [L.unknownDraft, []],
    [L.unknownChange, []],
  ] as const satisfies ReadonlyArray<[unknown, ReadonlyArray<HqChangePress>]>;

  for (const [answer, presses] of cases) {
    const draft = answer.standing.draft !== null;
    const hasVersion = answer.standing.change !== null;
    const versions = hasVersion ? versionList : [];
    const record: HqChange = {
      ...change,
      ...answer,
      said: { ...handOffers(...presses), now: answer.said.now, facts: answer.said.facts },
      ...(draft ? { revision } : {}),
      ...(hasVersion ? { acceptedVersion: accepted } : {}),
      versions,
      previewBuild: {
        id: handBuildId,
        number: change.number,
        repos: [{ repo: "web", head: draft ? head : acceptedHead }],
        ...(draft
          ? ({ origin: "accept" } as const)
          : ({ origin: "rebuild", version: accepted.number } as const)),
        state: "building",
        at,
      },
      mergeCandidates: ["ada", "sam"],
      ...(answer === L.mergeableAuthorHasAsked
        ? { mergeAsks: [{ userId: "sam", by: "dana", at }] }
        : {}),
    };
    const look = changeReviewLook(record, undefined);

    expect(look.row).toMatchObject({ tone: answer.asks ? "asks" : "quiet", presses });
    expect(look.versions).toEqual(versions);
    const actions = changeReviewActions(record, look);
    expect([...new Set(actions.map(({ press }) => press))]).toEqual(presses);
    const accept = actions.find(({ press }) => press === "accept");
    if (accept !== undefined) {
      expect(accept).toMatchObject({
        write: {
          kind: "accept-revision",
          basis: "accept",
        },
      });
    }
    const drop = actions.find(({ press }) => press === "drop");
    if (drop !== undefined) {
      expect(drop).toMatchObject({
        press: "drop",
        write: {
          kind: "close-reviewed-change",
          link: { appId: change.appId, number: change.number },
          basis: "drop",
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
    said: handOffers("stop"),
    previewBuild: {
      id: handBuildId,
      number: change.number,
      repos: [{ repo: "web", head }],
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
    buildId: handBuildId,
    link: { appId: change.appId, number: change.number },
    ...pin,
  },
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | buildId: change.previewBuild.id → buildId: change.previewBuild.origin === "accept" ? "" : change.previewBuild.id
it("ZV377: Stop pins the described revision of an Accept; breaks: an Accept's Stop is missing on a Draft with no version, or answers that the draft moved", () => {
  const onDraft = { revision, standing: L.working.standing };
  const described = stopWith({ basis: "stop" });
  expect(stopActions(onDraft, { origin: "accept" })).toEqual([described]);
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | buildId: change.previewBuild.id → buildId: change.previewBuild.origin === "rebuild" ? "" : change.previewBuild.id
it("ZV378: Stop pins a Rebuild by the build's own version, also while newer work is shown; breaks: a Rebuild under newer work has no Stop, or its Stop answers that the draft moved", () => {
  const build = { origin: "rebuild", version: accepted.number } as const;
  expect(stopActions(newerWork, build)).toEqual([stopWith({ basis: "stop" })]);
});

// witness: packages/client-runtime/src/zerops/draftLook.ts | body: version?.body ?? change.body, → body: change.body,
it("ZV237: A reviewed version keeps the description and head it was accepted with after its draft moves; breaks: a version reads the unaccepted description.", () => {
  const record = {
    ...change,
    ...L.newerWorkReader,
    said: handOffers("review"),
    revision,
    acceptedVersion: {
      ...accepted,
      number: 1,
      title: "First colours",
      repos: accepted.repos.map((entry) => ({ ...entry, head: firstHead })),
    },
    versions: versionList,
  } satisfies HqChange;
  const look = changeReviewLook(record, 1);
  expect(look).toMatchObject({
    body: accepted.body,
    heads: { web: firstHead },
    draft: false,
    row: { presses: ["review"] },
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
  expect(read()).toMatchObject({
    kind: "read",
    detail: { change: { may: ["accept", "send-back", "drop"] } },
  });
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

// witness: packages/client-runtime/src/zerops/changeAct.ts | if (progress.code === "revision_moved") return { kind: "moved" as const }; → if (progress.code === "revision_moved") return { kind: "refused" as const, reason: progress.reason };
it("ZV239: A stale revision press shows the moved refusal; breaks: a press HQ refused because the change moved under it reads as HQ refusing it", () => {
  expect(
    changeReviewReceipt({ stage: "refused", code: "revision_moved", reason: "Moved" }),
  ).toEqual({ kind: "moved" });
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | return progress.notSent === true → return progress.notSent !== true
it("ZV-RECEIPTNOTSENT: A write answered in the tab because HQ was out of reach reads as not sent, HQ's own refusal as refused; breaks: the card says HQ refused a press HQ never received", () => {
  expect([
    changeReviewReceipt({ stage: "refused", reason: "HQ is not reachable.", notSent: true }),
    changeReviewReceipt({ stage: "refused", reason: "Forbidden" }),
  ]).toEqual([
    { kind: "not-sent", reason: "HQ is not reachable." },
    { kind: "refused", reason: "Forbidden" },
  ]);
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | return [reviewChangeVersion(look.version?.number)]; → return [reviewChangeVersion(undefined)];
it("ZV240: Review opens the selected version with no write intent; breaks: opening the sheet starts a build or opens the working draft.", () => {
  const record = {
    ...change,
    ...L.mergeableReader,
    said: handOffers("review"),
    acceptedVersion: accepted,
    versions: versionList,
  };
  const look = changeReviewLook(record, 2);
  expect(look.row).toMatchObject({ presses: ["review"] });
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
  const link = { appId: "app", number: baseFirst.number };
  const prompts = new Map<string, string>();
  for (const [answer, presses] of [
    [
      draftBaseDropped,
      [
        { kind: "keep-base-work", number: layout.number },
        { kind: "take-out-base-work", number: layout.number },
      ],
    ],
    [
      holdsOtherWork,
      [
        { kind: "keep-held-work", numbers: [layout.number] },
        { kind: "take-out-held-work", numbers: [layout.number] },
      ],
    ],
    [baseNewer, [{ kind: "bring-base-in", number: layout.number }]],
  ] as const) {
    for (const press of presses) {
      const { prompt } = baseRepairWords(press.kind, to.mate, to.title, '"Layout"');
      actOnBasePress({ ...answer, ...link }, press, to);
      expect(sent.splice(0)).toEqual([{ mateProjectId: answer.mateProjectId, prompt, link }]);
      prompts.set(press.kind, prompt);
    }
  }
  expect(prompts.size).toBe(5);
  expect(prompts.get("keep-base-work")).not.toBe(prompts.get("take-out-base-work"));
  expect(opened).toEqual([]);
  actOnBasePress({ ...baseFirst, ...link }, { kind: "view-base", number: layout.number }, to);
  expect(opened).toEqual([{ ...link, number: layout.number }]);
  expect(sent).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | const picture = change.said?.drop; → const picture = look.version ? undefined : change.said?.drop;
it("ZV-DROP-VERSIONVIEW: Drop pressed on the Accepted version's view of a change with a newer Draft names that Draft too; breaks: a Drop from the version's tab closes newer work nobody saw on it", () => {
  const record: HqChange = {
    ...change,
    ...L.newerWorkAuthor,
    said: handOffers("drop"),
    revision,
    acceptedVersion: accepted,
    versions: versionList,
  };
  const look = changeReviewLook(record, accepted.number);
  expect(look.revision).toBeUndefined();
  const drop = changeReviewActions(record, look).find(({ press }) => press === "drop");
  expect(drop).toMatchObject({
    press: "drop",
    write: {
      kind: "close-reviewed-change",
      basis: "drop",
    },
  });
});

// witness: packages/client-runtime/src/zerops/changeAct.ts | ? "force" → ? "merge"
it("ZV-FORCE-WISH: Force on a ready Draft writes its Accept with the force wish, pinned to the Draft on screen; breaks: Merge now, unchecked waits for the Preview build and GitHub checks like Accept and merge", () => {
  const ready = {
    ...L.readyAcceptFirst,
    may: ["accept", "accept-merge", "force-merge", "drop"] as HqChangePress[],
  };
  const record: HqChange = { ...change, ...ready, said: handOffers(...ready.may), revision };
  const actions = changeReviewActions(record, changeReviewLook(record, undefined));
  expect(actions.find(({ press }) => press === "force-merge")).toMatchObject({
    write: {
      kind: "accept-revision",
      basis: "force-merge",
      wish: "force",
    },
  });
  expect(actions.find(({ press }) => press === "accept-merge")).toMatchObject({
    write: { wish: "merge" },
  });
});

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts | fault?.code === "unreadable" → fault?.code === "unread"
it("ZV-UNREADOWN: A change whose own record this build cannot read stands as the project's list holds it, and one the list does not hold says why; breaks: a change the Board shows opens as Change unavailable", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const orgId = "org";
  const owner = changeReadOwner({ link: change });
  const scope = changeMetadataScope(orgId, owner);
  const read = () => hqChangeMetadata.derive(readsOfState(store.state()), { orgId, owner });
  store.dispatch({ kind: "stream", key: scope, now: 1, event: { kind: "demand", demanded: true } });
  store.dispatch({ kind: "stream", key: scope, now: 2, event: { kind: "handshake" } });
  store.dispatch({
    kind: "stream",
    key: scope,
    now: 3,
    event: {
      kind: "fault",
      fault: { outcome: "definitive-refusal", code: "unreadable", message: "v-unread" },
      jitter: 0,
    },
  });
  expect(read()).toEqual({ kind: "refused", reason: "v-unread" });
  const detail = hqAppDetailScope(orgId, change.appId);
  store.dispatch({
    kind: "stream",
    key: detail,
    now: 4,
    event: { kind: "demand", demanded: true },
  });
  store.dispatch({ kind: "stream", key: detail, now: 5, event: { kind: "handshake" } });
  store.dispatch({
    kind: "baseline-commit",
    scope: detail,
    generation: readsOfState(store.state()).stream(detail).generation,
    via: "hq-stream",
    members: [`${change.appId}/changes`],
    rows: [
      {
        family: "hqAppDetail",
        id: `${change.appId}/changes`,
        value: { kind: "changes", value: [{ ...change, ...L.ready, revision }], unread: 0 },
        revision: { kind: "hq", incarnation: "detail", revision: 0 },
      },
    ],
  });
  expect(read()).toMatchObject({
    kind: "read",
    detail: { change: { number: change.number }, review: { files: null } },
  });
});
