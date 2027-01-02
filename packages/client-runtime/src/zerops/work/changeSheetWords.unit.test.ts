import { expect, it } from "vite-plus/test";
import { handDraft, handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { changeReviewLook } from "../draftLook.ts";
import {
  changeNoticeLiterals,
  cutoverPreviewBuild,
  standingLiterals,
} from "../standingLiterals.ts";
import { changeStandingLine } from "../mateNextStep.ts";
import { changeWorkProcess } from "./changeWork.ts";
import { processSteps } from "./processSteps.ts";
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
  // The one repository of a change is the whole of it; of several, the failed check says whose it is.
  expect(sheet(asked).notes.join(" ")).not.toContain("web");
  const several = { ...asked, repos: [asked.repos[0]!, { ...asked.repos[0]!, repo: "api" }] };
  expect(sheet(several).notes).toContain("“CI” checks web.");
  // A check that passed stands ticked on its step: only what it did not do is said again below.
  const passed = (word: string) => {
    const says = { ...now, word, label: "Checked", line: "The check passed." };
    const previewBuild = { ...failed, check: { ...failed.check, says } };
    return sheet({ ...asked, previewBuild }).notes;
  };
  expect(passed("passed")).not.toContain("The check passed.");
  expect(passed("later")).toContain("The check passed.");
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

// witness: packages/client-runtime/src/zerops/work/changeWork.ts | const unfinished = word === "making" → const unfinished = word === "made"
it("WSA-SHEETMAKING: A Draft its Mate has not handed over stands at its Work, still open, and a check that passed says nothing beside its tick; breaks: the sheet ticks Worked over Mate is making it, or says The check passed beside Checked", () => {
  const mate = { name: "Mate", id: "m", tint: "violet" } as const;
  const steps = (word: string, previewBuild?: HqChange["previewBuild"]) => {
    const row = {
      ...handDraft,
      ...(previewBuild && { previewBuild }),
      said: { ...handDraft.said, may: [], now: { ...now, word } },
      work: { key: "c:2", state: "making", title: handDraft.title, stands: null },
    } as const;
    const line = changeStandingLine(row)!;
    const { process } = changeWorkProcess(row, line, {
      mate,
      mateName: mate.name,
      person: () => undefined,
      clock: () => "",
    });
    return processSteps(process!, { person: line.people.reader, now: 0, clock: () => "" }).steps;
  };
  expect(steps("making").map((step) => [step.key, "mark" in step && step.mark])).toEqual([
    ["build", "waiting"],
    ["accept", "waiting"],
  ]);
  const says = { ...now, word: "passed", label: "Checked", line: "The check passed." };
  const { version: _version, ...build } = cutoverPreviewBuild;
  const checked = steps("ready", {
    ...build,
    origin: "accept",
    check: { says, reason: "passed", total: null, done: null },
  }).find(({ key }) => key === "check");
  expect(checked).toMatchObject({ mark: "done" });
  expect(checked).not.toHaveProperty("remark");
});
