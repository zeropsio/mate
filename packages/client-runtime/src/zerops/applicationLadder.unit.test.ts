// @effect-diagnostics nodeBuiltinImport:off -- Read checkout sources to enforce copy ownership.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { expect, it } from "vite-plus/test";

import { applicationLadder, changePressWords, workGoesLive } from "./applicationLadder.ts";
import { PHASE_WORDS } from "./phaseWords.ts";

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | Checks this version again on today's main; Merge waits until it passes. → Checks this version again on today's main. Merge does not need it.
it("ZV417: Try on today's main describes HQ T18 and T9 holding Merge until the build passes", () => {
  expect(changePressWords("rebuild")).toEqual({
    label: "Try on today's main",
    sentence: "Checks this version again on today's main; Merge waits until it passes.",
  });
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | return mergeRoute?.via === "github"; → return mergeRoute !== undefined;
it("ZV500: Acceptance names what the recorded merge route creates and where checked work waits for a merger", () => {
  const context = { repo: "web", mergeRoute: { via: "github" } } as const;
  expect(changePressWords("accept", context)).toEqual({
    label: "Accept",
    sentence: "Checks this version. If it passes, it becomes a change and a PR on GitHub.",
  });
  expect(changePressWords("accept", { ...context, mergeRoute: { via: "hq" } }).sentence).toBe(
    "Checks this version. If it passes, it becomes a change.",
  );
  expect(changePressWords("accept-only")).toEqual({
    label: "Accept only",
    sentence: `Checks it; it waits under ${PHASE_WORDS.preview} to be merged.`,
  });
  expect(changePressWords("ask", { mergerName: "Ada" })).toEqual({
    label: "Ask Ada to merge",
    sentence: `Ada sees it waiting under ${PHASE_WORDS.preview}.`,
  });
  expect(changePressWords("ask")).toEqual({
    label: "Ask a merger to merge",
    sentence: `A merger sees it waiting under ${PHASE_WORDS.preview}.`,
  });
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | return mergeRoute?.via === "github"; → return mergeRoute?.via !== "hq";
it("ZV577: The Accept and merger sentences say GitHub when HQ's merge route does, and a change HQ names no route for promises no pull request", () => {
  expect(changePressWords("accept", { repo: "web" }).sentence).toBe(
    "Checks this version. If it passes, it becomes a change.",
  );
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | const mergeEnd = mainStages.length === 0 ? "." : `; ${STAGE_AFTER_MERGE}.`; → const mergeEnd = ".";
it("ZV485: Accept and merge and both automatic merging modes describe HQ T4, T7, T9 and T10 with the applicable Stage rollout", () => {
  const withStage = applicationLadder({ environments: [{ tier: "stage", sources: ["main"] }] });
  const withoutStage = applicationLadder({
    environments: [{ tier: "production", sources: "release" }],
  });
  const prefixes = {
    "accept-merge": "Checks it, then adds it to main by itself",
    "accept-and-merge": "You accept each draft. Mate merges the change when it is ready",
    "straight-to-main": "Finished drafts go on the Preview and merge by themselves when ready",
  } as const;
  for (const [press, prefix] of Object.entries(prefixes)) {
    const key = press as keyof typeof prefixes;
    expect(changePressWords(key, withStage).sentence).toBe(
      `${prefix}; Stage then builds it by itself.`,
    );
    expect(changePressWords(key, withoutStage).sentence).toBe(`${prefix}.`);
  }
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | A build already started may still finish. → The Preview keeps the previous version.
it("ZV486: Stop describes HQ T8 without promising to recall a build already started", () => {
  expect(changePressWords("stop")).toEqual({
    label: "Stop",
    sentence: "Stops the check. A build already started may still finish.",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | ...action, → ...action, ...(action.press === "merge" ? { sentence: "Adds this change to main. Builds nothing." } : {}),
it("ZV487: HQ change and release press consequences have one client owner", () => {
  const root = NodeURL.fileURLToPath(new URL("../../../../", import.meta.url));
  const owner = "packages/client-runtime/src/zerops/applicationLadder.ts";
  const pressPhrases = [
    /Checks it; it waits under|Checks it, then adds it to main by itself|sees it waiting under/u,
    /Adds this change to main|Builds nothing|Stage then builds it by itself/u,
    /Checks this version(?:\.| again on today)|Merge does not need it/u,
    /Stops the check\.|A build already started may still finish/u,
    /brings in main and gives you a new version to accept|Closes it\. Its code is kept/u,
    /You accept each draft|Finished drafts go on the Preview/u,
    /Tags main as \$\{tag\}\. Production redeploys|Mate pushes .*What happens next is up to/u,
  ];
  const pressPresenters = /\/(?:PressWithSentence|ZeropsChangeReview(?:\.logic)?)\.tsx?$/u;
  const literalSentence = /\bsentence\s*[:=]\s*(?:\{\s*)?["'`]/u;
  const files = ["packages/client-runtime", "apps/web", "apps/mobile", "apps/desktop"].flatMap(
    (pkg) =>
      NodeFS.readdirSync(NodePath.join(root, pkg, "src"), {
        recursive: true,
        encoding: "utf8",
      }).map((file) => `${pkg}/src/${file.replaceAll("\\", "/")}`),
  );
  const copies = files
    .filter(
      (file) =>
        /\.tsx?$/u.test(file) &&
        !/\.(?:test|fixtures)\.|\/(?:__fixtures__|design)\//u.test(file) &&
        file !== owner,
    )
    .filter((file) => {
      const source = NodeFS.readFileSync(NodePath.join(root, file), "utf8");
      return (
        pressPhrases.some((pattern) => pattern.test(source)) ||
        (pressPresenters.test(file) && literalSentence.test(source))
      );
    });
  expect(copies).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts |   return ladder?.production !== "outside" && ladder?.production !== "none"; →   return ladder?.production !== "none";
it("ZV521: An application's work goes on from Merged to Live while Mate delivers its production or HQ has not yet said, and ends at Merged where its production is deployed outside Mate or there is none; breaks: every open row draws a Live stop the Board has no lane for, or a line drops a stop at merge", () => {
  const goesLive = (production: "mate" | "outside" | "none" | undefined) =>
    workGoesLive({ production });
  expect({
    mate: goesLive("mate"),
    unread: goesLive(undefined),
    noLadder: workGoesLive(undefined),
    outside: goesLive("outside"),
    none: goesLive("none"),
  }).toEqual({ mate: true, unread: true, noLadder: true, outside: false, none: false });
});
