import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "@effect/vitest";

import { ORG } from "../__fixtures__/account.ts";
import { hqAppsScope } from "../families/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { noticeQuote } from "./work/index.ts";

const appId = "shop";
const head = "a".repeat(40);

/** Navigation's row of #14, whose latest Preview build is `buildId`'s, failed for `reason`. */
function rowWithBuild(buildId: string, reason: string): HqNavigationChange {
  return {
    repos: [{ repo: "web", hasHead: true }],
    number: 14,
    mateProjectId: "mate",
    title: "Add a /status page",
    state: "open",
    updatedAt: "2026-12-09T08:00:00Z",
    standing: { draft: null, change: null },
    may: [],
    asks: false,
    previewBuild: {
      id: buildId,
      number: 14,
      repos: [{ repo: "web", head }],
      origin: "accept",
      state: "failed",
      reason,
      at: "2026-12-09T08:00:00Z",
    },
  };
}

function quoted(
  row: HqNavigationChange,
  failed: ReadonlyArray<"preview-build" | "github">,
  buildId: string,
) {
  const store = makeAccountStore(AtomRegistry.make());
  const scope = hqAppsScope(ORG);
  const event = { kind: "stream", key: scope, now: 0 } as const;
  store.dispatch({ ...event, event: { kind: "demand", demanded: true } });
  store.dispatch({ ...event, event: { kind: "attempt" } });
  store.dispatch({ ...event, event: { kind: "handshake" } });
  store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "hq-stream",
    members: [appId],
    rows: [
      {
        family: "hqApp",
        id: appId,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: {
          id: appId,
          name: "Shop",
          createdAt: "2026-12-01T08:00:00Z",
          contents: { empty: false, deletingProjectIds: [] },
          projectIds: ["mate"],
          environments: [],
          changes: [row],
        },
      },
    ],
  });
  store.dispatch({ ...event, event: { kind: "baseline-committed" } });
  return noticeQuote.derive(readsOfState(store.state()), {
    orgId: ORG,
    about: { appId, repo: "web", number: 14, branch: "status", head, failed, buildId },
  });
}

// witness: packages/client-runtime/src/data/projections/work/noticeQuote.ts | build?.state === "failed" && build.id === about.buildId ? build : undefined → build?.state === "failed" ? build : undefined
it("PJ304: The words a turn quotes for HQ's notice that a Draft's check failed give the reason of the Preview build the notice names, read from navigation's row, in its lead clause without the files it lists, and no reason once a later build of the Draft failed; breaks: the quote says why a later build failed as why the one the Mate was told about did, or quotes a list of file paths", () => {
  expect(
    quoted(rowWithBuild("b-1", "The build step exited with 1."), ["preview-build"], "b-1"),
  ).toBe("failed its check: The build step exited with 1.");
  expect(
    quoted(
      rowWithBuild("b-1", "The build step exited with 1."),
      ["preview-build", "github"],
      "b-1",
    ),
  ).toBe("failed its check: The build step exited with 1, and its GitHub checks failed.");
  expect(quoted(rowWithBuild("b-2", "Health check timed out."), ["preview-build"], "b-1")).toBe(
    "failed its check.",
  );
  expect(
    quoted(
      rowWithBuild("b-1", "merge conflict: apps/web/src/a.tsx, apps/web/src/b.tsx"),
      ["preview-build"],
      "b-1",
    ),
  ).toBe("failed its check: merge conflict.");
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts |     colon !== -1 && FILE_LIST.test(reason.slice(colon + 2).trim()) →     colon !== -1
it('PJ-SHELLREASON: The words a turn quotes for a failed check keep a reason whose colons are its own, a shell\'s error whole, and drop only a list of files after the first colon; breaks: the quote reads "failed its check: sh." for a start command the stage could not find', () => {
  expect(
    quoted(rowWithBuild("b-1", "sh: line 1: exec: gunicorn: not found"), ["preview-build"], "b-1"),
  ).toBe("failed its check: sh: line 1: exec: gunicorn: not found.");
});

// witness: packages/client-runtime/src/data/projections/work/noticeQuote.ts | if ("refused" in about) return "wasn’t merged: HQ asked for a fix."; → if ("refused" in about) return "failed its GitHub checks.";
it("PJ-REFUSALQUOTE: The words a turn quotes for HQ's notice that Core refused to merge a setup change say it wasn't merged and HQ asked for a fix; breaks: the turn a refusal notice opens fails to render, reading a check failure the notice does not carry", () => {
  const store = makeAccountStore(AtomRegistry.make());
  expect(
    noticeQuote.derive(readsOfState(store.state()), {
      orgId: ORG,
      about: {
        appId,
        repo: "group",
        number: 13,
        branch: "keeps-secrets",
        head,
        refused: "unrelated",
      },
    }),
  ).toBe("wasn’t merged: HQ asked for a fix.");
});
