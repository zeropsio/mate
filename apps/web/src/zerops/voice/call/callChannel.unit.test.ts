import { describe, expect, it } from "vite-plus/test";

import { callChannel } from "./callChannel";
import { handClock } from "./callClock.testing";
import type { CallEvent, CallHands } from "./callEngine";

type Sent = Readonly<Record<string, unknown>>;

/** A call on the line: what OpenAI says goes in, what the page answers comes out. */
function onTheLine(hands: Partial<CallHands> = {}) {
  const posted: Sent[] = [];
  const events: CallEvent[] = [];
  const orders: string[] = [];
  const { clock, pass } = handClock();
  const channel = callChannel({
    clock,
    on: (event) => events.push(event),
    post: (event) => posted.push(event),
    hands: {
      send: async (text) => {
        orders.push(text);
        return { sent: true, goes: "starts now" };
      },
      stop: async () => ({ stopped: false, why: "nothing runs" }),
      answer: async () => ({ answered: true }),
      here: () => {
        throw new Error("not asked here");
      },
      ...hands,
    },
  });
  const says = (event: Sent) => channel.receive(JSON.stringify(event));
  return {
    channel,
    pass,
    posted,
    events,
    orders,
    says,
    you: (words: string) => says({ type: "session.input_transcript.delta", delta: words }),
    mate: (words: string) => says({ type: "session.output_transcript.delta", delta: words }),
    thinks: () => says({ type: "session.delegation.created" }),
    calls: (name: string, args: Sent, id: string) =>
      says({
        type: "response.event",
        event: {
          type: "response.output_item.done",
          item: { type: "function_call", name, call_id: id, arguments: JSON.stringify(args) },
        },
      }),
    through: () => says({ type: "response.event", event: { type: "response.completed" } }),
    results: () =>
      posted.flatMap(({ type, item }) => {
        const given = item as { readonly type?: string; readonly output?: string } | undefined;
        return type === "response.item.create" && given?.type === "function_call_output"
          ? [JSON.parse(given.output ?? "null") as unknown]
          : [];
      }),
    told: () =>
      posted.flatMap(({ type, content }) =>
        type === "session.commentary.append" ? [content] : [],
      ),
    looks: () =>
      posted.filter(
        ({ type, item }) =>
          type === "response.item.create" &&
          (item as { readonly type?: string }).type === "message",
      ).length,
  };
}

describe("a call's line", () => {
  // witness: apps/web/src/zerops/voice/call/callChannel.ts | now - heardAt < STILL_SPEAKS_MS && → false &&
  it("VCH-HOLDS: An order made while the person still speaks is held, and once they finish the head decides again on the whole", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass();
    expect(line.orders).toEqual([]);
    expect(line.results()).toEqual([{ sent: false, why: "he is still speaking" }]);
    line.you(" a zmenši tlačítko");
    line.through();
    line.through();
    await line.pass(1300);
    expect(line.looks()).toBe(1);
    line.calls("send", { text: "Smaž nadpis a zmenši tlačítko." }, "b");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis a zmenši tlačítko."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | || seen.has(callId)) return; → ) return;
  it("VCH-ONCE: One order said twice by the line goes once", async () => {
    const line = onTheLine();
    line.calls("send", { text: "Oprav to." }, "a");
    line.calls("send", { text: "Oprav to." }, "a");
    await line.pass();
    expect(line.orders).toEqual(["Oprav to."]);
    expect(line.results()).toHaveLength(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (running > 0) return headMoved(before); →
  it("VCH-TOGETHER: The head goes on once, after the result of everything it asked for", async () => {
    let answered: () => void = () => undefined;
    const line = onTheLine({
      answer: () =>
        new Promise((resolve) => {
          answered = () => resolve({ answered: true });
        }),
    });
    line.thinks();
    line.calls("answer", { text: "Ano" }, "a");
    line.calls("stop", { what: "last" }, "b");
    await line.pass(100);
    expect(line.posted.filter(({ type }) => type === "response.create")).toHaveLength(0);
    answered();
    await line.pass();
    expect(line.results()).toHaveLength(2);
    expect(line.posted.filter(({ type }) => type === "response.create")).toHaveLength(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (thinks() || speaking || line !== null || audible) return again(250); →
  it("VCH-WAITS: What happened in the work is told once nobody speaks", async () => {
    const line = onTheLine();
    line.you("a ještě");
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(600);
    expect(line.told()).toEqual([]);
    await line.pass(1200);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.kind === "say" && !item.passing) news = news.filter(({ passing }) => !passing); →
  it("VCH-ENDSAYSALL: A remark along the way is not told beside the end of the work", async () => {
    const line = onTheLine();
    line.channel.tell({ kind: "say", passing: true, text: "Zkouším to." });
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(6000);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (leaving) return end("said"); →
  it("VCH-GOODBYE: Told to hang up, it says its goodbye first and then ends", async () => {
    const line = onTheLine();
    line.calls("hang_up", {}, "a");
    await line.pass();
    line.mate("Měj se.");
    await line.pass(300);
    expect(line.events.some(({ kind }) => kind === "ended")).toBe(false);
    await line.pass(500);
    expect(line.events.at(-1)).toEqual({ kind: "ended", why: "said" });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | const cut = talkedOver && → const cut = false &&
  it("VCH-CUT: Talked over in the middle of a sentence, its words end cut", async () => {
    const line = onTheLine();
    line.mate("Podíval jsem se na to a");
    line.you("počkej");
    await line.pass(800);
    expect(line.events).toContainEqual({ kind: "mate-said", cut: true });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | functionsDone(); →
  it("VCH-FINISHES: Ended while an order is on its way, the line closes only after its result is given", async () => {
    let went: () => void = () => undefined;
    const line = onTheLine({
      send: () =>
        new Promise((resolve) => {
          went = () => resolve({ sent: true, goes: "starts now" });
        }),
    });
    line.calls("send", { text: "Oprav to." }, "a");
    void line.channel.close();
    await line.pass(1000);
    expect(line.posted.some(({ type }) => type === "session.close")).toBe(false);
    went();
    await line.pass();
    expect(line.results()).toEqual([{ sent: true, goes: "starts now" }]);
    expect(line.posted.at(-1)?.type).toBe("session.close");
  });
});
