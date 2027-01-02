import { VOICE_CALL_FACT_MAX_CHARS, VOICE_NAME_MAX_CHARS } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { engineWorkOf } from "@t3tools/client-runtime/data";

import { appendTerminalContextsToPrompt } from "~/lib/terminalContext";
import { appendReviewCommentsToPrompt } from "~/reviewCommentContext";

import { callChannel } from "./callChannel";
import { handClock } from "./callClock.testing";
import { openDoor, openingOf } from "./callDoor";
import { newsOf, NOTHING_TOLD } from "./callNews";
import { hereOf, NOT_BEGUN, type WorkNow, workNow } from "./callWork";
import callChannelSource from "./callChannel.ts?raw";

const SECRET = "Zx81marker";
const LEAK = `the login is password: ${SECRET}`;
const LONG = `${"slovo ".repeat(2_000)}${LEAK}`;

/** A line to OpenAI that keeps what went on it; `opens` lets it through. */
function line() {
  const sent: string[] = [];
  const hears = new Map<string, Array<(event: { readonly data?: string }) => void>>();
  const wire = {
    readyState: "connecting",
    send: (raw: string) => sent.push(raw),
    addEventListener: (kind: string, hear: (event: { readonly data?: string }) => void) =>
      hears.set(kind, [...(hears.get(kind) ?? []), hear]),
  };
  const door = openDoor({ createDataChannel: () => wire as unknown as RTCDataChannel });
  const says = (kind: string, event: { readonly data?: string } = {}) => {
    for (const hear of hears.get(kind) ?? []) hear(event);
  };
  return {
    door,
    sent,
    opens: () => {
      wire.readyState = "open";
      says("open");
    },
    hears: (event: Readonly<Record<string, unknown>>) =>
      says("message", { data: JSON.stringify(event) }),
  };
}

// witness: apps/web/src/zerops/voice/call/callDoor.ts | JSON.stringify(told(each, TOLD_MOST_CHARS)) → JSON.stringify(each)
it("VCH-DOOR: Everything a call sends to OpenAI goes out by one door, masked and no longer than it may be; breaks: a password in a result, a question or the person's own words reaches OpenAI", async () => {
  const { door, sent, opens, hears } = line();
  const { clock, pass } = handClock();
  const channel = callChannel({
    clock,
    czech: false,
    on: () => undefined,
    dropped: () => undefined,
    post: door.post,
    hands: {
      send: async (_text, _callId, heldBack) => {
        const instead = heldBack();
        return typeof instead === "function"
          ? instead()
          : { sent: false, why: `a question waits first: ${LEAK}` };
      },
      told: () => undefined,
      keep: () => undefined,
      asked: () => null,
      running: () => null,
      stop: async () => ({ stopped: false, why: LEAK }),
      answer: async () => ({ answered: false, why: LEAK }),
      here: () => ({
        work: LEAK,
        last_remark: LEAK,
        last_remark_said: null,
        last_result: LONG,
        question: { text: LEAK, choices: [LEAK, JSON.stringify({ password: SECRET })] },
        needs_press: LEAK,
        waiting: 0,
      }),
      show: () => ({ shown: false, why: LEAK }),
    },
  });
  door.listen(channel.receive, () => undefined);
  const inner = (event: Readonly<Record<string, unknown>>) =>
    hears({ type: "response.event", event });
  const asks = (name: string, args: Readonly<Record<string, unknown>>) =>
    inner({
      type: "response.output_item.done",
      item: { type: "function_call", name, call_id: name, arguments: JSON.stringify(args) },
    });

  hears({ type: "session.started" });
  await pass(100);
  opens();
  channel.tell({ kind: "know", text: LONG });
  await pass(12_000);
  channel.tell({ kind: "say", text: LONG });
  await pass(12_000);
  // An order turned back with what they said since, then nothing more: the head looks again.
  hears({ type: "session.input_transcript.delta", delta: "fix it", start_ms: 0, end_ms: 500 });
  hears({ type: "session.delegation.created", offset_ms: 500, delegation: { id: "d1" } });
  hears({ type: "session.input_transcript.delta", delta: LEAK, start_ms: 500, end_ms: 900 });
  asks("send", { text: "Fix it." });
  await pass(5_000);
  inner({ type: "response.completed" });
  await pass(60_000);
  for (const [name, args] of [
    ["stop", {}],
    ["answer", { text: LEAK }],
    ["here", {}],
    ["nothing", {}],
    ["hang_up", {}],
  ] as const) {
    asks(name, args);
    await pass(3_000);
  }
  const closes = channel.close();
  await pass(30_000);
  hears({ type: "session.closed" });
  await closes;

  const kinds = new Set(sent.map((raw) => (JSON.parse(raw) as { readonly type: string }).type));
  // Every kind the call's line can send went by here: a new one is sent in this test too.
  const known = [...callChannelSource.matchAll(/\bsend\(\{\s*type: "([\w.]+)"/gu)];
  expect(known.length).toBeGreaterThan(4);
  expect([...kinds].toSorted()).toEqual([...new Set(known.map(([, kind]) => kind))].toSorted());
  expect(sent.filter((raw) => raw.includes("function_call_output"))).toHaveLength(6);
  expect(sent.join("\n")).toContain("the login is password: ");
  expect(sent.join("\n")).not.toContain(SECRET);
  expect(Math.max(...sent.map((raw) => raw.length))).toBeLessThan(5_500);
});

// witness: apps/web/src/zerops/voice/call/callDoor.ts | ...told(facts, VOICE_CALL_FACT_MAX_CHARS), → ...facts,
it("VCH-OPENING: What a call is opened with is masked and cut to what the Mate takes; breaks: a long question refuses the call, or a secret in it reaches OpenAI", () => {
  const work: WorkNow = {
    ...NOT_BEGUN,
    messages: [LONG, LEAK].map((text, index) => ({
      id: `m${index}`,
      by: "mate",
      text,
      at: 0,
      closed: true,
      card: "card-1",
      fromCall: false,
      heldBy: null,
    })),
    waits: {
      kind: "question",
      id: "q",
      questionId: "0",
      text: LONG,
      choices: [{ label: LEAK, value: LEAK }],
      allowText: true,
      optional: false,
    },
  };
  const who = {
    language: "cs",
    mateName: LONG,
    personName: LEAK,
    projectName: LEAK,
    known: [LEAK],
    shows: false,
    pictures: false,
  } as const;
  const { names, mateName, messages, waits, ...rest } = openingOf(who, work, 0);
  expect(JSON.stringify({ names, mateName, messages, waits, rest })).not.toContain(SECRET);
  expect(waits).toHaveLength(VOICE_CALL_FACT_MAX_CHARS);
  expect(mateName).toHaveLength(VOICE_NAME_MAX_CHARS);
  expect(messages).toHaveLength(2);
  expect(messages[0]?.text).toHaveLength(VOICE_CALL_FACT_MAX_CHARS);
});

// witness: apps/web/src/zerops/voice/call/callWork.ts | message.role === "user" ? ownWords(message.text) : message.text → message.text
it("VCH-NEVEROUT: Terminal output, data, a file's lines, a tool's result, a command to allow and the reason of a failure never leave, whatever they look like; breaks: a variable's value with no telling name beside it reaches OpenAI", () => {
  // No label and no known shape: the mask would let each of them through.
  const PLAIN = "blue harbour nineteen";
  const lines = (kind: "terminal" | "data") => ({
    terminalId: "t",
    terminalLabel: "Terminal 1",
    lineStart: 1,
    lineEnd: 1,
    text: PLAIN,
    kind,
  });
  const file = {
    id: "c",
    sectionId: "s",
    sectionTitle: "Changes",
    filePath: "src/app.ts",
    startIndex: 0,
    endIndex: 0,
    rangeLabel: "+1",
    text: "Why this?",
    diff: `+ ${PLAIN}`,
  };
  const message = (id: string, role: string, text: string) => ({
    id,
    role,
    text,
    streaming: false,
    turnId: "card-1",
  });
  type Input = Parameters<typeof workNow>[0];
  const at = (over: boolean) =>
    workNow({
      mateName: "Nova",
      messages: [
        message("m1", "user", appendTerminalContextsToPrompt("First order.", [lines("terminal")])),
        message("m2", "user", appendTerminalContextsToPrompt("Second order.", [lines("data")])),
        message("m3", "user", appendReviewCommentsToPrompt("Third order.", [file])),
        message("m4", "user", appendTerminalContextsToPrompt("", [lines("terminal")])),
        message("m5", "reasoning", PLAIN),
        message("m6", "system", PLAIN),
        message("m7", "tool", PLAIN),
      ] as unknown as Input["messages"],
      work: engineWorkOf({
        "card-1": {
          runs: [
            {
              id: "run-1",
              ordinal: 1,
              state: over ? "ended" : "running",
              ...(over ? { end: { kind: "failed", reason: PLAIN, next: PLAIN } } : {}),
              summary: { answerItemId: null },
            },
          ],
          limitWaits: [],
          liveCalls: [{ title: PLAIN, detail: PLAIN, words: PLAIN, toolName: PLAIN, step: PLAIN }],
        },
      } as unknown as Parameters<typeof engineWorkOf>[0]),
      approvals: (over
        ? []
        : [
            { requestId: "a", requestKind: "command", createdAt: "", detail: PLAIN },
          ]) as unknown as Input["approvals"],
      userInputs: [],
    });
  const [asking, failed] = [at(false), at(true)];
  expect(asking.waits?.kind).toBe("press");
  expect(failed.runs[0]?.end?.kind).toBe("failed");

  const who = {
    language: "cs",
    mateName: "Nova",
    personName: undefined,
    projectName: undefined,
    known: [],
    shows: false,
    pictures: false,
  } as const;
  const opened = [asking, failed].map((work) => openingOf(who, work, 0));
  const { door, sent, opens } = line();
  opens();
  for (const work of [asking, failed]) {
    door.post({ type: "here", item: { output: hereOf(work, 0) } });
    for (const czech of [true, false])
      for (const [before, now] of [
        [NOT_BEGUN, work],
        [asking, failed],
      ] as const)
        for (const { text } of newsOf(before, now, NOTHING_TOLD, { czech, at: 0 }).news)
          door.post({ type: "news", content: text });
  }
  const out = JSON.stringify([opened, sent]);
  for (const order of ["First order.", "Second order.", "Third order."])
    expect(out).toContain(order);
  expect(out).toContain("the last work failed");
  expect(out).toContain("wants to run");
  expect(out).not.toMatch(/harbour|nineteen/u);
});

// witness: apps/web/src/zerops/voice/call/useCallLine.ts | input: openingOf( → input: ((..._: ReadonlyArray<unknown>) => ({ language: "en" as const, mateName: "", names: [], messages: [] }))(
it("VCH-ONEDOOR: Nothing in a call but its door holds the line to OpenAI or opens a session with its own words; breaks: something new is sent past the masking", () => {
  const sources = import.meta.glob<string>("../**/*.{ts,tsx}", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const code = Object.entries(sources).filter(([path]) => !/\.test\.|\.testing\./u.test(path));
  const using = (what: RegExp) =>
    code.filter(([, text]) => what.test(text)).map(([path]) => path.replace(/^.*\//u, ""));
  expect(using(/createDataChannel|RTCDataChannel|datachannel/u)).toEqual(["callDoor.ts"]);
  expect(using(/\bopenVoiceCall\(/u)).toEqual(["useCallLine.ts"]);
  expect(using(/\bvoiceEnvironment\.callSession\b/u)).toEqual(["useCallLine.ts"]);
  expect(using(/\bsessionOf\(\{\s*environmentId,\s*input: openingOf\(/u)).toEqual([
    "useCallLine.ts",
  ]);
});
