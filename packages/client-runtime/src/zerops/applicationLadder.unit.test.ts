// @effect-diagnostics nodeBuiltinImport:off -- Read checkout sources to enforce copy ownership.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { expect, it } from "vite-plus/test";

import { applicationLadder, changePressWords } from "./applicationLadder.ts";
import { readerMoveWords } from "./mateNextStep.ts";

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | Builds this version again on today's main; Merge waits until it passes. → Builds this version again on today's main. Merge does not need it.
it("ZV417: Try on today's main describes HQ T18 and T9 holding Merge until the build passes", () => {
  expect(changePressWords("rebuild")).toEqual({
    label: "Try on today's main",
    sentence: "Builds this version again on today's main; Merge waits until it passes.",
  });
  expect(readerMoveWords("rebuild", "Theo")).toBe(changePressWords("rebuild").label);
});

// witness: packages/client-runtime/src/zerops/applicationLadder.ts | const mergeEnd = mainStages.length === 0 ? "." : `; ${STAGE_AFTER_MERGE}.`; → const mergeEnd = ".";
it("ZV485: Accept and merge and both automatic merging modes describe HQ T4, T7, T9 and T10 with the applicable Stage rollout", () => {
  const withStage = applicationLadder({ environments: [{ tier: "stage", sources: ["main"] }] });
  const withoutStage = applicationLadder({
    environments: [{ tier: "production", sources: "release" }],
  });
  const prefixes = {
    "accept-merge": "Puts it on the Preview, then adds it to main by itself",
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
    sentence: "Stops putting it on the Preview. A build already started may still finish.",
  });
});

// witness: apps/web/src/components/zerops/review/ZeropsChangeReview.logic.ts | ...action, → ...action, ...(action.press === "merge" ? { sentence: "Adds this change to main. Builds nothing." } : {}),
it("ZV487: HQ change and release press consequences have one client owner", () => {
  const root = NodeURL.fileURLToPath(new URL("../../../../", import.meta.url));
  const owner = "packages/client-runtime/src/zerops/applicationLadder.ts";
  const pressPhrases = [
    /Puts (?:this version on|it on the Preview|it in .*For you)/u,
    /Adds this change to main|Builds nothing|Stage then builds it by itself/u,
    /Builds this version again on today|Merge does not need it/u,
    /Stops putting it on the Preview|A build already started may still finish/u,
    /brings in main and gives you a new version to accept|Closes it\. Its code is kept/u,
    /You accept each draft|Finished drafts go on the Preview/u,
    /Tags main as \$\{tag\}\. Production redeploys|Mate pushes .*What happens next is up to/u,
  ];
  const pressPresenters =
    /\/(?:PressWithSentence|ZeropsNextStepBanner|ZeropsChangeReview(?:\.logic)?)\.tsx?$/u;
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
