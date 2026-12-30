/**
 * A layered picture on the graphics card (WebGL2). Each layer is a texture of straight RGBA8;
 * the screen is composed from them, layer over layer, at the screen's own size, whenever
 * something changed. A brush stroke is drawn into a stroke mask of its layer as it goes, shown
 * over the layer by the same arithmetic that puts it in when the stroke ends; what it covered is
 * kept on the card for undo.
 *
 * Blend modes and the way a layer goes over what is under it follow the W3C's Compositing and
 * Blending Level 1 (separable and non-separable modes, `co = cs·(1−αb) + cb·αb·(1−αs) + B·αs·αb`),
 * rounded to 8 bits after each layer.
 */
import { dabsBox, type Brush, type Dab } from "./photoBrush.logic.ts";
import { boundsIn, ownScale, layerRows } from "./photoPlace.logic.ts";

export interface ScreenLayer {
  readonly key: number;
  readonly visible: boolean;
  readonly opacity: number;
  readonly blend: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** How it stands (photoPlace.logic): drawn sx × sy as large, turned round its middle. */
  readonly sx?: number | undefined;
  readonly sy?: number | undefined;
  readonly turn?: number | undefined;
  /** Its mask (`putMask`): white shows the layer, black hides it, placed as the layer is. */
  readonly mask?: number | undefined;
  /**
   * An adjustment layer: it has no pixels and changes what is under it by its table (`putTable`),
   * or by `hsl`.
   */
  readonly adjusts?: true | undefined;
  /** A hue and saturation layer's turn (degrees), saturation and lightness (−1…1 each). */
  readonly hsl?: readonly [number, number, number] | undefined;
  /**
   * It works only on the layer below (photoLayers.logic `standing`): drawn onto that layer alone,
   * which keeps its own alpha, before the two go onto what is under them as that layer does.
   */
  readonly clip?: boolean | undefined;
}

/** Picture pixels to screen (CSS) pixels: `screen = picture × scale + (x, y)`. */
export interface ScreenView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** A place a stroke changed, as it was: put back by `swap`, which keeps what it replaced. */
export interface Region {
  readonly key: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly bytes: number;
}

/** A box of a layer, read out. */
export interface Taken {
  readonly key: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly pixels: Uint8Array;
  readonly mask: Uint8Array;
}

/**
 * A layer mask's surface on the screen: kept as a layer of its own, under this key, so a brush
 * paints it, a step back takes the paint off and it is read and written like any layer.
 */
export const maskKey = (id: number) => -id;

export interface PhotoScreen {
  setPicture(width: number, height: number): void;
  /** A layer's texture, with `pixels` in it or clear. */
  putLayer(key: number, width: number, height: number, pixels?: ImageBitmap | Uint8Array): void;
  dropLayer(key: number): void;
  /** The layers bottom to top. */
  setLayers(layers: ReadonlyArray<ScreenLayer>): void;
  setView(view: ScreenView): void;
  resize(cssWidth: number, cssHeight: number, pixelRatio: number): void;
  strokeBegin(key: number, brush: Brush): void;
  /** Dabs in the layer's pixels. */
  strokeDabs(dabs: ReadonlyArray<Dab>): void;
  /** Puts the stroke into its layer; answers what it covered, as it was (null: nothing). */
  strokeEnd(): Region | null;
  /**
   * Ends a marking stroke (heal): its layer's pixels round what it marked, `pad` more on each
   * side, and the marks, a byte a pixel; nothing is put in.
   */
  strokeTake(pad: number): Taken | null;
  /** Puts `pixels` into a layer's box; answers the box as it was, for undo. */
  putPixels(
    key: number,
    x: number,
    y: number,
    w: number,
    h: number,
    pixels: Uint8Array,
  ): Region | null;
  /** Puts `region` back; it then holds what it replaced (undo, then redo, with the same one). */
  swap(region: Region): void;
  forget(region: Region): void;
  /** The selection, a byte a picture pixel; null: none (every hand works everywhere). */
  putSelection(mask: Uint8Array | null): void;
  /**
   * The thing under the pointer before a press: a square `side` of 0…255 stretched over `box`
   * (picture pixels), drawn as an outline with a light tint; null: none.
   */
  putHover(
    mask: Uint8Array | null,
    side?: number,
    box?: { x: number; y: number; w: number; h: number },
  ): void;
  /** A layer mask, a byte a layer pixel, for `ScreenLayer.mask`. */
  putMask(id: number, width: number, height: number, mask: Uint8Array): void;
  /** An adjustment layer's table (`adjustmentTable`): 256 × RGBA, what each value under it becomes. */
  putTable(key: number, table: Uint8Array): void;
  /** A layer's pixels, straight RGBA, top row first. */
  readLayer(key: number): { w: number; h: number; pixels: Uint8Array } | null;
  /** A rectangle of a layer's pixels as they stand now, straight RGBA, top row first. */
  readRegion(key: number, x: number, y: number, w: number, h: number): Uint8Array | null;
  /** A layer squeezed to exactly `w` × `h` (a model's input), straight RGBA, top row first. */
  squeeze(key: number, w: number, h: number): Uint8Array | null;
  /**
   * A layer (or the part `part` of its own pixels) at most `size` px a side, straight RGBA, top row
   * first; read back without waiting on the card (a fence, looked at between frames), so no frame
   * stalls for it.
   */
  thumbnail(
    key: number,
    size: number,
    part?: { x: number; y: number; w: number; h: number },
  ): Promise<{ w: number; h: number; pixels: Uint8Array } | null>;
  /**
   * A layer as it stands in the picture, drawn alone and whole (past the picture's edges too), its
   * mask not applied: every picture pixel it covers, straight RGBA, top row first. What a written
   * file holds, the same pixels the screen shows at 100 %.
   */
  placed(
    layer: ScreenLayer,
  ): { x: number; y: number; w: number; h: number; pixels: Uint8Array } | null;
  /**
   * What the layer `key` works on, as the picture has it now, small (`side` px the long way): what
   * is under it (only the layer below, when it works only on that one), and how much its mask lets
   * it work at each pixel. Read back without waiting on the card.
   */
  under(
    key: number,
    side: number,
  ): Promise<{ w: number; h: number; pixels: Uint8Array; weight: Uint8Array | null } | null>;
  /** Draws if anything changed; answers the CPU time it took (ms), 0 when idle. */
  draw(): number;
  /** The whole picture at 100 % (straight RGBA, top row first). */
  readPicture(): Uint8Array;
  dispose(): void;
}

/** The blend modes it draws, by their CSS names; any other draws as normal. */
export const SCREEN_BLENDS = [
  "normal",
  "darken",
  "multiply",
  "color-burn",
  "linear-burn",
  "darker-color",
  "lighten",
  "screen",
  "color-dodge",
  "linear-dodge",
  "lighter-color",
  "overlay",
  "soft-light",
  "hard-light",
  "vivid-light",
  "linear-light",
  "pin-light",
  "hard-mix",
  "difference",
  "exclusion",
  "subtract",
  "divide",
  "hue",
  "saturation",
  "color",
  "luminosity",
] as const;

const modeOf = (blend: string): number => {
  const i = SCREEN_BLENDS.indexOf(blend as (typeof SCREEN_BLENDS)[number]);
  return i < 0 ? 0 : i;
};

const FULL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const BLEND_GLSL = `
float q8(float x) { return floor(clamp(x, 0.0, 1.0) * 255.0 + 0.5) / 255.0; }
float lumW(vec3 c) { return 0.30 * c.r + 0.59 * c.g + 0.11 * c.b; }
float satW(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 clipW(vec3 c) {
  float l = lumW(c); float n = min(min(c.r, c.g), c.b); float x = max(max(c.r, c.g), c.b);
  if (n < 0.0 && l > n) c = l + (c - l) * (l / (l - n));
  if (x > 1.0 && x > l) c = l + (c - l) * ((1.0 - l) / (x - l));
  return clamp(c, 0.0, 1.0);
}
vec3 setLumW(vec3 c, float l) { return clipW(c + (l - lumW(c))); }
vec3 setSatW(vec3 c, float s) {
  float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
  if (mx <= mn) return vec3(0.0);
  return (c - mn) * (s / (mx - mn));
}
float burn1(float b, float s) { return b >= 1.0 ? 1.0 : (s <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / s)); }
float dodge1(float b, float s) { return b <= 0.0 ? 0.0 : (s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s))); }
float hard1(float b, float s) { return s <= 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s); }
float soft1(float b, float s) {
  if (s <= 0.5) return b - (1.0 - 2.0 * s) * b * (1.0 - b);
  float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
  return b + (2.0 * s - 1.0) * (d - b);
}
float sep(int m, float b, float s) {
  if (m == 1) return min(b, s);
  if (m == 2) return b * s;
  if (m == 3) return burn1(b, s);
  if (m == 4) return max(0.0, b + s - 1.0);
  if (m == 6) return max(b, s);
  if (m == 7) return b + s - b * s;
  if (m == 8) return dodge1(b, s);
  if (m == 9) return min(1.0, b + s);
  if (m == 11) return hard1(s, b);
  if (m == 12) return soft1(b, s);
  if (m == 13) return hard1(b, s);
  if (m == 14) return s <= 0.5 ? burn1(b, 2.0 * s) : dodge1(b, 2.0 * (s - 0.5));
  if (m == 15) return clamp(b + 2.0 * s - 1.0, 0.0, 1.0);
  if (m == 16) return s <= 0.5 ? min(b, 2.0 * s) : max(b, 2.0 * s - 1.0);
  if (m == 17) return b + s < 1.0 ? 0.0 : 1.0;
  if (m == 18) return abs(b - s);
  if (m == 19) return b + s - 2.0 * b * s;
  if (m == 20) return max(0.0, b - s);
  if (m == 21) return b <= 0.0 ? 0.0 : (s <= 0.0 ? 1.0 : min(1.0, b / s));
  return s;
}
vec3 blendRgb(int m, vec3 b, vec3 s) {
  if (m == 0) return s;
  if (m == 5) return lumW(s) < lumW(b) ? s : b;
  if (m == 10) return lumW(s) > lumW(b) ? s : b;
  if (m == 22) return setLumW(setSatW(s, satW(b)), lumW(b));
  if (m == 23) return setLumW(setSatW(b, satW(s)), lumW(b));
  if (m == 24) return setLumW(s, lumW(b));
  if (m == 25) return setLumW(b, lumW(s));
  return clamp(vec3(sep(m, b.r, s.r), sep(m, b.g, s.g), sep(m, b.b, s.b)), 0.0, 1.0);
}
// Hue, saturation and lightness (HSL's): a colour turned round the wheel by a.x degrees, its
// saturation times 1 + a.y (a grey stays grey), then towards white or black by a.z.
vec3 toHsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5, d = mx - mn;
  if (d <= 0.0) return vec3(0.0, 0.0, l);
  float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
  float h = mx == c.r ? (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
  return vec3(h / 6.0, s, l);
}
float hue1(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}
vec3 fromHsl(vec3 h) {
  if (h.y <= 0.0) return vec3(h.z);
  float q = h.z < 0.5 ? h.z * (1.0 + h.y) : h.z + h.y - h.z * h.y;
  float p = 2.0 * h.z - q;
  return vec3(hue1(p, q, h.x + 1.0 / 3.0), hue1(p, q, h.x), hue1(p, q, h.x - 1.0 / 3.0));
}
vec3 hueSat(vec3 c, vec3 a) {
  vec3 h = toHsl(c);
  h.x += a.x / 360.0;
  h.y = clamp(h.y * (1.0 + a.y), 0.0, 1.0);
  vec3 o = fromHsl(h);
  o = a.z >= 0.0 ? o + (1.0 - o) * a.z : o * (1.0 + a.z);
  return clamp(o, 0.0, 1.0);
}
// s onto b alone, b's alpha kept: a layer working only on the layer below; s.a is its coverage.
vec4 atop(int m, vec4 b, vec4 s) {
  if (b.a <= 0.0 || s.a <= 0.0) return b;
  return vec4(mix(b.rgb, blendRgb(m, b.rgb, s.rgb), s.a), b.a);
}
// s over b, both straight alpha; s.a already carries the layer's opacity.
vec4 over(int m, vec4 b, vec4 s) {
  if (s.a <= 0.0) return b;
  float ao = s.a + b.a * (1.0 - s.a);
  if (ao <= 0.0) return vec4(0.0);
  vec3 mx = b.a > 0.0 ? blendRgb(m, b.rgb, s.rgb) : s.rgb;
  vec3 o = (s.rgb * s.a * (1.0 - b.a) + b.rgb * b.a * (1.0 - s.a) + mx * s.a * b.a) / ao;
  return vec4(o, ao);
}
`;

// A brush stroke over its layer's pixel: its paint (the brush's colour, or for a clone the layer
// itself from elsewhere) at the mask's coverage, at most the opacity.
const STROKE_GLSL = `
uniform bool uStroke;
uniform bool uClone;
uniform ivec2 uFrom;
uniform sampler2D uMask;
uniform vec4 uBrush;
uniform bool uHasSel;
uniform sampler2D uSel;
uniform vec2 uPicture;
// 0 paint, 1 dodge, 2 burn; uRange 0 shadows, 1 midtones, 2 highlights.
uniform int uTone;
uniform int uRange;
// Dodge and burn: the tones of the range moved towards white or black, as far as e (0…1).
vec3 toned(vec3 c, float e) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float w = uRange == 0 ? (1.0 - l) * (1.0 - l) : uRange == 2 ? l * l : 1.0 - (2.0 * l - 1.0) * (2.0 * l - 1.0);
  float k = clamp(e * w, 0.0, 1.0);
  return uTone == 1 ? c + (1.0 - c) * k * 0.6 : c * (1.0 - k * 0.6);
}
// The selection at a picture pixel: a hand works only inside it.
float selAt(vec2 at) { return uHasSel ? texelFetch(uSel, ivec2(clamp(at, vec2(0.0), uPicture - 1.0)), 0).r : 1.0; }
vec4 stroked(vec4 p, float m, vec4 paint) {
  // Dodge and burn: however often the stroke passes, a pixel moves at most its exposure, from where it was.
  if (uTone > 0) return vec4(toned(p.rgb, min(m, 1.0) * uBrush.a), p.a);
  return over(0, p, vec4(paint.rgb, min(m, 1.0) * uBrush.a * paint.a));
}
`;

// A layer over the backdrop, both read at this screen pixel.
const LAYER = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uBack;
uniform sampler2D uSrc;
uniform int uMode;
uniform float uOpacity;
uniform vec2 uTarget;
uniform vec3 uView;
uniform vec4 uRect;
// Where it stands (photoPlace.logic layerRows): picture → own pixels round its middle, and how
// many screen pixels one of its own pixels is, the smaller way (its edge's smoothing).
uniform vec4 uInv;
uniform vec2 uMid;
uniform float uAA;
uniform bool uHasLayerMask;
uniform sampler2D uLayerMask;
// A stroke on this layer's mask: the mask as the stroke leaves it (the merge's own arithmetic).
uniform bool uMaskStroke;
uniform bool uAdjust;
uniform sampler2D uTable;
// A hue and saturation layer: its amounts instead of a table.
uniform bool uHue;
uniform vec3 uHsl;
// Onto the layer below alone (atop).
uniform bool uClip;
out vec4 frag;
${BLEND_GLSL}
${STROKE_GLSL}
float maskAt(vec2 uv, vec2 pp) {
  float m = texture(uLayerMask, uv).r;
  if (uMaskStroke) m = mix(m, uBrush.r, min(texture(uMask, uv).r * selAt(pp), 1.0) * uBrush.a);
  return m;
}
void main() {
  vec4 d = texelFetch(uBack, ivec2(gl_FragCoord.xy), 0);
  vec2 sp = vec2(gl_FragCoord.x, uTarget.y - gl_FragCoord.y);
  vec2 pp = (sp - uView.yz) / uView.x;
  vec2 dd = pp - uMid;
  vec2 lp = vec2(dot(uInv.xy, dd), dot(uInv.zw, dd)) + uRect.zw * 0.5;
  vec2 q = abs(lp - uRect.zw * 0.5) - uRect.zw * 0.5;
  float cov = clamp(0.5 - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)) * uAA, 0.0, 1.0);
  vec2 uv = lp / uRect.zw;
  // Every texture read before any pixel leaves: a smaller level is chosen from how neighbouring
  // pixels read, which is undefined once one of them has gone (the edge of a turned layer read
  // otherwise on the screen than in a written file).
  float lm = uHasLayerMask ? maskAt(uv, pp) : 1.0;
  vec4 src = texture(uSrc, uv);
  vec4 paint = uStroke ? (uClone ? texture(uSrc, uv + vec2(uFrom) / uRect.zw) : vec4(uBrush.rgb, 1.0)) : vec4(0.0);
  float sm = uStroke ? texture(uMask, uv).r : 0.0;
  if (cov <= 0.0) { frag = d; return; }
  vec4 s;
  if (uAdjust) {
    // An adjustment layer: what is under it, through its table or turned by its amounts.
    if (uHue) {
      s = vec4(hueSat(d.rgb, uHsl), uClip ? 1.0 : d.a);
      s.a *= lm * cov * uOpacity;
      vec4 o = uClip ? atop(uMode, d, s) : over(uMode, d, s);
      frag = vec4(q8(o.r), q8(o.g), q8(o.b), q8(o.a));
      return;
    }
    vec4 d8 = floor(d * 255.0 + 0.5);
    // Each channel through its own table, then through the one for all (in alpha).
    float r1 = texelFetch(uTable, ivec2(int(d8.r), 0), 0).r;
    float g1 = texelFetch(uTable, ivec2(int(d8.g), 0), 0).g;
    float b1 = texelFetch(uTable, ivec2(int(d8.b), 0), 0).b;
    s = vec4(texelFetch(uTable, ivec2(int(floor(r1 * 255.0 + 0.5)), 0), 0).a,
      texelFetch(uTable, ivec2(int(floor(g1 * 255.0 + 0.5)), 0), 0).a,
      texelFetch(uTable, ivec2(int(floor(b1 * 255.0 + 0.5)), 0), 0).a, uClip ? 1.0 : d.a);
    s.a *= lm * cov * uOpacity;
    vec4 o = uClip ? atop(uMode, d, s) : over(uMode, d, s);
    frag = vec4(q8(o.r), q8(o.g), q8(o.b), q8(o.a));
    return;
  }
  s = src;
  if (uStroke) s = stroked(s, sm * selAt(pp), paint);
  s.a *= lm * cov * uOpacity;
  vec4 o = uClip ? atop(uMode, d, s) : over(uMode, d, s);
  frag = vec4(q8(o.r), q8(o.g), q8(o.b), q8(o.a));
}`;

// A layer with what works only on it, drawn apart, over the backdrop: as that layer goes, its
// blend and opacity.
const GROUP = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uBack;
uniform sampler2D uSrc;
uniform int uMode;
uniform float uOpacity;
out vec4 frag;
${BLEND_GLSL}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uSrc, p, 0);
  s.a *= uOpacity;
  vec4 o = over(uMode, texelFetch(uBack, p, 0), s);
  frag = vec4(q8(o.r), q8(o.g), q8(o.b), q8(o.a));
}`;

// The stroke put into its layer: the same arithmetic, pixel for pixel.
const MERGE = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform ivec2 uAt;
// Own pixels → picture round the layer's middle (photoPlace.logic layerRows): where the selection is read.
uniform vec4 uFwd;
uniform vec2 uMid;
uniform vec2 uHalf;
out vec4 frag;
${BLEND_GLSL}
${STROKE_GLSL}
void main() {
  ivec2 p = uAt + ivec2(gl_FragCoord.xy);
  vec2 own = vec2(p) + 0.5 - uHalf;
  vec2 pp = vec2(dot(uFwd.xy, own), dot(uFwd.zw, own)) + uMid;
  vec4 paint = uClone ? texelFetch(uSrc, clamp(p + uFrom, ivec2(0), textureSize(uSrc, 0) - 1), 0) : vec4(uBrush.rgb, 1.0);
  vec4 o = stroked(texelFetch(uSrc, p, 0), texelFetch(uMask, p, 0).r * selAt(pp), paint);
  frag = vec4(q8(o.r), q8(o.g), q8(o.b), q8(o.a));
}`;

// One dab of the brush into the stroke mask: coverage adds as paint does, a over what is there.
const DAB_VERTEX = `#version 300 es
layout(location=0) in vec4 dab;
uniform vec2 uSize;
out vec2 vAt;
out float vA;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec2 p = dab.xy + corner * (dab.z + 1.0);
  vAt = corner * (dab.z + 1.0) / dab.z;
  vA = dab.w;
  gl_Position = vec4(p / uSize * 2.0 - 1.0, 0.0, 1.0);
}`;
const DAB = `#version 300 es
precision highp float;
uniform float uHard;
in vec2 vAt;
in float vA;
out vec4 frag;
void main() {
  float d = length(vAt);
  float a = vA * (1.0 - smoothstep(uHard, 1.0, d));
  frag = vec4(a, 0.0, 0.0, a);
}`;

// The stroke mask as bytes, for healing on the CPU.
const MASK_OUT = `#version 300 es
precision highp float;
uniform sampler2D uMask;
uniform ivec2 uAt;
out vec4 frag;
void main() {
  frag = vec4(min(texelFetch(uMask, uAt + ivec2(gl_FragCoord.xy), 0).r, 1.0), 0.0, 0.0, 1.0);
}`;

// A layer small, for its row in the layers card.
const THUMB = `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSize;
// The part of it, in its texture's own measure (0…1).
uniform vec4 uPart;
out vec4 frag;
void main() {
  frag = texture(uSrc, uPart.xy + gl_FragCoord.xy / uSize * uPart.zw);
}`;

/** From this zoom on (3 = 300 %), pixels are drawn crisp. */
const CRISP = 3;

const PRESENT = `#version 300 es
precision highp float;
uniform sampler2D uPic;
uniform vec2 uTarget;
uniform vec3 uView;
uniform vec2 uSize;
uniform vec3 uGround;
uniform bool uHasSel;
uniform sampler2D uSel;
uniform bool uHasHover;
uniform sampler2D uHover;
uniform vec4 uHoverBox;
out vec4 frag;
float hoverAt(vec2 p) {
  vec2 t = (p - uHoverBox.xy) / uHoverBox.zw;
  if (t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) return 0.0;
  return texture(uHover, t).r;
}
float selAt(vec2 p) {
  if (p.x < 0.0 || p.y < 0.0 || p.x >= uSize.x || p.y >= uSize.y) return 0.0;
  return texelFetch(uSel, ivec2(p), 0).r;
}
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec4 c = texelFetch(uPic, ivec2(fc), 0);
  vec2 sp = vec2(fc.x, uTarget.y - fc.y);
  vec2 p = (sp - uView.yz) / uView.x;
  vec3 back = uGround;
  if (p.x >= 0.0 && p.y >= 0.0 && p.x < uSize.x && p.y < uSize.y) {
    float k = mod(floor(sp.x / 8.0) + floor(sp.y / 8.0), 2.0);
    back = mix(vec3(1.0), vec3(0.86), k);
  }
  vec3 o = mix(back, c.rgb, c.a);
  // The thing a press would take: a light tint and a two-pixel outline in the accent.
  if (uHasHover) {
    const vec3 ink = vec3(0.16, 0.45, 1.0);
    float px = 1.0 / uView.x;
    bool inside = hoverAt(p) >= 0.5;
    if (inside) o = mix(o, ink, 0.18);
    for (int k = 1; k <= 2; k++) {
      float d = float(k) * px;
      if ((hoverAt(p + vec2(d, 0.0)) >= 0.5) != inside || (hoverAt(p + vec2(0.0, d)) >= 0.5) != inside
        || (hoverAt(p - vec2(d, 0.0)) >= 0.5) != inside || (hoverAt(p - vec2(0.0, d)) >= 0.5) != inside) {
        o = ink;
        break;
      }
    }
  }
  // The selection's edge, dashed black and white (it stands still: nothing repaints for it).
  if (uHasSel) {
    float px = 1.0 / uView.x;
    bool here = selAt(p) >= 0.5;
    if ((selAt(p + vec2(px, 0.0)) >= 0.5) != here || (selAt(p + vec2(0.0, px)) >= 0.5) != here)
      o = mod(floor((sp.x + sp.y) / 4.0), 2.0) < 1.0 ? vec3(0.0) : vec3(1.0);
  }
  frag = vec4(o, 1.0);
}`;

interface Target {
  readonly fb: WebGLFramebuffer;
  readonly tex: WebGLTexture;
}

interface LayerTex {
  readonly tex: WebGLTexture;
  readonly fb: WebGLFramebuffer;
  readonly w: number;
  readonly h: number;
  /** Its smaller levels are behind its pixels. */
  stale: boolean;
}

interface Kept extends Region {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
}

/** The picture's screen on `canvas`; null where the browser has no WebGL2. */
export function createPhotoScreen(
  canvas: HTMLCanvasElement,
  ground: readonly [number, number, number],
): PhotoScreen | null {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  // A mask that adds dab over dab without banding wants 16 bits; 8 where the card cannot.
  const halfFloat = gl.getExtension("EXT_color_buffer_float") !== null;

  const program = (vertex: string, fragment: string) => {
    const make = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(sh) ?? "shader");
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, vertex));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(p) ?? "program");
    const at = new Map<string, WebGLUniformLocation | null>();
    const u = (name: string) => {
      if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name));
      return at.get(name) ?? null;
    };
    return { p, u };
  };
  const layerProg = program(FULL, LAYER);
  const mergeProg = program(FULL, MERGE);
  const dabProg = program(DAB_VERTEX, DAB);
  const presentProg = program(FULL, PRESENT);
  const maskOutProg = program(FULL, MASK_OUT);
  const thumbProg = program(FULL, THUMB);
  const groupProg = program(FULL, GROUP);
  const emptyVao = gl.createVertexArray();
  const dabVao = gl.createVertexArray();
  const dabBuf = gl.createBuffer();
  gl.bindVertexArray(dabVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dabBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.bindVertexArray(null);

  const texture = (w: number, h: number, format: number, levels = 1, nearest = false) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    return tex;
  };
  const framebuffer = (tex: WebGLTexture) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return fb;
  };
  const target = (w: number, h: number): Target => {
    const tex = texture(w, h, gl.RGBA8, 1, true);
    return { tex, fb: framebuffer(tex) };
  };
  const bind = (unit: number, tex: WebGLTexture | null) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  };
  // A rectangle from one framebuffer to another, as it is.
  const copy = (
    from: WebGLFramebuffer,
    fx: number,
    fy: number,
    to: WebGLFramebuffer,
    tx: number,
    ty: number,
    w: number,
    h: number,
  ) => {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(
      fx,
      fy,
      fx + w,
      fy + h,
      tx,
      ty,
      tx + w,
      ty + h,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  };

  const layers = new Map<number, LayerTex>();
  const kept = new Map<Region, Kept>();
  const tables = new Map<number, WebGLTexture>();
  let selection: WebGLTexture | null = null;
  let hover: {
    tex: WebGLTexture;
    side: number;
    box: { x: number; y: number; w: number; h: number };
  } | null = null;
  let order: ReadonlyArray<ScreenLayer> = [];
  let picture = { w: 1, h: 1 };
  let view: ScreenView = { scale: 1, x: 0, y: 0 };
  let ratio = 1;
  let size = { w: 1, h: 1 };
  let pair: [Target, Target] | null = null;
  let pairSize = { w: 0, h: 0 };
  // A layer and what works only on it, drawn apart (made when first needed).
  let groupPair: [Target, Target] | null = null;
  let groupSize = { w: 0, h: 0 };
  let dirty = true;
  let stroke: {
    key: number;
    brush: Brush;
    mask: WebGLTexture;
    maskFb: WebGLFramebuffer;
    /** Its smaller levels are behind its dabs. */
    maskStale: boolean;
    box: { x0: number; y0: number; x1: number; y1: number } | null;
  } | null = null;

  const targets = (w: number, h: number): [Target, Target] => {
    if (!pair || pairSize.w !== w || pairSize.h !== h) {
      for (const t of pair ?? []) {
        gl.deleteFramebuffer(t.fb);
        gl.deleteTexture(t.tex);
      }
      pair = [target(w, h), target(w, h)];
      pairSize = { w, h };
    }
    return pair;
  };
  const groupTargets = (w: number, h: number): [Target, Target] => {
    if (!groupPair || groupSize.w !== w || groupSize.h !== h) {
      for (const t of groupPair ?? []) {
        gl.deleteFramebuffer(t.fb);
        gl.deleteTexture(t.tex);
      }
      groupPair = [target(w, h), target(w, h)];
      groupSize = { w, h };
    }
    return groupPair;
  };

  const brushUniforms = (u: (n: string) => WebGLUniformLocation | null, on: boolean) => {
    gl.uniform1i(u("uStroke"), on ? 1 : 0);
    gl.uniform1i(u("uMask"), 2);
    gl.uniform1i(u("uClone"), on && stroke?.brush.from ? 1 : 0);
    gl.uniform2i(u("uFrom"), stroke?.brush.from?.dx ?? 0, stroke?.brush.from?.dy ?? 0);
    const tone = on ? stroke?.brush.tone : undefined;
    gl.uniform1i(u("uTone"), tone ? (tone.burn ? 2 : 1) : 0);
    gl.uniform1i(u("uRange"), tone ? ["shadows", "midtones", "highlights"].indexOf(tone.range) : 1);
    gl.uniform1i(u("uSel"), 3);
    gl.uniform1i(u("uHasSel"), on && selection ? 1 : 0);
    gl.uniform2f(u("uPicture"), picture.w, picture.h);
    bind(3, on ? selection : null);
    if (on && stroke) {
      const [r, g, b] = stroke.brush.color;
      gl.uniform4f(u("uBrush"), r, g, b, stroke.brush.opacity);
      bind(2, stroke.mask);
    } else bind(2, null);
  };

  // Far in, each pixel is drawn as the square it is (a cut-out's edge read true); below, smooth.
  // Nearest takes the texel that holds the point linear sampling centres on: nothing moves.
  const magnify = (unit: number, tex: WebGLTexture | null | undefined, v: ScreenView) => {
    if (!tex) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MAG_FILTER,
      v.scale >= CRISP ? gl.NEAREST : gl.LINEAR,
    );
  };

  // A layer's mask on unit 4, read as the layer is: through its smaller levels when seen smaller,
  // so the screen and a written file (where the mask is drawn as a layer) read it alike.
  const maskOf = (l: ScreenLayer, small: boolean) => {
    const m = l.mask === undefined ? undefined : layers.get(maskKey(l.mask));
    bind(4, m?.tex ?? null);
    if (!m) return undefined;
    if (m.stale && small) {
      gl.generateMipmap(gl.TEXTURE_2D);
      m.stale = false;
    }
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      small && !m.stale ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    return m.tex;
  };
  const placeUniforms = (
    u: (n: string) => WebGLUniformLocation | null,
    l: ScreenLayer,
    v: ScreenView,
  ) => {
    const rows = layerRows(l);
    gl.uniform4f(u("uRect"), l.x, l.y, l.w, l.h);
    gl.uniform4f(u("uInv"), ...rows.inv);
    gl.uniform2f(u("uMid"), ...rows.mid);
    gl.uniform1f(u("uAA"), v.scale * ownScale(l));
  };

  // One layer from `from` into `to`, as `mode` at `opacity`; `clip`: onto the layer below alone.
  const pass = (
    l: ScreenLayer,
    from: Target,
    to: Target,
    v: ScreenView,
    mode: number,
    opacity: number,
    clip: boolean,
  ): boolean => {
    const u = layerProg.u;
    if (l.adjusts) {
      const table = tables.get(l.key);
      if (!table && !l.hsl) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      bind(0, from.tex);
      bind(5, table ?? null);
      gl.uniform1i(u("uHue"), l.hsl ? 1 : 0);
      if (l.hsl) gl.uniform3f(u("uHsl"), ...l.hsl);
      const small = v.scale * ownScale(l) < 1;
      const onMask = l.mask !== undefined && stroke?.key === maskKey(l.mask);
      if (onMask && small && stroke!.maskStale) {
        gl.bindTexture(gl.TEXTURE_2D, stroke!.mask);
        gl.generateMipmap(gl.TEXTURE_2D);
        stroke!.maskStale = false;
      }
      brushUniforms(u, onMask);
      gl.uniform1i(u("uStroke"), 0);
      gl.uniform1i(u("uMaskStroke"), onMask ? 1 : 0);
      const lm = maskOf(l, small);
      gl.uniform1i(u("uHasLayerMask"), lm ? 1 : 0);
      magnify(4, lm, v);
      gl.uniform1i(u("uAdjust"), 1);
      gl.uniform1i(u("uClip"), clip ? 1 : 0);
      gl.uniform1i(u("uMode"), mode);
      gl.uniform1f(u("uOpacity"), opacity);
      placeUniforms(u, l, v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    }
    gl.uniform1i(u("uAdjust"), 0);
    const t = layers.get(l.key);
    if (!t) return false;
    // Seen smaller than its own pixels (the view, or its own scale): through its smaller levels.
    const small = v.scale * ownScale(l) < 1;
    if (t.stale && small) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      t.stale = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    bind(0, from.tex);
    bind(1, t.tex);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      small && !t.stale ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    const onMask = l.mask !== undefined && stroke?.key === maskKey(l.mask);
    const onLayer = stroke?.key === l.key;
    if ((onLayer || onMask) && small && stroke!.maskStale) {
      gl.bindTexture(gl.TEXTURE_2D, stroke!.mask);
      gl.generateMipmap(gl.TEXTURE_2D);
      stroke!.maskStale = false;
    }
    brushUniforms(u, onLayer || onMask);
    gl.uniform1i(u("uStroke"), onLayer ? 1 : 0);
    gl.uniform1i(u("uMaskStroke"), onMask ? 1 : 0);
    magnify(1, t.tex, v);
    if (onLayer || onMask) magnify(2, stroke!.mask, v);
    if (onLayer || onMask)
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      );
    const lm = maskOf(l, small);
    gl.uniform1i(u("uHasLayerMask"), lm ? 1 : 0);
    magnify(4, lm, v);
    gl.uniform1i(u("uClip"), clip ? 1 : 0);
    gl.uniform1i(u("uMode"), mode);
    gl.uniform1f(u("uOpacity"), opacity);
    placeUniforms(u, l, v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };

  // Composes the layers into a target of w × h seen through `v`; only inside `clip` (the picture's place).
  const compose = (w: number, h: number, v: ScreenView, clip: [number, number, number, number]) => {
    let [cur, next] = targets(w, h);
    gl.viewport(0, 0, w, h);
    // Both wiped: each layer draws only inside the clip, so whichever ends up the result must hold
    // nothing outside it (one layer ends in the second target, and it held the last frame).
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    for (const t of [cur, next]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(clip[0], clip[1], clip[2], clip[3]);
    const uniforms = () => {
      gl.useProgram(layerProg.p);
      const u = layerProg.u;
      gl.uniform1i(u("uBack"), 0);
      gl.uniform1i(u("uSrc"), 1);
      gl.uniform1i(u("uLayerMask"), 4);
      gl.uniform2f(u("uTarget"), w, h);
      gl.uniform3f(u("uView"), v.scale, v.x, v.y);
      gl.uniform1i(u("uTable"), 5);
    };
    uniforms();
    for (let i = 0; i < order.length; i++) {
      const l = order[i]!;
      // What works only on this layer follows it in the list; drawn with it, or not at all.
      let end = i + 1;
      while (order[end]?.clip) end++;
      const on = order
        .slice(i + 1, end)
        .filter((c) => c.visible && c.opacity > 0 && (!c.adjusts || c.hsl || tables.has(c.key)));
      const at = i;
      i = end - 1;
      if (l.clip || !l.visible || l.opacity <= 0) continue;
      if (on.length === 0) {
        if (pass(l, cur, next, v, modeOf(l.blend), l.opacity, false)) [cur, next] = [next, cur];
        continue;
      }
      // Drawn apart over nothing, what works on it drawn onto it, then the two onto the picture.
      let [gc, gn] = groupTargets(w, h);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gc.fb);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      if (!pass(order[at]!, gc, gn, v, 0, 1, false)) continue;
      [gc, gn] = [gn, gc];
      for (const c of on)
        if (pass(c, gc, gn, v, modeOf(c.blend), c.opacity, true)) [gc, gn] = [gn, gc];
      gl.useProgram(groupProg.p);
      gl.uniform1i(groupProg.u("uBack"), 0);
      gl.uniform1i(groupProg.u("uSrc"), 1);
      gl.uniform1i(groupProg.u("uMode"), modeOf(l.blend));
      gl.uniform1f(groupProg.u("uOpacity"), l.opacity);
      gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
      bind(0, cur.tex);
      bind(1, gc.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [cur, next] = [next, cur];
      uniforms();
    }
    gl.disable(gl.SCISSOR_TEST);
    return cur;
  };

  const clipOf = (w: number, h: number, v: ScreenView): [number, number, number, number] => {
    const x0 = Math.max(0, Math.floor(v.x));
    const x1 = Math.min(w, Math.ceil(v.x + picture.w * v.scale));
    const y0 = Math.max(0, Math.floor(v.y));
    const y1 = Math.min(h, Math.ceil(v.y + picture.h * v.scale));
    // The scissor counts from the bottom.
    return [x0, h - y1, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
  };

  // A layer drawn small through its smaller levels, read out top row first.
  const shrink = (t: LayerTex, w: number, h: number): Uint8Array => {
    if (t.stale) {
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      t.stale = false;
    }
    const small = target(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb);
    gl.viewport(0, 0, w, h);
    gl.useProgram(thumbProg.p);
    gl.uniform1i(thumbProg.u("uSrc"), 1);
    gl.uniform2f(thumbProg.u("uSize"), w, h);
    gl.uniform4f(thumbProg.u("uPart"), 0, 0, 1, 1);
    bind(1, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = new Uint8Array(w * h * 4);
    // The small target's rows run from the layer's top, as the layer's own do.
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.deleteFramebuffer(small.fb);
    gl.deleteTexture(small.tex);
    dirty = true;
    return pixels;
  };

  // A target's pixels into a buffer on the card, read once the card says it is done: no stall.
  const readLater = (fb: WebGLFramebuffer, w: number, h: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return async () => {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl.flush();
      for (;;) {
        await new Promise((done) => setTimeout(done, 16));
        const state = gl.clientWaitSync(fence, 0, 0);
        if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) break;
      }
      gl.deleteSync(fence);
      const pixels = new Uint8Array(w * h * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(buf);
      return pixels;
    };
  };

  const keep = (key: number, x: number, y: number, w: number, h: number): Kept | null => {
    const t = layers.get(key);
    if (!t || w <= 0 || h <= 0) return null;
    const tex = texture(w, h, gl.RGBA8, 1, true);
    const fb = framebuffer(tex);
    copy(t.fb, x, y, fb, 0, 0, w, h);
    const k: Kept = { key, x, y, w, h, bytes: w * h * 4, tex, fb };
    kept.set(k, k);
    return k;
  };

  return {
    setPicture(w, h) {
      if (w > maxSize || h > maxSize) throw new Error(`over ${maxSize} px a side`);
      picture = { w, h };
      dirty = true;
    },
    putLayer(key, w, h, pixels) {
      if (w > maxSize || h > maxSize) throw new Error(`over ${maxSize} px a side`);
      const old = layers.get(key);
      if (old) {
        gl.deleteTexture(old.tex);
        gl.deleteFramebuffer(old.fb);
      }
      const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      const tex = texture(w, h, gl.RGBA8, levels);
      if (pixels instanceof Uint8Array)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      else if (pixels) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      layers.set(key, { tex, fb: framebuffer(tex), w, h, stale: true });
      dirty = true;
    },
    dropLayer(key) {
      const t = layers.get(key);
      if (!t) return;
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
      layers.delete(key);
      dirty = true;
    },
    setLayers(next) {
      order = next;
      dirty = true;
    },
    setView(next) {
      view = next;
      dirty = true;
    },
    resize(w, h, r) {
      ratio = r;
      size = { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
      canvas.width = size.w;
      canvas.height = size.h;
      dirty = true;
    },
    strokeBegin(key, brush) {
      const t = layers.get(key);
      if (!t) return;
      if (stroke && (stroke.key !== key || !stroke.mask)) this.strokeEnd();
      const mask = texture(
        t.w,
        t.h,
        halfFloat ? gl.R16F : gl.R8,
        Math.floor(Math.log2(Math.max(t.w, t.h))) + 1,
        false,
      );
      const maskFb = framebuffer(mask);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      stroke = { key, brush, mask, maskFb, maskStale: true, box: null };
    },
    strokeDabs(dabs) {
      const t = stroke && layers.get(stroke.key);
      if (!stroke || !t || dabs.length === 0) return;
      const data = new Float32Array(dabs.length * 4);
      dabs.forEach((d, i) => data.set([d.x, d.y, d.r, d.a], i * 4));
      gl.bindFramebuffer(gl.FRAMEBUFFER, stroke.maskFb);
      gl.viewport(0, 0, t.w, t.h);
      gl.useProgram(dabProg.p);
      gl.uniform2f(dabProg.u("uSize"), t.w, t.h);
      gl.uniform1f(dabProg.u("uHard"), Math.min(0.99, stroke.brush.hardness));
      gl.bindVertexArray(dabVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dabBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dabs.length);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
      const b = dabsBox(dabs)!;
      stroke.maskStale = true;
      const s = stroke.box;
      stroke.box = s
        ? {
            x0: Math.min(s.x0, b.x0),
            y0: Math.min(s.y0, b.y0),
            x1: Math.max(s.x1, b.x1),
            y1: Math.max(s.y1, b.y1),
          }
        : b;
      dirty = true;
    },
    strokeTake(pad) {
      const s = stroke;
      stroke = null;
      dirty = true;
      if (!s) return null;
      const t = layers.get(s.key);
      let taken: Taken | null = null;
      if (t && s.box) {
        const x0 = Math.max(0, s.box.x0 - pad);
        const y0 = Math.max(0, s.box.y0 - pad);
        const w = Math.min(t.w, s.box.x1 + pad) - x0;
        const h = Math.min(t.h, s.box.y1 + pad) - y0;
        if (w <= 0 || h <= 0) {
          // The stroke fell off the layer: nothing to take.
          gl.deleteFramebuffer(s.maskFb);
          gl.deleteTexture(s.mask);
          return null;
        }
        const pixels = new Uint8Array(w * h * 4);
        // A layer's framebuffer rows are its rows from the top, so this reads top first.
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
        gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const scratch = target(w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, scratch.fb);
        gl.viewport(0, 0, w, h);
        gl.useProgram(maskOutProg.p);
        gl.uniform1i(maskOutProg.u("uMask"), 2);
        gl.uniform2i(maskOutProg.u("uAt"), x0, y0);
        bind(2, s.mask);
        gl.bindVertexArray(emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const raw = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
        const mask = new Uint8Array(w * h);
        for (let i = 0; i < mask.length; i++) mask[i] = raw[i * 4]!;
        gl.deleteFramebuffer(scratch.fb);
        gl.deleteTexture(scratch.tex);
        taken = { key: s.key, x: x0, y: y0, w, h, pixels, mask };
      }
      gl.deleteFramebuffer(s.maskFb);
      gl.deleteTexture(s.mask);
      return taken;
    },
    readRegion(key, x, y, w, h) {
      const t = layers.get(key);
      if (!t) return null;
      const pixels = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    },
    putPixels(key, x, y, w, h, pixels) {
      const t = layers.get(key);
      if (!t) return null;
      const region = keep(key, x, y, w, h);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      t.stale = true;
      dirty = true;
      return region;
    },
    strokeEnd() {
      const s = stroke;
      stroke = null;
      if (!s) return null;
      const t = layers.get(s.key);
      let region: Region | null = null;
      if (t && s.box) {
        const x0 = Math.max(0, s.box.x0);
        const y0 = Math.max(0, s.box.y0);
        const w = Math.min(t.w, s.box.x1) - x0;
        const h = Math.min(t.h, s.box.y1) - y0;
        // In the layer's texture rows run from its top, as they were put in; the box too.
        region = keep(s.key, x0, y0, w, h);
        if (region) {
          const scratch = target(w, h);
          gl.bindFramebuffer(gl.FRAMEBUFFER, scratch.fb);
          gl.viewport(0, 0, w, h);
          gl.useProgram(mergeProg.p);
          gl.uniform1i(mergeProg.u("uSrc"), 1);
          gl.uniform2i(mergeProg.u("uAt"), x0, y0);
          const lay = order.find(
            (l) => l.key === s.key || (l.mask !== undefined && maskKey(l.mask) === s.key),
          );
          const rows = layerRows(lay ?? { x: 0, y: 0, w: t.w, h: t.h });
          gl.uniform4f(mergeProg.u("uFwd"), ...rows.fwd);
          gl.uniform2f(mergeProg.u("uMid"), ...rows.mid);
          gl.uniform2f(mergeProg.u("uHalf"), t.w / 2, t.h / 2);
          bind(1, t.tex);
          stroke = s;
          brushUniforms(mergeProg.u, true);
          stroke = null;
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          copy(scratch.fb, 0, 0, t.fb, x0, y0, w, h);
          gl.deleteFramebuffer(scratch.fb);
          gl.deleteTexture(scratch.tex);
          t.stale = true;
        }
      }
      gl.deleteFramebuffer(s.maskFb);
      gl.deleteTexture(s.mask);
      dirty = true;
      return region;
    },
    swap(region) {
      const k = kept.get(region);
      const t = layers.get(region.key);
      if (!k || !t) return;
      const now = target(k.w, k.h);
      copy(t.fb, k.x, k.y, now.fb, 0, 0, k.w, k.h);
      copy(k.fb, 0, 0, t.fb, k.x, k.y, k.w, k.h);
      gl.deleteFramebuffer(k.fb);
      gl.deleteTexture(k.tex);
      k.tex = now.tex;
      k.fb = now.fb;
      t.stale = true;
      dirty = true;
    },
    forget(region) {
      const k = kept.get(region);
      if (!k) return;
      gl.deleteFramebuffer(k.fb);
      gl.deleteTexture(k.tex);
      kept.delete(region);
    },
    draw() {
      if (!dirty) return 0;
      dirty = false;
      const t0 = performance.now();
      const v = { scale: view.scale * ratio, x: view.x * ratio, y: view.y * ratio };
      gl.bindVertexArray(emptyVao);
      const pic = compose(size.w, size.h, v, clipOf(size.w, size.h, v));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, size.w, size.h);
      gl.useProgram(presentProg.p);
      const u = presentProg.u;
      gl.uniform1i(u("uPic"), 0);
      gl.uniform2f(u("uTarget"), size.w, size.h);
      gl.uniform3f(u("uView"), v.scale, v.x, v.y);
      gl.uniform2f(u("uSize"), picture.w, picture.h);
      gl.uniform3f(u("uGround"), ground[0], ground[1], ground[2]);
      gl.uniform1i(u("uSel"), 3);
      gl.uniform1i(u("uHasSel"), selection ? 1 : 0);
      bind(3, selection);
      gl.uniform1i(u("uHover"), 4);
      gl.uniform1i(u("uHasHover"), hover ? 1 : 0);
      if (hover) gl.uniform4f(u("uHoverBox"), hover.box.x, hover.box.y, hover.box.w, hover.box.h);
      bind(4, hover?.tex ?? null);
      bind(0, pic.tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return performance.now() - t0;
    },
    putSelection(mask) {
      if (selection) gl.deleteTexture(selection);
      selection = null;
      if (mask) {
        selection = texture(picture.w, picture.h, gl.R8, 1, true);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          picture.w,
          picture.h,
          gl.RED,
          gl.UNSIGNED_BYTE,
          mask,
        );
      }
      dirty = true;
    },
    putHover(mask, side = 0, box = { x: 0, y: 0, w: 1, h: 1 }) {
      if (!mask) {
        if (hover) gl.deleteTexture(hover.tex);
        hover = null;
        dirty = true;
        return;
      }
      if (!hover || hover.side !== side) {
        if (hover) gl.deleteTexture(hover.tex);
        hover = { tex: texture(side, side, gl.R8, 1, false)!, side, box };
      }
      hover.box = box;
      gl.bindTexture(gl.TEXTURE_2D, hover.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RED, gl.UNSIGNED_BYTE, mask);
      dirty = true;
    },
    putMask(id, w, h, mask) {
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < mask.length; i++) {
        const v = mask[i]!;
        rgba[i * 4] = v;
        rgba[i * 4 + 1] = v;
        rgba[i * 4 + 2] = v;
        rgba[i * 4 + 3] = 255;
      }
      this.putLayer(maskKey(id), w, h, rgba);
    },
    putTable(key, table) {
      let tex = tables.get(key);
      if (!tex) {
        tex = texture(256, 1, gl.RGBA8, 1, true);
        tables.set(key, tex);
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, table);
      dirty = true;
    },
    readLayer(key) {
      const t = layers.get(key);
      if (!t) return null;
      const pixels = new Uint8Array(t.w * t.h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return { w: t.w, h: t.h, pixels };
    },
    squeeze(key, w, h) {
      const t = layers.get(key);
      if (!t) return null;
      return shrink(t, w, h);
    },
    async thumbnail(key, side, part) {
      const t = layers.get(key);
      if (!t) return null;
      const box = part ?? { x: 0, y: 0, w: t.w, h: t.h };
      const k = Math.min(1, side / Math.max(box.w, box.h));
      const w = Math.max(1, Math.round(box.w * k));
      const h = Math.max(1, Math.round(box.h * k));
      if (t.stale) {
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        t.stale = false;
      }
      const small = target(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, small.fb);
      gl.viewport(0, 0, w, h);
      gl.useProgram(thumbProg.p);
      gl.uniform1i(thumbProg.u("uSrc"), 1);
      gl.uniform2f(thumbProg.u("uSize"), w, h);
      gl.uniform4f(thumbProg.u("uPart"), box.x / t.w, box.y / t.h, box.w / t.w, box.h / t.h);
      bind(1, t.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Into a buffer on the card, read once the card says it is done: no stall.
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl.flush();
      gl.deleteFramebuffer(small.fb);
      gl.deleteTexture(small.tex);
      dirty = true;
      for (;;) {
        await new Promise((done) => setTimeout(done, 16));
        const state = gl.clientWaitSync(fence, 0, 0);
        if (state === gl.ALREADY_SIGNALED || state === gl.CONDITION_SATISFIED) break;
      }
      gl.deleteSync(fence);
      const pixels = new Uint8Array(w * h * 4);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(buf);
      return { w, h, pixels };
    },
    async under(key, side) {
      const i = order.findIndex((l) => l.key === key);
      const layer = order[i];
      if (!layer) return null;
      let from = 0;
      if (layer.clip) {
        from = i - 1;
        while (from > 0 && order[from]!.clip) from--;
      }
      const k = Math.min(1, side / Math.max(picture.w, picture.h));
      const w = Math.max(1, Math.round(picture.w * k));
      const h = Math.max(1, Math.round(picture.h * k));
      const v = { scale: k, x: 0, y: 0 };
      const was = order;
      gl.bindVertexArray(emptyVao);
      // The rows of what is read run from the bottom: turned when they come.
      order = was.slice(from, i);
      const below = readLater(compose(w, h, v, [0, 0, w, h]).fb, w, h);
      let mask: (() => Promise<Uint8Array>) | null = null;
      if (layer.mask !== undefined) {
        order = [
          {
            ...layer,
            key: maskKey(layer.mask),
            visible: true,
            opacity: 1,
            blend: "normal",
            mask: undefined,
            clip: false,
            adjusts: undefined,
          },
        ];
        mask = readLater(compose(w, h, v, [0, 0, w, h]).fb, w, h);
      }
      order = was;
      dirty = true;
      const flip = (raw: Uint8Array) => {
        const out = new Uint8Array(raw.length);
        for (let y = 0; y < h; y++)
          out.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        return out;
      };
      const pixels = flip(await below());
      const m = mask ? flip(await mask()) : null;
      const weight = m
        ? Uint8Array.from({ length: w * h }, (_, j) =>
            Math.round((m[j * 4]! * m[j * 4 + 3]!) / 255),
          )
        : null;
      return { w, h, pixels, weight };
    },
    placed(layer) {
      const t = layers.get(layer.key);
      if (!t) return null;
      const b = boundsIn(layer, { x: 0, y: 0, w: t.w, h: t.h });
      if (b.w > maxSize || b.h > maxSize || b.w <= 0 || b.h <= 0) return null;
      // Drawn alone through the same arithmetic as the screen, over nothing.
      const was = order;
      // Its pixels as pixels: a mask's surface placed as its layer of light is, too.
      order = [
        {
          ...layer,
          visible: true,
          opacity: 1,
          blend: "normal",
          mask: undefined,
          clip: false,
          adjusts: undefined,
        },
      ];
      gl.bindVertexArray(emptyVao);
      const out = compose(b.w, b.h, { scale: 1, x: -b.x, y: -b.y }, [0, 0, b.w, b.h]);
      order = was;
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb);
      const raw = new Uint8Array(b.w * b.h * 4);
      gl.readPixels(0, 0, b.w, b.h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      const pixels = new Uint8Array(b.w * b.h * 4);
      for (let y = 0; y < b.h; y++)
        pixels.set(raw.subarray((b.h - 1 - y) * b.w * 4, (b.h - y) * b.w * 4), y * b.w * 4);
      dirty = true;
      return { ...b, pixels };
    },
    readPicture() {
      const { w, h } = picture;
      gl.bindVertexArray(emptyVao);
      const pic = compose(w, h, { scale: 1, x: 0, y: 0 }, [0, 0, w, h]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pic.fb);
      const raw = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++)
        out.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      dirty = true;
      return out;
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
