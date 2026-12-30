import { expect, it } from "vite-plus/test";
import {
  againVerdict,
  webRange,
  mayAdvance,
  releasedBy,
  workflowsChangedSince,
} from "./lib/web-release.ts";

// witness: scripts/lib/web-release.ts | path.startsWith(".github/workflows/") → path.startsWith(".github/")
it("GA-STALE-RUN-TAG: A web release cuts no tag at a source whose workflow files differ from main's, and only workflow files stop it; breaks: a CI run that ends after main changed a workflow goes red on GitHub's refusal, or any other change under .github holds the web back", () => {
  expect(
    workflowsChangedSince([
      "apps/web/src/routes/index.tsx",
      ".github/workflows/ci.yml",
      ".github/actions/setup/action.yml",
      ".github/CODEOWNERS",
    ]),
  ).toEqual([".github/workflows/ci.yml"]);
  expect(workflowsChangedSince(["apps/web/src/routes/index.tsx", ".github/CODEOWNERS"])).toEqual(
    [],
  );
});

// witness: scripts/lib/web-release.ts | return latest.commit === own.commit → return latest.commit !== undefined
it("GA-WEB-AGAIN-NEWEST: A failed web release is tagged again at its commit only while the newest web tag is at that commit; breaks: deploying a failed release again builds older code over a newer release", () => {
  const tags = [
    { name: "web-v0.1.1317", commit: "a" },
    { name: "web-v0.1.1318", commit: "b" },
  ];
  expect(againVerdict(tags, "web-v0.1.1318")).toEqual({ state: "cut", commit: "b" });
  // An earlier deploy-again cut 1319 at the same commit; a re-run of 1318's release deploys it again.
  expect(againVerdict([...tags, { name: "web-v0.1.1319", commit: "b" }], "web-v0.1.1318")).toEqual({
    state: "cut",
    commit: "b",
  });
  expect(againVerdict([...tags, { name: "web-v0.1.1319", commit: "c" }], "web-v0.1.1318")).toEqual({
    state: "superseded",
    by: "web-v0.1.1319",
  });
  expect(againVerdict(tags, "web-v0.1.1320")).toEqual({ state: "unknown" });
});

// witness: scripts/lib/web-release.ts | return !(rerun && heldBy !== undefined); → return true;
it("GA-WEB-RERUN-TAG: A web release started again names the tag that already holds its commit instead of a newer commit; breaks: re-running a release whose build failed ends green after a docs-only commit and production keeps the old web", () => {
  expect(mayAdvance(true, "web-v0.1.1")).toBe(false);
  expect(mayAdvance(true, undefined)).toBe(true);
  expect(mayAdvance(false, "web-v0.1.1")).toBe(true);
});

// witness: scripts/lib/web-release.ts | const newest = ascending.at(-1); → const newest = ascending.at(0);
it("GA-WEB-RELEASED-ONCE: A web release asks git only about the newest web tag whether its commit is released; breaks: a release asks about every tag there ever was and each release starts minutes later than the one before", () => {
  const tags = [
    { name: "web-v0.1.1", commit: "1" },
    { name: "web-v0.1.2", commit: "2" },
    { name: "web-v0.1.3", commit: "3" },
  ];
  const asked: string[] = [];
  const contains = (ancestor: string, descendant: string) => {
    asked.push(descendant);
    return Number(ancestor) <= Number(descendant);
  };
  expect(releasedBy("2", tags, contains)?.name).toBe("web-v0.1.3");
  expect(releasedBy("4", tags, contains)).toBeUndefined();
  expect(asked).toEqual(["3", "3"]);
});

// witness: scripts/lib/web-release.ts | const through = connector ?? main; → const through = main;
it("GA-WEBCONNECTOR: A web release advances only through the connector commit; breaks: a later green page goes out first", () => {
  const first = "1".repeat(40);
  const connector = "2".repeat(40);
  const main = "3".repeat(40);
  const contains = (a: string, b: string) => a <= b;
  expect(webRange(main, first, connector, contains)).toEqual({
    source: first,
    newer: `${first}..${connector}`,
  });
  expect(webRange(main, undefined, connector, contains).source).toBe(connector);
  expect(webRange(main, first, undefined, contains).newer).toBe(`${first}..${main}`);
  expect(() => webRange(main, main, connector, contains)).toThrow(/connector/u);
  expect(() => webRange(main, first, "abc", contains)).toThrow(/full commit SHA/u);
});
