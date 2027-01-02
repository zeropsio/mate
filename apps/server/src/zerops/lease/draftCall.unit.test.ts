import type { SpiToolCall } from "@t3tools/contracts";
import type { HqMateState } from "@t3tools/shared/mateLink";
import { expect, it } from "vite-plus/test";

import { draftCallOf, draftsOfCall } from "./draftCall.ts";

const APP = "app-a";
const repoAt = (repo: string, app = APP) => `https://hq.example.test/git/org/${app}/${repo}`;
const change = (number: number, branch: string, repos: ReadonlyArray<string>, state = "open") =>
  ({ number, branch, state, title: "", repos: repos.map((repo) => ({ repo })) }) as never;
const state: Pick<HqMateState, "appId" | "changes"> = {
  appId: APP,
  changes: [
    change(13, "mate/wren/13", ["docs"]),
    change(12, "mate/wren/12", ["deck"]),
    change(11, "mate/wren/11", ["docs"], "merged"),
  ],
};
const call = (
  name: string,
  input: Readonly<Record<string, unknown>>,
  answer: unknown,
  failed = false,
): SpiToolCall => ({
  name,
  rawName: `mcp__zerops__${name}`,
  arguments: input,
  result: { text: JSON.stringify(answer), failed },
});
const acquired = (branch: string, more: Readonly<Record<string, unknown>> = {}, repo = "docs") =>
  call(
    "zerops_lease",
    { action: "acquire", branch },
    {
      leases: [{ alias: "docspool-9", repo: repoAt(repo), branch, ...more }],
    },
  );
const named = (of: SpiToolCall, hq: typeof state | null = state) => {
  const said = draftCallOf(of);
  if (said === undefined) return [];
  return ("handed" in said ? [said.handed] : draftsOfCall(said, hq)).map(({ number }) => number);
};

// witness: apps/server/src/zerops/lease/draftCall.ts |           change.branch === branch && change.repos.some((entry) => entry.repo === repo), →           change.branch === branch,
it("LB-DRAFTCOPY: Taking the copy of an open Draft's branch names that Draft, a copy the Mate held already included, by its repository and branch in the Mate's own application; a branch no open Draft is on, another repository's or application's branch of that name, a merged Draft's and a silent HQ name none; breaks: a Draft reads ready to accept while the Mate goes on in the copy it kept, or a run is said to change a Draft it never took", () => {
  expect(named(acquired("mate/wren/13")), "a new copy").toEqual([13]);
  expect(named(acquired("mate/wren/13", { reused: true })), "a copy held already").toEqual([13]);
  expect(named(acquired("comparison-pages")), "new work").toEqual([]);
  expect(named(acquired("mate/wren/13", {}, "deck")), "another repository's branch").toEqual([]);
  expect(
    named(acquired("mate/wren/13", { repo: repoAt("docs", "app-b") })),
    "another application's",
  ).toEqual([]);
  expect(named(acquired("mate/wren/11")), "a merged Draft's").toEqual([]);
  expect(named(acquired("mate/wren/13"), null), "HQ silent").toEqual([]);
});

// witness: apps/server/src/zerops/lease/draftCall.ts |   const text = call.result?.failed === true ? undefined : call.result?.text; →   const text = call.result?.text;
it("LB-DRAFTCALL: Work zcp placed into a Draft, and a Draft handed over, name that Draft; a working note on a Draft, a status of the copies, a release and a call that failed name none; breaks: looking at the copies says every Draft is being changed", () => {
  const url = `https://hq.example.test/changes/${APP}/13`;
  const workflow = (action: string, more = {}, failed = false) =>
    call("zerops_workflow", { action, ...more }, { change: 13, changeUrl: url }, failed);
  expect(
    named(call("zerops_lease", { action: "acquire" }, { placed: { into: 13, branch: "x" } })),
    "placed into it",
  ).toEqual([13]);
  expect(named(workflow("open-change"), null), "opened").toEqual([13]);
  expect(named(workflow("describe-change", { handover: true }), null), "handed over").toEqual([13]);
  expect(named(workflow("describe-change")), "a working note").toEqual([]);
  const copies = { leases: [{ repo: repoAt("docs"), branch: "mate/wren/13" }] };
  for (const action of ["status", "release"])
    expect(named(call("zerops_lease", { action }, copies)), action).toEqual([]);
  expect(named(workflow("open-change", {}, true)), "failed").toEqual([]);
});
