import { expect, it } from "@effect/vitest";

import { artifactProblems } from "./mateArtifact.ts";

const complete = {
  packageJson: {
    version: "0.16.701",
    mate: { hqOrigin: "https://hq.example", contract: 2 },
    dependencies: { "node-pty": "1.0.0", "msgpackr-extract": "3.0.0" },
  },
  present: new Set([
    "bin/mate",
    "dist/bin.mjs",
    "node_modules/node-pty/package.json",
    "node_modules/msgpackr-extract/package.json",
  ]),
  executable: new Set(["bin/mate"]),
};

it("the loader starts a self-contained artifact: its package.json's version and contract 2 (zcp's zcp<->Mate contract), an executable bin/mate, the bundle and every declared dependency inside package/node_modules; anything less is named", () => {
  expect(artifactProblems(complete)).toEqual([]);
  expect(
    artifactProblems({
      ...complete,
      present: new Set(["bin/mate", "dist/bin.mjs", "node_modules/node-pty/package.json"]),
      executable: new Set(),
    }),
  ).toEqual([
    "package/bin/mate is not an executable file",
    "dependency msgpackr-extract is not inside package/node_modules",
  ]);
  expect(
    artifactProblems({
      ...complete,
      packageJson: { version: "0.16.700", mate: { hqOrigin: "x" } },
    }),
  ).toEqual(["package/package.json lacks its version or its mate.contract"]);
  expect(
    artifactProblems({
      ...complete,
      packageJson: { ...complete.packageJson, mate: { contract: 1 } },
    }),
  ).toEqual(["package/package.json declares contract 1, not 2"]);
});
