/**
 * A call played from recorded voices, for the design: it tells the page what a real one tells it and
 * listens to nothing. The conversation is invented.
 */
import type { CallEvent, ConnectCall } from "~/zerops/voice/call/callEngine";
import type { CallLevels } from "~/zerops/voice/call/callFigure";

import tracksJson from "./tracks.json";

const urls: Record<string, string> = import.meta.glob("./*.m4a", {
  eager: true,
  import: "default",
  query: "?url",
});

type Line = keyof typeof tracksJson;

const bytes = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

const TRACKS = Object.fromEntries(
  Object.entries(tracksJson).map(([line, track]) => [
    line,
    {
      ms: track.ms,
      step: track.step,
      words: track.words as unknown as ReadonlyArray<readonly [string, number]>,
      level: bytes(track.level),
      open: bytes(track.open),
      spread: bytes(track.spread),
    },
  ]),
) as unknown as Record<
  Line,
  {
    readonly ms: number;
    readonly step: number;
    readonly words: ReadonlyArray<readonly [string, number]>;
    readonly level: Uint8Array;
    readonly open: Uint8Array;
    readonly spread: Uint8Array;
  }
>;

const SILENCE: CallLevels = { you: 0, mate: 0, open: 0, spread: 0.4 };

const PLAYED_REQUEST =
  "Na stránce s výběrem času:\n- zmenši nadpis\n- zmenši tlačítko Zrušit, ale nech ho tam\n- nabídni časy po půl hodině\nFotku zatím nepřidávej.";

type Step =
  | { readonly say: Line; readonly after?: number }
  | { readonly tell: CallEvent; readonly after?: number }
  | { readonly send: string; readonly after?: number };

const SCRIPT: ReadonlyArray<Step> = [
  { tell: { kind: "connected" }, after: 1400 },
  { say: "you_hi", after: 1000 },
  { say: "mate_hi", after: 700 },
  { say: "you_points", after: 900 },
  { say: "mate_note", after: 700 },
  { say: "you_maybe", after: 1500 },
  { say: "mate_leave", after: 700 },
  { say: "you_cancel", after: 1300 },
  { say: "mate_ask", after: 1800 },
  { say: "you_order", after: 900 },
  { tell: { kind: "thinks", on: true }, after: 300 },
  { say: "mate_ok", after: 400 },
  { send: PLAYED_REQUEST, after: 200 },
  { say: "mate_will", after: 100 },
  { tell: { kind: "thinks", on: false }, after: 0 },
];

/** `from`: how many steps in the call is met. */
export const playedCall =
  (from = 0): ConnectCall =>
  (on, hands) => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let over = false;
    let speaks: {
      readonly line: Line;
      readonly at: number;
      readonly audio: HTMLAudioElement;
    } | null = null;
    const later = (ms: number, then: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (!over) then();
      }, ms);
      timers.add(timer);
    };
    const quiet = () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      speaks?.audio.pause();
      speaks = null;
    };
    const say = (line: Line, then: () => void) => {
      const track = TRACKS[line];
      const audio = new Audio(urls[`./${line}.m4a`]);
      speaks = { line, at: performance.now(), audio };
      void audio.play().catch(() => undefined);
      const yours = line.startsWith("you");
      if (yours) on({ kind: "you-speak" });
      else
        for (const [index, [, at]] of track.words.entries())
          later(at * 1000, () =>
            on({
              kind: "mate-says",
              id: line,
              words: track.words.slice(0, index + 1).map(([word]) => word),
            }),
          );
      on({ kind: "sound" });
      later(track.ms, () => {
        speaks = null;
        on(yours ? { kind: "you-spoke" } : { kind: "mate-said", cut: false });
        then();
      });
    };
    const play = (index: number) => {
      const step = SCRIPT[index];
      if (step === undefined) return;
      later(step.after ?? 0, () => {
        if ("say" in step) return say(step.say, () => play(index + 1));
        if ("send" in step) void hands.send(step.send, "played", () => null);
        else on(step.tell);
        play(index + 1);
      });
    };
    play(from);
    return {
      levels: (): CallLevels => {
        if (speaks === null) return SILENCE;
        const track = TRACKS[speaks.line];
        const at = (performance.now() - speaks.at) / track.step;
        const read = (of: Uint8Array) => {
          const index = Math.floor(at);
          const part = at - index;
          return ((of[index] ?? 0) * (1 - part) + (of[index + 1] ?? 0) * part) / 255;
        };
        return speaks.line.startsWith("you")
          ? { ...SILENCE, you: read(track.level) }
          : {
              you: 0,
              mate: read(track.level),
              open: read(track.open),
              spread: read(track.spread),
            };
      },
      mute: () => undefined,
      letSpeak: () => undefined,
      share: () => undefined,
      tell: (news) => {
        if (news.kind === "say") later(1100, () => say("mate_done", () => undefined));
      },
      end: async () => {
        over = true;
        quiet();
        return false;
      },
    };
  };
