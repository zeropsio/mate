// @effect-diagnostics nodeBuiltinImport:off -- a tunnel of the test's own really runs.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";

import { afterEach, expect, it } from "@effect/vitest";
import { computerKeyWord } from "@t3tools/shared/computerKey";

import type { Answer, Way } from "../entry.ts";
import { readConnecting } from "./connect.ts";
import { sshArguments } from "./link.ts";
import { digestOf } from "./update.ts";
import {
  type AskedAs,
  heldBack,
  makeWay,
  notStarted,
  stillLetIn,
  tunnelPath,
  waitForWay,
} from "./way.ts";

const ends: Array<() => void> = [];
afterEach(() => {
  for (const end of ends.splice(0).reverse()) end();
});

const KEY = Buffer.alloc(32, 7).toString("base64");
/** Says the key it is asked for, and answers as the Mate's ssh where the way it was given says so. */
const TUNNEL = `#!/bin/sh
if [ "$1" = key ]; then mkdir -p "$2"; echo '${KEY}'; exit 0; fi
[ "$1" = try ] && [ -e "$2/way.json" ] && echo taken >> "$2/taken"
grep -q reaches "$2/next.json" && printf 'SSH-2.0-test' && sleep 5
exit 1
`;
const way = (name: string): Way =>
  ({ project: { name }, peer: { publicKey: KEY } }) as unknown as Way;

/** A project's folder in a person's folder with a space, and our address with `served` on it. */
const computer = async (served: Buffer) => {
  const base = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "way of eva "));
  ends.push(() => NodeFS.rmSync(base, { recursive: true, force: true }));
  const root = NodePath.join(base, "P1");
  NodeFS.mkdirSync(root);
  const tunnel = { target: "linux-amd64", digest: digestOf(Buffer.from(TUNNEL)), version: "1.2.3" };
  const server = NodeHttp.createServer((asked, answer) => {
    answer.statusCode = asked.url === `/computer/releases${tunnelPath(tunnel)}` ? 200 : 404;
    answer.end(NodeZlib.gzipSync(served));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  ends.push(() => server.close());
  const from = `http://127.0.0.1:${String((server.address() as { port: number }).port)}`;
  return { base, root, tunnel, way: makeWay({ root, system: "linux", from, tunnel }) };
};

// witness: apps/server/src/zerops/computer/host/way.ts | if (bytes === undefined || digestOf(bytes) !== tunnel.digest) return false; → if (bytes === undefined) return false;
it("YC-TUNNELWHOLE: The connector starts only the very tunnel it names; breaks: whoever changes the file at our address runs a program of theirs on every computer", async () => {
  const other = await computer(Buffer.from('#!/bin/sh\ntouch "$0.ran"\n'));
  expect(await other.way.ready()).toHaveProperty("words");
  expect(NodeFS.existsSync(NodePath.join(other.root, "tunnel"))).toBe(false);
  const own = await computer(Buffer.from(TUNNEL));
  expect(await own.way.ready()).toBe(KEY);
  expect(own.way.entry()).toEqual({ key: KEY, waiting: true });
});

// witness: apps/server/src/zerops/computer/host/way.ts | return reached || known(); → return reached || true;
it("YC-MOVEREACHES: A computer leaves its VPN only for a way that reaches its Mate, and the Mate's address comes and stays with the way; breaks: moving over cuts off a computer that worked, or one forgotten while it was off never learns it", async () => {
  const { root, way: own } = await computer(Buffer.from(TUNNEL));
  await own.ready();
  const mate = "https://a.example/mate";
  expect(await own.tries(way("lost"), "zcp.zerops")).toBe(false);
  expect(await own.tries(way("reaches"), "zcp.zerops")).toBe(true);
  // Trying it takes nothing.
  expect([own.proxy(), own.mate()]).toEqual([undefined, undefined]);
  own.take(way("reaches"), mate);
  // While it was only tried, nothing else here could dial by it.
  expect(NodeFS.existsSync(NodePath.join(root, "way/taken"))).toBe(false);
  expect(own.proxy()).toBeDefined();
  expect([own.entry(), own.mate()]).toEqual([{ key: KEY }, mate]);
  // Asked from outside, the Mate said where the project's end moved to.
  own.take(way("moved"), own.mate());
  expect(NodeFS.readFileSync(NodePath.join(root, "way/way.json"), "utf8")).toContain("moved");
  expect(own.mate()).toBe(mate);
  // A first connection has nothing to lose, and keeps trying.
  const first = await computer(Buffer.from(TUNNEL));
  await first.way.ready();
  expect(await first.way.tries(way("lost"), undefined)).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/way.ts | const project = `.${NodePath.sep}${NodePath.basename(root)}${NodePath.sep}`; → const project = `${root}${NodePath.sep}`;
it("YC-WAYNAMED: ssh is told the way with nothing of the person's folder in it and nothing secret; breaks: a folder with a space in its name never connects, or the key stands in the list of processes", async () => {
  const { base, way: own } = await computer(Buffer.from(TUNNEL));
  await own.ready();
  own.take(way("reaches"), undefined);
  const told = sshArguments("zcp.zerops", "hello", own.proxy()).join("\n");
  expect(told).toMatch(
    /\nProxyCommand=\.\/P1\/tunnel\/[0-9a-f]{16}\/mate-tunnel dial \.\/P1\/way %h %p\n/,
  );
  expect(told).not.toContain(base);
  expect(told).not.toContain(KEY);
});

// witness: apps/server/src/zerops/computer/host/way.ts | if (system !== "windows") { → if (system === "windows") {
it("YC-NOTSTARTED: A computer that does not let the connector start ends the line with why and what the person can do; breaks: the line ends in silence, or sends them to look for a switch they don't have", () => {
  const smart = notStarted("windows", "C:\\mate-tunnel.exe", () => true).words;
  expect(smart).toContain("Smart App Control");
  expect(smart).toContain("Windows Security");
  const blocked = notStarted("windows", "C:\\mate-tunnel.exe", () => false).words;
  expect(blocked).toContain("C:\\mate-tunnel.exe");
  expect(blocked).not.toContain("Smart App Control");
  expect(notStarted("mac", "/x/mate-tunnel", () => true).words).not.toContain("Windows");
});

// witness: apps/computer-tunnel/dial.go | fmt.Errorf("no answer over UDP from %s", p.endpoint) → fmt.Errorf("Zerops is silent at %s", p.endpoint)
it("YC-HELDBACK: On a network that takes no UDP the person reads what it needs and what they can do, in the tunnel's own words for it; breaks: the line sends them to paste it again on a network where that never helps", () => {
  const tunnel = NodeFS.readFileSync(
    new URL("../../../../../computer-tunnel/dial.go", import.meta.url),
    "utf8",
  );
  const [, words = ""] = /fmt\.Errorf\("([^"]*%s)", p\.endpoint\)/u.exec(tunnel) ?? [];
  const heard = heldBack(`mate-tunnel: ${words.replace("%s", "vpn.example:51820")}\n`);
  expect(heard?.long).toContain("UDP to vpn.example:51820");
  expect(
    heldBack("mate-tunnel: zcp.zerops does not answer in the project's network"),
  ).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/link.ts | proxy === undefined ? "ConnectTimeout=10" : "ConnectTimeout=30", → "ConnectTimeout=10",
it("YC-LASTWORD: ssh waits for the tunnel longer than the tunnel's own waits take together, over both of an endpoint's addresses; breaks: ssh ends it first, and on a network that takes no UDP the person reads only that the Mate does not answer", () => {
  const tunnel = NodeFS.readFileSync(
    new URL("../../../../../computer-tunnel/dial.go", import.meta.url),
    "utf8",
  );
  const seconds = (named: RegExp) => Number(named.exec(tunnel)?.[1]);
  const folder = seconds(/holdFolder\(folder, (\d+)\*time\.Second\)/u);
  const address = seconds(/oneEndpoint\s+= (\d+) \* time\.Second/u);
  const inside = seconds(/insideTimeout = (\d+) \* time\.Second/u);
  const told = sshArguments("zcp.zerops", "hello", "tunnel").join("\n");
  // The endpoint's name, then an answer over IPv6, then one over IPv4.
  expect(Number(/ConnectTimeout=(\d+)/u.exec(told)?.[1])).toBeGreaterThan(
    folder + 3 * address + inside,
  );
});

/** Asks a Mate that answers these in turn; the last one stands. */
const letIn = async (answers: ReadonlyArray<Answer | "old" | undefined>) => {
  const said: Array<string> = [];
  const asked: Array<AskedAs> = [];
  const got = await waitForWay({
    asked: { key: KEY, name: "Studio", system: "linux", word: "w" },
    ask: (one) => {
      asked.push(one);
      return Promise.resolve(answers[Math.min(asked.length, answers.length) - 1]);
    },
    say: (words) => said.push(words),
    wait: () => Promise.resolve(),
  });
  return { got, said: said.join("\n"), times: asked.length };
};

// witness: apps/server/src/zerops/computer/host/way.ts | if (!told) say(askWords(asked.key)); → say(askWords(asked.key));
it("YC-COMPARES: While it waits the terminal shows once the code the page shows of the same key, and every other answer ends in a sentence; breaks: the person has nothing to compare, or a line that is no longer good waits for ever", async () => {
  const waits: Answer = { answer: "waits" };
  const done = await letIn([waits, undefined, waits, { answer: "way", way: way("reaches") }]);
  expect(done.got).toEqual(way("reaches"));
  expect(done.said.split(computerKeyWord(KEY))).toHaveLength(2);
  for (const answer of ["forgotten", "refused", "used", "unknown"] as const) {
    expect((await letIn([waits, { answer }])).got).toHaveProperty("words");
  }
  // A Mate being updated answers so for a moment.
  expect((await letIn(["old", { answer: "way", way: way("a") }])).got).toEqual(way("a"));
  expect((await letIn(["old"])).got).toHaveProperty("words");
});

// witness: apps/server/src/zerops/computer/host/way.ts | return said.answer === "way" ? said.way : TURNED_AWAY; → return said.answer === "way" ? said.way : { words: said.answer };
it("YC-STILLIN: After the person's Return the Mate is asked once more, and only its yes of that moment lets the computer in, by the way it says then; breaks: one turned away while the question stood comes in all the same", async () => {
  const after = async (...answers: ReadonlyArray<Answer | "old" | undefined>) => {
    let times = 0;
    const got = await stillLetIn(
      () => Promise.resolve(answers[Math.min((times += 1), answers.length) - 1]),
      () => Promise.resolve(),
    );
    return "words" in got ? got.words : got;
  };
  expect(await after(undefined, "old", { answer: "way", way: way("newer") })).toEqual(way("newer"));
  for (const answer of ["refused", "forgotten", "used", "unknown"] as const) {
    expect(await after({ answer })).toContain("turned away, so nothing changed");
  }
  for (const answer of [undefined, { answer: "waits" }] as const) {
    expect(await after(answer)).toContain("did not say that this computer is still let in");
  }
});

// witness: apps/server/src/zerops/computer/host/connect.ts | if (asks === undefined && rest.some((one) => /^https?:/.test(one))) return undefined; →
it("YC-LINEWORD: The line's code is known by its shape wherever it stands, and a cut one is no line; breaks: PowerShell drops an empty word and the computer asks nobody, or a half code is taken for a name", () => {
  const word = "a".repeat(22);
  const code = `https://zcp-1-8080.prg1.zerops.app/mate/${word}`;
  const asks = { mate: "https://zcp-1-8080.prg1.zerops.app/mate", word };
  expect(readConnecting(["P1", "zcp", "files", "Limetka", code])).toMatchObject({
    choice: "files",
    who: "Limetka",
    asks,
  });
  expect(readConnecting(["P1", "zcp", "files", code])).toMatchObject({ choice: "files", asks });
  expect(readConnecting(["P1", "zcp", code])).toMatchObject({ choice: undefined, asks });
  expect(readConnecting(["P1", "zcp", "", "", code])).toMatchObject({ choice: undefined, asks });
  expect(readConnecting(["P1", "zcp", "files", "Limetka", code.slice(0, -10)])).toBeUndefined();
  expect(
    readConnecting(["P1", "zcp", "files", "Limetka", code.replace("https", "http")]),
  ).toBeUndefined();
  expect(readConnecting(["P1", "zcp", "files", "Limetka"])?.asks).toBeUndefined();
});
