// @effect-diagnostics nodeBuiltinImport:off -- the steps go to a plain stand-in program.
import { expect, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { makeHands } from "./hands.ts";

// witness: apps/server/src/zerops/computer/host/hands.ts | if (waiting.delete(id)) → void end(); if (true)
it("YC-HANDSLATE: A step an app never answers says how long it waited; breaks: the Mate reads that nothing was done and types it again", async () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-hands-"));
  const tool = NodePath.join(root, "app-hands");
  NodeFS.writeFileSync(tool, "#!/bin/sh\nexec sleep 60\n", { mode: 0o755 });
  const hands = makeHands(tool, () => ({}));
  try {
    const { code, said } = await hands.ask({ do: "type" }, 0.05);
    expect(code).toBe(1);
    expect(said).toContain("did not answer in 0.05 s");
  } finally {
    await hands.end();
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});

// witness: apps/server/src/zerops/computer/host/hands.ts | await gone; →
it("YC-ENDHEARD: What the person said is answered only once the hands go by it, or are gone; breaks: End reads as done on the page while the Mate still types", async () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-hands-"));
  const tool = NodePath.join(root, "app-hands");
  // Hears after a while, and lets go as slowly.
  NodeFS.writeFileSync(
    tool,
    `#!${process.execPath}
const { writeFileSync } = require("node:fs");
const later = (what) => setTimeout(what, 300);
process.on("SIGTERM", () => later(() => {
  writeFileSync(__dirname + "/gone", "");
  process.exit(0);
}));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const { n, id } = JSON.parse(line);
  if (id !== undefined) return console.log(JSON.stringify({ id, code: 0, said: "" }));
  later(() => {
    writeFileSync(__dirname + "/heard", String(n));
    console.log(JSON.stringify({ heard: n }));
  });
});
`,
    { mode: 0o755 },
  );
  const at = (name: string) => NodePath.join(root, name);
  const hands = makeHands(tool, () => ({}));
  try {
    await hands.ask({ do: "read" }, 5);
    await hands.say();
    expect(NodeFS.readFileSync(at("heard"), "utf8")).toBe("1");
    void hands.end();
    await hands.say();
    expect(NodeFS.existsSync(at("gone"))).toBe(true);
  } finally {
    await hands.end();
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});
