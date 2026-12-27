/**
 * A call over OpenAI's own line: the browser speaks and listens straight to it (WebRTC), on a
 * session HQ opened with a key it keeps. The microphone, the sound and the
 * connection all begin in the press itself: a browser lets no later one speak.
 */
import type { VoiceCallTrace } from "@t3tools/contracts";

import {
  type CallEnding,
  type CallEngine,
  type CallEvent,
  type CallFigures,
  type CallNews,
  type ConnectCall,
  mayPass,
} from "./callEngine";
import type { CallConversation } from "./callHands";
import {
  type CallChannel,
  callChannel,
  type CallLeft,
  NOT_HANDED_OVER,
  type ToldNews,
} from "./callChannel";
import { openDoor } from "./callDoor";
import { BROWSER_CLOCK } from "./callClock";
import { type CallLevels, SILENCE } from "./callFigure";
import { beginsHeard } from "./callLink";

/** Addresses the browser may still find for its offer. */
const GATHERS_MS = 1500;
/** From the answer to the first word of the session. */
const STARTS_MS = 15_000;
/** A line gone this long does not come back by itself: a new session takes the call over. */
const RETURNS_MS = 6000;
/** HQ may still say why the line went: a call ended elsewhere is not called back. */
const VERDICT_MS = 1000;
/** A call is called back for this long, a try after a try. */
const CALLS_BACK_MS = 60_000;
const TRIES_APART_MS = 2000;
/** A line that drops this often within `OFTEN_MS` is not worth another session. */
const CALLS_BACK_MOST = 3;
const OFTEN_MS = 300_000;
/** No timer ran for this long: the device slept, or the phone was locked. */
const SLEPT_MS = 90_000;
/** The longest a call lasts, over however many lines. */
const LONGEST_MS = 7_200_000;
/** What drops this soon after a sleep dropped in it. */
const WOKE_MS = 20_000;
/** Seen again, the browser has a moment to say how its line stands. */
const SEEN_SETTLES_MS = 1500;
/** The Mate's voice goes on over its own pauses. */
const VOICE_TAIL_MS = 450;
const AUDIBLE = 0.12;
/** Speech close to a microphone that is off. */
const MUTED_TALK = 0.45;

/** Endings by which nothing goes over the line any more. */
const LINE_GONE: ReadonlySet<CallEnding> = new Set(["not-restored", "locked"]);
/** As HQ's log has the end of a line another session took over. */
const DROPPED = "line-dropped";

/** The Mate and HQ, as a call uses them. */
export interface LiveLine {
  /**
   * Opens the session for this offer, once, or in place of the call `takesOver`; throws a
   * `CallRefused` with the ending it means.
   */
  readonly open: (
    offer: string,
    conversation: () => CallConversation | null,
    takesOver: string | null,
  ) => Promise<{ readonly callId: string; readonly answer: string }>;
  /**
   * Listens to the call at HQ and tells why HQ ended it, and tells HQ what it costs as it goes on;
   * `since`: when it was pressed. `heard`: HQ heard this page too, and holds the call as taken up.
   */
  readonly watch: (
    callId: string,
    since: number,
    ended: (why: CallEnding) => void,
    figures: () => CallFigures,
  ) => { readonly heard: Promise<unknown>; readonly stop: () => void };
  /** Tells HQ that it is over, how it went and what it cost. */
  readonly ended: (callId: string, trace: VoiceCallTrace, figures: CallFigures) => void;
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

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isPhone = () => window.matchMedia("(pointer: coarse)").matches;
const askMicrophone = () =>
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

/** One session with OpenAI: the call's first, or one that took a dropped line over. */
interface Session {
  readonly peer: RTCPeerConnection;
  readonly door: ReturnType<typeof openDoor>;
  readonly channel: CallChannel;
  callId: string | null;
  /** It has begun: OpenAI said so. */
  on: boolean;
  dropped: boolean;
  /** Why it is over, for HQ's log. */
  finished: string | null;
  told: boolean;
  /** It called back a line that was lost: how long after the loss it was on. */
  backMs: number | null;
  unwatch: () => void;
  starts: ReturnType<typeof setTimeout> | undefined;
  returns: ReturnType<typeof setTimeout> | undefined;
}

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

    let microphone: MediaStream | null = null;
    let ear: MediaStream | null = null;
    let muted = false;
    let yours: ReturnType<typeof earOn> | null = null;
    let mates: ReturnType<typeof earOn> | null = null;

    /** What happened while no line stood: the next one is told. */
    let held: ToldNews[] = [];
    /** Tells that an order was lost with its line. */
    const orderLost = NOT_HANDED_OVER[czech ? "cs" : "en"];
    /** Lines let go of, with what they still find out. */
    let lettingGo: Promise<unknown> = Promise.resolve();
    /** Since when no line stands. */
    let goneSince: number | null = null;
    /** Since when nobody hears anyone: some seconds before the line is given up. */
    let silentSince: number | null = null;
    /** When the call was called back. */
    let calledBack: ReadonlyArray<number> = [];

    const tell = (news: CallNews) => {
      if (session.dropped || over) held.push({ ...news, at: BROWSER_CLOCK.now() });
      else session.channel.tell(news);
    };

    /** Once both are known: which call it was, and why it is over. */
    const tellHq = (of: Session) => {
      if (of.callId === null || of.finished === null || of.told) return;
      of.told = true;
      line.ended(
        of.callId,
        {
          why: of.finished,
          ...of.channel.counts(),
          ...(of.backMs === null ? {} : { backMs: of.backMs }),
        },
        of.channel.figures(),
      );
      of.unwatch();
    };

    const letGoOf = (of: Session) => {
      clearTimeout(of.starts);
      clearTimeout(of.returns);
    };

    const newSession = (before: CallLeft | null): Session => {
      const peer = new RTCPeerConnection();
      const door = openDoor(peer);
      const isNow = () => session === made && !made.dropped;
      const channel = callChannel({
        on: (event) => {
          if (!isNow()) return;
          if (event.kind === "connected") {
            clearTimeout(made.starts);
            made.on = true;
            if (silentSince !== null) made.backMs = Math.max(0, Date.now() - silentSince);
            silentSince = null;
            goneSince = null;
          }
          on(event);
        },
        dropped: () => drops(made),
        hands,
        czech,
        before,
        arrives: () => made.returns === undefined,
        post: door.post,
      });
      const made: Session = {
        peer,
        door,
        channel,
        callId: null,
        on: false,
        dropped: false,
        finished: null,
        told: false,
        backMs: null,
        unwatch: () => undefined,
        starts: undefined,
        returns: undefined,
      };
      door.listen(channel.receive, () => drops(made));
      peer.addEventListener("track", ({ track, streams }) => {
        if (over) return;
        const stream = streams[0] ?? new MediaStream([track]);
        voice.srcObject = stream;
        voice.play().catch((cause: unknown) => {
          if (cause instanceof DOMException && cause.name === "NotAllowedError")
            on({ kind: "sound-held" });
        });
        mates = earOn(context, stream);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (!isNow()) return;
        switch (peer.connectionState) {
          case "disconnected":
            silentSince ??= Date.now();
            on({ kind: "dropped" });
            clearTimeout(made.returns);
            made.returns = setTimeout(() => drops(made), RETURNS_MS);
            return;
          case "connected":
            if (made.returns === undefined) return;
            clearTimeout(made.returns);
            made.returns = undefined;
            silentSince = null;
            if (made.on) on({ kind: "connected" });
            return;
          case "failed":
            return drops(made);
          default:
            return;
        }
      });
      return made;
    };

    let session: Session;

    /** Opens it at OpenAI; throws a `CallRefused` with the ending it means. */
    const opens = async (of: Session, stream: MediaStream) => {
      const { peer } = of;
      for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);
      await peer.setLocalDescription(await peer.createOffer());
      await gathered(peer);
      if (over) return;
      // HQ ends the line before this one as it opens this one: that is no word on the call.
      session.unwatch();
      session.unwatch = () => undefined;
      const opened = await line.open(
        peer.localDescription?.sdp ?? "",
        conversation,
        session.callId,
      );
      of.callId = opened.callId;
      const watched = line.watch(
        opened.callId,
        since,
        (why) => {
          if (!of.told) endWith(why);
        },
        of.channel.figures,
      );
      of.unwatch = watched.stop;
      const isHeard = await beginsHeard(watched.heard, async () => {
        if (!over) await peer.setRemoteDescription({ type: "answer", sdp: opened.answer });
      });
      // Ended while it was opened: HQ closes its session.
      if (over) {
        of.finished ??= "not-taken-up";
        return tellHq(of);
      }
      if (!isHeard) throw new CallRefused("unreachable");
      of.starts = setTimeout(
        () => (calledBack.length === 0 ? endWith("openai-failed") : drops(of)),
        STARTS_MS,
      );
    };

    /** The line of the call is gone for good: the same call goes on over a new one. */
    const drops = (of: Session) => {
      if (over || of !== session || of.dropped) return;
      if (!of.on && calledBack.length === 0) return endWith("not-restored");
      // They asked to hang up: a line lost in the goodbye is the end they asked for.
      if (of.channel.leaving()) return endWith("said");
      if (slept()) return endWith(isPhone() ? "locked" : "not-restored");
      on({ kind: "dropped" });
      of.dropped = true;
      letGoOf(of);
      held = [...of.channel.untold(), ...held];
      of.channel.lost();
      lettingGo = Promise.all([
        lettingGo,
        of.channel.close().then((lost) => {
          if (lost) tell({ kind: "say", text: orderLost });
        }),
      ]);
      void callsBack(of);
    };

    const callsBack = async (from: Session) => {
      goneSince ??= Date.now();
      silentSince ??= goneSince;
      const until = goneSince + CALLS_BACK_MS;
      calledBack = calledBack.filter((at) => Date.now() - at < OFTEN_MS);
      const tooOften = calledBack.length >= CALLS_BACK_MOST;
      await pause(VERDICT_MS);
      while (!over && !tooOften && Date.now() < until) {
        await hearing;
        if (over || microphone === null) return;
        const next = newSession(from.channel.left());
        try {
          await opens(next, microphone);
          if (over) {
            next.finished ??= "not-taken-up";
            tellHq(next);
            return next.peer.close();
          }
          // From here on the call is this one, and the one before it is told as over.
          calledBack = [...calledBack, Date.now()];
          session = next;
          for (const news of held.splice(0)) next.channel.tell(news);
          from.finished = DROPPED;
          tellHq(from);
          from.peer.close();
          // Another microphone may have come while it was opened.
          return await giveMicrophone().catch((cause: unknown) => endWith(microphoneEnding(cause)));
        } catch (cause) {
          next.finished = "not-taken-up";
          tellHq(next);
          next.peer.close();
          if (cause instanceof CallRefused && !mayPass(cause.why)) return endWith(cause.why);
        }
        await pause(TRIES_APART_MS);
      }
      endWith("not-restored");
    };

    session = newSession(null);
    const longest = setTimeout(() => endWith("longest"), LONGEST_MS);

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
    let ranAt = Date.now();
    let wokeAt = -Infinity;
    /** The events of a line lost in a sleep may come before the first timer runs. */
    const slept = () => Date.now() - ranAt > SLEPT_MS || Date.now() - wokeAt < WOKE_MS;
    const listen = () => {
      listens = setTimeout(listen, 80);
      if (Date.now() - ranAt > SLEPT_MS) wokeAt = Date.now();
      ranAt = Date.now();
      const { you, mate } = levels();
      if (muted && yours !== null) {
        talksMuted = yours().loud > MUTED_TALK ? talksMuted + 1 : 0;
        if (talksMuted === 5) on({ kind: "you-speak" });
      }
      if (you > 0.02 || mate > 0.02) on({ kind: "sound" });
      const now = performance.now();
      if (mate > AUDIBLE) audibleAt = now;
      session.channel.heard(now - audibleAt < VOICE_TAIL_MS);
    };
    listen();

    const hush = (stream: MediaStream | null) => {
      for (const track of stream?.getTracks() ?? []) track.stop();
    };

    const letGo = () => {
      over = true;
      clearTimeout(listens);
      clearTimeout(longest);
      letGoOf(session);
      document.removeEventListener("visibilitychange", seenAgain);
      hush(microphone);
      hush(ear);
      voice.pause();
      voice.srcObject = null;
      void context.close().catch(() => undefined);
    };

    const seen = () => document.visibilityState !== "hidden";
    /** A phone stops the page as it locks: seen again, its line may be gone without a word of it. */
    const seenAgain = () => {
      if (!seen()) return;
      if (microphoneGone) hearing = hearsAgain();
      setTimeout(() => {
        const { on: begun, peer } = session;
        if (begun && peer.connectionState !== "connected") drops(session);
      }, SEEN_SETTLES_MS);
    };
    document.addEventListener("visibilitychange", seenAgain);

    /** Its page is closed: nobody hears it any more, and nothing here can wait for its end. */
    const pageCloses = ({ persisted }: PageTransitionEvent) => {
      if (persisted) return;
      session.door.post({ type: "session.close" });
      session.finished ??= "page-closed";
      tellHq(session);
    };
    window.addEventListener("pagehide", pageCloses);

    /** The microphone went, as headphones do when they are unplugged: another one is asked for. */
    let microphoneGone = false;
    let hearing: Promise<void> = Promise.resolve();
    const takes = (stream: MediaStream) => {
      microphone = stream;
      // An own copy, so that it can be said to somebody who talks while muted.
      ear = stream.clone();
      yours = earOn(context, ear);
      for (const track of stream.getAudioTracks()) {
        track.enabled = !muted;
        track.addEventListener("ended", () => {
          if (over || microphone !== stream) return;
          microphoneGone = true;
          // A page nobody sees gets none: it is asked for once it is seen.
          if (seen()) hearing = hearsAgain();
        });
      }
    };
    const giveMicrophone = async () => {
      const track = microphone?.getAudioTracks()[0];
      for (const sender of session.peer.getSenders())
        if (track !== undefined && sender.track !== track) await sender.replaceTrack(track);
    };
    const hearsAgain = async () => {
      microphoneGone = false;
      const [before, earBefore] = [microphone, ear];
      try {
        const stream = await askMicrophone();
        if (over) return hush(stream);
        takes(stream);
        hush(before);
        hush(earBefore);
        await giveMicrophone();
      } catch (cause) {
        endWith(microphoneEnding(cause));
      }
    };

    const begin = async () => {
      try {
        const stream = await askMicrophone();
        if (over) return hush(stream);
        takes(stream);
        await opens(session, stream).catch((cause: unknown) => {
          endWith(cause instanceof CallRefused ? cause.why : "unreachable");
        });
      } catch (cause) {
        endWith(microphoneEnding(cause));
      }
    };
    void begin();

    let ending: Promise<boolean> | null = null;
    const finish = async (why: CallEnding) => {
      const last = session;
      last.finished ??= why;
      letGo();
      if (!last.door.isOpen() || LINE_GONE.has(why)) last.channel.lost();
      try {
        // An order in its hand may still finish; then the session is closed and the line let go.
        const [lost] = await Promise.all([last.channel.close(), lettingGo]);
        return lost || [...held, ...last.channel.untold()].some(({ text }) => text === orderLost);
      } finally {
        tellHq(last);
        window.removeEventListener("pagehide", pageCloses);
        last.peer.close();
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
      tell,
      end: (why) => (ending ??= finish(why)),
    };
  };
