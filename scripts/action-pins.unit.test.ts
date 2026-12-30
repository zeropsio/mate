// @effect-diagnostics nodeBuiltinImport:off -- it reads the repository's workflows.
import { parse } from "yaml";
import { expect, it } from "vite-plus/test";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const workflows = NodePath.join(import.meta.dirname, "..", ".github", "workflows");

/** Each `uses:` of another repository's action that names a tag or branch, not a commit. */
export const unpinnedActions = (name: string, text: string): ReadonlyArray<string> =>
  text.split("\n").flatMap((line, index) => {
    const used = /^\s*(?:-\s+)?uses:\s*(\S+)/u.exec(line)?.[1];
    if (used === undefined || used.startsWith("./") || used.startsWith("docker://")) return [];
    return /@[0-9a-f]{40}$/u.test(used) ? [] : [`${name}:${index + 1} ${used}`];
  });

// witness: .github/workflows/deploy-dev.yml | - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6.1.0 → - uses: actions/checkout@v6
it("GA-ACTIONPINS: Every workflow runs another repository's action at a commit, so a moved tag cannot change what runs beside the release and deploy tokens; breaks: whoever moves an action's tag runs code in a job that holds a write token", () => {
  const found = NodeFS.readdirSync(workflows)
    .filter((name) => /\.ya?ml$/u.test(name))
    .flatMap((name) =>
      unpinnedActions(name, NodeFS.readFileSync(NodePath.join(workflows, name), "utf8")),
    );
  expect(found).toEqual([]);
  expect(
    unpinnedActions("x.yml", "      - uses: actions/checkout@v6\n        uses: ./local"),
  ).toEqual(["x.yml:1 actions/checkout@v6"]);
});

// witness: .github/workflows/release-web.yml | needs: connector → needs: []
it("GA-CONNECTORORDER: Only a web release or a manual run starts the connector release, and the web waits for it; breaks: the web and connector publish out of order", () => {
  const workflow = (name: string) =>
    parse(NodeFS.readFileSync(NodePath.join(workflows, name), "utf8"));
  const web = workflow("release-web.yml");
  const connector = workflow("release-connector.yml");
  expect(web.jobs.release.needs).toBe("connector");
  expect(web.jobs.connector.uses).toBe("./.github/workflows/release-connector.yml");
  expect(web.jobs.release.steps).toContainEqual(
    expect.objectContaining({
      env: expect.objectContaining({ CONNECTOR_SHA: "${{ needs.connector.outputs.source }}" }),
      run: expect.stringContaining('--connector-sha "$CONNECTOR_SHA"'),
    }),
  );
  expect(connector.on.workflow_call.outputs.source.value).toBe(
    "${{ jobs.release.outputs.source }}",
  );
  expect(Object.keys(connector.on).sort()).toEqual(["workflow_call", "workflow_dispatch"]);
});
