// @effect-diagnostics nodeBuiltinImport:off -- the script runs beside plain stand-in programs.
// It starts a shell and a program to quit, so it is the suite's (computer.unit.test.ts holds the rest).
import { expect, it } from "@effect/vitest";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { openScript, runningOf } from "./host/apps.ts";

// witness: apps/server/src/zerops/computer/host/apps.ts | filter((pid) => own.has(pid)) → filter((pid) => pid > 0)
it("YC-OPENMINE: Only what the Mate opened of its own build is its to quit; breaks: a build the person opened themselves, or an editor they have its file open in, is quit with what they had not saved", () => {
  const build = "/w/mine/Counter.app";
  const ps = [
    `  11 ${build}/Contents/MacOS/Counter`,
    ` 222 /bin/bash ${build}/Contents/MacOS/Counter -x`,
    `3333 ${build}/Contents/MacOS/Counter`,
    `  44 /usr/bin/vim ${build}/Contents/MacOS/Counter`,
    "  55 /Applications/Counter.app/Contents/MacOS/Counter",
  ].join("\n");
  const ran = runningOf(ps, build, new Set([11, 222, 44, 55]));
  expect(ran).toEqual({ own: [11, 222], others: [3333] });
});

// witness: apps/server/src/zerops/computer/host/apps.ts | exit ${IN_USE_EXIT}; fi → fi
it("YC-OPENASKS: A build that does not quit when it is asked stays, and the new one is not opened over it; breaks: an app that asks the person to save is ended with their work", async () => {
  const at = NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-open-")));
  const bin = NodePath.join(at, "bin");
  NodeFS.mkdirSync(bin);
  NodeFS.mkdirSync(NodePath.join(at, "Counter.app"));
  const stand = (name: string, script: string) =>
    NodeFS.writeFileSync(NodePath.join(bin, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  stand("lsappinfo", "");
  stand("open", `echo "$@" >> "${at}/opened"`);
  const reopen = async (asked: string) => {
    stand("osascript", asked);
    const running = NodeChildProcess.spawn("sleep", ["20"], { stdio: "ignore" });
    const ended = new Promise<string | null>((resolve) =>
      running.on("exit", (_code, signal) => resolve(signal)),
    );
    const code = await new Promise((resolve) => {
      NodeChildProcess.spawn("/bin/sh", ["-c", openScript(at, "Counter.app", [running.pid!])], {
        env: { PATH: `${bin}:/usr/bin:/bin` },
        stdio: "ignore",
      }).on("exit", resolve);
    });
    running.kill("SIGKILL");
    return [code, await ended, NodeFS.existsSync(NodePath.join(at, "opened"))];
  };
  expect(await reopen("")).toEqual([75, "SIGKILL", false]);
  expect(await reopen('for pid; do :; done; kill "$pid"')).toEqual([0, "SIGTERM", true]);
  NodeFS.rmSync(at, { recursive: true, force: true });
});
