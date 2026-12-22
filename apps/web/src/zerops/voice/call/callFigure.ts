/**
 * The Mate on a call, as numbers: its own face looking over the message box's top edge, and that
 * edge as the string between the two of you, where each voice runs from its speaker's end. It is
 * told what the call is doing and how loud each voice is; it knows nothing of a page. The numbers
 * are the voice design's, in the face's own 100-box (`brand.ts`).
 *
 * It costs nothing at rest: `busy` says whether anything still moves, and `stirsIn` when the next
 * blink or turn is due, so whoever draws it can sleep until then (`callLoop.ts`).
 */
import { smooth } from "../voiceString";

/** What the Mate is doing, as its face shows it. */
export type CallPose =
  | "gone"
  | "bye"
  | "running"
  | "trying"
  | "listening"
  | "hearing"
  | "thinking"
  | "speaking"
  | "cut"
  | "asking"
  | "sending"
  | "working"
  | "resting"
  | "done"
  | "lost";

/** Both voices now, 0 to 1; `open` and `spread` are the Mate's mouth. */
export interface CallLevels {
  readonly you: number;
  readonly mate: number;
  readonly open: number;
  readonly spread: number;
}

export const SILENCE: CallLevels = { you: 0, mate: 0, open: 0, spread: 0.4 };

const CHANNELS = ["up", "rot", "eyeW", "eyeH", "eyeY", "gx", "gy", "arc", "smile"] as const;
type Channel = (typeof CHANNELS)[number];
type Stance = Record<Channel, number>;

const AT_REST: Stance = {
  up: 0.8,
  rot: 0,
  eyeW: 12,
  eyeH: 24,
  eyeY: 47,
  gx: 0,
  gy: 0,
  arc: 0,
  smile: 0,
};
/** Eyes wide open: it attends. */
const WIDE = { eyeW: 13.44, eyeH: 26.88, eyeY: 45.44 };

/** `up` is how much of the face stands over the edge; `gx`, `gy` where it looks. */
const POSES: Record<CallPose, Stance> = {
  gone: { ...AT_REST, up: -0.06 },
  bye: { ...AT_REST, up: 0.84, rot: 4, gx: 4, gy: 1 },
  running: { ...AT_REST, up: 0.84, rot: -9, gx: -5 },
  trying: { ...AT_REST, gx: 5, gy: 1.5 },
  listening: AT_REST,
  hearing: { ...AT_REST, ...WIDE, up: 0.86, rot: 5, gx: 2.5 },
  thinking: { ...AT_REST, up: 0.82, rot: -3, gx: 5, gy: -5 },
  speaking: { ...AT_REST, up: 0.9, eyeY: 46, gx: 0.5 },
  cut: { ...AT_REST, ...WIDE, up: 0.88, rot: 3, gx: 2 },
  asking: { ...AT_REST, ...WIDE, up: 0.88, gx: 1, gy: 1.5 },
  sending: { ...AT_REST, up: 0.88, rot: 2, gx: 5, gy: -2.5 },
  working: { ...AT_REST, up: 0.72, eyeH: 12, eyeY: 49.4, gy: 1.5 },
  resting: { ...AT_REST, up: 0.76, gy: 2 },
  done: { ...AT_REST, up: 0.92, arc: 1, smile: 1 },
  lost: { ...AT_REST, up: 0.7, rot: -4, eyeH: 20, gx: 5, gy: 1 },
};

/** Stiffness and damping; the rise keeps the brand spring's small overshoot. */
const SPRINGS: Record<Channel, readonly [number, number]> = {
  up: [260, 22],
  rot: [180, 19],
  eyeW: [420, 38],
  eyeH: [420, 38],
  eyeY: [420, 38],
  gx: [260, 28],
  gy: [260, 28],
  arc: [500, 42],
  smile: [500, 42],
};
/** Slower than this, a channel stands still to the eye. */
const STILL: Record<Channel, number> = {
  up: 0.01,
  rot: 0.3,
  eyeW: 0.3,
  eyeH: 0.3,
  eyeY: 0.3,
  gx: 0.3,
  gy: 0.3,
  arc: 0.01,
  smile: 0.01,
};
/** Where it looks while it works an answer out. */
const LOOKS = [
  [5, -5],
  [-4.5, -4.5],
  [1.5, -6],
  [5.5, -2.5],
] as const;

const STEP = 1 / 120;
const HISTORY = 1024;
/** The string lies still inside the box's corners. */
const EDGE = 14;
const DECAY = 0.62;
/** Your end of the string, from the right. */
const YOUR_END = 18;
const BLINK_S = 0.19;
const RUN_S = 0.62;
const HOME_S = 0.23;
/** The face waits for its string before it sinks. */
const SINK_AFTER_S = 0.21;
const FADE_S = 0.12;
const QUIET = 0.012;

export interface CallFigureShape {
  /** The face, px. */
  readonly size: number;
  /** Its centre from the edge's left. */
  readonly faceX: number;
  /** The turn after which its body looks the same again, degrees. */
  readonly turn: number;
  /** How much lower a body with a valley on top stands. */
  readonly sink: number;
}

export interface CallStringPoint {
  readonly x: number;
  /** Away from the edge, up is negative. */
  readonly y: number;
  readonly mate: number;
  readonly you: number;
}

/** The face at one moment, in its own 100-box, for whoever draws it. */
export interface CallFace {
  /** Its centre along the edge and its foot below it, px. */
  readonly x: number;
  readonly foot: number;
  readonly tilt: number;
  readonly squash: number;
  readonly turned: number;
  readonly eyes: {
    readonly width: number;
    readonly height: number;
    readonly y: number;
    readonly dx: number;
    readonly dy: number;
  };
  /** 0 to 1: the eyes as two smiling arcs. */
  readonly arcs: number;
  readonly smile: number;
  /** 0 to 1: the speaking mouth, and how far it is open and drawn wide. */
  readonly talk: number;
  readonly open: number;
  readonly spread: number;
}

const clamp = (value: number, from: number, to: number) => Math.min(to, Math.max(from, value));
const between = (from: number, to: number, part: number) => from + (to - from) * part;
const near = (seconds: number, rate: number) => 1 - Math.exp(-seconds * rate);

export class CallFigure {
  /** With reduced motion nothing runs, waves or blinks; a pose fades into the next. */
  still = false;
  private width = 440;
  private time = 0;
  private owed = 0;
  private pose: CallPose = "gone";
  private stance: Stance = { ...POSES.gone };
  private readonly pace = Object.fromEntries(CHANNELS.map((key) => [key, 0])) as Stance;
  private faded: { readonly stance: Stance; readonly talk: number; readonly at: number } | null =
    null;
  private x: number;
  private xPace = 0;
  private runPace = 0;
  private hops = 0;
  private you = 0;
  private mate = 0;
  private open = 0;
  private spread = 0.4;
  private talk = 0;
  private mouthAt = 0;
  private readonly yours = new Float32Array(HISTORY);
  private readonly mates = new Float32Array(HISTORY);
  private readonly softYours = new Float32Array(HISTORY);
  private readonly softMates = new Float32Array(HISTORY);
  private softYou = 0;
  private softMate = 0;
  /** A drawn variant's sound may need longer to run off the edge, seconds. */
  tail = 0;
  private newest = 0;
  private loudAt = Number.NEGATIVE_INFINITY;
  /** How much of the edge is wholly the Mate's while it calls. */
  private live = 0;
  private liveTo = 0;
  private slack = 0;
  private muted = 0;
  private mutedTo = 0;
  private gap = 0;
  private gapTo = 0;
  private pluckedAt = Number.NEGATIVE_INFINITY;
  private endedAt: number | null = null;
  private nod = 0;
  private nodPace = 0;
  private squash = 0;
  private squashPace = 0;
  private height = 0;
  private lift = 0;
  private turned = 0;
  private turnTo = 0;
  private turnPace = 0;
  private turnAt: number | null = null;
  private look: { readonly at: number; readonly index: number } | null = null;
  private blinkAt = Number.NEGATIVE_INFINITY;
  private nextBlink = 1.7;
  private heardStress = false;

  constructor(
    private readonly shape: CallFigureShape,
    private readonly random: () => number = Math.random,
  ) {
    this.x = shape.faceX;
  }

  resize(width: number) {
    this.width = width;
  }

  /** It runs along the edge from the press that called it, its string unrolling behind. */
  call(from: number) {
    this.endedAt = null;
    this.gapTo = this.gap = 0;
    this.x = from;
    this.xPace = 0;
    this.pose = "running";
    this.stance = { ...POSES.running, up: 0.1 };
    this.live = 0.2;
    this.liveTo = 1;
    this.slack = 1;
    this.runPace = Math.abs(from - this.shape.faceX) / RUN_S;
  }

  /** It stands there already on a call that runs. */
  stand(pose: CallPose) {
    this.pose = pose;
    this.stance = { ...POSES[pose] };
    this.x = this.shape.faceX;
  }

  /** The string is taut: the line stands. */
  answered() {
    this.liveTo = 0;
    this.gapTo = 0;
    this.pluckedAt = this.time;
  }

  /** The line dropped: the string's middle is gone. */
  dropped() {
    this.gapTo = 1;
  }

  /** The call is over: the string goes home to the face, and the face goes under the edge. */
  leave() {
    if (this.endedAt !== null || this.pose === "gone") return;
    this.endedAt = this.time;
    this.live = this.liveTo = 1;
    this.gapTo = 0;
  }

  mute(muted: boolean) {
    this.mutedTo = muted ? 1 : 0;
  }

  /** The Mate took what you said. */
  bow(strength = 46) {
    this.nodPace += strength;
  }

  leap(strength = 118) {
    if (!this.still) this.lift += strength;
  }

  strike(pose: CallPose) {
    if (this.endedAt !== null || pose === this.pose) return;
    // It gets where it stands first.
    if (this.pose === "running" && Math.abs(this.shape.faceX - this.x) > 1) return;
    this.change(pose);
  }

  private change(pose: CallPose) {
    if (pose === this.pose) return;
    if (this.still) this.faded = { stance: { ...this.stance }, talk: this.talk, at: this.time };
    this.pose = pose;
  }

  /** Time that passed while nothing was drawn. */
  slept(seconds: number) {
    this.time += seconds;
  }

  advance(seconds: number, levels: CallLevels) {
    for (this.owed += seconds; this.owed >= STEP; this.owed -= STEP) this.step(levels);
  }

  private step(levels: CallLevels) {
    this.time += STEP;
    if (this.pose === "running" && (this.still || Math.abs(this.shape.faceX - this.x) <= 1))
      this.change("trying");
    if (this.endedAt !== null) this.goHome(this.time - this.endedAt);
    if (this.still) this.stepStill(levels);
    else this.stepMoving(levels);
  }

  private goHome(since: number) {
    this.change(since < SINK_AFTER_S && !this.still ? "bye" : "gone");
    if (since >= HOME_S || this.still) this.live = this.liveTo = 0;
  }

  private stepStill(levels: CallLevels) {
    this.stance = { ...POSES[this.pose], rot: 0 };
    this.mate += (levels.mate - this.mate) * near(STEP, 9);
    this.you += (levels.you * (1 - this.mutedTo) - this.you) * near(STEP, 9);
    this.talk = this.pose === "speaking" ? 1 : 0;
    if (this.time > this.mouthAt) {
      const open = levels.open > 0.3 ? 0.55 : 0.04;
      if (open !== this.open) this.mouthAt = this.time + 0.14;
      this.open = open;
    }
    this.spread = 0.5;
    this.x = this.shape.faceX;
    this.live = this.liveTo;
    this.muted = this.mutedTo;
    this.gap = this.gapTo;
    this.slack = this.nod = this.nodPace = this.squash = this.height = this.lift = 0;
  }

  private stepMoving(levels: CallLevels) {
    const time = this.time;
    this.mate += (levels.mate - this.mate) * near(STEP, levels.mate > this.mate ? 38 : 13);
    this.you += (levels.you - this.you) * near(STEP, levels.you > this.you ? 38 : 12);
    this.open += (levels.open - this.open) * near(STEP, levels.open > this.open ? 34 : 22);
    this.spread += (levels.spread - this.spread) * near(STEP, 16);
    const talking = this.pose === "speaking" ? 1 : 0;
    this.talk += (talking - this.talk) * near(STEP, talking ? 26 : 20);
    this.lookAbout();
    for (const key of CHANNELS) {
      const [stiffness, damping] = SPRINGS[key];
      this.pace[key] +=
        (stiffness * (this.wants(key) - this.stance[key]) - damping * this.pace[key]) * STEP;
      this.stance[key] += this.pace[key] * STEP;
    }
    this.stepBody();
    const away = this.shape.faceX - this.x;
    if (this.pose === "running") {
      this.x += Math.sign(away) * Math.min(Math.abs(away), this.runPace * STEP);
      this.hops += STEP * 7.4;
    } else {
      this.xPace += (300 * away - 30 * this.xPace) * STEP;
      this.x += this.xPace * STEP;
      this.hops = 0;
    }
    this.live += (this.liveTo - this.live) * near(STEP, this.liveTo > this.live ? 22 : 7);
    this.muted += (this.mutedTo - this.muted) * near(STEP, 14);
    this.gap += (this.gapTo - this.gap) * near(STEP, 12);
    const slack =
      this.liveTo === 0 || this.endedAt !== null ? 0 : this.pose === "running" ? 1 : 0.28;
    this.slack += (slack - this.slack) * 0.05;
    if (time > this.nextBlink && this.pose !== "running" && this.stance.up > 0.1) this.blink();
    this.newest = (this.newest + 1) % HISTORY;
    this.yours[this.newest] = this.you * (1 - this.muted);
    this.mates[this.newest] = this.mate;
    const you = this.you * (1 - this.muted);
    this.softYou += (you - this.softYou) * near(STEP, you > this.softYou ? 11 : 4.5);
    this.softMate += (this.mate - this.softMate) * near(STEP, this.mate > this.softMate ? 11 : 4.5);
    this.softYours[this.newest] = this.softYou;
    this.softMates[this.newest] = this.softMate;
    if (this.you > QUIET || this.mate > QUIET || this.open > QUIET) this.loudAt = time;
  }

  private wants(key: Channel): number {
    const to = POSES[this.pose][key];
    if (this.pose === "speaking") {
      if (key === "up") return to + 0.035 * this.mate;
      if (key === "rot")
        return to + 1.8 * Math.sin(this.time * 2.1) + 1.2 * Math.sin(this.time * 3.7 + 1);
      if (key === "eyeH") return to + 2.4 * smooth(0.72, 1, this.mate);
    }
    if (this.pose === "lost" && key === "gx") return 5 * Math.sin(this.time * 1.5);
    if (this.look !== null && key === "gx") return LOOKS[this.look.index]![0];
    if (this.look !== null && key === "gy") return LOOKS[this.look.index]![1];
    return to;
  }

  private lookAbout() {
    if (this.pose !== "thinking") {
      this.look = null;
      return;
    }
    if (this.look !== null && this.time <= this.look.at) return;
    this.look = {
      at: this.time + 0.75 + this.random() * 0.75,
      index:
        this.look === null
          ? 0
          : (this.look.index + 1 + Math.floor(this.random() * 2)) % LOOKS.length,
    };
  }

  /** What only the body does: a small bow at your stresses, a leap, the turn while it works. */
  private stepBody() {
    const arrived = this.heard(this.yours, this.reach() / this.speed());
    if (arrived > 0.62 && !this.heardStress) this.nodPace += 15;
    this.heardStress = arrived > (this.heardStress ? 0.35 : 0.62);
    this.nodPace += (-190 * this.nod - 17 * this.nodPace) * STEP;
    this.nod += this.nodPace * STEP;
    if (this.height > 0 || this.lift > 0) this.lift -= 760 * STEP;
    this.height += this.lift * STEP;
    if (this.height <= 0 && this.lift < 0) {
      if (this.lift < -40) this.squashPace -= 0.9;
      this.height = this.lift = 0;
    }
    this.squashPace +=
      (-520 * (this.squash - 0.035 * this.mate * this.talk) - 30 * this.squashPace) * STEP;
    this.squash += this.squashPace * STEP;
    if (this.pose !== "working") this.turnAt = null;
    else {
      this.turnAt ??= this.time + 1.4;
      if (this.time > this.turnAt) {
        this.turnTo += this.shape.turn;
        this.turnAt = this.time + 4.8;
      }
    }
    this.turnPace += (150 * (this.turnTo - this.turned) - 17 * this.turnPace) * STEP;
    this.turned += this.turnPace * STEP;
  }

  private blink() {
    this.blinkAt = this.time;
    const calm = this.pose === "resting" || this.pose === "working";
    this.nextBlink = this.time + (calm ? 5 : 2.6) + this.random() * 3.4;
  }

  /** Does anything move? When not, the picture that stands is the right one. */
  busy(): boolean {
    if (this.still)
      return (
        this.you > QUIET ||
        this.mate > QUIET ||
        this.pose === "speaking" ||
        (this.faded !== null && this.time - this.faded.at < FADE_S)
      );
    return (
      this.time - this.loudAt < Math.max(this.tail, this.width / this.speed() + 0.25) ||
      this.time - this.blinkAt < 0.25 ||
      this.time - this.pluckedAt < 1.15 ||
      this.pose === "speaking" ||
      this.pose === "running" ||
      this.pose === "lost" ||
      this.pose === "bye" ||
      this.slack > 0.02 ||
      this.height > 0 ||
      Math.abs(this.nodPace) > 0.4 ||
      Math.abs(this.squashPace) > 0.02 ||
      Math.abs(this.turnPace) > 0.4 ||
      Math.abs(this.turnTo - this.turned) > 0.2 ||
      Math.abs(this.shape.faceX - this.x) > 0.2 ||
      Math.abs(this.liveTo - this.live) > 0.01 ||
      Math.abs(this.mutedTo - this.muted) > 0.01 ||
      Math.abs(this.gapTo - this.gap) > 0.01 ||
      CHANNELS.some((key) => Math.abs(this.pace[key]) > STILL[key])
    );
  }

  /** Seconds until it stirs by itself; `null`: nothing is due. */
  stirsIn(): number | null {
    if (this.still || this.pose === "gone") return null;
    const due = Math.min(
      this.nextBlink,
      this.look?.at ?? Number.POSITIVE_INFINITY,
      this.turnAt ?? Number.POSITIVE_INFINITY,
    );
    return Math.max(0, due - this.time) + STEP;
  }

  /** Nothing of it is over the edge any more. */
  isGone(): boolean {
    return this.pose === "gone" && !this.busy();
  }

  private wave() {
    return 54 * Math.sqrt(this.width / 445);
  }

  /** How fast a sound travels along the string, px a second. */
  private speed() {
    return this.wave() * 7.8;
  }

  private reach() {
    return Math.max(60, this.width - this.x - 16);
  }

  private heard(history: Float32Array, ago: number): number {
    const at = ago / STEP;
    if (at < 0 || at > HISTORY - 3) return 0;
    const index = Math.floor(at);
    const newer = history[(this.newest - index + HISTORY) % HISTORY]!;
    const older = history[(this.newest - index - 1 + HISTORY) % HISTORY]!;
    return between(newer, older, at - index);
  }

  /** What a drawn variant of the string reads (prototypes only). */
  edge() {
    const { size } = this.shape;
    const stands = smooth(0.2, 0.5, this.stance.up);
    return {
      time: this.time,
      width: this.width,
      first: EDGE,
      from: this.x + size * 0.18,
      until: this.width - YOUR_END,
      length: Math.max(80, this.width - 60),
      still: this.still,
      taper: (x: number) => smooth(EDGE, EDGE + 26, x) * smooth(EDGE, EDGE + 30, this.width - x),
      free: (x: number) =>
        between(1, smooth(this.x + size * 0.3, this.x + size * 0.3 + 34, x), stands),
      mate: (ago: number) => this.heard(this.mates, ago),
      you: (ago: number) => this.heard(this.yours, ago),
      softMate: (ago: number) => this.heard(this.softMates, ago),
      softYou: (ago: number) => this.heard(this.softYours, ago),
      called: (x: number) => this.called(x),
    };
  }

  /** The string along the edge, `height` px at its loudest. */
  string(height: number): ReadonlyArray<CallStringPoint> {
    const { size } = this.shape;
    const from = this.x + size * 0.18;
    const length = Math.max(80, this.width - 60);
    const turn = (2 * Math.PI) / this.wave();
    const beat = turn * this.speed();
    const stands = smooth(0.2, 0.5, this.stance.up);
    const plucked = this.time - this.pluckedAt;
    const points: CallStringPoint[] = [];
    for (let x = EDGE; x <= this.width - EDGE; x += 2) {
      const fromMate = Math.abs(x - from);
      const fromYou = this.width - YOUR_END - x;
      const taper = smooth(EDGE, EDGE + 26, x) * smooth(EDGE, EDGE + 30, this.width - x);
      // Under the face the string lies flat, so the face is not cut by its own voice.
      const free = between(1, smooth(this.x + size * 0.3, this.x + size * 0.3 + 34, x), stands);
      const mate =
        this.heard(this.mates, fromMate / this.speed()) *
        Math.exp(-fromMate / (length * DECAY)) *
        free;
      const you =
        fromYou < -6
          ? 0
          : this.heard(this.yours, Math.max(0, fromYou) / this.speed()) *
            Math.exp(-Math.max(0, fromYou) / (length * DECAY)) *
            between(1, free, 0.75);
      let y =
        mate * Math.sin(turn * fromMate - beat * this.time) +
        you * Math.sin(turn * fromYou - beat * this.time + 1.1);
      if (this.slack > 0.001)
        y +=
          this.slack *
          Math.sin(turn * 0.62 * fromMate - this.time * 9) *
          smooth(0, 60, fromMate) *
          0.6;
      if (plucked >= 0 && plucked < 1.1) {
        const front = plucked * this.speed() * 2.1;
        y +=
          0.9 *
          Math.exp(-plucked * 4.2) *
          Math.sin(turn * fromYou - beat * 1.6 * plucked) *
          smooth(front + 6, front - 40, fromYou);
      }
      points.push({
        x,
        y: this.still ? 0 : y * height * taper,
        mate: this.still ? 0 : Math.max(mate * taper, this.called(x)),
        you: this.still ? 0 : you * taper,
      });
    }
    return points;
  }

  /** The Mate's own ink along the edge while it calls and as the string goes home. */
  private called(x: number): number {
    if (this.live < 0.01 || x < this.x + this.shape.size * 0.2) return 0;
    if (this.endedAt === null) return this.live * 0.6;
    const gone = smooth(0, HOME_S, this.time - this.endedAt);
    const end = between(this.width - YOUR_END, this.x, gone);
    return x > end ? 0 : this.live * 0.6 * smooth(end, end - 30, x);
  }

  /** Where the edge is dotted: your end while you are muted, its middle while the line is down. */
  dots(): { readonly from: number; readonly to: number } | null {
    if (this.gap > 0.02)
      return { from: this.width / 2 - 46 * this.gap, to: this.width / 2 + 46 * this.gap };
    if (this.muted > 0.02)
      return { from: this.width - EDGE - 104 * this.muted, to: this.width - EDGE };
    return null;
  }

  /** With reduced motion each voice is a still bar at its speaker's end. */
  bars(): {
    readonly mate: { readonly from: number; readonly to: number; readonly strength: number };
    readonly you: { readonly from: number; readonly to: number; readonly strength: number };
  } | null {
    if (!this.still) return null;
    const from = this.x + this.shape.size * 0.55;
    const calls = this.live > 0.02;
    return {
      mate: {
        from,
        to: calls ? this.width - EDGE - 4 : from + 96,
        strength: calls ? 0.75 : smooth(0.05, 0.3, this.mate),
      },
      you: {
        from: this.width - EDGE - 96,
        to: this.width - EDGE - 4,
        strength: smooth(0.05, 0.3, this.you),
      },
    };
  }

  /** The face now; under reduced motion also the pose it fades out of. */
  faces(): ReadonlyArray<{ readonly face: CallFace; readonly alpha: number }> {
    const now = { face: this.faceOf(this.stance, this.talk), alpha: 1 };
    if (this.faded === null) return this.stance.up > 0.002 ? [now] : [];
    const part = clamp((this.time - this.faded.at) / FADE_S, 0, 1);
    if (part >= 1) {
      this.faded = null;
      return this.stance.up > 0.002 ? [now] : [];
    }
    const before = this.faceOf(this.faded.stance, this.faded.talk);
    return [
      ...(this.faded.stance.up > 0.002
        ? [{ face: before, alpha: this.stance.up > 0.1 ? 1 : 1 - part }]
        : []),
      ...(this.stance.up > 0.002 ? [{ ...now, alpha: part }] : []),
    ];
  }

  private faceOf(stance: Stance, talk: number): CallFace {
    const { size, sink } = this.shape;
    const blink = (this.time - this.blinkAt) / BLINK_S;
    const lid = blink >= 0 && blink < 1 ? Math.sin(blink ** 0.7 * Math.PI) : 0;
    const hop = this.pose === "running" ? Math.abs(Math.sin((this.hops * Math.PI) / 2)) * 6 : 0;
    return {
      x: this.x,
      foot:
        size * (1 - stance.up + sink * smooth(0.7, 0.88, stance.up)) -
        hop -
        this.height +
        this.nod * 0.1 * (size / 48) +
        0.5,
      tilt: stance.rot + this.nod * 0.35,
      squash: this.squash,
      turned: this.turned,
      eyes: {
        width: stance.eyeW * (1 + 0.06 * lid),
        height: Math.max((1.44 * 100) / size, stance.eyeH * (1 - lid * 0.94)),
        y: stance.eyeY,
        dx: stance.gx,
        dy: stance.gy + this.nod * 0.22,
      },
      arcs: stance.arc,
      smile: stance.smile,
      talk,
      open: this.open,
      spread: this.spread,
    };
  }
}
