/**
 * One recorded talk for the string's prototypes: every way of the string hears the same sound at the
 * same time. The conversation is invented. Nothing here ships.
 */
import { type Call, NEW_CALL } from "~/zerops/voice/call/call.logic";
import type { CallLevels } from "~/zerops/voice/call/callFigure";
import { type Line, TRACKS, urls } from "~/zerops/voice/call/played/playedCall";
import { loudnessOf } from "~/zerops/voice/voiceString";

export const LIVE: Call = { ...NEW_CALL, link: "live", greeted: true };

interface Said {
  readonly line: Line;
  readonly at: number;
  /** Talked over: silent from here, ms into the line. */
  readonly cut?: number;
}

const TALK: ReadonlyArray<Said> = [
  { line: "mate_hi", at: 500 },
  { line: "you_points", at: 6500 },
  { line: "mate_note", at: 11_000 },
  { line: "mate_long", at: 13_000, cut: 4350 },
  { line: "you_cancel", at: 16_900 },
  { line: "mate_ask", at: 19_300 },
  { line: "you_order", at: 24_700 },
  { line: "mate_will", at: 30_800 },
  { line: "mate_done", at: 42_200 },
];
const WORKS = { from: 35_400, to: 41_700 } as const;
const THINKS = { from: 29_950, to: 30_800 } as const;
export const TALK_MS = 51_500;

/** The moments worth looking at, each with where it begins. */
export const MOMENTS = [
  { label: "Mluví Mate", at: 300 },
  { label: "Mluvíš ty", at: 6200 },
  { label: "Skočíš mu do řeči", at: 13_000 },
  { label: "Pracuje", at: 35_200 },
  { label: "Řekne výsledek", at: 41_900 },
  { label: "Ticho", at: 47_700 },
] as const;

const lengthOf = ({ line, cut }: Said) => cut ?? TRACKS[line].ms;
const isYours = (line: Line) => line.startsWith("you");

export const callAt = (time: number): Call => {
  const works = time >= WORKS.from && time < WORKS.to;
  const now = TALK.filter((said) => time >= said.at && time < said.at + lengthOf(said));
  const yours = now.find(({ line }) => isYours(line));
  const mates = now.find(({ line }) => !isYours(line));
  const last = TALK.findLast(({ line, at }) => !isYours(line) && time >= at);
  const since = last === undefined ? 0 : time - last.at;
  const over = last !== undefined && since >= lengthOf(last);
  const answered = TALK.some(({ line, at }) => isYours(line) && at > (last?.at ?? 0) && time >= at);
  return {
    ...LIVE,
    turn: yours !== undefined ? "you" : mates !== undefined ? "mate" : null,
    thinking: time >= THINKS.from && time < THINKS.to,
    work: works ? "works" : "none",
    moment: last?.line === "mate_done" && over && since < lengthOf(last) + 1000 ? "done" : null,
    said:
      last === undefined || (over && answered && last.cut === undefined) || works
        ? null
        : {
            id: last.line,
            words: TRACKS[last.line].words
              .filter(([, at]) => at * 1000 <= Math.min(since, lengthOf(last)))
              .map(([word]) => word),
            cut: last.cut !== undefined && over,
            quiet: over,
            passed: false,
          },
  };
};

export const levelsAt = (time: number): CallLevels => {
  let levels: CallLevels = { you: 0, mate: 0, open: 0, spread: 0.4 };
  for (const said of TALK) {
    const into = time - said.at;
    if (into < 0 || into >= lengthOf(said)) continue;
    const track = TRACKS[said.line];
    const at = into / track.step;
    const read = (of: Uint8Array) => {
      const index = Math.floor(at);
      const part = at - index;
      return ((of[index] ?? 0) * (1 - part) + (of[index + 1] ?? 0) * part) / 255;
    };
    levels = isYours(said.line)
      ? { ...levels, you: read(track.level) }
      : { ...levels, mate: read(track.level), open: read(track.open), spread: read(track.spread) };
  }
  return levels;
};

const audios = new Map<Line, HTMLAudioElement>();
const audioOf = (line: Line) => {
  const known = audios.get(line);
  if (known !== undefined) return known;
  const audio = new Audio(urls[`./${line}.m4a`]);
  audio.preload = "auto";
  audios.set(line, audio);
  return audio;
};
export const loadTalk = () => {
  for (const { line } of TALK) audioOf(line);
};

/** Plays the talk's sound from `from`; the returned function silences it. */
export const soundFrom = (from: number): (() => void) => {
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const playing = new Set<HTMLAudioElement>();
  for (const said of TALK) {
    const ends = said.at + lengthOf(said);
    if (ends <= from) continue;
    const audio = audioOf(said.line);
    timers.push(
      setTimeout(
        () => {
          audio.currentTime = Math.max(0, from - said.at) / 1000;
          playing.add(audio);
          void audio.play().catch(() => undefined);
        },
        Math.max(0, said.at - from),
      ),
      setTimeout(() => audio.pause(), ends - from),
    );
  }
  return () => {
    for (const timer of timers) clearTimeout(timer);
    for (const audio of playing) audio.pause();
  };
};

/** The person's own microphone, for the picture alone: nothing of it is kept or sent. */
export const microphone = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    loud: () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      return loudnessOf(Math.sqrt(sum / samples.length));
    },
    stop: () => {
      for (const track of stream.getTracks()) track.stop();
      void context.close();
    },
  };
};
