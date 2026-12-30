// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalTimers:off -- the steps go to a plain stand-in program.
// It starts programs, so it is the suite's (../steps.unit.test.ts holds the rest).
import { expect, it } from "@effect/vitest";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeStream from "node:stream";

import { END, ERR, makePieceReader, OUT } from "../wire.ts";
import { makeApps } from "./apps.ts";
import { makeGoAhead } from "./goAhead.ts";
import { toolsIn } from "./macTools.ts";
import { makeScreen } from "./screen.ts";

/**
 * Stands for the hands, which alone decide whether a click is made: it goes by the person's word as it
 * was told it, and by a file that says they are at the Mac. Writes down each step it did, its app and who
 * asked; fails at the text "no", never ends "long", takes its time over "slow" and sees "later" at the
 * second look.
 */
const HANDS = `#!${process.execPath}
const { appendFileSync, existsSync } = require("node:fs");
const LOOKS = ["snapshot", "read", "ready", "wait", "back", "apps", "picture", "close"];
let looks = 0;
let yes = [];
let ended = {};
let under;
const say = (answer) => console.log(JSON.stringify(answer));
const waits = ({ who, ends }) => {
  if ((ended[""] ?? 0) + (ended[who] ?? 0) !== ends) return "The person ended their yes.";
  const let_ = yes.some((one) => one.who === undefined || one.who === who);
  return !let_ && existsSync(__dirname + "/at-it") ? "The person is using this Mac right now." : undefined;
};
const refuse = ({ id }, said) => say({ id, code: 75, waits: true, said });
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const step = JSON.parse(line);
  if (step.do === undefined) {
    yes = step.yes ?? [];
    ended = step.ended ?? {};
    if (step.first !== undefined) appendFileSync(__dirname + "/firsts", step.first + "\\n");
    const no = under && waits(under);
    if (no) refuse(under, no);
    if (no) under = undefined;
    return say({ heard: step.n });
  }
  const clicks = !LOOKS.includes(step.do);
  const no = clicks ? waits(step) : undefined;
  if (no) return refuse(step, no);
  appendFileSync(__dirname + "/did", (step.text ?? step.do) + "\\n");
  appendFileSync(__dirname + "/apps", step.app + "\\n");
  appendFileSync(__dirname + "/steps", line + "\\n");
  if (clicks) under = step;
  if (step.text === "long") return;
  const bad = step.text === "no" || (step.text === "later" && (looks += 1) < 2);
  setTimeout(() => {
    if (clicks && under !== step) return;
    under = undefined;
    say({ id: step.id, sent: clicks, code: bad ? 1 : 0, said: bad ? "It reads something else." : "Did " + step.do + "." });
  }, step.text === "slow" ? 300 : 0);
});
`;

/** A stand-in that never comes to it fails its case, rather than holding up the file. */
const soon = async (is: () => boolean) => {
  const until = Date.now() + 3_000;
  while (!is()) {
    if (Date.now() > until) expect.fail("It never came to it.");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

const orTypesOn = <T>(typing: Promise<T>) =>
  Promise.race([
    typing,
    new Promise<{ said: string }>((late) =>
      setTimeout(() => late({ said: "It types on." }), 2_000),
    ),
  ]);

const onMac = async (
  work: (mac: {
    /** What the command printed, and its end. */
    readonly device: (
      ...words: string[]
    ) => Promise<{ readonly said: string; readonly code: number }>;
    /** The same, asked by another conversation. */
    readonly deviceIn: (
      by: string,
      ...words: string[]
    ) => Promise<{ readonly said: string; readonly code: number }>;
    /** The same, whose asker may go away before its end. */
    readonly hangUp: (...words: string[]) => {
      readonly close: () => void;
      readonly ended: Promise<void>;
    };
    readonly did: () => ReadonlyArray<string>;
    /** The app of each of those. */
    readonly inApps: () => ReadonlyArray<string>;
    /** Each as the hands were asked it. */
    readonly steps: () => ReadonlyArray<{ readonly who?: string; readonly by?: number }>;
    /** The number each start of the hands gives its first name from. */
    readonly firsts: () => ReadonlyArray<string>;
    readonly goAhead: ReturnType<typeof makeGoAhead>;
    readonly apps: ReturnType<typeof makeApps>;
    /** Whether the person is at the Mac. */
    readonly atIt: (yes: boolean) => void;
  }) => Promise<void>,
  closed: (begun?: boolean) => string | undefined = () => undefined,
) => {
  const root = NodeFS.realpathSync(
    NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "yc-device-")),
  );
  const tools = toolsIn(root);
  const bin = NodePath.join(root, "bin");
  NodeFS.mkdirSync(tools, { recursive: true });
  NodeFS.mkdirSync(bin);
  const program = (path: string, text: string) => NodeFS.writeFileSync(path, text, { mode: 0o755 });
  program(
    NodePath.join(tools, "permissions"),
    "#!/bin/sh\necho 'control yes'\necho 'screen yes'\n",
  );
  program(NodePath.join(tools, "package.json"), "{}");
  program(NodePath.join(tools, "app-hands"), HANDS);
  program(NodePath.join(bin, "open"), "#!/bin/sh\n");
  program(NodePath.join(bin, "lsappinfo"), "#!/bin/sh\n");
  const present = NodePath.join(tools, "at-it");
  const screen = makeScreen();
  const goAhead = makeGoAhead(() => Date.now() + 1);
  const apps = await new Promise<ReturnType<typeof makeApps>>((resolve) => {
    const made = makeApps({
      root,
      workspace: root,
      path: `${bin}:/usr/bin:/bin`,
      listedAs: "Zerops Mate Connector",
      version: "26.0",
      allowed: true,
      screen: {
        take: async () => screen.take("juno"),
        done: (drove) => screen.done("juno", drove),
        driven: () =>
          screen.driven().driving ? Math.floor(Date.now() / 1000) : screen.driven().at,
      },
      goAhead,
      untouched: async () => (NodeFS.existsSync(present) ? 0 : 90),
      closed,
      keep: () => true,
      changed: () => {
        if (made.state().apps === "on") resolve(made);
      },
      granted: () => {},
    });
  });
  const deviceIn = async (by: string, ...words: string[]) => {
    const to = new NodeStream.PassThrough();
    const reader = makePieceReader();
    let said = "";
    let code = -1;
    const read = (async () => {
      for await (const chunk of to) {
        for (const { kind, bytes } of reader.push(chunk as Buffer)) {
          if (kind === OUT || kind === ERR) said += bytes.toString("utf8");
          if (kind === END) code = (JSON.parse(bytes.toString("utf8")) as { code: number }).code;
        }
      }
    })();
    await apps.device(words, root, false, to, () => true, by);
    await read;
    return { said, code };
  };
  const device = (...words: string[]) => deviceIn("chat", ...words);
  const hangUp = (...words: string[]) => {
    const to = new NodeStream.PassThrough();
    to.resume();
    to.on("error", () => {});
    return {
      close: () => void to.destroy(),
      ended: apps.device(words, root, false, to, () => true, "chat"),
    };
  };
  const seen = NodePath.join(tools, "did");
  try {
    await device("open", "Safari");
    const lines = (path: string) => NodeFS.readFileSync(path, "utf8").split("\n").slice(0, -1);
    const from = lines(seen).length;
    await work({
      device,
      deviceIn,
      hangUp,
      did: () => lines(seen).slice(from),
      inApps: () => lines(NodePath.join(tools, "apps")).slice(from),
      steps: () =>
        lines(NodePath.join(tools, "steps"))
          .slice(from)
          .map((line) => JSON.parse(line)),
      firsts: () => lines(NodePath.join(tools, "firsts")),
      goAhead,
      apps,
      atIt: (yes) =>
        yes ? NodeFS.writeFileSync(present, "") : NodeFS.rmSync(present, { force: true }),
    });
  } finally {
    apps.stop();
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
};

// witness: apps/server/src/zerops/computer/host/apps.ts | : `${done.said} ${ASK_THEM}` → : done.said
it("YC-HANDSWAIT: While the person uses the Mac the Mate looks and clicks nothing, until their own word lets it; breaks: words land in what the person types, or the Mate that only looks is refused for a whole call", () =>
  onMac(async ({ device, did, goAhead, apps, atIt }) => {
    atIt(true);
    const looked = await device(
      "snapshot",
      "then",
      "read",
      "then",
      "press",
      "Save",
      "then",
      "read",
    );
    expect(looked).toMatchObject({ code: 75 });
    expect(looked.said).toContain("Stopped at step 3 of 4 (press Save), the rest was not done: ");
    expect(looked.said).toContain("ask them now whether you may go on");
    expect(did()).toEqual(["snapshot", "read", "back"]);
    // Another page in the browser they may be in is a click; an app opens behind their windows.
    expect(await device("open", "Safari", "https://example.com")).toMatchObject({ code: 75 });
    expect(await device("open", "Safari")).toMatchObject({ code: 0 });
    // What a Mate says of itself lets nothing through.
    expect(await device("--while-in-use", "press", "Save")).toMatchObject({ code: 75 });
    goAhead.asked({ id: "a", seconds: 60, ago: 0 });
    await apps.heard();
    expect(await device("press", "Save")).toMatchObject({ code: 0 });
    goAhead.asked({ id: "a", seconds: 0, ago: 0 });
    await apps.heard();
    expect(await device("press", "Save")).toMatchObject({ code: 75 });
    atIt(false);
    expect(await device("press", "Save")).toMatchObject({ code: 0 });
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | const closed = options.closed(true); → const closed = options.closed();
it("YC-STEPSGOON: Steps begun in an app are all done while the computer checks who came in; breaks: a form is left half filled at each look", () => {
  let checks = false;
  return onMac(
    async ({ device, did }) => {
      checks = true;
      expect(await device("snapshot", "then", "read")).toMatchObject({ code: 0 });
      expect(did()).toEqual(["snapshot", "read"]);
    },
    (begun) => (checks && !begun ? "It checks." : undefined),
  );
});

// witness: apps/server/src/zerops/computer/host/apps.ts | { who: by } → {}
it("YC-THEIRYES: A yes written in one conversation lets only that one click; breaks: the person lets one Mate's work go on, and another conversation types under their hands", () =>
  onMac(async ({ device, deviceIn, goAhead, apps, atIt }) => {
    await deviceIn("other", "open", "Notes");
    atIt(true);
    goAhead.asked({ id: "a", seconds: 60, ago: 0, conversation: "chat" });
    await apps.heard();
    expect(await deviceIn("other", "press", "Save")).toMatchObject({ code: 75 });
    expect(await device("press", "Save")).toMatchObject({ code: 0 });
  }));

// witness: apps/server/src/zerops/computer/host/hands.ts | { ...table(), first: → { first:
it("YC-NEWHANDS: Hands started anew know the person's word before their first step, and give no name of the ones before; breaks: after one lost command the Mate waits though they said go on, or presses another button than it saw", () =>
  onMac(async ({ device, did, firsts, goAhead, apps, atIt, hangUp }) => {
    atIt(true);
    goAhead.asked({ id: "a", seconds: 60, ago: 0 });
    await apps.heard();
    const typing = hangUp("type", "long");
    await soon(() => did().includes("long"));
    typing.close();
    await typing.ended;
    expect(await device("press", "Save")).toMatchObject({ code: 0 });
    expect(firsts()).toEqual(["0", "10000"]);
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | { ...step, → { by, ...step, by,
it("YC-SCROLLUP: A scroll reaches the hands with how far it goes; breaks: scroll up goes down, and the Mate looks for a button on the wrong end of the page", () =>
  onMac(async ({ device, steps }) => {
    await device("scroll", "up", "2");
    expect(steps()[0]?.by).toBe(-2);
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | heard: hands.say, → heard: async () => {},
it("YC-ENDMIDTEXT: The person's word ending cuts the text under way, and what waited behind it is not made; breaks: they press End and the Mate types its long message to the last letter under their hands", () =>
  onMac(async ({ device, did, goAhead, apps }) => {
    goAhead.asked({ id: "a", seconds: 60, ago: 0 });
    const typing = device("type", "long", "then", "press", "Send");
    const queued = device("press", "Save");
    await soon(() => did().includes("long"));
    goAhead.asked({ id: "a", seconds: 0, ago: 0 });
    await apps.heard();
    const ended = await orTypesOn(typing);
    expect(ended).toMatchObject({ code: 75 });
    expect(ended.said).toContain("The person ended their yes.");
    expect(await queued).toMatchObject({ code: 75 });
    expect(did()).not.toContain("press");
    expect(await device("read")).toMatchObject({ code: 0 });
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | "x" in target && !taken.has(pictureFor(by, of)) → "x" in target && false
it("YC-ITSAPP: A command's steps stay in its app when another command opens one meanwhile, and x y needs a picture of it; breaks: the Mate types a message into the app its other command opened", () =>
  onMac(async ({ device, did, inApps }) => {
    const first = device("fill", "@e1", "slow", "then", "wait", "1", "then", "read");
    await soon(() => did().includes("slow"));
    await device("open", "Notes");
    await first;
    const [filled, ...others] = inApps();
    expect(others[did().indexOf("read") - 1]).toBe(filled);
    expect(await device("press", "10", "20")).toMatchObject({ code: 66 });
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | if (seen.code === 0 || !may() || Date.now() >= until) return seen; → return seen;
it("YC-WAITLOOKS: A wait for words looks again until they are there, and holds up nobody's click; breaks: a page that takes a second counts as failed, or the person's press in the tab waits half a minute", () =>
  onMac(async ({ device, did }) => {
    expect(await device("wait", "later", "then", "wait", "0")).toMatchObject({ code: 0 });
    expect(did()).toEqual(["later", "later"]);
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | failed = { at, code: done.code, why: unseen(done) }; → failed = { at, code: 0, why: "" };
it("YC-FIRSTFAIL: Of several steps none is done after the first that fails, and the answer names it; breaks: Send is pressed under a text that never arrived, and the Mate says it is sent", () =>
  onMac(async ({ device, did }) => {
    const { code, said } = await device(
      "type",
      "yes",
      "then",
      "fill",
      "@e2",
      "no",
      "then",
      "press",
      "Send",
    );
    expect(code).toBe(1);
    expect(said).toContain("[1 type] Did type.");
    expect(said).toContain(
      "Stopped at step 2 of 3 (fill @e2), the rest was not done: It reads something else.",
    );
    expect(did()).toEqual(["yes", "no", "back"]);
  }));

// witness: apps/server/src/zerops/computer/host/goAhead.ts | ended.set(one.who, (ended.get(one.who) ?? 0) + 1); →
it("YC-ENDINWAIT: The person's word ending while a command only waits ends its clicks too, also where nobody touched the Mac or they said yes again meanwhile; breaks: they press End from their phone and the Mate opens its page over their work a second later", () =>
  onMac(async ({ device, did, goAhead, apps }) => {
    goAhead.asked({ id: "a", seconds: 60, ago: 0 });
    const page = ["open", "Notes", "https://example.com"];
    const sends = device("type", "own", "then", "wait", "1", "then", ...page);
    await soon(() => did().includes("own"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    goAhead.asked({ id: "a", seconds: 0, ago: 0 });
    await apps.heard();
    goAhead.asked({ id: "b", seconds: 60, ago: 0 });
    await apps.heard();
    expect(await sends).toMatchObject({ code: 75 });
    expect(did()).not.toContain("ready");
    // The next command asks for itself.
    expect(await device("press", "Send")).toMatchObject({ code: 0 });
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | if (underWay) void hands.end(); →
it("YC-GONEMIDTEXT: A command nobody waits for any more ends in the middle of its text; breaks: the person stops the Mate and it types its long message to the last letter", () =>
  onMac(async ({ did, apps, hangUp }) => {
    const typing = hangUp("type", "long");
    await soon(() => did().includes("long"));
    typing.close();
    expect(await orTypesOn(typing.ended.then(() => "ended"))).toBe("ended");
    expect(apps.state().apps).toBe("on");
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | moving === 0 && lending > 0 → false
it("YC-BESIDEWAIT: The page says the person uses the Mac also while one of the Mate's commands only waits; breaks: the wait counts as the Mate's own hands, and the page asks nobody to let it click", () =>
  onMac(async ({ device, did, apps, atIt }) => {
    const waits = device("press", "Open", "then", "wait", "5");
    await soon(() => did().includes("press"));
    // Long after its press they come back.
    await new Promise((resolve) => setTimeout(resolve, 3_100));
    atIt(true);
    expect(await apps.look()).toBe(true);
    await waits;
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | opened.get(by) → opened.get("chat")
it("YC-OWNAPP: Each conversation's commands go to the app it opened, and to none once it closed it; breaks: two conversations of a Mate work on one Mac and one types into the other's app", () =>
  onMac(async ({ device, deviceIn, inApps, steps }) => {
    await deviceIn("other", "open", "Notes");
    const before = inApps().length;
    await device("read");
    await deviceIn("other", "read");
    const [mine, theirs] = inApps().slice(before);
    expect(mine).not.toBe(theirs);
    expect(theirs).toBe("Notes");
    // In one app each also keeps its own window, which the hands tell apart by who asks.
    expect(
      steps()
        .slice(before)
        .map(({ who }) => who),
    ).toEqual(["chat", "other"]);
    expect(await deviceIn("other", "close", "then", "read")).toMatchObject({ code: 66 });
    expect(await device("read")).toMatchObject({ code: 0 });
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | options.goAhead.end(); →
it("YC-HANDSSTOP: Stop ends a text in the middle, the steps after it and the person's word to go on; breaks: the Mate types on for minutes after the person pressed Stop", () =>
  onMac(async ({ device, did, goAhead, apps }) => {
    goAhead.asked({ id: "a", seconds: 60, ago: 0 });
    const typing = device("type", "long", "then", "press", "Send");
    await soon(() => did().includes("long"));
    apps.halt();
    expect((await typing).code).not.toBe(0);
    expect(did()).not.toContain("press");
    expect(goAhead.table().yes).toEqual([]);
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | at === offs && may() → may()
it("YC-ENDEDWAITS: What the person ended on their Mac clicks no more, also where the command only waited and the Mate may go on; breaks: they press Stop what runs now and leave, and a minute later Send is pressed", () =>
  onMac(async ({ device, did, apps }) => {
    const waiting = device("read", "then", "wait", "1", "then", "press", "Send");
    await soon(() => did().includes("read"));
    apps.halt();
    apps.goOn();
    expect((await waiting).code).not.toBe(0);
    expect(did()).not.toContain("press");
  }));
