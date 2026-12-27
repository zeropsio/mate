// @effect-diagnostics nodeBuiltinImport:off -- the script runs beside plain stand-in programs.
// It starts a shell and a program to quit, so it is the suite's (computer.unit.test.ts holds the rest).
import { expect, it } from "@effect/vitest";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { openScript } from "./host/apps.ts";

// witness: apps/server/src/zerops/computer/host/apps.ts | ${quote(workspace)}/*) → *)
it("YC-OPENMINE: Opening an app by its path quits only what runs of the Mate's own build; breaks: the person's open Blender, or an editor they have the build's file open in, is quit with what they had not saved", async () => {
  const at = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-open-")));
  const bin = NodePath.join(at, "bin");
  NodeFS.mkdirSync(bin);
  for (const name of ["open", "lsappinfo"]) {
    NodeFS.writeFileSync(NodePath.join(bin, name), "#!/bin/sh\n", { mode: 0o755 });
  }
  const quits = async (app: string, command = `${app}/Contents/MacOS/x`) => {
    NodeFS.mkdirSync(app, { recursive: true });
    const running = NodeChildProcess.spawn("sleep", ["20"], { stdio: "ignore" });
    const ended = new Promise<string | null>((resolve) =>
      running.on("exit", (_code, signal) => resolve(signal)),
    );
    // Listed once: after it was quit nothing runs.
    NodeFS.writeFileSync(
      NodePath.join(bin, "ps"),
      `#!/bin/sh\nkill -0 ${running.pid} 2>/dev/null && echo "${running.pid} ${command}"\n`,
      { mode: 0o755 },
    );
    NodeChildProcess.spawnSync("/bin/sh", ["-c", openScript(at, app, NodePath.join(at, "mine"))], {
      env: { PATH: `${bin}:/usr/bin:/bin` },
    });
    running.kill("SIGKILL");
    return (await ended) === "SIGTERM";
  };
  expect(await quits(NodePath.join(at, "mine", "Counter.app"))).toBe(true);
  expect(await quits(NodePath.join(at, "theirs", "Blender.app"))).toBe(false);
  const mine = NodePath.join(at, "mine", "Counter.app");
  expect(await quits(mine, `/usr/bin/vim ${mine}/Contents/MacOS/x`)).toBe(false);
  NodeFS.rmSync(at, { recursive: true, force: true });
});
