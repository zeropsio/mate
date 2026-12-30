import { expect, it } from "vite-plus/test";

import { connectorSource } from "./connector-source.ts";

const OLDER = "a".repeat(40);
const NEWER = "b".repeat(40);
const FOREIGN = "c".repeat(40);
const JOBS = [{ name: "Release Smoke", conclusion: "success" }];
const run = (id: number, head_sha: string) => ({
  id,
  head_sha,
  path: ".github/workflows/ci.yml",
  head_branch: "main",
  status: "completed",
});
const RUNS = [run(2, NEWER), run(1, OLDER), run(3, FOREIGN)];
const api = <T>(endpoint: string): T => {
  const [, id] = /runs\/(\d+)/u.exec(endpoint) ?? [];
  if (endpoint.includes("/jobs")) return JOBS as T;
  return (
    id === undefined ? { workflow_runs: RUNS } : RUNS.find((one) => String(one.id) === id)
  ) as T;
};
const git = (...args: ReadonlyArray<string>): string => {
  if (args[0] === "rev-parse") return NEWER;
  if (args[0] === "merge-base" && args.includes(FOREIGN)) throw new Error("not an ancestor");
  return args[0] === "rev-list" && args.at(-1) === `${OLDER}..${NEWER}` ? NEWER : "";
};

// witness: scripts/connector-source.ts | git("merge-base", "--is-ancestor", source, main); → git("merge-base", "--is-ancestor", main, main);
it("GA-CONNECTORSOURCE: A connector is built of main's newest green commit, and of nothing that is not on main; breaks: a fork whose branch is named main publishes the program every connected computer runs, or the run of an older commit holds a fix back", () => {
  const source = (sha: string, runId: string) =>
    connectorSource({ git, api, started: { source: sha, runId } });
  expect(source(OLDER, "1")).toBe(NEWER);
  expect(source(NEWER, "2")).toBe(NEWER);
  expect(() => source(FOREIGN, "3")).toThrow("not an ancestor");
  expect(connectorSource({ git, api })).toBe(NEWER);
  // By hand, that commit alone.
  expect(connectorSource({ git, api, started: { source: OLDER } })).toBe(OLDER);
});
