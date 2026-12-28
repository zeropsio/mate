import { MATE_FACE, MATE_MARK, MATE_MARK_LIVE, MATE_SHAPES } from "@t3tools/shared/brand";
import type { DoomWearer } from "~/zerops/doomWearer";

/** The game's face pictures by the names it reads them by; a pixel is a colour's place, or `NONE`. */
export interface DoomFaces {
  readonly width: number;
  readonly height: number;
  readonly colors: ReadonlyArray<readonly [number, number, number]>;
  readonly pictures: Readonly<Record<string, Uint8Array>>;
}

const NONE = 255;
// A game's pixel is a fifth taller than wide, so this box is a square on the screen.
const WIDTH = 34;
const HEIGHT = 28;
const FINE = 8;

const BODY = 0;
const LIGHT = 1;
const SHADE = 2;
const DARK = 3;
const PAPER = 4;
const BLOOD = 5;
const GLOW = 6;

type Eyes = "open" | "wide" | "narrow" | "angry" | "glow" | "crossed";
type Mouth = "none" | "sad" | "o" | "grin" | "gritted" | "flat";
interface Pose {
  /** How far the eyes look aside, in the face's own 100-box. */
  readonly aside: number;
  readonly eyes: Eyes;
  readonly mouth: Mouth;
  /** 0 is whole, 4 is almost gone, 5 is dead. */
  readonly hurt: number;
  readonly hitFrom?: -1 | 1;
}

/** Every face the game asks for (`ST_loadUnloadGraphics`). */
export function doomPoses(): Readonly<Record<string, Pose>> {
  const poses: Record<string, Pose> = {
    STFGOD0: { aside: 0, eyes: "glow", mouth: "none", hurt: 0 },
    STFDEAD0: { aside: 0, eyes: "crossed", mouth: "flat", hurt: 5 },
  };
  const rested: ReadonlyArray<Mouth> = ["none", "none", "sad", "sad", "sad"];
  rested.forEach((resting, hurt) => {
    [9, 0, -9].forEach((aside, glance) => {
      poses[`STFST${hurt}${glance}`] = { aside, eyes: "open", mouth: resting, hurt };
    });
    poses[`STFTR${hurt}0`] = { aside: 14, eyes: "narrow", mouth: "sad", hurt, hitFrom: 1 };
    poses[`STFTL${hurt}0`] = { aside: -14, eyes: "narrow", mouth: "sad", hurt, hitFrom: -1 };
    poses[`STFOUCH${hurt}`] = { aside: 0, eyes: "wide", mouth: "o", hurt };
    poses[`STFEVL${hurt}`] = { aside: 0, eyes: "angry", mouth: "grin", hurt };
    poses[`STFKILL${hurt}`] = { aside: 0, eyes: "angry", mouth: "gritted", hurt };
  });
  return poses;
}

type Color = readonly [number, number, number];
const mixed = (color: Color, other: Color, share: number): Color => {
  const part = (i: 0 | 1 | 2) => Math.round(color[i] * (1 - share) + other[i] * share);
  return [part(0), part(1), part(2)];
};

function colorOf(ctx: CanvasRenderingContext2D, css: string): Color {
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [red = 0, green = 0, blue = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return [red, green, blue];
}

const U = MATE_FACE.eyeUnit;
const EYE_Y = MATE_FACE.eyeCentreY;
const MOUTH_Y = MATE_FACE.mouth.y;

/** Draws the Mate's own face in each of the game's poses, down to the game's pixels. */
export function drawDoomFaces(wearer: DoomWearer): DoomFaces {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH * FINE;
  canvas.height = HEIGHT * FINE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx === null) throw new Error("This browser gives no canvas to draw on.");

  const styles = getComputedStyle(document.documentElement);
  const own = (name: string) => colorOf(ctx, styles.getPropertyValue(name).trim());
  const dark = colorOf(ctx, MATE_MARK.eyes.light);
  const paper = colorOf(ctx, MATE_MARK.eyes.dark);
  const body =
    wearer === null ? colorOf(ctx, MATE_MARK.color) : own(`--zerops-mate-tint-${wearer.tint}`);
  const eyesArePaper = wearer !== null && own("--zerops-mate-face-ink")[0] > 128;
  const colors: ReadonlyArray<Color> = [
    body,
    mixed(body, [255, 255, 255], 0.4),
    mixed(body, dark, 0.42),
    dark,
    paper,
    [176, 12, 12],
    [255, 30, 18],
  ];
  const css = colors.map((color) => `rgb(${color.join(" ")})`);
  const paint = (color: number) => {
    ctx.fillStyle = css[color] ?? "";
    ctx.strokeStyle = css[color] ?? "";
  };
  const ink = eyesArePaper ? PAPER : DARK;

  const line = (color: number, width: number, d: string) => {
    paint(color);
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(d));
  };
  const pill = (color: number, x: number, y: number, width: number, height: number) => {
    paint(color);
    ctx.beginPath();
    ctx.roundRect(x - width / 2, y - height / 2, width, height, Math.min(width, height) / 2);
    ctx.fill();
  };

  /** The body, lit from the upper left like everything in the game's bar. */
  const drawBody = (outline: Path2D, rim: number, dead: boolean) => {
    ctx.save();
    ctx.clip(outline, "evenodd");
    paint(dead ? SHADE : LIGHT);
    ctx.fill(outline, "evenodd");
    if (!dead) {
      ctx.save();
      ctx.translate(rim, rim);
      paint(BODY);
      ctx.fill(outline, "evenodd");
      ctx.restore();
      const beyond = new Path2D("M-200,-200 H300 V300 H-200 Z");
      beyond.addPath(outline, new DOMMatrix().translate(-rim * 1.2, -rim * 1.4));
      paint(SHADE);
      ctx.fill(beyond, "evenodd");
    }
    ctx.restore();
  };

  const drawHurt = ({ hurt, hitFrom }: Pose) => {
    if (hurt >= 1) line(BLOOD, 4, "M66,18 L80,30 M78,18 L69,30");
    if (hurt >= 2) line(BLOOD, 7, "M24,20 V44 M31,18 V32");
    if (hurt >= 3) {
      pill(SHADE, 65, EYE_Y, 27, 32);
      line(DARK, 4, "M47,0 L53,12 L45,20 L51,28");
      line(BLOOD, 7, "M84,44 V66 M62,84 V100");
    }
    if (hurt >= 4) {
      line(BLOOD, 9, "M14,34 V72 M36,2 V22 M40,80 V100 M75,62 V88");
      pill(BLOOD, 50, 4, 60, 14);
    }
    if (hitFrom !== undefined) {
      const x = 50 + hitFrom * 40;
      const inward = -hitFrom;
      line(
        BLOOD,
        6,
        `M${x},44 L${x + inward * 17},34 M${x},48 H${x + inward * 14} M${x},52 L${x + inward * 15},64 M${x},28 V68`,
      );
    }
  };

  const drawEyes = ({ eyes, aside, hurt }: Pose, reach: number) => {
    const look = Math.max(-reach, Math.min(reach, aside));
    MATE_FACE.eyeCentres.forEach((centre, side) => {
      const x = centre + look;
      const swollen = hurt >= 3 && side === 1;
      if (eyes === "crossed") {
        line(
          ink,
          5,
          `M${x - 7},${EYE_Y - 9} L${x + 7},${EYE_Y + 9} M${x + 7},${EYE_Y - 9} L${x - 7},${EYE_Y + 9}`,
        );
      } else if (eyes === "glow") {
        // The dark rim holds the red apart from a red skin, the bright core from blood.
        const wide = wearer === null ? 1.8 : 2.2;
        pill(DARK, x, EYE_Y, U * wide, U * 3.1);
        pill(GLOW, x, EYE_Y, U * (wide - 0.6), U * 2.4);
        pill(PAPER, x, EYE_Y, U * 0.55, U * 1.1);
      } else if (eyes === "wide") {
        pill(ink, x, EYE_Y - 2, U * 1.3, U * (swollen ? 1.2 : 2.5));
      } else if (eyes === "angry") {
        pill(ink, x, EYE_Y + 3, U * 1.05, U * (swollen ? 0.8 : 1.6));
        const inner = side === 0 ? 1 : -1;
        line(ink, 6, `M${x - inner * 10},${EYE_Y - 17} L${x + inner * 9},${EYE_Y - 8}`);
      } else {
        const open = eyes === "narrow" ? 1.1 : 2;
        pill(ink, x, EYE_Y, U, U * (swollen ? 0.6 : open));
      }
    });
  };

  const drawMouth = ({ mouth }: Pose) => {
    if (mouth === "sad") line(ink, 5, `M41,${MOUTH_Y + 5} Q50,${MOUTH_Y - 6} 59,${MOUTH_Y + 5}`);
    if (mouth === "flat") line(ink, 5, `M40,${MOUTH_Y + 2} H60`);
    if (mouth === "o") pill(ink, 50, MOUTH_Y + 2, 15, 19);
    if (mouth === "grin") {
      const lips = new Path2D(
        `M29,${MOUTH_Y - 6} Q50,${MOUTH_Y + 2} 71,${MOUTH_Y - 6} Q66,${MOUTH_Y + 15} 50,${MOUTH_Y + 15} Q34,${MOUTH_Y + 15} 29,${MOUTH_Y - 6} Z`,
      );
      paint(PAPER);
      ctx.fill(lips);
      paint(DARK);
      ctx.lineWidth = 4;
      ctx.stroke(lips);
      line(DARK, 2.5, `M43,${MOUTH_Y} V${MOUTH_Y + 14} M57,${MOUTH_Y} V${MOUTH_Y + 14}`);
    }
    if (mouth === "gritted") {
      paint(DARK);
      ctx.fillRect(33, MOUTH_Y - 6, 34, 17);
      paint(PAPER);
      for (const x of [36, 44.5, 53, 61.5]) ctx.fillRect(x - 0.5, MOUTH_Y - 2.5, 5.5, 10);
    }
  };

  const draw = (pose: Pose) => {
    ctx.reset();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const dead = pose.hurt === 5;
    if (wearer === null) {
      // The mark in its own units; what lies on it is drawn on the grid its eyes share with a face.
      const tall = (HEIGHT * FINE) / 52;
      const wide = tall * 1.2;
      ctx.translate((WIDTH * FINE - 43.2 * wide) / 2, 0.3 * tall);
      ctx.scale(wide, tall);
      paint(PAPER);
      ctx.fill(new Path2D(MATE_MARK.window));
      drawBody(new Path2D(MATE_MARK.paths.join(" ")), 1.8, dead);
      ctx.clip(new Path2D(MATE_MARK.silhouette));
      const unit = MATE_MARK_LIVE.eyeUnit / U;
      ctx.translate(21.6, MATE_MARK_LIVE.eyeCentreY);
      ctx.scale(unit, unit);
      ctx.translate(-50, -EYE_Y);
    } else {
      ctx.scale((WIDTH * FINE) / 100, (HEIGHT * FINE) / 100);
      const outline = new Path2D(MATE_SHAPES[wearer.shape].d);
      drawBody(outline, 5, dead);
      ctx.clip(outline);
    }
    drawHurt(pose);
    drawEyes(pose, wearer === null ? 7 : 14);
    drawMouth(pose);
  };

  const nearest = (red: number, green: number, blue: number) => {
    let best = 0;
    let least = Infinity;
    colors.forEach(([r, g, b], index) => {
      const away = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
      if (away < least) [least, best] = [away, index];
    });
    return best;
  };

  /** Each of the game's pixels takes the colour that covers most of it. */
  const reduced = () => {
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = new Uint8Array(WIDTH * HEIGHT).fill(NONE);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const share = colors.map(() => 0);
        let covered = 0;
        for (let i = 0; i < FINE * FINE; i++) {
          const at = ((y * FINE + Math.floor(i / FINE)) * canvas.width + x * FINE + (i % FINE)) * 4;
          if ((data[at + 3] ?? 0) < 128) continue;
          covered++;
          const color = nearest(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
          share[color] = (share[color] ?? 0) + 1;
        }
        if (covered * 2 >= FINE * FINE) {
          pixels[y * WIDTH + x] = share.indexOf(Math.max(...share));
        }
      }
    }
    return pixels;
  };

  const pictures: Record<string, Uint8Array> = {};
  for (const [name, pose] of Object.entries(doomPoses())) {
    draw(pose);
    pictures[name] = reduced();
  }
  return { width: WIDTH, height: HEIGHT, colors, pictures };
}
