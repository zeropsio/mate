import { handCheck } from "../../zerops/__fixtures__/acceptingPreviewBuild.ts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "@effect/vitest";

import { ORG } from "../__fixtures__/account.ts";
import { hqAppChangesScope } from "../families/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { noticeQuote } from "./work/index.ts";

const appId = "shop";
const head = "a".repeat(40);

/** Navigation's row of #14, whose latest Preview build is `buildId`'s, ended in `state` for `reason`. */
function rowWithBuild(
  buildId: string,
  reason: string,
  state: "failed" | "unavailable" = "failed",
): HqNavigationChange {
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
      state,
      check:
        state === "unavailable"
          ? handCheck("not_checked", "no_report")
          : handCheck(
              "failed",
              "reported",
              false,
              reason.startsWith("merge conflict:")
                ? "clashes with the merged code in a.tsx and b.tsx"
                : reason,
            ),
      reason,
      at: "2026-12-09T08:00:00Z",
    },
    open: null,
  };
}

function quoted(
  row: HqNavigationChange,
  failed: ReadonlyArray<"preview-build" | "github">,
  buildId: string,
  cardSays?: boolean,
) {
  const store = makeAccountStore(AtomRegistry.make());
  const scope = hqAppChangesScope(ORG);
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
        family: "hqAppChanges",
        id: appId,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { id: appId, changes: [row] },
      },
    ],
  });
  store.dispatch({ ...event, event: { kind: "baseline-committed" } });
  return noticeQuote.derive(readsOfState(store.state()), {
    orgId: ORG,
    about: { appId, repo: "web", number: 14, branch: "status", head, failed, buildId },
    cardSays,
  });
}

// witness: packages/client-runtime/src/data/projections/work/noticeQuote.ts | build?.id === about.buildId → true
it("PJ304: The words a turn quotes for HQ's notice that a Draft's check failed give the reason of the Preview build the notice names, read from navigation's row, in the person's words (a clash with main by its files' own names), and no reason once a later build of the Draft failed; a build that ended unavailable couldn't be built, never a failed check; breaks: the quote says why a later build failed as why the one the Mate was told about did, or quotes git's merge conflict and its file paths", () => {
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
  ).toBe("failed its check: clashes with the merged code in a.tsx and b.tsx.");
  expect(quoted(rowWithBuild("b-1", "no_report", "unavailable"), ["preview-build"], "b-1")).toBe(
    "· Its Mate stopped reporting.",
  );
});

// witness: packages/client-runtime/src/data/projections/work/noticeQuote.ts | cardSays || reason === undefined → reason === undefined
it("PJ-QUOTEONCE: The words a working turn quotes for its Draft's failed check leave the reason to the Draft's card right over them; breaks: one failed check is read twice in a row", () => {
  const quote = (cardSays: boolean) =>
    quoted(rowWithBuild("b-1", "2 tests failed"), ["preview-build"], "b-1", cardSays);
  expect([quote(true), quote(false)]).toEqual([
    "failed its check.",
    "failed its check: 2 tests failed.",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeNotices.ts |     colon !== -1 && FILE_LIST.test(reason.slice(colon + 2).trim()) →     colon !== -1
it('PJ-SHELLREASON: The words a turn quotes for a failed check keep a reason whose colons are its own, a shell\'s error whole, and drop only a list of files after the first colon; breaks: the quote reads "failed its check: sh." for a start command the stage could not find', () => {
  expect(
    quoted(rowWithBuild("b-1", "sh: line 1: exec: gunicorn: not found"), ["preview-build"], "b-1"),
  ).toBe("failed its check: sh: line 1: exec: gunicorn: not found.");
});

// witness: packages/client-runtime/src/data/projections/work/noticeQuote.ts | if ("refused" in about) return "wasn’t merged: it needs a fix."; → if ("refused" in about) return "failed its GitHub checks.";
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
  ).toBe("wasn’t merged: it needs a fix.");
});

// witness: packages/client-runtime/src/data/projections/work/index.ts | ? about.commentId → ? "comment"
it("PJ-COMMENTQUOTE: The words a turn quotes for a person's comment say the change has a new one, each comment under its own key; breaks: the turn a comment woke quotes failed GitHub checks", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = (commentId: string) => ({
    orgId: ORG,
    about: { appId, repo: "web", number: 14, branch: "status", head, commentId },
  });
  expect(noticeQuote.derive(readsOfState(store.state()), key("a"))).toBe("has a new comment.");
  expect(noticeQuote.keyOf(key("a"))).not.toBe(noticeQuote.keyOf(key("b")));
});

// witness: packages/client-runtime/src/zerops/serviceNotBuilt.ts | return why === undefined ? `${said}.` → return why !== undefined ? `${said}.`
it("PJ-SERVICEQUOTE: The words a turn quotes for HQ's notice of a service that did not come up name it, with why where Zerops' code says a cause; breaks: the turn that repairs a new Mate's worker says nothing of what woke it, or quotes a bare code", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const said = (code?: string) =>
    noticeQuote.derive(readsOfState(store.state()), {
      orgId: ORG,
      about: {
        service: {
          name: "worker",
          serviceId: "s-1",
          processId: "p-1",
          ...(code === undefined ? {} : { code }),
        },
      },
    });
  expect(said("zeropsYamlSetupNotFound")).toBe(
    "worker didn’t build: its code has no zerops.yaml setup for it.",
  );
  expect(said("buildFailed")).toBe("worker didn’t build.");
  expect(said()).toBe("worker didn’t build.");
});
