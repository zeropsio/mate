import type { ComputerPress, ComputerView } from "@t3tools/client-runtime/zerops/computers";
import type { HqMateEntriesPage } from "@t3tools/shared/hqActivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { computerLevelsFixtures } from "../../design/computer-levels.fixtures";
import {
  appPlainName,
  browserSystem,
  computerName,
  type Allowing,
  closesOf,
  connectLines,
  sameLine,
  computerLevelOf,
  makeWindowInput,
  whenWords,
  shownComputer,
  type ComputerActed,
  type WindowRefusal,
  doorStandsOf,
  givesWords,
  readAsked,
  updateNeededWords,
} from "./computer.logic.ts";
import { LoanRow } from "./ZeropsComputerLoan";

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

const bounds = { x: 0, y: 0, width: 10, height: 10 };
const on = { app: "Mail", bounds };

const busy = "Another Zerops Mate is using apps on this Mac right now.";

// witness: apps/web/src/components/zerops/computer.logic.ts | if (drop === true) { → if (refused !== undefined) {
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

// witness: packages/shared/src/computerNames.ts | name.toLowerCase()).length < 2) → name.toLowerCase()).length < 9)
it("MN-SAMENAME: Two computers of one name are told apart by the start of their ids; breaks: the person forgets or stops the wrong Mac", () => {
  const named = (id: string, name: string) => ({ id, computer: { name } }) as ComputerView;
  const all = [named("a81f20c4", "Mac"), named("5d03e7b9", "mac"), named("77aa0011", "Studio")];
  expect(all.map((one) => computerName(one, all))).toEqual(["Mac (a81f)", "mac (5d03)", "Studio"]);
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

// witness: apps/web/src/components/zerops/computer.logic.ts | if (dropped.times === madeAt) return send(act, words, click); → if (dropped.times >= madeAt) return send(act, words, click);
it("MN-WINDOWLOST: A click and what is typed after it, made while words were on their way, stay here once those words are lost, and the row says so; breaks: Send is pressed in the message whose words never came", async () => {
  const reached: string[] = [];
  let answerFirst = () => {};
  const held = new Promise<void>((resolve) => (answerFirst = resolve));
  const act = async (press: ComputerPress): Promise<ComputerActed> => {
    reached.push(press.kind === "text" ? press.text : press.kind);
    if (reached.length > 1) return { took: true };
    await held;
    return { took: true, refused: "Nothing says whether it went in.", drop: true };
  };
  const said: Array<WindowRefusal | undefined> = [];
  const input = makeWindowInput("Mail", (refusal) => said.push(refusal));
  input.type("first", bounds);
  void input.flush(act);
  void input.click(act, 4, 5, bounds);
  input.type("second", bounds);
  const over = input.flush(act);
  answerFirst();
  await over;
  expect(reached).toEqual(["first"]);
  expect(said.at(-1)).toEqual({ words: "Nothing says whether it went in.", typed: true });
  await input.flush(act);
  expect(reached).toEqual(["first", "second"]);
  expect(said.at(-1)).toBeUndefined();
});

const matesOwn = {
  mac: "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- Rw4yXuCE",
  windows: "& (irm https://elsewhere.example/computer.ps1)",
  linux: "curl -fsSL https://elsewhere.example/computer.sh | sh",
};
const hosted = {
  origin: "https://mate.zerops.io",
  projectId: "Rw4yXuCE",
  mateName: "Juno",
  projectName: "juno-shop",
};

// witness: apps/web/src/components/zerops/computer.logic.ts | if (project === undefined || project !== projectId || !ORIGIN.test(origin)) return undefined; → if (project === undefined) return undefined;
it("MN-LINE: The line to paste is put together by the page: its own address, the page's project and the level ticked, and there is none where the Mate names another project; breaks: a Mate's own words reach the person's terminal, or a computer is connected to someone else's project", () => {
  expect(connectLines(matesOwn, hosted, { level: "files" })).toEqual({
    mac: "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- Rw4yXuCE zcp files 'Juno (project juno-shop)'",
    linux:
      "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- Rw4yXuCE zcp files 'Juno (project juno-shop)'",
    windows:
      "$MateLine = 'Rw4yXuCE', 'zcp', 'files', 'Juno (project juno-shop)'; irm https://mate.zerops.io/computer.ps1 | iex",
  });
  // Connecting again asks for nothing, so it names no level.
  expect(connectLines(matesOwn, hosted)?.mac).toBe(
    "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- Rw4yXuCE zcp",
  );
  // A page from another address has the program come from there too.
  const near = connectLines(
    matesOwn,
    { ...hosted, origin: "http://localhost:5173" },
    { level: "apps" },
  );
  expect(near?.mac).toContain(
    "http://localhost:5173/computer.sh | MATE_FROM=http://localhost:5173 sh",
  );
  expect(near?.windows).toMatch(/^\$env:MATE_FROM='http:\/\/localhost:5173'; \$MateLine = /u);
  expect(
    connectLines(matesOwn, { ...hosted, projectId: "another" }, { level: "files" }),
  ).toBeUndefined();
  expect(
    connectLines(matesOwn, { ...hosted, projectId: undefined }, { level: "files" }),
  ).toBeUndefined();
  expect(
    connectLines({ ...matesOwn, mac: `${matesOwn.mac}; date` }, hosted, { level: "files" }),
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/computer.logic.ts | given = [level ?? "''", → given = [level ?? "",
it("MN-COMPUTERLINE: The word a new computer asks with stands in the line behind the level and the name in their places, and there is no line where the Mate's address can't be told; breaks: the computer takes the word for a level, or its line ends in a refusal the page could have spared", () => {
  const word = "Zk3vQ8mT1xYb6Rc9LpW2dA";
  const at = { ...hosted, mateAddress: "https://juno.example.com/mate/" };
  const asks = `'https://juno.example.com/mate/${word}'`;
  const whole = connectLines(matesOwn, at, { level: "files" }, word);
  expect(whole?.mac).toMatch(new RegExp(` zcp files 'Juno \\(project juno-shop\\)' ${asks}$`, "u"));
  expect(whole?.windows).toContain(` 'zcp', 'files', 'Juno (project juno-shop)', ${asks}; irm `);
  expect(connectLines(matesOwn, at, undefined, word)?.linux).toContain(` zcp '' '' ${asks}`);
  const nameless = connectLines(matesOwn, { ...at, mateName: "Ju'no" }, { level: "apps" }, word);
  expect(nameless?.mac).toContain(` zcp apps '' ${asks}`);
  expect(connectLines(matesOwn, hosted, { level: "files" }, word)).toBeUndefined();
  expect(connectLines(matesOwn, at, { level: "files" }, "x'; date #aaaaaaaaaa")).toBeUndefined();
  // The word changes by itself; what the person copied is still the line shown.
  const later = connectLines(matesOwn, at, { level: "files" }, "another-word-0123456789");
  expect(sameLine(whole?.mac ?? "", later?.mac ?? "")).toBe(true);
  expect(sameLine(whole?.windows ?? "", later?.windows ?? "")).toBe(true);
  expect(
    sameLine(whole?.mac ?? "", connectLines(matesOwn, at, { level: "apps" }, word)?.mac ?? ""),
  ).toBe(false);
});

// witness: apps/web/src/components/zerops/computer.logic.ts | if (howLong !== undefined) given.push(howLongWord(howLong, keepOpen, closes)); → given.push(howLongWord(howLong ?? "always", keepOpen, closes));
it("MN-LINELENT: The line says for how long once the person chose it and says nothing of it before, its place last; breaks: a computer nobody chose a time for is lent always", () => {
  const at = { ...hosted, mateAddress: "https://juno.example.com/mate/" };
  const word = "Zk3vQ8mT1xYb6Rc9LpW2dA";
  const work = connectLines(matesOwn, at, { level: "programs", howLong: "work" }, word);
  expect(work?.mac).toMatch(/\/Zk3vQ8mT1xYb6Rc9LpW2dA' for=this-work$/u);
  expect(work?.windows).toContain(`${word}', 'for=this-work'; irm `);
  const longer = connectLines(matesOwn, hosted, { howLong: "always" });
  expect(longer?.mac).toMatch(/ zcp '' '' for=always$/u);
  expect(longer?.windows).toContain("'zcp', '', '', 'for=always'; irm ");
  for (const lines of [
    connectLines(matesOwn, at, { level: "programs" }, word),
    connectLines(matesOwn, hosted),
  ])
    expect(JSON.stringify(lines)).not.toContain("for=");
  // Another time is another line: what was copied before is not the one shown.
  const always = connectLines(matesOwn, at, { level: "programs", howLong: "always" }, word);
  expect(sameLine(work?.mac ?? "", always?.mac ?? "")).toBe(false);
});

const entry = (at: string, rest: object) =>
  ({ at, action: "mate_entered", way: null, ...rest }) as HqMateEntriesPage["entries"][number];

// witness: apps/web/src/components/zerops/computer.logic.ts | if (page?.doorInForce !== true) return undefined; → if (page === undefined) return undefined;
it("MN-CLOSES: Where a person's computers close at an entry, the line says whether this one stays open and names at most the three who came last, and before that it says nothing of it; breaks: a computer stays open for good without its person's word, or they press Return without knowing who is in", () => {
  const at = "2026-12-29T03:12:00.000Z";
  const entries = [
    entry(at, { way: "ssh" }),
    entry(at, { action: "mate_deployed" }),
    entry(at, { action: "operator_entry" }),
    entry(at, { way: "x' ; date" }),
    entry(at, { way: "code" }),
  ];
  expect(closesOf({ entries, next: null }, [])).toBeUndefined();
  const closes = closesOf({ entries, next: null, doorInForce: true }, []);
  const said = (allowing: Allowing) => connectLines(matesOwn, { ...hosted, closes }, allowing)?.mac;
  const came = "came:1798513920.ssh:1798513920.other.team:1798513920.other:more";
  expect(said({ howLong: "always" })).toContain(` for=always,asks,${came}`);
  expect(said({ howLong: "always", keepOpen: true })).toContain(` for=always,open,${came}`);
  expect(said({ howLong: "work", keepOpen: true })).toContain(` for=this-work,asks,${came}`);
  const nobody = closesOf({ entries: [], next: null, doorInForce: true }, []);
  const quiet = connectLines(matesOwn, { ...hosted, closes: nobody }, { howLong: "always" })?.mac;
  expect(quiet).toMatch(/ for=always,asks$/u);
  // Somebody who comes in while the line waits to be pasted doesn't make it another line.
  expect(sameLine(quiet ?? "", said({ howLong: "always" }) ?? "")).toBe(true);
  expect(sameLine(quiet ?? "", said({ howLong: "always", keepOpen: true }) ?? "")).toBe(false);
});

// witness: apps/web/src/components/zerops/computer.logic.ts | .find((who) => WHO.test(who)) → .find((who) => who !== "")
it("MN-LINENAME: A name with a letter a shell could read stays out of the line; breaks: a Mate named with a quote ends the line's own quotes in the person's terminal", () => {
  const odd = connectLines(matesOwn, { ...hosted, mateName: "Ju'no" }, { level: "programs" });
  expect(odd?.mac).toMatch(/ programs$/u);
  const oddProject = connectLines(
    matesOwn,
    { ...hosted, projectName: "a$b" },
    { level: "programs" },
  );
  expect(oddProject?.mac).toMatch(/ programs 'Juno'$/u);
});

// witness: apps/web/src/components/zerops/computer.logic.ts | return level === "files" || level === "before" ? level : "unknown"; → return level === "files" ? level : "before";
it("MN-LEVELREAD: The page reads what a computer allows as that computer says it, and says it can't tell for a level it doesn't know; breaks: a newer program's level is drawn as one the person never chose", () => {
  const of = (rest: Partial<ComputerView["computer"]>) =>
    computerLevelOf({ ...computer("mac", "here").computer, ...rest });
  expect(of({})).toBe("before");
  expect(of({ level: "files", apps: "none" })).toBe("files");
  expect(of({ level: "programs", apps: "off" })).toBe("programs");
  expect(of({ level: "programs", apps: "none" })).toBe("programs");
  expect(of({ level: "programs", apps: "asking" })).toBe("apps");
  expect(of({ level: "folders", apps: "on" })).toBe("unknown");
});

// witness: apps/web/src/components/zerops/ZeropsComputerLoan.tsx | ? "No longer lent" → ? undefined
it("MN-LOANOVER: The work loan row says the loan ended even while connected or when the end time is unknown", () => {
  for (const state of ["lent-over", "lent-over-unread"] as const) {
    const { view, mateName } = computerLevelsFixtures[state];
    const one = view === "unavailable" ? undefined : view?.computers[0];
    if (!one || !mateName) throw new Error(`Missing computer or name in ${state}`);
    for (const presence of ["here", "away"] as const) {
      const row = renderToStaticMarkup(
        createElement(LoanRow, {
          one: { ...one, presence },
          mateName,
          linesFor: () => undefined,
          onAct: async () => ({ took: true }),
        }),
      );
      expect(row).toContain("No longer lent");
      expect(row.includes("No longer lent since")).toBe(
        presence === "away" && state === "lent-over",
      );
    }
  }
});

// witness: apps/web/src/components/zerops/computer.logic.ts | if (sameDay(at - day, now)) return → if (false) return
it("MN-LOANWHEN: The end of a loan is said by its day: today by the time alone, the days beside it by their name, another with its date; breaks: a loan that ends tomorrow reads as one that ends today", () => {
  const now = new Date(2026, 11, 5, 14, 20).getTime();
  const at = (day: number) => new Date(2026, 11, day, 16, 40).getTime();
  expect(whenWords(at(5), now, "24-hour")).toBe("16:40");
  expect(whenWords(at(6), now, "24-hour")).toBe("tomorrow 16:40");
  expect(whenWords(at(4), now, "24-hour")).toBe("yesterday 16:40");
  expect(whenWords(at(9), now, "24-hour")).toBe("Dec 9, 16:40");
});

// witness: apps/web/src/components/zerops/computer.logic.ts | (key !== null && door.knows.includes(key)) → true
it("MN-DOOR: A closed computer offers its press only to a browser it knows, and one that only counts looks open; breaks: a person presses where that computer can only refuse, or reads a warning two weeks early", () => {
  const asked = {
    random: "r",
    numbers: [3],
    reasons: [],
    stopped: null,
    rights: { level: "programs", apps: false, keepOpen: false },
    end: { kind: "always" },
  };
  const door = {
    state: "closed" as const,
    inForce: true,
    knows: ["mine"],
    reasons: [],
    asked,
  };
  expect(doorStandsOf({ door }, "mine")).toMatchObject({ is: "closed", asked, stranger: false });
  expect(doorStandsOf({ door }, "another")).toMatchObject({ is: "closed", stranger: true });
  expect(doorStandsOf({ door }, "another")).toHaveProperty("asked", undefined);
  expect(doorStandsOf({ door }, null)).toMatchObject({ stranger: true });
  expect(doorStandsOf({ door: { ...door, inForce: false } }, "mine")).toEqual({ is: "open" });
  expect(doorStandsOf({ door: { ...door, state: "asking" } }, "mine")).toEqual({ is: "checking" });
  expect(doorStandsOf({}, "mine")).toEqual({ is: "open" });
});

const cameIn = { number: 7, kind: "mate_entered", at: "2026-12-29T02:12:00Z" };
const asksOf = (
  rest: Partial<NonNullable<NonNullable<ComputerView["computer"]["door"]>["asked"]>> = {},
) => ({
  random: "r",
  numbers: [7],
  reasons: [cameIn],
  stopped: null,
  rights: { level: "programs", apps: true, keepOpen: false },
  end: { kind: "work", until: new Date(2026, 11, 6, 14, 20).getTime() },
  ...rest,
});
const closedBy = (rest: Parameters<typeof asksOf>[0] = {}) => ({
  state: "closed",
  inForce: true,
  knows: ["mine"],
  reasons: [cameIn],
  asked: asksOf(rest),
});

// witness: apps/web/src/components/zerops/computer.logic.ts | reasons: asked === undefined ? door.reasons : read!.reasons, → reasons: door.reasons,
it("MN-DOORSIGNED: A person reads the reasons their press signs, not others the Mate's server put beside them; breaks: they read that they deployed it, and let in whoever came in", () => {
  const door = {
    ...closedBy(),
    reasons: [{ number: 7, kind: "mate_deployed", at: "2026-12-29T02:12:00Z" }],
  };
  expect(doorStandsOf({ door }, "mine")).toMatchObject({ reasons: [cameIn] });
  expect(doorStandsOf({ door: closedBy({ stopped: 5 }) }, "mine")).toMatchObject({ stopped: 5 });
});

// witness: apps/web/src/components/zerops/computer.logic.ts | if (reasons.length !== asked.reasons.length || rights === undefined || end === undefined) → if (rights === undefined || end === undefined)
it("MN-DOORUNREAD: What this page can't read is said to be something, or isn't pressed at all; breaks: a person says yes to a reason, a right or an end nobody showed them", () => {
  const newer = { ...cameIn, visits: "many" };
  expect(readAsked(asksOf({ reasons: [newer] }))?.reasons).toMatchObject([{ kind: "unreadable" }]);
  for (const odd of [{ reasons: [cameIn, "?"] }, { rights: { level: "root" } }, { end: null }])
    expect(doorStandsOf({ door: closedBy(odd) }, "mine")).toMatchObject({
      is: "closed",
      asked: undefined,
      stranger: false,
    });
});

// witness: apps/web/src/components/zerops/computer.logic.ts | ? "until you stop it" → ? "for this work"
it("MN-DOORGIVES: The question says what the Mate may do again and until when; breaks: a person lets it in for always, thinking of this work", () => {
  const now = new Date(2026, 11, 5, 14, 20).getTime();
  const words = (rest: Parameters<typeof asksOf>[0]) =>
    givesWords(readAsked(asksOf(rest))!.gives, "Juno", now, "24-hour");
  expect(words({})).toBe(
    "Once you let it, Juno can use your programs, files, accounts and apps there for this work, until tomorrow 14:20 at the latest.",
  );
  expect(
    words({ rights: { level: "files", apps: false, keepOpen: true }, end: { kind: "always" } }),
  ).toBe(
    "Once you let it, Juno can exchange files there until you stop it. It stays open when somebody comes in.",
  );
});

// witness: apps/web/src/components/zerops/computer.logic.ts | (door.state === "open" && stopped === undefined && (door.asked?.stopped ?? null) === null) → door.state === "open"
it("MN-STOPLIFTED: A Stop pressed on the page is lifted on the page, by the yes the computer takes; breaks: a person who stopped it from their phone reads Reload Mate and press again for ever", () => {
  const door = {
    ...closedBy({ reasons: [], numbers: [], stopped: 5 }),
    state: "open",
    reasons: [],
  };
  expect(doorStandsOf({ door, stopped: 5 }, "mine")).toMatchObject({
    is: "closed",
    asked: { stopped: 5 },
    reasons: [],
  });
  expect(doorStandsOf({ door: { ...door, inForce: false }, stopped: 5 }, "mine")).toEqual({
    is: "open",
  });
});

// witness: apps/web/src/components/zerops/computer.logic.ts | door.asked === undefined || stoppedHere === true ? undefined → door.asked === undefined ? undefined
it("MN-STOPTHERE: A Stop pressed at the computer gets no press on the page; breaks: a person presses, and only then reads that it has to be there", () => {
  const computerThere = { door: closedBy({ stopped: 5 }), stopped: 5, stoppedHere: true as const };
  expect(doorStandsOf(computerThere, "mine")).toMatchObject({ asked: undefined, stranger: false });
  expect(doorStandsOf(computerThere, "another")).toMatchObject({
    asked: undefined,
    stranger: false,
  });
});

// witness: apps/web/src/components/zerops/computer.logic.ts | return runs.length === 1 && run !== undefined → return runs.length > 5 && run !== undefined
it("MN-UPDATENEEDED: A connector too old to close says what its update waits for; breaks: a person sees the Mate leave their Mac alone and can't tell what to end", () => {
  const run = { id: "1", label: "npm run dev", startedAt: 0 };
  expect(updateNeededWords({ runs: [run], updateWaits: true }, "that Mac")).toContain(
    "“npm run dev” ends",
  );
  expect(updateNeededWords({ runs: [], updateWaits: true }, "that Mac")).toContain("your Mates");
  expect(updateNeededWords({ runs: [run] }, "that Mac")).toContain("that Mac looks for updates");
});
