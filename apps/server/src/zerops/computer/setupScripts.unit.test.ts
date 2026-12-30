// @effect-diagnostics nodeBuiltinImport:off -- it reads the scripts the web serves.
import * as NodeFS from "node:fs";

import { expect, it } from "@effect/vitest";

import { CONNECTOR_RELEASES, CONNECTOR_RELEASES_HERE } from "@t3tools/shared/connectorReleases";

import { NODE_DIGESTS, NODE_VERSION, renderSetup } from "./setupScripts.ts";

const script = (name: string) =>
  NodeFS.readFileSync(new URL(`../../../../web/public/${name}`, import.meta.url), "utf8");

// witness: apps/web/public/computer.sh | node_version=24.24.0 → node_version=24.23.0
it("YC-SAMENODE: The line from the page gets the very Node.js the Mate's own setup does, checked against the same digests; breaks: every new computer ends at The download is damaged, or runs two of them", () => {
  const unix = script("computer.sh");
  const windows = script("computer.ps1");
  expect(unix).toContain(`node_version=${NODE_VERSION}\n`);
  expect(windows).toContain(`$nodeVersion = '${NODE_VERSION}'`);
  for (const [build, digest] of Object.entries(NODE_DIGESTS)) {
    if (build.startsWith("win-"))
      expect(windows).toContain(`$build = '${build}'; $sum = '${digest}'`);
    else expect(unix).toContain(`build=${build} sum=${digest} ;;`);
  }
});

// witness: apps/web/public/computer.sh | mktemp -d "$HOME/.zerops-mate/.setup.XXXXXX" → mktemp -d
it("YC-SETUPHOME: What a setup starts before it is in its place lies in the person's own folder, never among temporary files; breaks: on a Linux that lets nothing start from there every setup says the system is not supported", () => {
  const scripts = [
    script("computer.sh"),
    renderSetup("linux", { project: "P1", host: "zcp", program: Buffer.from("p") }),
  ];
  for (const each of scripts) {
    const made = each.match(/\$\(mktemp[^)]*\)/g) ?? [];
    expect(made.length).toBeGreaterThan(0);
    for (const one of made) expect(one).toMatch(/"\$(HOME\/\.zerops-mate|base)\//);
  }
});

// witness: apps/web/public/computer.ps1 | https://get.zerops.io/mate-connector/releases → https://get.zerops.io/connector/releases
it("YC-SAMEPLACE: The line from the page gets the connector from the very place it later takes its next version from; breaks: a first setup finds nothing there, or starts one that never updates", () => {
  for (const name of ["computer.sh", "computer.ps1"]) {
    expect(script(name)).toContain(CONNECTOR_RELEASES);
    expect(script(name)).toContain(`${CONNECTOR_RELEASES_HERE}"`);
  }
});
