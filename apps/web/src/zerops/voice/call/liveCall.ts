/**
 * A call over OpenAI's own line: the browser speaks and listens straight to it (WebRTC), on a
 * session the Mate's server opened with its person's key. The microphone, the sound and the
 * connection all begin in the press itself: a browser lets no later one speak.
 */
import type { VoiceCallTrace } from "@t3tools/contracts";

import type { CallEnding, CallEngine, CallEvent, ConnectCall } from "./callEngine";
import type { CallConversation } from "./callHands";
import { callChannel } from "./callChannel";
import { openDoor } from "./callDoor";
import { type CallLevels, SILENCE } from "./callFigure";

/** Addresses the browser may still find for its offer. */
const GATHERS_MS = 1500;
/** From the answer to the first word of the session. */
const STARTS_MS = 15_000;
/** A dropped line comes back by itself within this, or not at all. */
const RETURNS_MS = 15_000;
/** The Mate's voice goes on over its own pauses. */
const VOICE_TAIL_MS = 450;
const AUDIBLE = 0.12;
/** Speech close to a microphone that is off. */
const MUTED_TALK = 0.45;

/** Endings by which nothing goes over the line any more. */
const LINE_GONE: ReadonlySet<CallEnding> = new Set(["not-restored", "locked"]);

/** The Mate's server, as a call uses it. */
export interface LiveLine {
  /** Opens the session for this offer, once; throws a `CallRefused` with the ending it means. */
  readonly open: (
    offer: string,
    conversation: () => CallConversation | null,
  ) => Promise<{ readonly callId: string; readonly answer: string }>;
  /** Listens to the call at the server and tells why it ended it; `since`: when it was pressed. */
  readonly watch: (callId: string, since: number, ended: (why: CallEnding) => void) => () => void;
  /** Tells the server that it is over and how it went. */
  readonly ended: (callId: string, trace: VoiceCallTrace) => void;
}

export class CallRefused extends Error {
  readonly why: CallEnding;
  constructor(why: CallEnding, cause?: unknown) {
    super(`The call was not opened: ${why}`, { cause });
    this.why = why;
  }
}

/** A sound's strength as an ear takes it: 0 in a quiet room, 1 for speech close to the microphone. */
const loudnessOf = (rms: number): number =>
  rms <= 0 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(rms) + 50) / 35));

const microphoneEnding = (cause: unknown): CallEnding =>
  cause instanceof DOMException &&
  (cause.name === "NotAllowedError" || cause.name === "SecurityError")
    ? "microphone-blocked"
    : "microphone-missing";

/** How loud a stream is now, 0 to 1, and how bright: a mouth opens to the one and widens to the other. */
function earOn(context: AudioContext, stream: MediaStream) {
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    let crossings = 0;
    for (let index = 0; index < samples.length; index += 1) {
      const sample = samples[index]!;
      sum += sample * sample;
      if (index > 0 && sample > 0 !== samples[index - 1]! > 0) crossings += 1;
    }
    return {
      loud: loudnessOf(Math.sqrt(sum / samples.length)),
      bright: Math.min(1, crossings / (samples.length / 6)),
    };
  };
}

const gathered = (peer: RTCPeerConnection) =>
  new Promise<void>((resolve) => {
    if (peer.iceGatheringState === "complete") return resolve();
    const timer = setTimeout(resolve, GATHERS_MS);
    peer.addEventListener("icegatheringstatechange", () => {
      if (peer.iceGatheringState !== "complete") return;
      clearTimeout(timer);
      resolve();
    });
  });

export const liveCall =
  (line: LiveLine): ConnectCall =>
  (report, hands, czech, conversation): CallEngine => {
    const since = performance.now();
    let over = false;
    const on = (event: CallEvent) => {
      if (over) return;
      if (event.kind === "ended") over = true;
      report(event);
    };
    const endWith = (why: CallEnding) => on({ kind: "ended", why });

    const context = new AudioContext();
    void context.resume().catch(() => undefined);
    const voice = new Audio();
    voice.autoplay = true;
    const peer = new RTCPeerConnection();
    const door = openDoor(peer);
    const channel = callChannel({
      on: (event) => {
        if (event.kind === "connected") clearTimeout(starts);
        on(event);
      },
      hands,
      czech,
      post: door.post,
    });

    let microphone: MediaStream | null = null;
    let ear: MediaStream | null = null;
    let muted = false;
    let yours: ReturnType<typeof earOn> | null = null;
    let mates: ReturnType<typeof earOn> | null = null;
    let starts: ReturnType<typeof setTimeout> | undefined;
    let returns: ReturnType<typeof setTimeout> | undefined;
    let unwatch = () => undefined as void;
    let callId: string | null = null;
    let finished: CallEnding | "page-closed" | null = null;
    let told = false;
    /** Once both are known: which call it was, and why it is over. */
    const tellServer = () => {
      if (callId === null || finished === null || told) return;
      told = true;
      line.ended(callId, { why: finished, ...channel.counts() });
      unwatch();
    };

    const levels = (): CallLevels => {
      if (over) return SILENCE;
      const you = yours === null || muted ? 0 : yours().loud;
      const mate = mates?.();
      return mate === undefined
        ? { ...SILENCE, you }
        : { you, mate: mate.loud, open: mate.loud, spread: 0.2 + 0.7 * mate.bright };
    };

    // Whoever draws the voices sleeps while there is none: this wakes it.
    let audibleAt = -Infinity;
    let talksMuted = 0;
    let listens: ReturnType<typeof setTimeout> | undefined;
    const listen = () => {
      listens = setTimeout(listen, 80);
      const { you, mate } = levels();
      if (muted && yours !== null) {
        talksMuted = yours().loud > MUTED_TALK ? talksMuted + 1 : 0;
        if (talksMuted === 5) on({ kind: "you-speak" });
      }
      if (you > 0.02 || mate > 0.02) on({ kind: "sound" });
      const now = performance.now();
      if (mate > AUDIBLE) audibleAt = now;
      channel.heard(now - audibleAt < VOICE_TAIL_MS);
    };
    listen();

    const letGo = () => {
      over = true;
      clearTimeout(listens);
      clearTimeout(starts);
      clearTimeout(returns);
      document.removeEventListener("visibilitychange", seenAgain);
      for (const track of [...(microphone?.getTracks() ?? []), ...(ear?.getTracks() ?? [])])
        track.stop();
      voice.pause();
      voice.srcObject = null;
      void context.close().catch(() => undefined);
    };

    /** A phone stops the page as it locks: the line is gone once it is seen again. */
    let hidden = false;
    const seenAgain = () => {
      if (document.visibilityState === "hidden") {
        hidden = true;
        return;
      }
      setTimeout(() => {
        if (hidden && peer.connectionState !== "connected" && microphone !== null)
          endWith("locked");
        hidden = false;
      }, 1500);
    };
    document.addEventListener("visibilitychange", seenAgain);

    /** Its page is closed: nobody hears it any more, and nothing here can wait for its end. */
    const pageCloses = ({ persisted }: PageTransitionEvent) => {
      if (persisted) return;
      door.post({ type: "session.close" });
      finished ??= "page-closed";
      tellServer();
    };
    window.addEventListener("pagehide", pageCloses);

    door.listen(channel.receive, () => {
      channel.lost();
      endWith("not-restored");
    });
    peer.addEventListener("track", ({ track, streams }) => {
      const stream = streams[0] ?? new MediaStream([track]);
      voice.srcObject = stream;
      voice.play().catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "NotAllowedError")
          on({ kind: "sound-held" });
      });
      mates = earOn(context, stream);
    });
    peer.addEventListener("connectionstatechange", () => {
      switch (peer.connectionState) {
        case "disconnected":
          on({ kind: "dropped" });
          returns = setTimeout(() => endWith("not-restored"), RETURNS_MS);
          return;
        case "connected":
          if (returns === undefined) return;
          clearTimeout(returns);
          returns = undefined;
          on({ kind: "connected" });
          return;
        case "failed":
          return endWith("not-restored");
        default:
          return;
      }
    });

    const begin = async () => {
      try {
        microphone = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (cause) {
        return endWith(microphoneEnding(cause));
      }
      if (over) {
        for (const track of microphone.getTracks()) track.stop();
        return;
      }
      // An own copy, so that it can be said to somebody who talks while muted.
      ear = microphone.clone();
      yours = earOn(context, ear);
      for (const track of microphone.getAudioTracks()) {
        track.enabled = !muted;
        track.addEventListener("ended", () => endWith("microphone-missing"));
        peer.addTrack(track, microphone);
      }
      try {
        await peer.setLocalDescription(await peer.createOffer());
        await gathered(peer);
        if (over) return;
        const opened = await line.open(peer.localDescription?.sdp ?? "", conversation);
        callId = opened.callId;
        unwatch = line.watch(opened.callId, since, endWith);
        // Ended while it was opened: the server closes its session.
        if (over) return tellServer();
        await peer.setRemoteDescription({ type: "answer", sdp: opened.answer });
        starts = setTimeout(() => endWith("openai-failed"), STARTS_MS);
      } catch (cause) {
        endWith(cause instanceof CallRefused ? cause.why : "unreachable");
      }
    };
    void begin();

    let ending: Promise<boolean> | null = null;
    const finish = async (why: CallEnding) => {
      finished ??= why;
      letGo();
      if (!door.isOpen() || LINE_GONE.has(why)) channel.lost();
      try {
        // An order in its hand may still finish; then the session is closed and the line let go.
        return await channel.close();
      } finally {
        tellServer();
        window.removeEventListener("pagehide", pageCloses);
        peer.close();
      }
    };
    return {
      levels,
      mute: (to) => {
        muted = to;
        for (const track of microphone?.getAudioTracks() ?? []) track.enabled = !to;
      },
      letSpeak: () => {
        void context.resume().catch(() => undefined);
        void voice.play().catch(() => undefined);
      },
      tell: channel.tell,
      end: (why) => (ending ??= finish(why)),
    };
  };
