// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";

import { renderCommandShim } from "./CommandShim.ts";
import { isAttach } from "./ownWork.ts";

// witness: apps/server/src/zerops/computer/ownWork.ts | return words[0] === "--" ? words[1] === "attach" : words[0] === "attach"; → return words[0] === "attach";
it("YC-ATTACHKNOWN: The Mate knows the link process that the computer's own command starts; breaks: an old link is never ended, and the program at the computer goes on saying the Mate can use it", () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "own-work-"));
  try {
    const entry = NodePath.join(dir, "bin.mjs");
    NodeFS.writeFileSync(entry, "console.log(JSON.stringify(process.argv))");
    const shim = NodePath.join(dir, "computer");
    NodeFS.writeFileSync(shim, renderCommandShim(process.execPath, entry), { mode: 0o755 });
    const started = (...words: string[]): string[] =>
      JSON.parse(NodeChildProcess.execFileSync(shim, words, { encoding: "utf8" }));

    expect(isAttach(started("attach", "hello"))).toBe(true);
    expect(isAttach(started("run", "attach"))).toBe(false);
  } finally {
    NodeFS.rmSync(dir, { recursive: true, force: true });
  }
});
