/** A made-up Mate, Juno, as the person's computers would show it themselves. */
import type { SignShown, TerminalShown } from "~/components/zerops/ZeropsComputerThere";

import type states from "./computer-there.states";

const question = (computer: string, press: string, apps = false) => [
  `Juno (project juno-shop) will be able to use ${computer}'s programs, files and accounts as ada, also while you're away.${apps ? " It will also see and use apps: macOS asks you for that itself." : ""}`,
  "",
  `Press ${press} to allow it, or Ctrl+C to leave everything as it is.`,
];

export const computerThereFixtures: Record<
  (typeof states.states)[number]["id"],
  TerminalShown | SignShown
> = {
  "mac-question": { kind: "terminal", title: "Terminal", lines: question("this Mac", "Return") },
  "mac-question-apps": {
    kind: "terminal",
    title: "Terminal",
    lines: question("this Mac", "Return", true),
  },
  "windows-question": {
    kind: "terminal",
    title: "PowerShell",
    lines: question("this PC", "Enter"),
  },
  "linux-question": {
    kind: "terminal",
    title: "Terminal",
    lines: question("this computer", "Enter"),
  },
  "mac-connected": {
    kind: "terminal",
    title: "Terminal",
    lines: [
      ...question("this Mac", "Return"),
      "",
      "Connected. Juno goes on in Mate.",
      'macOS now says "Zerops Mate Connector" can run in the background. That\'s this.',
      "To stop Juno: the Juno sign in the menu bar, or Your computers in Mate.",
    ],
  },
  "mac-sign": {
    kind: "sign",
    system: "mac",
    mates: [{ name: "Juno", doing: "Testing the shop app · iPhone simulator · 3 min" }],
  },
  "mac-sign-stopped": {
    kind: "sign",
    system: "mac",
    mates: [{ name: "Juno", stopped: "14:32" }],
  },
  "mac-sign-two": {
    kind: "sign",
    system: "mac",
    mates: [{ name: "Juno", doing: "Rendering the lamp · Blender · 3 min" }, { name: "Otto" }],
  },
  "windows-sign": {
    kind: "sign",
    system: "windows",
    mates: [{ name: "Juno", doing: "Exporting the floor plans · AutoCAD · 2 min" }],
  },
  "linux-sign": {
    kind: "terminal",
    title: "Terminal",
    lines: [
      "$ mate-connector",
      "Juno (project juno-shop) can use this computer's programs, files and accounts as ada.",
      "Training the model · graphics card · 47 min",
      "",
      "$ mate-connector stop",
      "Stopped at 14:32. Nothing Juno started here is running.",
      "What it changed or sent stays. To let it go on: mate-connector go-on",
    ],
  },
};
