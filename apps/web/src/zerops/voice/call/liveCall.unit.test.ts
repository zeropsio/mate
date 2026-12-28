import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

import type { VoiceCallTrace } from "@t3tools/contracts";

import { handClock } from "./callClock.testing";
import type { CallEvent, CallHands } from "./callEngine";
import { liveCall } from "./liveCall";

const settle = async () => {
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
};

class FakeTrack extends EventTarget {
  enabled = true;
  muted = false;
  stopped = false;
  contentHint = "";
  readonly kind: string;
  constructor(kind: string) {
    super();
    this.kind = kind;
  }
  stop() {
    this.stopped = true;
  }
}
const streamOf = (track: FakeTrack) => ({
  getTracks: () => [track],
  getAudioTracks: () => (track.kind === "audio" ? [track] : []),
  getVideoTracks: () => (track.kind === "video" ? [track] : []),
  clone: () => streamOf(new FakeTrack(track.kind)),
});

/** What OpenAI answers to a picture. */
let takes: "sendonly" | "inactive" = "sendonly";
/** Whether frames of a shown window leave. */
let leaves = true;
let peers: FakePeer[] = [];

class FakeSender {
  track: FakeTrack | null;
  readonly given: (FakeTrack | null)[] = [];
  constructor(track: FakeTrack | null) {
    this.track = track;
  }
  async replaceTrack(track: FakeTrack | null) {
    this.track = track;
    this.given.push(track);
  }
  /** Frames of every window this sender was given, one more by each read. */
  sent = 0;
  async getStats() {
    if (this.track !== null && leaves) this.sent += 1;
    return new Map([
      ["a", { type: "outbound-rtp", framesSent: this.sent, frameWidth: 800, frameHeight: 600 }],
      ...(this.track === null
        ? []
        : [["b", { type: "media-source", frames: 9, width: 1920, height: 992 }] as const]),
    ] as ReadonlyArray<readonly [string, object]>);
  }
  getParameters() {
    return { codecs: [{ mimeType: "video/H264", sdpFmtpLine: "profile-level-id=42e01f" }] };
  }
}
class FakeChannel extends EventTarget {
  readyState = "open";
  readonly posted: string[] = [];
  send(text: string) {
    this.posted.push(text);
  }
  close() {}
}
class FakePeer extends EventTarget {
  iceGatheringState = "complete";
  connectionState = "connected";
  localDescription: { sdp: string } | null = null;
  readonly asked: string[] = [];
  readonly sound: FakeSender[] = [];
  readonly eyes: { currentDirection: string | null; sender: FakeSender }[] = [];
  readonly channel = new FakeChannel();
  constructor() {
    super();
    peers.push(this);
  }
  createDataChannel() {
    this.asked.push("channel");
    return this.channel;
  }
  addTrack(track: FakeTrack) {
    this.asked.push(`track ${track.kind}`);
    this.sound.push(new FakeSender(track));
  }
  addTransceiver(kind: string, { direction }: { direction: string }) {
    this.asked.push(`${kind} ${direction}`);
    const eye = { currentDirection: null, sender: new FakeSender(null) };
    this.eyes.push(eye);
    return eye;
  }
  getSenders() {
    return [...this.sound, ...this.eyes.map(({ sender }) => sender)];
  }
  async createOffer() {
    this.asked.push("offer");
    return { sdp: "offer" };
  }
  async setLocalDescription(of: { sdp: string }) {
    this.localDescription = of;
  }
  async setRemoteDescription() {
    for (const eye of this.eyes) eye.currentDirection = takes;
  }
  close() {
    this.connectionState = "closed";
  }
  says(event: object) {
    this.channel.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(event) }));
  }
  falls() {
    this.connectionState = "failed";
    this.dispatchEvent(new Event("connectionstatechange"));
  }
}

let microphones: FakeTrack[] = [];
let windows: FakeTrack[] = [];
let asksWindow: () => Promise<unknown>;
let { clock, pass } = handClock();

/** What the browser would hold, for one case: the files of a worker share one global. */
const held = new Map<string, PropertyDescriptor | undefined>();
const holds = (name: string, value: unknown) => {
  if (!held.has(name)) held.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};
afterEach(() => {
  for (const [name, before] of held) {
    if (before === undefined) Reflect.deleteProperty(globalThis, name);
    else Object.defineProperty(globalThis, name, before);
  }
  held.clear();
});

beforeEach(() => {
  ({ clock, pass } = handClock());
  [peers, microphones, windows, takes, leaves] = [[], [], [], "sendonly", true];
  const kept = new Map<string, string>();
  const page = Object.assign(new EventTarget(), {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    },
    matchMedia: () => ({ matches: false }),
  });
  asksWindow = async () => {
    const track = new FakeTrack("video");
    windows.push(track);
    return streamOf(track);
  };
  holds("window", page);
  holds("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  holds("navigator", {
    mediaDevices: {
      getUserMedia: async () => {
        const track = new FakeTrack("audio");
        microphones.push(track);
        return streamOf(track);
      },
      getDisplayMedia: () => asksWindow(),
    },
  });
  holds("RTCPeerConnection", FakePeer);
  holds(
    "AudioContext",
    class {
      resume = async () => undefined;
      close = async () => undefined;
      createAnalyser = () => ({ fftSize: 0, getFloatTimeDomainData: () => undefined });
      createMediaStreamSource = () => ({ connect: () => undefined });
    },
  );
  holds(
    "Audio",
    class {
      play = async () => undefined;
      pause = () => undefined;
    },
  );
});

async function calls(on: boolean) {
  if (on) window.localStorage.setItem("mate:call-sees", "on");
  const events: CallEvent[] = [];
  const traces: VoiceCallTrace[] = [];
  const opened: boolean[] = [];
  const engine = liveCall(
    {
      open: async (_offer, _conversation, _takesOver, sees) => {
        opened.push(sees);
        return { callId: `c${opened.length}`, answer: "answer" };
      },
      watch: () => ({ heard: Promise.resolve(), stop: () => undefined }),
      ended: (_callId, trace) => traces.push(trace),
    },
    clock,
  )(
    (event) => events.push(event),
    { running: () => null } as CallHands,
    true,
    () => null,
  );
  await settle();
  peers[0]!.says({ type: "session.started" });
  await settle();
  return {
    engine,
    events,
    traces,
    opened,
    sights: () => events.flatMap((event) => (event.kind === "sight" ? [event.now] : [])),
    /** The line falls and a new one begins. */
    fallsOver: async () => {
      const count = peers.length;
      peers.at(-1)!.falls();
      await pass(1500);
      expect(peers.length).toBe(count + 1);
      peers.at(-1)!.says({ type: "session.started" });
      await settle();
    },
  };
}

describe("a call over OpenAI's line", () => {
  // witness: apps/web/src/zerops/voice/call/liveCall.ts | if (sees) of.eye → of.eye
  it("VCH-OFF: Without the try the offer holds the microphone alone, no window is asked for and HQ hears nothing of one", async () => {
    const call = await calls(false);
    asksWindow = () => Promise.reject(new Error("asked"));
    call.engine.share(true);
    await settle();
    expect(peers[0]!.asked).toEqual(["channel", "track audio", "offer"]);
    expect(call.opened).toEqual([false]);
    expect(call.sights()).toEqual([]);
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
    expect(call.traces).toHaveLength(1);
    expect(call.traces[0]).not.toHaveProperty("sight");
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | shown?.stop(); →
  it("VCH-SHARE: With it a window leaves only once it is picked, on the empty picture of the first offer, and stops with the browser's stop and with the call", async () => {
    const call = await calls(true);
    expect(peers[0]!.asked).toEqual(["channel", "track audio", "video sendonly", "offer"]);
    const { sender } = peers[0]!.eyes[0]!;
    expect([call.sights(), sender.track, windows]).toEqual([["ready"], null, []]);
    call.engine.share(true);
    call.engine.share(true);
    await settle();
    expect(windows).toHaveLength(1);
    expect(sender.track).toBe(windows[0]);
    windows[0]!.dispatchEvent(new Event("ended"));
    await settle();
    expect(sender.track).toBeNull();
    call.engine.share(true);
    await settle();
    expect(sender.track).toBe(windows[1]);
    expect(call.sights()).toEqual([
      "ready",
      "asking",
      "opening",
      "on",
      "ready",
      "asking",
      "opening",
      "on",
    ]);
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
    expect(windows[1]!.stopped).toBe(true);
    expect(call.traces[0]!.sight).toMatchObject({
      taken: true,
      shares: 2,
      presses: 2,
      outcome: "shown",
      width: 800,
      codec: "H264 42e01f",
      sourceWidth: 1920,
    });
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | else if (of.picture.frames > before) { → else if (true) {
  it("VCH-NOFRAME: A window no frame of which leaves is never called shared: it is let go, they are told, and the trace says so", async () => {
    const call = await calls(true);
    leaves = false;
    call.engine.share(true);
    await settle();
    expect(call.sights()).toEqual(["ready", "asking", "opening"]);
    await pass(11_000);
    expect(call.sights().at(-1)).toBe("unseen");
    expect(windows[0]!.stopped).toBe(true);
    expect(peers[0]!.channel.posted.join("\n")).not.toContain("Teď ti sdílí okno");
    leaves = true;
    call.engine.share(true);
    await settle();
    expect(call.sights().at(-1)).toBe("on");
    expect(peers[0]!.channel.posted.join("\n")).toContain("Teď ti sdílí okno");
    leaves = false;
    await call.fallsOver();
    expect(call.sights().at(-1)).toBe("opening");
    expect(peers[1]!.channel.posted.join("\n")).not.toContain("Teď ti sdílí okno");
    await pass(11_000);
    expect(call.sights().at(-1)).toBe("unseen");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
    expect(call.traces.at(-1)!.sight).toMatchObject({
      presses: 2,
      outcome: "unseen",
      sourceWidth: 1920,
      sourceFrames: 9,
    });
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | if (track.muted || isBlack) [ → if (track.muted) [
  it("VCH-BLACK: A window whose picture stops is not called shared until it comes again", async () => {
    const call = await calls(true);
    call.engine.share(true);
    await settle();
    windows[0]!.muted = true;
    windows[0]!.dispatchEvent(new Event("mute"));
    await pass(3000);
    expect(call.sights().at(-1)).toBe("opening");
    // The black frames of the pause are no sight of it.
    leaves = false;
    peers[0]!.eyes[0]!.sender.sent += 5;
    windows[0]!.muted = false;
    await pass(2000);
    expect(call.sights().at(-1)).toBe("opening");
    leaves = true;
    await pass(1000);
    expect(call.sights().at(-1)).toBe("on");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | if (!isBlind) on({ kind: "sight", now: picked.why }); →
  it("VCH-NOWINDOW: A press that brings no window says why, and the trace names the browser's error", async () => {
    const call = await calls(true);
    asksWindow = () =>
      Promise.reject(new DOMException("Permission denied by system", "NotAllowedError"));
    call.engine.share(true);
    await settle();
    expect(call.sights()).toEqual(["ready", "asking", "refused"]);
    // Refused at once: no person answers that fast.
    asksWindow = () => Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
    call.engine.share(true);
    await settle();
    expect(call.sights().at(-1)).toBe("unable");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
    expect(call.traces[0]!.sight).toMatchObject({
      shares: 0,
      presses: 2,
      outcome: "unable",
      error: "NotAllowedError",
    });
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | if (over || isBlind) return → if (isBlind) return
  it("VCH-LATEYES: A window picked after the call ended is let go", async () => {
    const call = await calls(true);
    const picks = asksWindow;
    let picked: (stream: unknown) => void = () => undefined;
    asksWindow = () => new Promise((resolve) => (picked = resolve));
    call.engine.share(true);
    void call.engine.end("pressed");
    picked(await picks());
    await settle();
    expect(windows[0]!.stopped).toBe(true);
    expect(peers[0]!.eyes[0]!.sender.track).toBeNull();
    await pass(20_000);
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | isBlind = session.on && !session.dropped && → isBlind = session.on &&
  it("VCH-YESINGAP: A window picked while the line is gone is shown on the next one", async () => {
    const call = await calls(true);
    peers[0]!.falls();
    peers[0]!.eyes[0]!.currentDirection = null;
    call.engine.share(true);
    await pass(1500);
    peers[1]!.says({ type: "session.started" });
    await settle();
    expect(windows).toHaveLength(1);
    expect(windows[0]!.stopped).toBe(false);
    expect(peers[1]!.eyes[0]!.sender.track).toBe(windows[0]);
    expect(call.sights().at(-1)).toBe("on");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | else if (shown !== null) tell( → else if (false) tell(
  it("VCH-UNHEARD: A microphone lost while they look at another page is said aloud, once a window is shared", async () => {
    const call = await calls(true);
    call.engine.share(true);
    await settle();
    Object.assign(document, { visibilityState: "hidden" });
    microphones[0]!.dispatchEvent(new Event("ended"));
    await pass(5000);
    expect(microphones).toHaveLength(1);
    expect(peers[0]!.channel.posted.join("\n")).toContain("mikrofon");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | session.eye?.sender ?? null, → null,
  it("VCH-FALLS: A new line gets the same window once it has begun, and the microphone, an unplugged one's successor too, stays off its picture", async () => {
    const call = await calls(true);
    call.engine.share(true);
    await settle();
    await call.fallsOver();
    expect(call.opened).toEqual([true, true]);
    expect(windows).toHaveLength(1);
    expect(windows[0]!.stopped).toBe(false);
    const { sender } = peers[1]!.eyes[0]!;
    microphones[0]!.dispatchEvent(new Event("ended"));
    await settle();
    expect(microphones).toHaveLength(2);
    expect(peers[1]!.sound[0]!.track).toBe(microphones[1]);
    expect(sender.given).toEqual([windows[0]]);
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
  });

  // witness: apps/web/src/zerops/voice/call/liveCall.ts | if (isTaken && shown !== null) → if (shown !== null)
  it("VCH-REFUSED: A line that takes no picture is shown none: the window is let go and Share is gone", async () => {
    const call = await calls(true);
    call.engine.share(true);
    await settle();
    takes = "inactive";
    await call.fallsOver();
    expect(windows[0]!.stopped).toBe(true);
    expect(peers[1]!.eyes[0]!.sender.track).toBeNull();
    expect(call.sights().at(-1)).toBe("none");
    expect(peers[1]!.channel.posted.join("\n")).toContain("okno sdílet nejde");
    await Promise.all([call.engine.end("pressed"), pass(20_000)]);
  });
});
