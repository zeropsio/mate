import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import { expect, it } from "vite-plus/test";

import {
  allowWords,
  appPlainName,
  browserSystem,
  shownComputer,
  systemHoldsFolder,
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

// witness: apps/web/src/components/zerops/computer.logic.ts | (list) => list !== ADDED_BY_HAND → (list) => list !== ""
it("MN-ALLOWWORDS: Where macOS lists the connector by itself the person turns it on, and since 27.3 they add it with + and choose its apps; breaks: a person on 27.3 looks for a switch their Mac does not have.", () => {
  const screen = "Screen & System Audio Recording";
  expect(allowWords("Connector", ["Accessibility", screen])).toBe(
    `turn on Connector under "Accessibility" and "${screen}".`,
  );
  expect(allowWords("Connector", ["System & App Protection Override", screen])).toBe(
    `press + under "System & App Protection Override", choose Connector and add the apps it may use. Then turn it on under "${screen}".`,
  );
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
