// @effect-diagnostics nodeBuiltinImport:off -- the rule it tests is two public files' text.
import * as NodeFS from "node:fs";

import type { ComputerPress, ComputerView } from "@t3tools/client-runtime/zerops/computers";
import { expect, it } from "vite-plus/test";

import {
  appPlainName,
  browserSystem,
  CONNECTING_PAUSED_WORDS,
  makeWindowInput,
  shownComputer,
  systemHoldsFolder,
  type ComputerActed,
  type WindowRefusal,
} from "./computer.logic.ts";

// witness: apps/web/src/components/zerops/computer.logic.ts | if (/^win/iu.test(platform)) return "windows"; → if (/^windows/iu.test(platform)) return "windows";
it("MN-SYSTEMFIRST: The line to paste starts on the system the person's browser runs on, a Mac where it is neither Windows nor Linux; breaks: a person on a Windows PC is handed the Mac's line first.", () => {
  expect(browserSystem("Win32")).toBe("windows");
  expect(browserSystem("Linux x86_64")).toBe("linux");
  expect(browserSystem("MacIntel")).toBe("mac");
  expect(browserSystem("iPhone")).toBe("mac");
});

// witness: apps/web/src/components/zerops/computer.logic.ts | const name = file.replace(/\.(?:app|exe)$/iu, ""); → const name = file;
it("MN-APPNAME: The open app is headed by its plain name: its path and .app or .exe left out, a bundle id's last part capitalised; breaks: the heading reads /Applications/Blender.app or com.apple.Safari.", () => {
  expect(appPlainName("/Applications/Blender.app")).toBe("Blender");
  expect(appPlainName("C:\\Program Files\\Blender Foundation\\blender.exe")).toBe("blender");
  expect(appPlainName("com.apple.Safari")).toBe("Safari");
  expect(appPlainName("org.blenderfoundation.blender")).toBe("Blender");
  expect(appPlainName("Final Cut Pro")).toBe("Final Cut Pro");
});

const computer = (id: string, presence: ComputerView["presence"], running = 0): ComputerView => ({
  id,
  computer: { name: id, system: "mac", version: "26", confined: true, apps: "off", missing: [] },
  presence,
  runs: Array.from({ length: running }, (_, run) => ({
    id: `${id}-${String(run)}`,
    label: "render",
    startedAt: 0,
  })),
  inUse: false,
  made: [],
});

// witness: apps/web/src/components/zerops/computer.logic.ts | (one.runs.length > 0 || one.app !== undefined) → (one.runs.length === 0)
it("MN-SHOWN: Of several computers the page opens on the one the Mate works on, and stays on the one the person picked while it is listed; breaks: the page opens on a computer with nothing going on while another renders, that render's Stop out of sight.", () => {
  const three = [computer("away", "away"), computer("idle", "here"), computer("busy", "here", 1)];
  expect(shownComputer(three, undefined)?.id).toBe("busy");
  expect(shownComputer(three, "idle")?.id).toBe("idle");
  expect(shownComputer(three.slice(0, 2), "busy")?.id).toBe("idle");
  expect(shownComputer([computer("away", "away")], undefined)?.id).toBe("away");
  expect(shownComputer([], undefined)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/computer.logic.ts | if (system === "windows") return "never"; → if (system === "linux") return "never";
it("MN-HOLDS: Before a computer is connected the page says what its system does with the Mate's folder: a Mac holds the Mate to it, Windows cannot, Linux does where it has the tool; breaks: a person pastes the line on a Windows PC believing the Mate cannot open their other files.", () => {
  expect(systemHoldsFolder("mac")).toBe("always");
  expect(systemHoldsFolder("windows")).toBe("never");
  expect(systemHoldsFolder("linux")).toBe("where-it-can");
});

const bounds = { x: 0, y: 0, width: 10, height: 10 };
const on = { app: "Mail", bounds };

const busy = "Another Zerops Mate is using apps on this Mac right now.";

// witness: apps/web/src/components/zerops/computer.logic.ts | if (drop === true) kept = kept.slice(1); → if (refused !== undefined) kept = [];
it("MN-WINDOWINPUT: What the computer kept back, or never reached it, waits in the window and goes in before what the person types or clicks next; breaks: words typed while another Mate uses the Mac are gone without a word, or land where a later click put them", async () => {
  let answer: ComputerActed = { took: true, refused: busy };
  const reached: ComputerPress[] = [];
  const act = async (press: ComputerPress) => {
    if (answer.took && answer.refused === undefined) reached.push(press);
    return answer;
  };
  const said: Array<WindowRefusal | undefined> = [];
  const input = makeWindowInput("Mail", (refusal) => said.push(refusal));
  input.type("hel", bounds);
  await input.flush(act);
  input.type("lo", bounds);
  await input.click(act, 4, 5, bounds);
  answer = { took: false };
  await input.flush(act);
  expect(said).toEqual([
    { words: busy, typed: true },
    { words: busy, typed: true },
  ]);
  expect(reached).toEqual([]);
  answer = { took: true };
  await input.click(act, 4, 5, bounds);
  expect(reached).toEqual([
    { kind: "text", text: "hello", on },
    { kind: "click", x: 4, y: 5, on },
  ]);
  expect(said.at(-1)).toBeUndefined();
  // Another window stands there now: what was typed for the one before never goes into it, and
  // what was typed for the one there now waits for it.
  answer = { took: true, refused: "The window has just changed.", drop: true };
  const other = { ...bounds, x: 50 };
  input.type("for the first", bounds);
  input.type("for the other", other);
  await input.flush(act);
  expect(said.at(-1)).toEqual({ words: "The window has just changed.", typed: true });
  answer = { took: true };
  await input.click(act, 6, 7, other);
  expect(reached.slice(2)).toEqual([
    { kind: "text", text: "for the other", on: { app: "Mail", bounds: other } },
    { kind: "click", x: 6, y: 7, on: { app: "Mail", bounds: other } },
  ]);
});

// witness: apps/web/src/components/zerops/computer.logic.ts | const words = typed; → const words: typeof typed = [];
it("MN-WINDOWORDER: What is typed after a click goes in after it, also while the words before it are still on their way; breaks: a word typed for the field just clicked lands in the one before it", async () => {
  const reached: string[] = [];
  let answerFirst = () => {};
  const held = new Promise<void>((resolve) => (answerFirst = resolve));
  const act = async (press: ComputerPress) => {
    reached.push(press.kind === "text" ? press.text : press.kind);
    if (reached.length === 1) await held;
    return { took: true };
  };
  const input = makeWindowInput("Mail", () => {});
  input.type("first", bounds);
  void input.flush(act);
  void input.click(act, 4, 5, bounds);
  input.type("second", bounds);
  const over = input.flush(act);
  answerFirst();
  await over;
  expect(reached).toEqual(["first", "click", "second"]);
});

// witness: apps/web/public/computer.sh | echo "Connecting a computer → true "Connecting a computer
it("MN-PAUSED: While connecting is paused, the line pasted on any system says so and ends before it installs, asks or changes anything; breaks: a computer gets connected during the pause.", () => {
  const steps = (name: string) =>
    NodeFS.readFileSync(new URL(`../../../public/${name}`, import.meta.url), "utf8")
      .split("\n")
      .filter((line) => line !== "" && !line.startsWith("#"));
  expect(steps("computer.sh").slice(0, 3)).toEqual([
    `echo "${CONNECTING_PAUSED_WORDS}"`,
    "[ -t 0 ] || cat >/dev/null",
    "exit 0",
  ]);
  // PowerShell takes parameters only as a script's first statement.
  expect(steps("computer.ps1").slice(0, 3)).toEqual([
    "param([string]$Project, [string]$Mate = 'zcp')",
    `Write-Host '${CONNECTING_PAUSED_WORDS}'`,
    "return",
  ]);
});
