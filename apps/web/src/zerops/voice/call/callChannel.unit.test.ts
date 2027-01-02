import { describe, expect, it } from "vite-plus/test";

import { callChannel, type CallLeft, SAYS_UNANSWERED } from "./callChannel";
import { handClock } from "./callClock.testing";
import type { CallEvent, CallHands, SendAnswer } from "./callEngine";

type Sent = Readonly<Record<string, unknown>>;

/** A call on the line: what OpenAI says goes in, what the page answers comes out. */
function onTheLine(
  hands: Partial<CallHands> = {},
  before: CallLeft | null = null,
  rules: string | null = null,
) {
  const posted: Sent[] = [];
  const events: CallEvent[] = [];
  const orders: string[] = [];
  const { clock, pass } = handClock();
  /** The call's own time, in ms: a word takes half a second of it. */
  let said = 0;
  let drops = 0;
  let unruled = 0;
  const channel = callChannel({
    clock,
    czech: true,
    on: (event) => events.push(event),
    post: (event) => posted.push(event) > 0,
    dropped: () => (drops += 1),
    before,
    rules: () => rules,
    unruled: () => (unruled += 1),
    hands: {
      send: async (text, _callId, heldBack) => {
        const instead = heldBack();
        if (instead === "let-lie") return { sent: false, why: "the line is gone" };
        if (instead !== null) return instead();
        orders.push(text);
        return { sent: true, goes: "starts now" };
      },
      told: () => undefined,
      keep: () => undefined,
      asked: () => null,
      running: () => null,
      stop: async () => ({ stopped: false, why: "nothing runs" }),
      answer: async () => ({ answered: true }),
      here: () => {
        throw new Error("not asked here");
      },
      show: () => ({ shown: false, why: "not asked here" }),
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
    drops: () => drops,
    unruled: () => unruled,
    says,
    /** The session has begun, and its greeting is through. */
    begins: async () => {
      says({ type: "session.started" });
      await pass(2500);
      posted.length = 0;
    },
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
    calls: (name: string, args: Sent, id: string, by?: string) =>
      says({
        type: "response.event",
        ...(by === undefined ? {} : { delegation_id: by }),
        event: {
          type: "response.output_item.done",
          item: { type: "function_call", name, call_id: id, arguments: JSON.stringify(args) },
        },
      }),
    through: (by?: string) =>
      says({
        type: "response.event",
        ...(by === undefined ? {} : { delegation_id: by }),
        event: { type: "response.completed" },
      }),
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (ruledBy !== null && client_event_id === ruledBy) return unruled(); →
  it("VCH-RULES-FIRST: The head gets its rules once, ahead of everything else on a new line and on one taken over, and only their own refusal says they never came", async () => {
    const left: CallLeft = {
      talk: [{ by: "person", text: "zmenši tlačítko" }],
      walk: { turns: [{ by: "person", text: "zmenši tlačítko", at: 0 }], shared: false },
      went: [],
      asked: null,
    };
    for (const before of [null, left]) {
      const line = onTheLine({}, before, "Pošli jen to, co řekl.");
      line.says({ type: "session.started" });
      line.says({ type: "session.started" });
      await line.pass(2500);
      const [first, ...rest] = line.posted;
      expect(first).toMatchObject({
        type: "response.item.create",
        item: { role: "developer", content: [{ text: "Pošli jen to, co řekl." }] },
      });
      expect(rest.length).toBeGreaterThan(0);
      expect(JSON.stringify(rest)).not.toContain("developer");
      const refuses = (client_event_id: unknown) =>
        line.says({ type: "error", error: { type: "invalid_request_error", client_event_id } });
      refuses(rest[0]!.event_id);
      expect(line.unruled()).toBe(0);
      refuses(first!.event_id);
      expect(line.unruled()).toBe(1);
    }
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (closing !== null || leaving || gone) return { shown: false, why: "the call is over" }; →
  it("VCH-SHOWS: What they ask to see opens beside the call and takes nothing from the work: an order in the same breath leaves too, whatever show answered, a television that opens a page costs no order, and nothing opens once the call is over; breaks: the panel moves after the call, or an order is lost to it", async () => {
    const shown: unknown[] = [];
    const show: CallHands["show"] = (what, which) => {
      shown.push([what, which]);
      return { shown: false, why: "no version runs yet" };
    };
    const line = onTheLine({ show });
    await line.begins();
    line.you("oprav to a ukaž mi to");
    line.thinks();
    line.calls("show", { what: "change", which: null }, "s");
    line.calls("send", { text: "Oprav to." }, "o");
    await line.pass(1300);
    expect(shown).toEqual([["change", null]]);
    expect(line.orders).toEqual(["Oprav to."]);
    expect(line.results()).toContainEqual({ shown: false, why: "no version runs yet" });

    const over = onTheLine({ show });
    await over.begins();
    over.you("ukaž mi vault");
    over.thinks();
    const end = over.channel.close();
    over.calls("show", { what: "vault", which: null }, "s");
    await over.pass(10_100);
    await end;
    expect(shown).toHaveLength(1);
    expect(over.results()).toEqual([{ shown: false, why: "the call is over" }]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | closing !== null || handOver?.shown === true) return; → closing !== null) return;
  it("VCH-SHOWFAILS: With something opened beside the call, the head's broken answer does not say that nothing came of it, and an End before the order said with it tells that it may not have left; breaks: they are told to repeat what stands before them, or an order is lost in silence", async () => {
    const show: CallHands["show"] = (what) =>
      what === "vault" ? { shown: true, now: "Vault" } : { shown: false, why: "several fit" };
    const line = onTheLine({ show });
    await line.begins();
    line.you("otevři vault");
    line.thinks();
    line.calls("show", { what: "vault", which: null }, "s");
    line.calls("show", { what: "change", which: "košík" }, "s2");
    line.through();
    await line.pass();
    line.breaks();
    await line.pass(5000);
    expect(line.told()).toEqual([]);

    const cut = onTheLine({ show });
    await cut.begins();
    cut.you("ukaž mi vault a oprav to");
    cut.thinks();
    cut.calls("show", { what: "vault", which: null }, "s");
    cut.through();
    const unsure = cut.channel.close();
    await cut.pass(10_000);
    expect(await unsure).toBe(true);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (handOver?.done === true) return; →
  it("VCH-BROKE: A hand-over that breaks is told, but never as nothing sent once something was", async () => {
    const broken = onTheLine();
    await broken.begins();
    broken.thinks();
    broken.breaks();
    await broken.pass(3000);
    expect(broken.told()).toEqual([expect.stringMatching(/^Předání se nepovedlo/u)]);

    const sent = onTheLine();
    await sent.begins();
    sent.thinks();
    sent.calls("send", { text: "Oprav to." }, "a");
    await sent.pass();
    sent.breaks();
    sent.breaks();
    await sent.pass(3000);
    expect(sent.told()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (handOver.lost) → if (false)
  it("VCH-TOOLATE: What a lost hand-over asks for after they were told to say it again is not done", async () => {
    const line = onTheLine();
    await line.begins();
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (isBusy()) return again(250); →
  it("VCH-WAITS: What happened in the work is told once nobody speaks", async () => {
    const line = onTheLine();
    await line.begins();
    line.you("a ještě");
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(600);
    expect(line.told()).toEqual([]);
    await line.pass(1200);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.settled !== undefined) letBe( → if (false) letBe(
  it("VCH-SETTLED: A question answered on the screen before it was said is not asked any more", async () => {
    const line = onTheLine();
    await line.begins();
    line.you("a ještě");
    line.channel.tell({ kind: "say", text: "Kam to mám dát?", waits: "request-1" });
    line.channel.tell({ kind: "know", text: "Už na nic nečeká.", settled: "request-1" });
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(6000);
    expect(line.told().join(" ")).not.toContain("Kam to mám dát?");
    expect(line.told()).toContain("Hotovo.");
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.over || item.waits !== undefined) → if (item.over)
  it("VCH-WAITFIRST: A question or approval replaces progress queued at the same time", async () => {
    for (const wait of [
      { text: "Which color?", waits: "request-1", asks: "request-1" },
      { text: "Confirm on screen.", waits: "request-2" },
    ]) {
      const line = onTheLine();
      await line.begins();
      line.channel.tell({ kind: "say", passing: true, text: "Checking the build." });
      line.channel.tell({ kind: "say", ...wait });
      expect(line.told()).toEqual([wait.text]);
      await line.pass(6000);
      expect(line.told()).toEqual([wait.text]);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.over || → if (item.over || isUnanswered(item) ||
  it("VCH-SHAREPROGRESS: A warning about a missing window leaves fresh progress waiting to be said", async () => {
    for (const warning of [SAYS_UNANSWERED.cs, SAYS_UNANSWERED.en]) {
      const line = onTheLine();
      await line.begins();
      line.channel.tell({ kind: "say", passing: true, text: "Checking the build." });
      line.channel.asksWindow("unanswered");
      line.channel.tell({ kind: "say", text: warning });
      await line.pass(6000);
      expect(line.told()).toEqual([warning, expect.stringContaining("Checking the build.")]);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.over || → if ((item.over && item.kind === "know") ||
  it("VCH-ENDSAYSALL: A remark along the way is not told beside the end of the work", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({ kind: "say", passing: true, text: "Zkouším to." });
    line.channel.tell({ kind: "say", over: true, text: "Hotovo." });
    await line.pass(6000);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.over || → if ((item.over && item.kind === "say") ||
  it("VCH-OVER: Once a work was stopped, on the screen too, nothing it said on its way is told any more", async () => {
    const line = onTheLine();
    await line.begins();
    line.you("a ještě");
    line.channel.tell({ kind: "say", passing: true, text: "Zkouším to." });
    await line.pass(1_000);
    line.channel.tell({ kind: "know", over: true, text: "Zastavená." });
    await line.pass(20_000);
    expect(line.told()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | kind: older ? "say" : item.kind → kind: item.kind
  it("VCH-NEWER: Of two remarks that came together the newer one is told, the older one is only known", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({ kind: "say", passing: true, text: "Čtu kód." });
    await line.pass(1_000);
    line.channel.tell({ kind: "know", passing: true, text: "Měním nadpis." });
    await line.pass(20_000);
    expect(line.told()).toEqual([expect.stringMatching(/^Měním nadpis\./u)]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | letBe(({ passing }) => passing === true); →
  it("VCH-STOPSAYSNONE: What stopped work said along the way is not told after it", async () => {
    const line = onTheLine({
      stop: async () => ({ stopped: true, was: "stopped; what was already changed stays" }),
    });
    await line.begins();
    line.you("zastav to");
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

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (!gone && thinks()) → if (false)
  it("VCH-ENDTHINKS: Ended while the head still makes an order, the order leaves first; one not made within eight seconds is known as lost", async () => {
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
    await line.pass(10_100);
    expect(await closed).toBe(false);

    const slow = onTheLine();
    slow.you("smaž ten nadpis");
    slow.thinks();
    const lost = slow.channel.close();
    await slow.pass(10_100);
    expect(await lost).toBe(true);
    slow.calls("send", { text: "Smaž nadpis." }, "a");
    await slow.pass();
    expect(slow.orders).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (net === "armed" && latest !== null) unsent.set(latest, null); →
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

  /** An order as the hands send one: it stands in the box for a moment first. */
  const standing =
    (orders: string[], pass: { ms: number; wait: (ms: number) => Promise<void> }) =>
    async (...[text, , heldBack]: Parameters<CallHands["send"]>) => {
      const first = heldBack();
      if (first !== null) return first === "let-lie" ? LINE_GONE : first();
      await pass.wait(pass.ms);
      const then = heldBack();
      if (then !== null) return then === "let-lie" ? LINE_GONE : then();
      orders.push(text);
      return { sent: true, goes: "starts now" } as const;
    };
  const LINE_GONE = { sent: false, why: "the line is gone" } as const;
  const inBox = (hands: Partial<CallHands> = {}) => {
    const orders: string[] = [];
    let free: () => void = () => undefined;
    const line = onTheLine({
      ...hands,
      send: standing(orders, {
        ms: 0,
        wait: () =>
          new Promise((resolve) => {
            free = resolve;
          }),
      }),
    });
    return { ...line, orders, leaves: () => free() };
  };

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (gone) return "let-lie"; →
  it("VCH-LINEGONE: An order that had not left when the line went does not leave after it, and is known as lost", async () => {
    const line = inBox();
    line.thinks();
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass(200);
    line.channel.lost();
    const lost = line.channel.close();
    line.leaves();
    await line.pass(3000);
    expect(line.orders).toEqual([]);
    expect(await lost).toBe(true);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | handOver.lost = closing !== null; →
  it("VCH-AFTEREND: What is handed over only after the end does not leave, and is known as lost", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks("d1");
    const lost = line.channel.close();
    await line.pass(1200);
    line.thinks("d2");
    line.says({
      type: "response.event",
      delegation_id: "d2",
      event: {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          name: "send",
          call_id: "b",
          arguments: '{"text":"Smaž vše."}',
        },
      },
    });
    await line.pass(10_100);
    expect(line.orders).toEqual([]);
    expect(await lost).toBe(true);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (twin !== undefined) → if (false)
  it("VCH-TWIN: The same order asked for twice on the same words goes once, and again when they say so", async () => {
    const line = onTheLine();
    line.you("smaž ten nadpis");
    line.thinks();
    line.calls("send", { text: "Smaž nadpis." }, "a");
    line.calls("send", { text: "smaž nadpis" }, "b");
    await line.pass();
    expect(line.orders).toEqual(["Smaž nadpis."]);
    expect(line.results()[1]).toMatchObject({ sent: false, why: "already sent" });
    line.you("ještě jednou to samé");
    line.thinks("d2");
    line.calls("send", { text: "Smaž nadpis." }, "c");
    await line.pass();
    expect(line.orders).toHaveLength(2);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | went = [...went, { text, saidTo, sure → went = [...went, { text, saidTo: lastWord(), sure
  it("VCH-ONCEMORE: Asked for once more while the first is still on its way, an order goes again", async () => {
    const orders: string[] = [];
    let confirms: () => void = () => undefined;
    const line = onTheLine({
      send: async (text, _callId, heldBack) => {
        const instead = heldBack();
        if (instead === "let-lie") return LINE_GONE;
        if (instead !== null) return instead();
        orders.push(text);
        await new Promise<void>((resolve) => {
          confirms = resolve;
        });
        return { sent: true, goes: "starts now" };
      },
    });
    line.you("přidej řádek");
    line.thinks("d1");
    line.calls("send", { text: "Přidej řádek." }, "a", "d1");
    await line.pass(10);
    line.you("a ještě jeden takový");
    line.thinks("d2");
    line.calls("send", { text: "Přidej řádek." }, "b", "d2");
    confirms();
    await line.pass(1300);
    expect(orders).toHaveLength(2);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (handOver?.lost === true && !open.has(handOver)) return; →
  it("VCH-LATEBYE: A goodbye handed over after the end is no lost order, and does not cut short the one before it", async () => {
    const line = onTheLine();
    line.you("oprav ten nadpis");
    line.thinks("d1");
    line.you(" a zatím ahoj");
    const lost = line.channel.close();
    line.thinks("d2");
    line.calls("hang_up", {}, "b", "d2");
    line.through("d2");
    line.through("d2");
    await line.pass(1500);
    line.calls("send", { text: "Oprav nadpis." }, "a", "d1");
    await line.pass(10);
    line.calls("send", { text: "Oprav nadpis." }, "c", "d1");
    line.through("d1");
    line.through("d1");
    await line.pass(10_100);
    expect(line.orders).toEqual(["Oprav nadpis."]);
    expect(await lost).toBe(false);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | !handOver.done && !handOver.looked && isNew(handOver) → !handOver.done
  it("VCH-NOTLOST: A line that drops on a question of how it goes, or beside an order that left, tells of no lost order", async () => {
    const asked = onTheLine({ here: () => ({}) as never });
    asked.you("jak to jde");
    asked.thinks("d1");
    asked.calls("here", {}, "a", "d1");
    asked.channel.lost();
    const none = asked.channel.close();
    await asked.pass(3000);
    expect(await none).toBe(false);

    const twice = onTheLine();
    twice.you("oprav ten nadpis");
    twice.thinks("d1");
    twice.thinks("d2");
    twice.calls("send", { text: "Oprav nadpis." }, "a", "d1");
    await twice.pass(10);
    twice.channel.lost();
    const left = twice.channel.close();
    await twice.pass(3000);
    expect(await left).toBe(false);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | saidTo >= heardTo → true
  it("VCH-OLDSTOP: A Stop that comes late takes back nothing they asked for after it", async () => {
    const line = inBox();
    line.you("zastav to");
    line.thinks("d1");
    line.you("a teď oprav nadpis");
    line.thinks("d2");
    line.calls("send", { text: "Oprav nadpis." }, "b", "d2");
    await line.pass(100);
    line.calls("stop", {}, "a", "d1");
    line.leaves();
    await line.pass(3100);
    expect(line.orders).toEqual(["Oprav nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | handOver.lost = true; → handOver.lost = !handOver.done;
  it("VCH-LATESECOND: Once a hand-over is given up nothing more is done on it, though its first order left", async () => {
    const line = onTheLine();
    line.you("přidej řádek");
    line.thinks("d1");
    line.calls("send", { text: "Přidej řádek." }, "a", "d1");
    await line.pass(31_000);
    line.calls("send", { text: "Vlož jeden řádek." }, "b", "d1");
    await line.pass();
    expect(line.orders).toEqual(["Přidej řádek."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | for (const handOver of given) { → for (const handOver of given.slice(-1)) {
  it("VCH-ALLTOOLATE: Of several lost hand-overs none sends after they were told to say it again", async () => {
    const line = onTheLine();
    await line.begins();
    line.thinks("d1");
    line.thinks("d2");
    await line.pass(31_000);
    expect(line.told()).toHaveLength(1);
    line.says({
      type: "response.event",
      delegation_id: "d1",
      event: {
        type: "response.output_item.done",
        item: { type: "function_call", name: "send", call_id: "a", arguments: '{"text":"Smaž."}' },
      },
    });
    await line.pass();
    expect(line.orders).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | stops = [...stops, handOver.heardTo]; →
  it("VCH-STOPFIRST: A Stop takes back the order that still stands in the box, before it stops the work", async () => {
    let order: string[] = [];
    const line = inBox({
      stop: async () => {
        order = [...line.orders, "stop"];
        return { stopped: false, why: "nothing runs" };
      },
    });
    line.thinks();
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass(100);
    line.calls("stop", {}, "b");
    line.leaves();
    await line.pass(100);
    expect(order).toEqual(["stop"]);
    expect(line.orders).toEqual([]);
    expect(line.results()).toEqual([
      expect.objectContaining({ sent: false }),
      expect.objectContaining({ stopped: true }),
    ]);
  });

  const answeredQuestion = async (text: string, parts: string[]) => {
    const heard: Array<string | null> = [];
    const line = onTheLine({
      asked: () => ({ id: "request-1", text }),
      answer: async (_choice, _text, question) => {
        heard.push(question);
        return { answered: true };
      },
    });
    await line.begins();
    line.channel.tell({ kind: "say", asks: "request-1", waits: "request-1", text });
    for (const part of parts) line.mate(part);
    await line.pass(800);
    line.you("one");
    line.thinks();
    line.calls("answer", { choice: 1 }, "a");
    await line.pass();
    return heard;
  };

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | hearsQuestion(false); → hearsQuestion(true);
  it("VCH-PREFIX: A statement that starts with the pending question cannot authorize a numbered answer", async () => {
    for (const parts of [["Ready", " to check the build."], ["Ready to check the build."]]) {
      expect(await answeredQuestion("Ready?", parts)).toEqual([null]);
    }
    expect(await answeredQuestion("Ready?", ["Ready"])).toEqual(["request-1"]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | prompted === id → prompted !== id
  it("VCH-REPHRASED: A numbered answer follows the single question asked in the voice's own words or language", async () => {
    for (const words of ["What color should I use?", "Jakou barvu mám použít?"]) {
      expect(await answeredQuestion("Which color?", [words])).toEqual(["request-1"]);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | const presents = (text: string) => sameWords(text, prompt); → const presents = (text: string) => text.trim() !== "";
  it("VCH-QUESTIONWORDS: Unrelated speech and an unfinished question cannot authorize a numbered answer", async () => {
    for (const words of [
      "The build finished.",
      "Which color",
      "Can you see it?",
      "I found a note about which color should I use.",
    ]) {
      const heard: Array<string | null> = [];
      const line = onTheLine({
        asked: () => ({ id: "request-1", text: "Which color should I use?" }),
        answer: async (_choice, _text, question) => {
          heard.push(question);
          return { answered: true };
        },
      });
      line.mate(words);
      line.you("one");
      line.thinks();
      line.calls("answer", { choice: 1 }, "a");
      await line.pass();
      expect(heard).toEqual([null]);
      expect(line.channel.left().asked).toBeNull();
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | heardByThen = askedAloud; → heardByThen = hands.asked()?.id ?? null;
  it("VCH-HEARD: An answer and a Stop go with the question and the work they had heard of, not with the newest", async () => {
    let asked = { id: "question-1", text: "Nahoru, nebo dolů?" };
    let runs = "card-1";
    const heard: unknown[] = [];
    const line = onTheLine({
      asked: () => asked,
      running: () => runs,
      answer: async (_choice, _text, question) => {
        heard.push(question);
        return { answered: true };
      },
      stop: async (meant) => {
        heard.push(meant);
        return { stopped: false, why: "" };
      },
    });
    line.mate("Nahoru,");
    line.mate(" nebo dolů?");
    await line.pass(800);
    // Given to the voice, not said yet.
    asked = { id: "question-2", text: "Kdy?" };
    line.you("jedna");
    line.thinks();
    runs = "card-2";
    line.calls("answer", { choice: 1 }, "a");
    line.calls("stop", {}, "b");
    await line.pass();
    expect(heard).toEqual(["question-1", "card-1"]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | counted.unknown += 1; → counted.sent += 1;
  it("VCH-NOTCOUNTED: An order nobody answered for is not counted as sent", async () => {
    const line = onTheLine({ send: async () => ({ sent: "unknown" }) });
    line.calls("send", { text: "Oprav to." }, "a");
    await line.pass();
    expect(line.channel.counts()).toMatchObject({ sent: 0, unknown: 1, orders: [] });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | now - stepAt >= STEPS_APART_MS → true
  it("VCH-ONESTEP: What the work does now is known at once and never said; of the steps that follow quickly only the newest is made known, and none after the end", async () => {
    const line = onTheLine();
    await line.begins();
    const known = () =>
      line.posted.flatMap(({ type, content }) =>
        type === "session.thinking.append" ? [content] : [],
      );
    const does = (text: string) => line.channel.tell({ kind: "know", step: true, text });
    does("příkaz");
    expect(known()).toEqual(["příkaz"]);
    await line.pass(1000);
    does("čte");
    await line.pass(1000);
    does("nasazuje");
    await line.pass(16_000);
    expect(known()).toEqual(["příkaz", "nasazuje"]);
    does("čte");
    line.channel.tell({ kind: "say", over: true, text: "Hotovo." });
    await line.pass(30_000);
    expect(known()).toEqual(["příkaz", "nasazuje"]);
    expect(line.told()).toHaveLength(1);
  });

  const known = (line: ReturnType<typeof onTheLine>) =>
    line.posted.flatMap(({ type, content }) =>
      type === "session.thinking.append" ? [String(content)] : [],
    );

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (before === null) { → if (true) {
  it("VCH-TAKESOVER: A session that takes a dropped line over greets nobody, says nothing, and knows what was said and which orders left", async () => {
    const first = onTheLine();
    await first.begins();
    first.mate("Ahoj.");
    first.you("zmenši nadpis");
    first.thinks();
    first.calls("send", { text: "Zmenši nadpis." }, "a");
    await first.pass(1000);
    const next = onTheLine({}, first.channel.left());
    next.says({ type: "session.started" });
    await next.pass(5000);
    expect(next.told()).toEqual([]);
    const words = known(next).join("\n");
    expect(words).toContain('"Zmenši nadpis."');
    expect(words).toContain("ty: Ahoj. / on: zmenši nadpis");
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (pieces.length === 0) return { sent: false, → if (false) return { sent: false,
  it("VCH-LEFTBEFORE: An order that left on the dropped line does not leave again by itself, however often it is asked for", async () => {
    const line = onTheLine(
      {},
      { talk: [], went: [{ text: "Zmenši nadpis.", sure: true }], walk: null, asked: null },
    );
    line.thinks();
    line.calls("send", { text: "zmenši nadpis" }, "a");
    await line.pass();
    line.calls("send", { text: "Zmenši nadpis." }, "b");
    await line.pass();
    expect(line.orders).toEqual([]);
    const already = { sent: false, why: "already sent", it_was: "Zmenši nadpis." };
    expect(line.results()).toEqual([already, already]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | why: ASKED_BEFORE, → why: "already sent",
  it("VCH-ASKEDANEW: Asked for once more after they spoke on the new line, the head is told that it left before, and what it sends then goes, once", async () => {
    const line = onTheLine(
      {},
      { talk: [], went: [{ text: "Nasaď to.", sure: true }], walk: null, asked: null },
    );
    line.says({ type: "session.started" });
    line.you("nasaď to znovu");
    line.thinks();
    line.calls("send", { text: "Nasaď to." }, "a");
    line.calls("send", { text: "Nasaď to." }, "b");
    await line.pass();
    await line.pass(100);
    expect(line.orders).toEqual([]);
    expect(line.results()[0]).toMatchObject({
      sent: false,
      why: expect.stringMatching(/send it again$/u),
    });
    line.calls("send", { text: "Nasaď to." }, "c");
    await line.pass();
    line.calls("send", { text: "Nasaď to." }, "d");
    await line.pass();
    expect(line.orders).toEqual(["Nasaď to."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (connectedMs === null) return; → if (false) return;
  it("VCH-NOTBEFORE: What happens before the session has begun is told after its beginning", async () => {
    const line = onTheLine({}, { talk: [], went: [], walk: null, asked: null });
    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(5000);
    expect(line.posted).toEqual([]);
    line.says({ type: "session.started" });
    await line.pass(5000);
    expect(line.told()).toEqual(["Hotovo."]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | event.reason === "connection_lost" → event.reason === "lost"
  it("VCH-LOSTORCLOSED: A session OpenAI closed for a lost line is called back, one it closed for another reason is over with that reason written down", () => {
    const lost = onTheLine();
    lost.says({ type: "session.closed", reason: "connection_lost" });
    expect([lost.drops(), lost.events]).toEqual([1, []]);
    const refused = onTheLine();
    refused.says({ type: "session.closed", reason: "content" });
    expect([refused.drops(), refused.events]).toEqual([
      0,
      [{ kind: "ended", why: "openai-failed" }],
    ]);
    expect(refused.channel.counts().error).toEqual({ code: "closed:content" });
    // An error the call went on after is not why it closed.
    const later = onTheLine();
    later.says({ type: "error", error: { code: "invalid_request_error" } });
    later.says({ type: "session.closed", reason: "content" });
    expect(later.channel.counts().error).toEqual({ code: "closed:content" });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (failed?.refusal === "no-credit") → if (false)
  it("VCH-LIMIT: A limit reached during a call ends it by that limit's name, said as the call's error or as a failed answer; a failed answer of another kind does not end it", () => {
    const over = (event: Sent) => {
      const line = onTheLine();
      line.says({ type: "session.started" });
      line.says(event);
      return line.events.filter(({ kind }) => kind === "ended");
    };
    const failed = (code: string) => ({
      type: "response.event",
      event: { type: "response.failed", response: { error: { code } } },
    });
    const key = [{ kind: "ended", why: "spent-key" }];
    expect(over({ type: "error", error: { code: "api_key_spend_limit_exceeded" } })).toEqual(key);
    expect(over(failed("api_key_spend_limit_exceeded"))).toEqual(key);
    expect(over({ type: "error", error: { code: null, type: "insufficient_quota" } })).toEqual([
      { kind: "ended", why: "no-credit" },
    ]);
    expect(over({ type: "error", error: { code: "rate_limit_exceeded" } })).toEqual([
      { kind: "ended", why: "openai-busy" },
    ]);
    expect(over(failed("rate_limit_exceeded"))).toEqual([]);
    expect(over({ type: "error", error: { code: "immutable_field_update" } })).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | [{ text: leavesNow, sure: false }] → []
  it("VCH-NOTSURE: The next line hears of an order still on its way as of one nobody knows of yet", async () => {
    let arrives: (answer: SendAnswer) => void = () => undefined;
    const first = onTheLine({
      send: (_text, _callId, heldBack) => {
        heldBack();
        return new Promise((resolve) => {
          arrives = resolve;
        });
      },
    });
    await first.begins();
    first.you("zmenši nadpis");
    first.thinks();
    first.calls("send", { text: "Zmenši nadpis." }, "a");
    await first.pass();
    expect(first.channel.left().went).toEqual([{ text: "Zmenši nadpis.", sure: false }]);
    const next = onTheLine({}, first.channel.left());
    next.says({ type: "session.started" });
    expect(known(next)[0]).toContain('neví, jestli odešla: "Zmenši nadpis."');
    arrives({ sent: true, goes: "starts now" });
    await first.pass();
    expect(first.channel.left().went).toEqual([{ text: "Zmenši nadpis.", sure: true }]);
  });

  const RESULT = "Příliš žluťoučký kůň úpěl ďábelské ódy. ".repeat(60).trim();
  const refuses = (line: ReturnType<typeof onTheLine>, client_event_id: unknown) =>
    line.says({
      type: "error",
      error: {
        type: "invalid_request_error",
        code: "invalid_value",
        param: "content",
        client_event_id,
      },
    });
  const lastSaid = (line: ReturnType<typeof onTheLine>) =>
    line.posted.findLast(({ type }) => type === "session.commentary.append")?.event_id;

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item === null || again || over || closing !== null || what === "picture") return; → return;
  it("VCH-TOLDSHORTER: The end of a work OpenAI refuses is told once more, shorter, and never a third time; breaks: a finished work stays unsaid", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({
      kind: "say",
      over: true,
      text: `Výsledek: "${RESULT}" Řekni to krátce.`,
      quote: RESULT,
    });
    await line.pass(3000);
    expect(line.told()).toHaveLength(1);
    refuses(line, lastSaid(line));
    await line.pass(10_000);
    const [first, second] = line.told().map(String);
    expect(line.told()).toHaveLength(2);
    expect(second!.length).toBeLessThan(first!.length * 0.6);
    expect(second).toMatch(/^Výsledek: "Příliš .*" Řekni to krátce\.$/u);
    refuses(line, lastSaid(line));
    await line.pass(20_000);
    expect(line.told()).toHaveLength(2);
    expect(line.channel.counts()).toMatchObject({
      said: 1,
      refused: [
        { kind: "end", length: first!.length },
        { kind: "end", length: second!.length, again: true },
      ],
    });
    expect(line.events.some(({ kind }) => kind === "ended")).toBe(false);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (text.item !== null && which(text.item)) → if (false)
  it("VCH-NOTAGAIN: A refused question answered on the screen meanwhile, or one OpenAI took, is not told again; breaks: the Mate asks what was answered", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({ kind: "say", text: "Kam to mám dát?", waits: "request-1" });
    await line.pass(3000);
    const asked = lastSaid(line);
    line.channel.tell({ kind: "know", text: "Už na nic nečeká.", settled: "request-1" });
    refuses(line, asked);
    await line.pass(20_000);
    expect(line.told()).toHaveLength(1);

    line.channel.tell({ kind: "say", text: "Hotovo." });
    await line.pass(3000);
    line.says({ type: "session.commentary.appended", client_event_id: lastSaid(line) });
    refuses(line, lastSaid(line));
    await line.pass(20_000);
    expect(line.told()).toHaveLength(2);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (said !== "") comes( → if (false) comes(
  it("VCH-CAMETO: Of each hand-over that sent nothing the log hears what came of it, never the sentence; breaks: a call that sends nothing cannot be told from one that was asked nothing", async () => {
    const line = onTheLine();
    await line.begins();
    const says = (text: string, by: string) =>
      line.says({
        type: "response.event",
        delegation_id: by,
        event: {
          type: "response.output_item.done",
          item: { type: "message", content: [{ type: "output_text", text }] },
        },
      });
    line.thinks("a");
    says("(nic)", "a");
    line.through("a");
    line.thinks("b");
    says("Který nadpis myslíš?", "b");
    line.through("b");
    line.thinks("c");
    line.calls("answer", { choice: 1, text: null }, "c1", "c");
    await line.pass();
    says("(nic)", "c");
    line.through("c");
    line.you("oprav to");
    line.thinks("d");
    await line.pass(1500);
    line.calls("send", { text: "Oprav to." }, "d1", "d");
    await line.pass();
    line.thinks("e");
    const counts = line.channel.counts();
    expect(counts.notSent).toEqual({ nothing: 1, said: 1, answered: 1, open: 1 });
    expect(JSON.stringify(counts)).not.toContain("nadpis");
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (rightAfter(handOver)) counted.askedAgain += 1; →
  it("VCH-RIGHTAFTER: An order stopped, or asked for again, within half a minute of its leaving is counted, a later one is not; breaks: nobody sees that the call sent something else than was meant", async () => {
    const line = onTheLine({ stop: async () => ({ stopped: true, was: "stopped" }) });
    await line.begins();
    const orders = async (name: string, id: string, args: Sent = {}) => {
      line.you(id);
      line.thinks(id);
      line.calls(name, args, id, id);
      await line.pass(1500);
      line.through(id);
    };
    await orders("send", "a", { text: "Smaž nadpis." });
    await orders("send", "b", { text: "Smaž patičku." });
    await orders("stop", "c");
    await line.pass(40_000);
    await orders("send", "d", { text: "Přidej logo." });
    await line.pass(40_000);
    await orders("stop", "e");
    expect(line.channel.counts()).toMatchObject({ sent: 3, askedAgain: 1, takenBack: 1 });

    // An order is known to have left seconds after it did: a Stop meanwhile is right after it too.
    const slow = onTheLine({
      stop: async () => ({ stopped: true, was: "stopped" }),
      send: async (_text, _callId, heldBack) => {
        heldBack();
        await new Promise<void>((resolve) => (known = resolve));
        return { sent: true, goes: "starts now" };
      },
    });
    let known: () => void = () => undefined;
    await slow.begins();
    slow.you("oprav to");
    slow.thinks("f");
    slow.calls("send", { text: "Oprav to." }, "f", "f");
    await slow.pass(1000);
    slow.you("ne, stop");
    slow.thinks("g");
    await slow.pass(1000);
    known();
    await slow.pass();
    slow.calls("stop", {}, "g", "g");
    await slow.pass(1500);
    expect(slow.channel.counts()).toMatchObject({ sent: 1, takenBack: 1 });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (param !== "content") return; →
  it("VCH-CLOSINGERROR: An error said of a text as the session closes is no refusal of it; breaks: the next line tells the end a second time", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({ kind: "say", over: true, text: "Hotovo." });
    await line.pass(3000);
    line.mate("Je to hotové.");
    line.says({
      type: "error",
      error: { type: "invalid_request_error", client_event_id: lastSaid(line) },
    });
    expect(line.channel.counts()).not.toHaveProperty("refused");
    expect(line.channel.untold()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | && by === lines ? → && false ?
  it("VCH-DEADLINE: The end of a work sent into a line that was already dead is handed to the next line; breaks: a finished work stays unsaid after a dropped line", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell({ kind: "say", over: true, text: "Hotovo." });
    await line.pass(3000);
    expect(line.told()).toEqual(["Hotovo."]);
    expect(line.channel.untold()).toEqual([expect.objectContaining({ text: "Hotovo." })]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | const silent = connectedMs !== null && !speaking && !audible; → const silent = false;
  it("VCH-SILENCE: The log hears for how long neither of them spoke, in all and at once; breaks: minutes paid for nothing are not seen", async () => {
    const line = onTheLine();
    line.says({ type: "session.started" });
    await line.pass(10_000);
    line.channel.heard(true);
    await line.pass(5000);
    line.channel.heard(false);
    await line.pass(20_000);
    line.you("smaž to");
    await line.pass(1200);
    await line.pass(6000);
    expect(line.channel.counts()).toMatchObject({ silentSeconds: 36, longestSilentSeconds: 20 });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (sharing) return; → if (false) return;
  it("VCH-CLICKS: While a window is shared the head is not asked to look again in their silence; without one it is", async () => {
    const looksIn = async (shared: boolean) => {
      const line = onTheLine();
      await line.begins();
      if (shared) line.channel.shares(true);
      line.you("tohle zmenši");
      line.thinks();
      line.you(" a tady");
      line.calls("send", { text: "Zmenši to." }, "a");
      await line.pass(1300);
      line.through();
      line.through();
      const before = line.looks();
      await line.pass(60_000);
      return line.looks() - before;
    };
    expect(await looksIn(false)).toBe(1);
    expect(await looksIn(true)).toBe(0);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | return lookAgain(); → return;
  it("VCH-BEFORESHARE: An order turned back just before Share is looked at again once nothing is shared", async () => {
    const line = onTheLine();
    await line.begins();
    line.you("smaž ten nadpis");
    line.thinks();
    line.you(" a ještě");
    line.calls("send", { text: "Smaž nadpis." }, "a");
    await line.pass(1300);
    line.through();
    line.through();
    line.channel.shares(true);
    await line.pass(10_000);
    const before = line.looks();
    line.channel.shares(false);
    await line.pass(10_000);
    // That it is shared no more, and the look.
    expect(line.looks() - before).toBe(2);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (rest.length === 0) → if (false)
  it("VCH-SENTMEANWHILE: The question whether to send is dropped once the order has left", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.shares(true);
    line.you("zmenši fotku, to je všechno");
    line.thinks();
    line.channel.shares(false);
    line.calls("send", { text: "Zmenši fotku." }, "a");
    await line.pass(1300);
    line.through();
    line.through();
    await line.pass(20_000);
    expect(line.orders).toEqual(["Zmenši fotku."]);
    expect(line.told().filter((text) => String(text).includes("Mám to poslat?"))).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | walk?.some(({ by }) => by === "person") === true → false
  it("VCH-ASKSONCE: Both learn at once that a window is shared and that it is no more; then the voice asks once whether to send, and only where something was said", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.shares(true);
    line.channel.shares(true);
    expect(known(line)).toEqual([expect.stringContaining("zatím ho nevidíš")]);
    line.channel.sees(true);
    expect(known(line).at(-1)).toContain("Teď ti sdílí okno");
    expect(line.looks()).toBe(2);
    line.channel.shares(false);
    await line.pass(5000);
    expect(line.told()).toEqual([]);
    line.channel.shares(true);
    line.you("tohle zmenši");
    line.channel.shares(false);
    line.channel.shares(false);
    await line.pass(60_000);
    expect(line.told()).toEqual([expect.stringContaining("Mám to poslat?")]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | (now === "lost" ? lost : asks) → asks
  it("VCH-LOST: A window that never arrived is said aloud once, never as stopped by them, until they share again", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.shares(true);
    line.channel.shares("lost");
    await line.pass(60_000);
    expect(known(line).join("\n")).not.toContain("Přestal sdílet");
    expect(line.told()).toEqual([expect.stringContaining("stiskne znovu Share")]);
    line.channel.shares("lost");
    await line.pass(5000);
    expect(line.told()).toHaveLength(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (now !== "unanswered") letBe(isUnanswered); →
  it("VCH-NOWINDOWYET: The voice knows at once that the browser asks, and what to say when no window comes; answered before it was said aloud, it is not said", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.asksWindow("open");
    line.channel.asksWindow("open");
    expect(known(line)).toEqual([expect.stringContaining("Ještě nevidím")]);
    line.mate("Podívám se");
    line.channel.asksWindow("unanswered");
    line.channel.tell({ kind: "say", text: SAYS_UNANSWERED.cs });
    expect(known(line).at(-1)).toContain("prohlížeč úplně ukonči");
    line.channel.asksWindow("over");
    expect(known(line).at(-1)).toContain("žádné okno");
    await line.pass(60_000);
    expect(line.told()).toEqual([]);
    line.channel.asksWindow("open");
    line.mate("Podívám se");
    line.channel.tell({ kind: "say", text: SAYS_UNANSWERED.cs });
    line.channel.shares(true);
    await line.pass(60_000);
    expect(line.told()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | for (const turn of walk ?? []) remember(turn.by, turn.text); →
  it("VCH-WINDOWREPLY: After sharing ends without a new remark the next line remembers the reply", async () => {
    for (const stop of [false, "lost"] as const) {
      const first = onTheLine();
      await first.begins();
      first.you("Which color?");
      first.channel.shares(true);
      first.mate("Blue.");
      await first.pass(800);
      first.channel.shares(stop);
      const left = first.channel.left();
      expect(left.walk).toBeNull();
      const next = onTheLine({}, left);
      next.says({ type: "session.started" });
      expect(known(next).filter((text) => text.includes("Which color?"))).toEqual([
        expect.stringContaining("Blue."),
      ]);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | talkOf(said).slice(-TALK_TOLD_CHARS) → walked === "" ? talkOf(said).slice(-TALK_TOLD_CHARS) : ""
  it("VCH-BEFOREWINDOW: The next line hears the conversation before Share separately from unsent remarks", async () => {
    const first = onTheLine();
    await first.begins();
    first.you("Keep the original colors.");
    first.channel.shares(true);
    first.you("Move the heading.");
    const next = onTheLine({}, first.channel.left());
    next.says({ type: "session.started" });
    const context = known(next).filter((text) => text.includes("Keep the original colors."));
    expect(context).toHaveLength(1);
    expect(context[0]).not.toContain("Move the heading.");
    expect(known(next).filter((text) => text.includes("Move the heading."))).toHaveLength(1);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | talkOf(walk); → talkOf(walk).slice(-3500);
  it("VCH-LONGWALK: After a drop both the voice and the head receive every unsent remark in bounded pieces", async () => {
    const first = onTheLine();
    await first.begins();
    first.channel.shares(true);
    first.you("Move the heading.");
    for (let turn = 0; turn < 32; turn += 1) {
      first.mate("Here?");
      first.you("Further.");
    }
    first.you("界".repeat(4000));
    first.you("終");
    const next = onTheLine({}, first.channel.left());
    next.says({ type: "session.started" });
    const head = next.posted.flatMap(({ type, item }) =>
      type === "response.item.create" ? [JSON.stringify(item)] : [],
    );
    for (const parts of [known(next), head]) {
      const text = parts.join("");
      expect(text).toContain("Move the heading.");
      expect(text.match(/界/gu)).toHaveLength(4000);
      expect(text).toContain("終");
      expect(parts.every((part) => part.length <= 4000)).toBe(true);
    }
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | before?.walk?.turns.slice() ?? null → null
  it("VCH-WALKED: What was said while a window was shared stands on the next line, for the voice and for the head, until an order leaves", async () => {
    const line = onTheLine();
    await line.begins();
    line.you("to neplatí");
    line.channel.shares(true);
    line.you("v galerii zmenši fotku");
    line.mate("Galerie, fotka.");
    line.you(` a v patičce ${"smaž rok ".repeat(200)}konec`);
    const next = onTheLine({}, line.channel.left());
    next.says({ type: "session.started" });
    next.channel.shares(true);
    await next.pass(5000);
    expect(next.told()).toEqual([expect.stringContaining("co říkal potom")]);
    const voice = known(next);
    const words = voice.join("\n");
    expect(words).toContain("v galerii zmenši fotku");
    expect(words).toContain("konec");
    expect(voice.at(-1)).toContain("zatím ho nevidíš");
    const head = JSON.stringify(next.posted.filter(({ type }) => type === "response.item.create"));
    expect(head).toContain("v galerii zmenši fotku");
    next.thinks();
    next.calls("send", { text: "V galerii zmenši fotku." }, "a");
    await next.pass(3000);
    expect(next.orders).toHaveLength(1);
    expect(next.channel.left().walk).toEqual({ turns: [], shared: true });
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | handOver.tookAt = clock.now(); →
  it("VCH-WALKTOOK: Remarks an order took along when it came back for them are not told as unsent, nor asked about, once it left", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.shares(true);
    line.you("zmenši fotku, to je všechno");
    await line.pass(100);
    line.thinks();
    await line.pass(100);
    line.you(" a ještě patičku");
    line.calls("send", { text: "Zmenši fotku." }, "a");
    await line.pass(1300);
    line.calls("send", { text: "Zmenši fotku a patičku." }, "b");
    await line.pass(100);
    line.you(" a nadpis");
    expect(line.orders).toEqual(["Zmenši fotku a patičku."]);
    expect(line.channel.left().walk?.turns.map(({ text }) => text)).toEqual([" a nadpis"]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | leavesNow === null ? walk.slice() : walkedSince(leavesFrom) → walk.slice()
  it("VCH-WALKLEAVES: Remarks in an order on its way as the line falls are not told as unsent; what was said after it is", async () => {
    const line = onTheLine({
      send: (_text, _callId, heldBack) => {
        heldBack();
        return new Promise(() => undefined);
      },
    });
    await line.begins();
    line.channel.shares(true);
    line.you("zmenši fotku");
    line.thinks();
    line.calls("send", { text: "Zmenši fotku." }, "a");
    await line.pass(1300);
    line.you("a ještě patičku");
    const { walk } = line.channel.left();
    expect(walk?.turns.map(({ text }) => text)).toEqual(["a ještě patičku"]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (to === sharing && !sharedBefore) return; → if (to === sharing) return;
  it("VCH-STOPPEDINGAP: A window let go while no line stood is told on the next one, which asks whether to send", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.shares(true);
    line.you("tohle zmenši");
    const next = onTheLine({}, line.channel.left());
    next.says({ type: "session.started" });
    next.channel.shares(false);
    await next.pass(5000);
    expect(known(next).join("\n")).toContain("Přestal sdílet okno");
    expect(next.told()).toEqual([expect.stringContaining("Mám to poslat?")]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (connectedMs === null || over → if (over
  it("VCH-SIGHTCOUNTS: The shared time, the voice's answers and the fullest memory are counted, and nothing of it is a word", async () => {
    const line = onTheLine();
    line.channel.shares(true);
    expect(line.posted).toEqual([]);
    await line.begins();
    line.channel.shares(true);
    line.you("co tu vidíš?");
    await line.pass(700);
    line.mate("Galerii.");
    line.says({
      type: "session.usage.updated",
      usage: { seconds: 5 },
      context_window: { usage_ratio: 0.42 },
    });
    await line.pass(20_000);
    line.mate("Ještě něco?");
    line.channel.shares(false);
    expect(line.channel.sight()).toEqual({
      shares: 1,
      seconds: 21,
      contextPercent: 42,
      intoSilence: 1,
      answers: [{ ms: 700, head: false }],
      heads: [],
    });
  });

  const stands = (text: string) => ({ kind: "know", picture: true, text }) as const;

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | due > now || isTalking() → due > now
  it("VCH-PICTURE: What stands around the call is known once the voice is silent, the newest alone, at most once in five seconds, not again unchanged, and once more after ten minutes; breaks: the voice speaks of a state three states old, or is given every step of a check", async () => {
    const line = onTheLine();
    await line.begins();
    line.mate("Podívám se.");
    line.channel.tell(stands("Košík: staví se."));
    line.channel.tell(stands("Košík: 1 ze 3."));
    expect(known(line)).toEqual([]);
    await line.pass(3000);
    expect(known(line)).toEqual([expect.stringMatching(/^Teď je \d+:\d\d\. Košík: 1 ze 3\.$/u)]);
    line.channel.tell(stands("Košík: 2 ze 3."));
    line.channel.tell(stands("Košík: 1 ze 3."));
    await line.pass(60_000);
    expect(known(line)).toHaveLength(1);
    line.channel.tell(stands("Košík: 3 ze 3."));
    line.channel.tell(stands("Košík: čeká na něj."));
    await line.pass(100);
    line.channel.tell(stands("Košík: sloučený."));
    await line.pass(5000);
    expect(known(line).slice(1)).toEqual([
      expect.stringContaining("3 ze 3"),
      expect.stringContaining("sloučený"),
    ]);
    await line.pass(600_000);
    expect(known(line).slice(3)).toEqual([expect.stringContaining("sloučený")]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | (!known && (speaking || news.some( → (!known && (false || news.some(
  it("VCH-PICTUREASKED: What moved around the call is known while the person still speaks, five seconds passed or not; breaks: asked how it stands, the voice answers from the picture before", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell(stands("Košík: kontrola běží."));
    await line.pass(100);
    line.you("a jak to ");
    line.channel.tell(stands("Košík: kontrola neprošla."));
    await line.pass(300);
    expect(known(line).slice(1)).toEqual([expect.stringContaining("neprošla")]);
  });

  const became = (is: string, of = "shop#7") =>
    ({ kind: "say", change: { of, is }, text: `Změna ${of}: ${is}.` }) as const;
  const still = (text: string, ...are: ReadonlyArray<string>) => ({
    ...stands(text),
    still: [
      { of: "shop#7", are },
      { of: "shop#8", are: ["merged"] },
    ],
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | return now?.are.includes(change.is) !== true; → return now?.are.includes(change.is) === false;
  it("VCH-BECAMEGONE: What became of a change that stands around the call no more is not said, and where it is not known how the changes stand it waits on; breaks: the voice announces a change that was dropped while it spoke", async () => {
    const line = onTheLine();
    await line.begins();
    line.mate("Podívám se.");
    line.channel.tell(became("passed"));
    const waiting = () => line.channel.untold().flatMap(({ change }) => change?.is ?? []);
    line.channel.tell(stands("Změny nejsou načtené."));
    expect(waiting()).toEqual(["passed"]);
    line.channel.tell({ ...stands("Nic se nedělá."), still: [] });
    expect(waiting()).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | if (item.change !== undefined) letBe(({ change }) => change?.of === item.change?.of); →
  it("VCH-BECAMEONCE: Of what became of a change while the voice spoke only the newest that still holds is said, after the picture it stands in, and what was said along the work is not lost for it; breaks: the voice says a check failed that has passed since, or tells a merge its picture does not know", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell(still("Kontrola běží."));
    await line.pass(100);
    line.mate("Podívám se.");
    line.channel.tell({ kind: "say", passing: true, text: "Z průběhu: hledám." });
    line.channel.tell(still("Neprošla.", "failed"));
    line.channel.tell(became("failed"));
    line.channel.tell(became("merged", "shop#8"));
    line.channel.tell(still("Prošla.", "passed"));
    line.channel.tell(became("passed"));
    line.channel.tell(still("Sloučená.", "passed", "merged"));
    line.channel.tell(became("merged"));
    const waiting = line.channel
      .untold()
      .flatMap(({ change, passing }) =>
        passing ? ["passing"] : change === undefined ? [] : [`${change.of} ${change.is}`],
      );
    expect(waiting).toEqual(["passing", "shop#8 merged", "shop#7 merged"]);
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | (speaking || news.some(({ change }) => change !== undefined)) → speaking
  it("VCH-BECAMESEEN: The picture is known before what became of a change in it is said, five seconds passed or not; breaks: the voice says it merged and, asked, answers that its check still runs", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell(still("Kontrola běží."));
    await line.pass(100);
    line.channel.tell(still("Sloučená.", "merged"));
    line.channel.tell(became("merged"));
    await line.pass(500);
    const texts = JSON.stringify(line.posted);
    expect(texts).toContain("Sloučená.");
    expect(texts.indexOf("Sloučená.")).toBeLessThan(texts.indexOf("Změna shop#7"));
  });

  // witness: apps/web/src/zerops/voice/call/callChannel.ts | ...(picture === null ? [] : [picture]), →
  it("VCH-PICTUREKEPT: A line that takes a dropped one over is given what stands around the call, told before or not, and the end of a work takes none of it; breaks: after a tunnel the voice no longer knows what is on the person's screen", async () => {
    const line = onTheLine();
    await line.begins();
    line.channel.tell(stands("Na obrazovce má návrh Menu."));
    line.channel.tell({ kind: "say", over: true, text: "Práce skončila." });
    expect(known(line)).toHaveLength(1);
    expect(line.channel.untold().filter(({ picture }) => picture)).toHaveLength(1);
    const next = onTheLine({}, line.channel.left());
    next.says({ type: "session.started" });
    for (const news of line.channel.untold()) next.channel.tell(news);
    await next.pass(5000);
    expect(known(next).filter((text) => String(text).includes("návrh Menu"))).toHaveLength(1);
  });
});
