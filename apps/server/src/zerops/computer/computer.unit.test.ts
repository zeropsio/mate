import { expect, it } from "vite-plus/test";

import { admit } from "./attach.ts";
import { confine } from "./host/confine.ts";
import { newestMade, wanted } from "./host/files.ts";
import { labelOf } from "./host/runs.ts";
import { makeScreen } from "./host/screen.ts";
import { listOf, personWorking, withheldIn } from "./host/apps.ts";
import {
  ATTACH_ELSEWHERE,
  ATTACH_FORGOTTEN,
  END,
  ERR,
  type FileHead,
  FilesCut,
  headLine,
  IN_USE_EXIT,
  keptBack,
  makePieceReader,
  OUT,
  piece,
  readFiles,
} from "./wire.ts";
import {
  chooseComputer,
  type ComputerRecord,
  describeComputer,
  keptComputers,
  reported,
} from "./record.ts";
import { computersState, screenPoint } from "../ZeropsComputers.ts";

const computer: ComputerRecord["computer"] = {
  name: "Studio",
  system: "linux",
  version: "Ubuntu 24.04",
  confined: true,
  apps: "none",
  missing: [],
};
const kept: ComputerRecord = { id: "0123456789abcdef", computer };
const hello = { project: "P1", id: kept.id, claim: false };

// witness: apps/server/src/zerops/computer/attach.ts | if (kept === "unreadable") return ATTACH_ELSEWHERE; → if (kept === "unreadable") return ATTACH_FORGOTTEN;
it("YC-ADMIT: A computer leaves for good only when its own Mate no longer has it; breaks: a VPN on another project, or a record that cannot be read just now, makes the person's computer remove itself", () => {
  const cases = [
    [hello, "P1", kept, 0],
    [{ ...hello, claim: true }, "P1", undefined, 0],
    [hello, "P2", kept, ATTACH_ELSEWHERE],
    [{ ...hello, claim: true }, "P2", undefined, ATTACH_ELSEWHERE],
    [hello, "P1", "unreadable", ATTACH_ELSEWHERE],
    [hello, "P1", undefined, ATTACH_FORGOTTEN],
  ] as const;
  for (const [asks, project, record, answer] of cases) {
    expect(admit(asks, project, record)).toBe(answer);
  }
});

// witness: apps/server/src/zerops/computer/wire.ts | read += size; → read += size - PIECE_HEADER;
it("YC-RESUME: A run's output read on after a dropped connection starts right after the last whole piece; breaks: a line of a long render is printed twice, or lost, when the VPN drops", () => {
  const all = Buffer.concat(["one", "two", "three"].map((text) => piece(OUT, Buffer.from(text))));
  const reader = makePieceReader();
  const first = reader.push(all.subarray(0, 12));
  reader.restart();
  const rest = reader.push(all.subarray(reader.read));
  expect([...first, ...rest].map(({ bytes }) => bytes.toString())).toEqual(["one", "two", "three"]);
});

// witness: apps/server/src/zerops/computer/wire.ts | throw new FilesCut("The files did not all arrive: the connection was cut."); → return;
it("YC-CUT: Files that stop coming before their last line are not taken for all of them; breaks: half a folder of renders is brought back and called done", async () => {
  const head: FileHead = { to: "a.txt", size: 1, at: 0, mode: 0o644 };
  const got: string[] = [];
  const read = (...sent: ReadonlyArray<Buffer>) =>
    readFiles(
      (async function* () {
        yield* sent;
      })(),
      async ({ to }) => ({ write: async () => {}, end: async () => void got.push(to) }),
    );
  const cut = await read(headLine(head), Buffer.from("x")).then(
    () => "all of them",
    (error: unknown) => error instanceof FilesCut,
  );
  expect(cut).toBe(true);
  await read(headLine(head), Buffer.from("x"), headLine({ last: true }));
  expect(got).toEqual(["a.txt", "a.txt"]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | mine.size !== file.size || → mine.size < 0 ||
it("YC-WANTED: A copy sends the files that differ and no others; breaks: a changed file stays old on the computer, or every copy sends everything", () => {
  const sent: ReadonlyArray<FileHead> = [
    { to: "same", size: 3, at: 5_000, mode: 0o644 },
    { to: "longer", size: 4, at: 5_000, mode: 0o644 },
    { to: "newer", size: 3, at: 9_000, mode: 0o644 },
    { to: "new", size: 3, at: 5_000, mode: 0o644 },
    { to: "link", size: 0, at: 5_000, mode: 0o777, link: "same" },
    { to: "moved-link", size: 0, at: 5_000, mode: 0o777, link: "same" },
  ];
  const here = new Map<string, { size: number; at: number; link?: string }>([
    // The computer keeps a time finer than a second.
    ["same", { size: 3, at: 5_421 }],
    ["longer", { size: 3, at: 5_000 }],
    ["newer", { size: 3, at: 5_000 }],
    ["link", { size: 4, at: 1, link: "same" }],
    ["moved-link", { size: 4, at: 1, link: "other" }],
  ]);
  expect(wanted(sent, (to) => here.get(to))).toEqual(["longer", "newer", "new", "moved-link"]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | if (count >= MADE_PER_FOLDER) continue; → if (count < 0) continue;
it("YC-MADE: A film's thousands of frames do not hide the other things made; breaks: Made here shows eight frames of one film and not the film", () => {
  const frames = Array.from({ length: 50 }, (_, index) => ({
    path: `takes/1/${index}.jpg`,
    name: `${index}.jpg`,
    kind: "picture" as const,
    at: 1_000 + index,
    size: 1,
  }));
  const film = {
    path: "takes/play.mp4",
    name: "play.mp4",
    kind: "video" as const,
    at: 900,
    size: 1,
  };
  expect(newestMade([...frames, film]).map(({ name }) => name)).toEqual([
    "49.jpg",
    "48.jpg",
    "play.mp4",
  ]);
});

// witness: apps/server/src/zerops/computer/host/apps.ts | now - lastDrive > idle + 2; → now - lastDrive > -1;
it("YC-WORKING: The Mate's own last click never makes the Mac look used by its person; breaks: the Mate waits a minute after each of its own clicks", () => {
  expect(personWorking(5, 1_000, 995)).toBe(false);
  expect(personWorking(5, 1_000, 900)).toBe(true);
  expect(personWorking(90, 1_000, 0)).toBe(false);
  expect(personWorking(undefined, 1_000, 0)).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/confine.ts | return { file: place.own, → return { file: "/usr/bin/env",
it("YC-OWN: What the Mate runs on a Mac starts without the permissions its person gave the connector; breaks: with apps off, a command still photographs the whole screen", () => {
  const place = {
    system: "mac" as const,
    home: "/Users/eva",
    workspace: "/Users/eva/ZeropsMate/shop",
    temp: "/private/tmp/zerops-mate-1",
    reads: [],
    own: "/Users/eva/tools/own",
    hidden: [],
  };
  const command = { file: "/bin/bash", args: ["-c", "make"] };
  const held = confine(place, command, true);
  expect(held.file).toBe(place.own);
  expect(held.args.slice(0, 2)).toEqual(["/usr/bin/sandbox-exec", "-p"]);
  expect(held.args.slice(-3)).toEqual(["/bin/bash", "-c", "make"]);
  expect(confine(place, command, false)).toEqual({
    file: place.own,
    args: ["/bin/bash", "-c", "make"],
  });
});

// witness: apps/server/src/zerops/computer/host/runs.ts | if (bundle !== undefined) return bundle; → if (bundle === "") return bundle;
it("YC-LABEL: A run the Mate gave no name shows the program a person would name; breaks: the tab says bash, env or a path while Blender renders", () => {
  const cases = [
    ["blender -b lamp.blend -a", "Blender"],
    [
      "'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' --headless=new",
      "Google Chrome",
    ],
    ["cd out && FRAMES=3 node ../take.cjs --fast", "node take.cjs"],
    ["sudo nice", "nice"],
  ] as const;
  for (const [line, name] of cases) {
    expect(labelOf(line)).toBe(name);
  }
});

const connect = { mac: "m", windows: "w", linux: "l" };

// witness: apps/server/src/zerops/computer/record.ts | unreadable: files.includes("unreadable"), → unreadable: false,
it("YC-UNREADABLE: A computer whose record cannot be read is never left out unsaid; breaks: the tab tells a person to connect the computer they have connected", () => {
  const some = keptComputers(["unreadable", undefined, kept]);
  expect(computersState(some, new Map(), connect)).toMatchObject({
    computers: [{ id: kept.id, presence: "asking" }],
    unreadable: true,
  });
  expect(computersState(keptComputers([]), new Map(), connect)).toMatchObject({
    computers: [],
    unreadable: false,
  });
});

// witness: apps/server/src/zerops/computer/record.ts | if (one !== undefined && another === undefined) return one; → if (one !== undefined) return one;
it("YC-CHOSEN: With several computers a command runs only on the one it names; breaks: a command meant for the Windows PC runs on the Mac", () => {
  const pc: ComputerRecord = { id: "fedcba9876543210", computer: { ...computer, name: "Desk" } };
  const twin: ComputerRecord = { ...kept, id: "aaaaaaaaaaaaaaaa" };
  const cases = [
    [[kept], undefined, kept.id],
    [[kept, pc], "desk", pc.id],
    [[kept, twin], twin.id, twin.id],
    [[], undefined, 69],
    [[kept, pc], undefined, 64],
    [[kept, twin], "Studio", 64],
    [[kept], "Desk", 64],
  ] as const;
  for (const [all, on, answer] of cases) {
    const chosen = chooseComputer(all, on, connect);
    expect("refused" in chosen ? chosen.exitCode : chosen.id).toBe(answer);
  }
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | x: Math.round(bounds.x + (pixel.x * bounds.width) / (width || bounds.width || 1)), → x: Math.round(bounds.x + pixel.x),
it("YC-POINT: A click on the picture of a window lands on the same spot of the window; breaks: every click on a Retina Mac lands twice as far from the corner", () => {
  const frame = { width: 800, height: 600, bounds: { x: 100, y: 50, width: 400, height: 300 } };
  expect(screenPoint(frame, { x: 400, y: 300 })).toEqual({ x: 300, y: 200 });
});

// witness: apps/server/src/zerops/computer/record.ts | askToAllow(computer.listedAs ?? "node", computer.missing) → askToAllow("Zerops Mate Connector", computer.missing)
it("YC-LISTED: The Mate names the entry the Mac's own settings show; breaks: a person whose Mac still lists node is sent to look for an app that is not there", () => {
  const blocked = { ...computer, apps: "blocked" as const, missing: ["Accessibility"] };
  expect(reported(blocked, true).allow).toContain('turn on node under "Accessibility".');
  expect(reported({ ...blocked, listedAs: "Zerops Mate Connector" }, true).allow).toContain(
    'turn on Zerops Mate Connector under "Accessibility".',
  );
});

// witness: apps/server/src/zerops/computer/record.ts | asking: computer.settingUp → asking: false
it("YC-READY: A Mac still getting ready after the person allowed it says that; breaks: the person is sent to a question that no longer stands on their Mac", () => {
  const asking = { ...reported({ ...computer, apps: "asking" }, true), id: "mac" };
  expect(describeComputer(asking, connect)).toContain("is being asked");
  expect(describeComputer({ ...asking, settingUp: true }, connect)).toContain("still gets ready");
});

// witness: apps/server/src/zerops/computer/host/apps.ts | return major === 27 && minor < 3 → return major >= 27
it("YC-MACLIST: A permission is named by the list this Mac's settings have; breaks: a person is sent to a list their macOS does not show", () => {
  expect(
    ["14.7", "26.1", "27.2", "27.3.1", "28.0"].map((version) => listOf("control", version)),
  ).toEqual([
    "Accessibility",
    "Accessibility",
    "Device Control and Data Access",
    "System & App Protection Override",
    "System & App Protection Override",
  ]);
  expect(["14.7", "15.0"].map((version) => listOf("screen", version))).toEqual([
    "Screen Recording",
    "Screen & System Audio Recording",
  ]);
  expect(withheldIn("control yes\nscreen no\n")).toEqual(["screen"]);
  expect(withheldIn("")).toEqual(["control", "screen"]);
});

// witness: apps/server/src/zerops/computer/host/screen.ts | (running > 0 || now() - last < BETWEEN_COMMANDS_MS) → running > 0
it("YC-SCREEN: One Mate at a time uses a computer's screen, and keeps it while it thinks about its next step; breaks: two Mates click into each other's work on a person's computer", () => {
  let now = 0;
  const screen = makeScreen(() => now);
  expect(screen.take("A")).toBe(true);
  now = 200_000;
  expect(screen.take("B")).toBe(false);
  screen.done("A", true);
  now += 59_000;
  expect(screen.take("B")).toBe(false);
  expect(screen.take("A")).toBe(true);
  screen.done("A", false);
  now += 60_000;
  expect(screen.take("B")).toBe(true);
  // Its program ended in the middle: the screen is free at once.
  screen.gone("B");
  expect(screen.take("A")).toBe(true);
});

// witness: apps/server/src/zerops/computer/wire.ts | return code === IN_USE_EXIT ? Buffer.concat(said).toString("utf8").trim() : undefined; → return undefined;
it("YC-KEPTBACK: A press the Mac kept back for another Mate comes back with the Mac's own reason, one it made with none; breaks: what a person types into the window is lost and nothing says so", async () => {
  const answer = async function* (code: number, words: string) {
    const told = Buffer.concat([
      piece(ERR, Buffer.from(`${words}\n`)),
      piece(END, Buffer.from(JSON.stringify({ code }))),
    ]);
    yield told.subarray(0, 9);
    yield told.subarray(9);
  };
  expect(await keptBack(answer(IN_USE_EXIT, "Another Zerops Mate is using apps."))).toBe(
    "Another Zerops Mate is using apps.",
  );
  expect(await keptBack(answer(0, "a warning"))).toBeUndefined();
});
