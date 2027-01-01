import { expect, it } from "vite-plus/test";
import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { changeReviewLook } from "../draftLook.ts";
import {
  changeNoticeLiterals,
  cutoverPreviewBuild,
  standingLiterals,
} from "../standingLiterals.ts";
import { offeredHold } from "./workCard.ts";
import { namedWorkRow, workStep } from "./workStep.ts";
import { changeSheetVerdict, reviewGithubCheck, reviewGithubRecovery } from "./changeSheetWords.ts";

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | if (facts.review?.trim()) → if (facts.review !== undefined)
it("WSA-REASONS: The sheet adds literal evidence without changing the decision.", () => {
  const change = {
    ...changeNoticeLiterals.accepted,
    ...standingLiterals.rebuildFailedAuthor,
    previewBuild: cutoverPreviewBuild,
    next: null,
    said: {
      ...handOffers("rebuild"),
      now: { ...now, word: "never-checked" },
      facts: { side: "change" },
    },
  } satisfies HqChange;
  const sheet = (value: HqChange, asks = false) =>
    changeSheetVerdict(value, changeReviewLook(value, undefined, asks), {
      canViewBase: false,
      conflictCount: 0,
      mateName: "Mate",
      nameOf: () => undefined,
      now: 0,
      clock: () => "",
      parts: [],
      viewerId: "reader",
    });
  // The title says it whole: nothing stands under it a second time.
  expect(sheet(change)).toMatchObject({ title: "Not on the Preview yet", body: "" });
  const failed = {
    ...cutoverPreviewBuild,
    check: { says: { ...now, word: "not_checked" }, reason: "reported", total: null, done: null },
  };
  expect(sheet({ ...change, previewBuild: failed }).notes.join(" ")).toContain(
    "Mate couldn’t complete the check.",
  );
  expect(
    sheet({ ...change, previewBuild: { ...failed, version: 2 } }).notes.join(" "),
  ).not.toContain("Mate couldn’t complete the check.");
  const { said: _said, ...old } = change;
  expect(sheet(old, true).buttons).toEqual([]);
  const dropped = {
    ...change,
    base: { number: 7, version: 1 },
    said: {
      ...handOffers("drop"),
      now: { ...now, word: "base-dropped" },
      facts: { side: "change", reason: "base_dropped", related: 7 },
    },
  };
  expect(sheet(dropped).basePresses).toEqual([]);
  expect(sheet(dropped, true).basePresses.map(({ press }) => press.kind)).toEqual([
    "keep-base-work",
    "take-out-base-work",
  ]);
  const url = "https://example.test/review";
  const request = (review: string): HqChange => ({
    ...change,
    work: { key: "c:1", title: "Title", state: "checked", stands: null },
    standing: {
      draft: null,
      change: {
        kind: "github-wait",
        reason: "checks",
        githubReview: { state: "changes_requested", said: review, url },
      },
    },
    next: { move: "review", who: ["reader"] },
    said: {
      ...handOffers("send-back"),
      now: { ...now, word: "github-checks-people" },
      facts: { side: "change", checks: ["CI"], repos: ["web"], review },
    },
  });
  const quote = "  Keep <this>\nverbatim.  ";
  const asked = request(quote);
  const reader = { mateName: "Mate", userId: "reader", person: () => undefined };
  expect(reviewGithubCheck(asked, changeReviewLook(asked, undefined))).toMatchObject({
    required: true,
    tone: "failed",
  });
  expect(reviewGithubRecovery(asked, undefined)?.prompt).toContain(quote);
  const hold = (value: HqChange) =>
    offeredHold(
      sheet(value).reading!,
      workStep(namedWorkRow(value), reader),
      { kind: "nobody" },
      [],
      value.standing,
    );
  expect(hold(asked)?.also).toMatchObject({ act: "open-review", url });
  expect(hold(asked)?.word).toContain("CI");
  expect(reviewGithubRecovery(request(""), undefined)?.prompt).not.toContain("“”");
  const revised = { ...asked, said: change.said };
  expect(reviewGithubRecovery(revised, undefined)).toBeUndefined();
  expect(sheet(revised).notes.join(" ")).not.toContain(quote);
  expect(sheet(asked).notes).toContain("web");
  const refused = {
    ...asked,
    ...standingLiterals.sendingPending,
    said: {
      ...handOffers("review"),
      now: { ...now, word: "github-refused" },
      facts: { side: "change" },
    },
    repos: asked.repos.map((repo) => ({
      ...repo,
      mergeRoute: { via: "github" as const, publicationRefusal: "github_refused" },
    })),
  };
  expect(workStep(namedWorkRow(refused), reader).primary?.action).toEqual({
    kind: "check-github",
    repo: asked.repos[0]?.repo,
  });
  expect(hold(refused)?.press).toMatchObject({ act: "check-github", target: asked.repos[0]?.repo });
  expect(sheet(refused).buttons).toEqual([]);
  expect(sheet(request(quote)).title).toBe("“CI” failed on GitHub");
  expect(sheet(request(quote)).notes.join(" ")).toContain(quote);
  expect(sheet(request("")).notes.join(" ")).not.toContain("“”");
  expect(sheet(request("")).notes.join(" ")).toContain("Changes requested on GitHub");
  expect(sheet(request("")).buttons.map(({ press }) => press)).toEqual(["send-back"]);
});
