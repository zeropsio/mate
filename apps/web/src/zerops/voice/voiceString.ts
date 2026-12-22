/**
 * The line a person's voice draws in the message box's top edge while they talk: it runs from
 * the right, where they speak, and dies away to the left. The numbers are the voice design's.
 *
 * It costs nothing in silence: frames run only while a voice, or what is left of one, still moves
 * in the edge. `wake` starts them again. The stylesheet's check against endless motion does not
 * see a canvas, so this loop's own test holds that it sleeps.
 */

/** Inside the box's top corners the line lies still. */
const EDGE = 14;
const DECAY = 0.3;
/** Levels kept, by time: a moment ago stands further along the line. */
const HISTORY_HZ = 120;
const HISTORY = 512;
/** Below this a voice cannot be seen in the line. */
const QUIET = 0.012;
/** With reduced motion a voice is a still bar at the person's end. */
const BAR = 96;

export interface VoiceStringHost {
  readonly now: () => number;
  readonly requestFrame: (callback: (now: number) => void) => number;
  readonly cancelFrame: (handle: number) => void;
  readonly reducedMotion: () => boolean;
}

export interface VoiceStringPoint {
  readonly x: number;
  /** Away from the edge, up is negative. */
  readonly y: number;
  /** How loud the voice is here, 0 to 1. */
  readonly voice: number;
}

export type VoiceStringFrame =
  | { readonly kind: "still" }
  | { readonly kind: "line"; readonly points: ReadonlyArray<VoiceStringPoint> }
  | { readonly kind: "bar"; readonly from: number; readonly to: number; readonly voice: number };

export interface VoiceString {
  /** Something is heard: draw until the edge lies still again. */
  readonly wake: () => void;
  readonly stop: () => void;
}

/** A sound's strength as an ear takes it: 0 in a quiet room, 1 for speech close to the microphone. */
export function loudnessOf(rms: number): number {
  if (rms <= 0) return 0;
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 50) / 35));
}

export const smooth = (from: number, to: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const waveOf = (width: number) => 54 * Math.sqrt(width / 445);
/** How fast a sound travels along the line, px a second. */
const speedOf = (width: number) => waveOf(width) * 7.8;

export function createVoiceString(
  host: VoiceStringHost,
  view: {
    /** How loud it is now, 0 to 1. */
    readonly level: () => number;
    readonly width: () => number;
    /** The wave's height, px. */
    readonly height: () => number;
    readonly draw: (frame: VoiceStringFrame) => void;
  },
): VoiceString {
  const history = new Float32Array(HISTORY);
  let newest = 0;
  let owed = 0;
  let voice = 0;
  let time = 0;
  let lastFrameAt: number | undefined;
  let loudAt = Number.NEGATIVE_INFINITY;
  let frame: number | undefined;

  const heard = (ago: number): number => {
    const at = ago * HISTORY_HZ;
    if (at > HISTORY - 3) return 0;
    const index = Math.floor(at);
    const newer = history[(newest - index + HISTORY) % HISTORY]!;
    const older = history[(newest - index - 1 + HISTORY) % HISTORY]!;
    return newer + (older - newer) * (at - index);
  };

  const line = (width: number): ReadonlyArray<VoiceStringPoint> => {
    const wave = waveOf(width);
    const speed = speedOf(width);
    const turn = (2 * Math.PI) / wave;
    const source = width - 18;
    const reach = Math.max(80, width - 60) * DECAY;
    const height = view.height();
    const points: VoiceStringPoint[] = [];
    for (let x = EDGE; x <= width - EDGE; x += 2) {
      const away = source - x;
      const loud =
        away < -6 ? 0 : heard(Math.max(0, away) / speed) * Math.exp(-Math.max(0, away) / reach);
      const shown = loud * smooth(EDGE, EDGE + 26, x) * smooth(EDGE, EDGE + 30, width - x);
      points.push({
        x,
        y: shown * Math.sin(turn * away - turn * speed * time + 1.1) * height,
        voice: shown,
      });
    }
    return points;
  };

  const run = (now: number) => {
    frame = undefined;
    const passed = lastFrameAt === undefined ? 1 / 60 : Math.min(0.1, (now - lastFrameAt) / 1000);
    lastFrameAt = now;
    time += passed;
    const reduced = host.reducedMotion();
    const level = view.level();
    voice += (level - voice) * (1 - Math.exp(-passed * (reduced ? 9 : level > voice ? 38 : 12)));
    for (owed += passed; owed >= 1 / HISTORY_HZ; owed -= 1 / HISTORY_HZ) {
      newest = (newest + 1) % HISTORY;
      history[newest] = voice;
    }
    if (voice > QUIET) loudAt = time;
    const width = view.width();
    const moves = reduced
      ? voice > QUIET
      : width > 0 && time - loudAt < width / speedOf(width) + 0.25;
    if (!moves) {
      history.fill(0);
      voice = 0;
      lastFrameAt = undefined;
      view.draw({ kind: "still" });
      return;
    }
    view.draw(
      reduced
        ? { kind: "bar", from: width - EDGE - BAR, to: width - EDGE - 4, voice }
        : { kind: "line", points: line(width) },
    );
    frame = host.requestFrame(run);
  };

  return {
    wake: () => {
      frame ??= host.requestFrame(run);
    },
    stop: () => {
      if (frame !== undefined) host.cancelFrame(frame);
      frame = undefined;
    },
  };
}
