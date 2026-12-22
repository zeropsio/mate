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
  /** The call's own time, in ms: a word takes half a second of it. */
  let said = 0;
  const channel = callChannel({
    clock,
    czech: true,
    on: (event) => events.push(event),
    post: (event) => posted.push(event),
    hands: {
      send: async (text, _callId, heldBack) => {
        const instead = heldBack();
        if (instead !== null) return instead();
        orders.push(text);
        return { sent: true, goes: "starts now" };
      },
      told: () => undefined,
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
    you: (words: string) => {
      const start_ms = said;
      said += 500;
      says({ type: "session.input_transcript.delta", delta: words, start_ms, end_ms: said });
    },
    mate: (words: string) => says({ type: "session.output_transcript.delta", delta: words }),
    /** The voice hands over what was said until now. */
    thinks: (id = "d1") =>
      says({ type: "session.delegation.created", offset_ms: said, delegation: { id } }),
    breaks: () => says({ type: "response.event", event: { type: "response.failed" } }),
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
        const given = item as { readonly type?: string; readonly output?: unknown } | undefined;
        return type === "response.item.create" && given?.type === "function_call_output"
          ? [given.output]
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
  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (connectedMs === null) { → if (false) {
  it("VCH-GREETS: As the call begins the Mate is told to greet, once", async () => {
    const line = onTheLine();
    line.says({ type: "session.started" });
    line.says({ type: "session.started" });
    await line.pass(100);
    expect(line.told()).toHaveLength(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (times >= TURNED_BACK_MOST || wordsAfter(handOver.heardTo).length === 0) return null; → return null;
  it("VCH-WENTON: An order made without the person's last words comes back with them, and the whole goes once", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    line.you(" a zmenši");
    line.you(" tlačítko");
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass(1000);
    expect(line.results()).toEqual([]);
    line.you(" dole");
    await line.pass(1300);
    expect(line.orders).toEqual([]);
    expect(line.results()).toEqual([
      { sent: false, why: "he went on speaking", he_said_since: "a zmenši tlačítko dole" },
    ]);
    line.calls("send", { text: "Smaž nadpis a zmenši tlačítko." }, "b");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis a zmenši tlačítko."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | times >= TURNED_BACK_MOST || →
  it("VCH-RADIO: Somebody who never stops speaking holds an order twice, not for ever", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    for (const id of ["a", "b", "c"]) {
      line.you(" a v rádiu hrají");
      line.calls("send", { text: "Smaž nadpis." }, id);
      await line.pass(1300);
    }
    expect(line.orders).toEqual(["Smaž nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | quiet < LET_LIE_MS) { → true) {
  it("VCH-LETLIE: An order turned back and left lying is looked at once more, once they are silent", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    line.you(" a ještě");
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass(1300);
    line.through();
    line.through();
    await line.pass(1200);
    expect(line.looks()).toBe(0);
    await line.pass(1000);
    expect(line.looks()).toBe(1);
    line.through();
    await line.pass(20_000);
    expect(line.looks()).toBe(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (handOver?.done === true) return; →
  it("VCH-BROKE: A hand-over that breaks is told, but never as nothing sent once something was", async () => {
    const broken = onTheLine();
    broken.thinks();
    broken.breaks();
    await broken.pass(3000);
    expect(broken.told()).toEqual([expect.stringMatching(/^Předání se nepovedlo/u)]);

    const sent = onTheLine();
    sent.thinks();
    sent.calls("send", { text: "Oprav to." }, "a");
    await sent.pass();
    sent.breaks();
    sent.breaks();
    await sent.pass(3000);
    expect(sent.told()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (handOver.lost) return → if (false) return
  it("VCH-TOOLATE: What a lost hand-over asks for after they were told to say it again is not done", async () => {
    const line = onTheLine();
    line.thinks();
    await line.pass(31_000);
    expect(line.told()).toHaveLength(1);
    line.calls("send", { text: "Oprav to." }, "a");
    await line.pass();
    expect(line.orders).toEqual([]);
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
    line.calls("answer", { choice: null, text: "Ano" }, "a");
    line.calls("stop", {}, "b");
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.settled !== undefined) news = → if (false) news =
  it("VCH-SETTLED: A question answered on the screen before it was said is not asked any more", async () => {
    const line = onTheLine();
    line.you("a ještě");
    line.channel.tell({ kind: "say", text: "Kam to mám dát?", waits: "request-1" });
    line.channel.tell({ kind: "know", text: "Už na nic nečeká.", settled: "request-1" });
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(6000);
    expect(line.told().join(" ")).not.toContain("Kam to mám dát?");
    expect(line.told()).toContain("Hotovo.");
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.kind === "say" && !item.passing) news = news.filter(({ passing }) => !passing); →
  it("VCH-ENDSAYSALL: A remark along the way is not told beside the end of the work", async () => {
    const line = onTheLine();
    line.channel.tell({ kind: "say", passing: true, text: "Zkouším to." });
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(6000);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | news = news.filter(({ passing }) => passing !== true); →
  it("VCH-STOPSAYSNONE: What stopped work said along the way is not told after it", async () => {
    const line = onTheLine({
      stop: async () => ({ stopped: true, was: "stopped; what was already changed stays" }),
    });
    line.channel.tell({ kind: "say", passing: true, text: "Měním nadpis." });
    line.calls("stop", {}, "a");
    await line.pass(100);
    line.through();
    await line.pass(6000);
    expect(line.told()).toEqual([]);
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (!thinks()) through(); →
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
    line.through();
    await line.pass();
    expect(line.posted.at(-1)?.type).toBe("session.close");
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | !thinks() || → true ||
  it("VCH-ENDTHINKS: Ended while the head still makes an order, the order leaves first; one not made within five seconds is known as lost", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    const closed = line.channel.close();
    await line.pass(3000);
    expect(line.posted.some(({ type }) => type === "session.close")).toBe(false);
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis."]);
    line.through();
    line.through();
    await line.pass(7100);
    expect(await closed).toBe(false);

    const slow = onTheLine();
    slow.you("smaž ten nadpis");
    slow.thinks();
    const lost = slow.channel.close();
    await slow.pass(7100);
    expect(await lost).toBe(true);
    slow.calls("send", { text: "Smaž nadpis." }, "a");
    await slow.pass();
    expect(slow.orders).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (net === "armed") lostAtEnd = true; →
  it("VCH-LYING: Ended with an order turned back and nothing come of it, that order is known as lost; one they took back is not", async () => {
    const turnedBack = async () => {
      const line = onTheLine();
      line.you("smaž ten nadpis");
      line.thinks();
      line.you(" a ještě");
      line.calls("send", { text: "Smaž nadpis." }, "a");
      await line.pass(1300);
      return line;
    };
    const lying = await turnedBack();
    lying.through();
    lying.through();
    const lost = lying.channel.close();
    await lying.pass(2100);
    expect(await lost).toBe(true);

    const off = await turnedBack();
    off.calls("stop", {}, "b");
    await off.pass();
    for (let answer = 0; answer < 3; answer += 1) off.through();
    const done = off.channel.close();
    await off.pass(2100);
    expect(await done).toBe(false);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | used.handOver !== handOver && → false &&
  it("VCH-SPENT: Words that left in one message make no second one: another hand-over is told what left, and only what it then still asks for goes", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks("d1");
    line.thinks("d2");
    const asks = (delegation_id: string, text: string, call_id: string) =>
      line.says({
        type: "response.event",
        delegation_id,
        event: {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            name: "send",
            call_id,
            arguments: JSON.stringify({ text }),
          },
        },
      });
    asks("d1", "Smaž nadpis.", "a");
    asks("d2", "Smaž ten nadpis.", "b");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis."]);
    expect(line.results()[1]).toEqual({
      sent: false,
      why: "already sent",
      it_was: "Smaž nadpis.",
    });
    asks("d2", "Přidej tlačítko.", "c");
    await line.pass();
    line.you("a zmenši patičku");
    line.thinks("d3");
    asks("d3", "Zmenši patičku.", "d");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis.", "Přidej tlačítko.", "Zmenši patičku."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (answeredAt !== null) takesUp(latest); →
  it("VCH-TAKESUP: Where the Mate says by itself that it takes an order up, OpenAI's own word of it is called off once", async () => {
    const line = onTheLine();
    const calledOff = () =>
      line.posted.filter(({ type }) => type === "session.thinking.append").length;
    line.you("smaž ten nadpis");
    line.mate("Beru to.");
    line.thinks("d1");
    expect(calledOff()).toBe(1);
    line.mate(" Jdu na to.");
    expect(calledOff()).toBe(1);
    line.you("a zmenši patičku");
    line.thinks("d2");
    await line.pass(900);
    line.mate("Dobře.");
    expect(calledOff()).toBe(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | ...(why === null ? {} : { message: textOf(message).slice(0, 400) }), → message: textOf(message),
  it("VCH-NUMBERS: What the call tells the log is numbers and the error it ended on, never a word that was said", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    await line.pass(400);
    line.thinks();
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass();
    line.says({ type: "session.usage.updated", usage: { seconds: 12 } });
    line.says({ type: "error", error: { code: "invalid_value", message: "Bad: Smaž nadpis." } });
    expect(JSON.stringify(line.channel.counts())).not.toContain("nadpis");
    expect(line.channel.counts()).toMatchObject({
      handOvers: 1,
      sent: 1,
      seconds: 12,
      orders: [{ wordMs: null, callMs: 400, bubbleMs: 400 }],
    });
    line.says({
      type: "error",
      error: { code: "responses_validation_failed", param: "tools", message: "Unknown tool." },
    });
    expect(line.channel.counts().error).toEqual({
      code: "responses_validation_failed",
      param: "tools",
      message: "Unknown tool.",
    });
  });
});
