/**
 * Mate's own shaders, written for it: a person picks one as a fill and it is copied into the design
 * as `shaders/<id>.glsl`, where anyone may change it. Each names itself, its feel (the gallery's
 * group) and its inputs in its first lines; colours start from the design's own variables where a
 * style has them.
 */
import { readCodeHead } from "./code.ts";

export interface GalleryShader {
  readonly id: string;
  readonly name: string;
  readonly feel: string;
  /** The file's whole text. */
  readonly text: string;
}

/** The gallery's groups, in the order they show. */
export const SHADER_FEELS = ["calm", "organic", "bold", "technical", "retro", "light"] as const;

const SOURCES: Readonly<Record<string, string>> = {
  aurora: `// @name Aurora
// @feel calm
// @input speed number 0.4 0..2 Speed
// @input sky color var(--color-ink, #060b1a) Sky
// @input glow color var(--color-brand, #3ee6b0) Light
// @input haze color #6a5cff Haze
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec3 col = sky.rgb * (0.55 + 0.7 * uv.y);
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float x = p.x * (1.1 + 0.35 * f) + t * (0.12 + 0.05 * f) + f * 1.7;
    float y = 0.42 - 0.3 * fbm(vec2(x, t * 0.15 + f)) + 0.07 * f;
    float d = uv.y - y;
    float body = d < 0.0 ? exp(d * 5.0) : exp(-d * 24.0);
    float streak = 0.5 + 0.5 * noise(vec2(x * 11.0, t * 0.5 + f));
    vec3 tint = mix(glow.rgb, haze.rgb, clamp(f * 0.35 - d * 1.5, 0.0, 1.0));
    col += tint * body * streak * (0.6 - 0.13 * f);
  }
  vec2 star = floor(uv * u_size / 2.0);
  col += step(0.9975, hash(star)) * (1.0 - uv.y) * 0.7;
  fragColor = vec4(col, 1.0);
}
`,
  mist: `// @name Mist
// @feel calm
// @input speed number 0.3 0..2 Speed
// @input deep color var(--color-ink, #1d2433) Deep
// @input light color var(--color-paper, #e9edf2) Light
void main() {
  vec2 p = centered() * 2.2;
  float t = u_time * speed;
  float a = fbm(p + vec2(t * 0.25, -t * 0.08));
  float b = fbm(p * 1.7 + vec2(-t * 0.18, t * 0.05) + a * 1.4);
  float m = smoothstep(0.2, 0.9, b * 0.85 + uv.y * 0.4);
  fragColor = vec4(mix(light.rgb, deep.rgb, m), 1.0);
}
`,
  dusk: `// @name Dusk
// @feel calm
// @input speed number 0.2 0..2 Speed
// @input top color var(--color-ink, #1b1f4b) Top
// @input horizon color var(--color-brand, #ff8a5c) Horizon
// @input sun color #ffd9a0 Sun
void main() {
  float t = u_time * speed;
  vec2 p = centered();
  vec2 at = vec2(0.25 * sin(t * 0.3), 0.18 + 0.04 * sin(t * 0.5));
  vec3 col = mix(top.rgb, horizon.rgb, smoothstep(-0.5, 0.35, p.y));
  float d = length(p - at);
  col += sun.rgb * (exp(-d * 9.0) * 0.9 + exp(-d * 2.5) * 0.25);
  col += (fbm(vec2(p.x * 1.5 + t * 0.1, p.y * 6.0)) - 0.5) * 0.07;
  fragColor = vec4(col, 1.0);
}
`,
  breathe: `// @name Breathe
// @feel calm
// @input speed number 0.5 0..2 Speed
// @input ground color var(--color-paper, #f6f2ec) Ground
// @input first color var(--color-brand, #ff7a59) First
// @input second color #7aa2ff Second
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec3 col = ground.rgb;
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec2 at = 0.36 * vec2(sin(t * (0.31 + 0.07 * f) + f * 2.1) * aspect(), cos(t * (0.27 + 0.05 * f) + f * 1.3));
    float r = 0.3 + 0.07 * sin(t * 0.9 + f);
    float w = exp(-pow(length(p - at) / r, 2.0));
    col = mix(col, mod(f, 2.0) < 1.0 ? first.rgb : second.rgb, w * 0.55);
  }
  fragColor = vec4(col, 1.0);
}
`,
  "window-light": `// @name Window light
// @feel calm
// @input speed number 0.15 0..1 Speed
// @input wall color var(--color-paper, #efe9df) Wall
// @input sun color #fff1cf Light
// @input shade color var(--color-muted, #8a8172) Shade
void main() {
  float t = u_time * speed;
  vec2 p = uv * vec2(aspect(), 1.0);
  // The window's panes, thrown across the wall at a slant, edges soft as a far window casts them.
  vec2 q = rot(-0.5) * (p - vec2(0.35 * aspect() + 0.05 * sin(t * 0.4), 0.15));
  q.y *= 0.8;
  vec2 pane = abs(fract(q * vec2(3.2, 2.4)) - 0.5);
  float frame = smoothstep(0.43, 0.36, max(pane.x, pane.y));
  float inside = smoothstep(0.6, 0.45, abs(q.x - 0.15)) * smoothstep(0.75, 0.55, abs(q.y - 0.1));
  float leaves = 0.75 + 0.25 * fbm(q * 5.0 + vec2(t * 0.6, t * 0.2));
  float light = frame * inside * leaves;
  vec3 col = mix(wall.rgb * mix(vec3(1.0), shade.rgb / max(wall.rgb, vec3(0.01)), 0.25), sun.rgb, light * 0.55);
  col *= 0.94 + 0.06 * fbm(uv * u_size / 90.0);
  float mote = step(0.9985, hash(floor(uv * u_size / 3.0 + vec2(0.0, t * 6.0)))) * light;
  fragColor = vec4(col + mote * 0.25, 1.0);
}
`,
  tide: `// @name Tide
// @feel calm
// @input speed number 0.5 0..2 Speed
// @input layers number 6 2..12 Layers
// @input foam color var(--color-paper, #cdeefc) Foam
// @input sea color var(--color-brand, #0f3b57) Sea
void main() {
  float t = u_time * speed;
  float n = floor(layers);
  float edge = 1.0 / u_size.y;
  vec3 col = foam.rgb;
  for (int i = 0; i < 12; i++) {
    float f = float(i);
    if (f >= n) break;
    float y = (f + 1.0) / (n + 1.0)
      + 0.03 * sin(uv.x * aspect() * (5.0 + f) + t * (1.0 + 0.2 * f) + f)
      + 0.02 * noise(vec2(uv.x * 4.0 + t * 0.3, f));
    col = mix(col, mix(foam.rgb, sea.rgb, (f + 1.0) / n), smoothstep(y - edge, y + edge, uv.y));
  }
  fragColor = vec4(col, 1.0);
}
`,
  marble: `// @name Marble
// @feel organic
// @input speed number 0.15 0..1 Speed
// @input stone color var(--color-paper, #f4f1ec) Stone
// @input vein color var(--color-ink, #3a3d46) Vein
// @input gold color var(--color-brand, #c8a15a) Gold
void main() {
  vec2 p = centered() * 2.5;
  float t = u_time * speed;
  vec2 q = vec2(fbm(p + t * 0.2), fbm(p + vec2(5.2, 1.3) - t * 0.15));
  float n = fbm(p + 2.5 * q);
  float main_ = 1.0 - smoothstep(0.0, 0.12, abs(sin((p.x + p.y) * 2.0 + n * 7.0)));
  float fine = 1.0 - smoothstep(0.0, 0.04, abs(sin(p.x * 3.0 - p.y * 1.5 + n * 11.0)));
  vec3 col = stone.rgb * (0.92 + 0.08 * n);
  col = mix(col, vein.rgb, main_ * 0.85);
  col = mix(col, gold.rgb, fine * 0.5);
  fragColor = vec4(col, 1.0);
}
`,
  ink: `// @name Ink
// @feel organic
// @input speed number 0.35 0..2 Speed
// @input water color var(--color-paper, #f3efe6) Water
// @input pigment color var(--color-ink, #1a2340) Ink
void main() {
  vec2 p = centered() * 1.8;
  float t = u_time * speed;
  vec2 w = vec2(fbm(p * 1.4 + t * 0.15), fbm(p * 1.4 - t * 0.12 + 7.0));
  float d = length(p + (w - 0.5) * 1.1);
  float spread = 0.55 + 0.12 * sin(t * 0.4);
  float body = smoothstep(spread, spread - 0.35, d);
  float rim = smoothstep(0.06, 0.0, abs(d - spread + 0.05)) * 0.35;
  float wisps = smoothstep(0.55, 0.75, fbm(p * 3.0 + w * 2.0 - t * 0.2)) * smoothstep(spread + 0.4, spread, d);
  fragColor = vec4(mix(water.rgb, pigment.rgb, clamp(body * 0.85 + rim + wisps * 0.5, 0.0, 1.0)), 1.0);
}
`,
  lava: `// @name Lava lamp
// @feel organic
// @input speed number 0.5 0..2 Speed
// @input ground color var(--color-ink, #2a0b2e) Ground
// @input hot color var(--color-brand, #ff5a36) Hot
// @input warm color #ffb347 Warm
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float field = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    vec2 at = vec2(0.36 * aspect() * sin(t * (0.21 + 0.05 * f) + f * 1.9), 0.42 * sin(t * (0.17 + 0.04 * f) + f * 2.7));
    float r = 0.11 + 0.05 * hash(vec2(f, 3.0));
    vec2 d = p - at;
    field += r * r / max(dot(d, d), 1e-4);
  }
  float blob = smoothstep(0.9, 1.1, field);
  vec3 col = mix(ground.rgb, mix(hot.rgb, warm.rgb, clamp(field - 1.0, 0.0, 1.0)), blob);
  col += hot.rgb * 0.18 * smoothstep(0.3, 0.9, field) * (1.0 - blob);
  fragColor = vec4(col, 1.0);
}
`,
  terrazzo: `// @name Terrazzo
// @feel organic
// @input count number 9 3..30 Across
// @input ground color var(--color-surface, #ece6dc) Ground
// @input first color var(--color-brand, #c4553b) First chips
// @input second color var(--color-ink, #2b2a28) Second chips
// @input third color var(--color-muted, #b9a98f) Third chips
void main() {
  vec2 p = uv * vec2(aspect(), 1.0) * count;
  vec3 col = ground.rgb * (0.96 + 0.04 * noise(p * 6.0));
  for (int layer = 0; layer < 3; layer++) {
    float f = float(layer);
    vec2 q = p * (1.0 + f * 0.9) + f * 13.1;
    vec2 i = floor(q);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 id = i + vec2(x, y);
      vec2 h = hash2(id + f * 7.0);
      if (h.x > 0.55 - f * 0.12) continue;
      vec2 c = id + 0.2 + 0.6 * h;
      vec2 d = rot(h.y * TAU) * (q - c);
      d.x *= 0.7 + h.x;
      float r = (0.16 - f * 0.04) * (0.6 + h.y);
      float chip = 1.0 - smoothstep(r - fwidth(q.x) * 1.2, r, max(abs(d.x), abs(d.y)) + 0.35 * min(abs(d.x), abs(d.y)));
      float pick = hash(id + 3.3);
      vec3 tone = pick < 0.4 ? first.rgb : pick < 0.7 ? second.rgb : third.rgb;
      col = mix(col, tone, chip);
    }
  }
  fragColor = vec4(col, 1.0);
}
`,
  paper: `// @name Paper
// @feel calm
// @input grain number 0.5 0..1 Grain
// @input paper color var(--color-paper, #f4efe6) Paper
// @input fibre color var(--color-muted, #8d8274) Fibre
void main() {
  vec2 px = uv * u_size;
  float cloud = fbm(px / 160.0);
  vec3 col = paper.rgb * (0.97 + 0.05 * cloud);
  // Fibres: short strokes along the paper's grain, few and faint.
  vec2 q = rot(0.35) * px / vec2(38.0, 3.0);
  float strand = smoothstep(0.82, 0.95, noise(q)) * smoothstep(0.4, 0.7, noise(px / 22.0));
  col = mix(col, fibre.rgb, strand * 0.12);
  col += (hash(floor(px)) - 0.5) * 0.06 * grain;
  fragColor = vec4(col, 1.0);
}
`,
  topography: `// @name Topography
// @feel organic
// @input speed number 0.2 0..2 Speed
// @input lines number 14 4..40 Lines
// @input ground color var(--color-paper, #f5f1e8) Ground
// @input ink color var(--color-ink, #4a4237) Lines
void main() {
  vec2 p = centered() * 2.0;
  float v = fbm(p + vec2(u_time * speed * 0.1, 0.0)) * lines;
  float near = 0.5 - abs(fract(v) - 0.5);
  float w = fwidth(v);
  float major = mod(floor(v + 0.5), 5.0) < 0.5 ? 1.8 : 1.0;
  float contour = 1.0 - smoothstep(0.0, w * major, near);
  fragColor = vec4(mix(ground.rgb, ink.rgb, contour * (major > 1.0 ? 0.9 : 0.55)), 1.0);
}
`,
  ripple: `// @name Ripple
// @feel organic
// @input speed number 0.6 0..2 Speed
// @input water color var(--color-brand, #0c5a73) Water
// @input light color #a8f0ff Light
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    vec2 at = 0.3 * vec2(sin(f * 2.4 + 1.0) * aspect(), cos(f * 1.7));
    float d = length(p - at);
    h += sin(d * 40.0 - t * 4.0 - f * 2.0) * exp(-d * 3.0);
  }
  vec3 col = mix(water.rgb, light.rgb, smoothstep(0.4, 1.2, h));
  fragColor = vec4(col * (0.85 + 0.15 * h), 1.0);
}
`,
  flow: `// @name Flow
// @feel bold
// @input speed number 0.3 0..2 Speed
// @input a color var(--color-brand, #ff5f6d) Top left
// @input b color var(--color-surface, #ffc371) Top right
// @input c color var(--color-paper, #47c9ff) Bottom left
// @input d color #7b5cff Bottom right
void main() {
  float t = u_time * speed;
  vec2 p = uv + 0.12 * vec2(sin(uv.y * 3.0 + t), cos(uv.x * 3.0 - t * 0.8));
  p += 0.1 * (vec2(fbm(uv * 3.0 + t * 0.2), fbm(uv * 3.0 - t * 0.2 + 4.0)) - 0.5);
  vec3 upper = mix(a.rgb, b.rgb, smoothstep(0.0, 1.0, p.x));
  vec3 lower = mix(c.rgb, d.rgb, smoothstep(0.0, 1.0, p.x));
  fragColor = vec4(mix(upper, lower, smoothstep(0.0, 1.0, p.y)), 1.0);
}
`,
  sunburst: `// @name Sunburst
// @feel bold
// @input speed number 0.15 0..2 Speed
// @input rays number 16 4..48 Rays
// @input first color var(--color-brand, #ff4d2e) First
// @input second color var(--color-paper, #ffb000) Second
void main() {
  vec2 p = centered() + vec2(0.0, 0.35);
  float a = atan(p.y, p.x) + u_time * speed;
  float x = sin(a * floor(rays));
  float s = clamp(0.5 + x / (2.0 * fwidth(x) + 1e-4), 0.0, 1.0);
  vec3 col = mix(first.rgb, second.rgb, s);
  fragColor = vec4(col * (1.0 - 0.35 * smoothstep(0.2, 1.4, length(p))), 1.0);
}
`,
  stripes: `// @name Stripes
// @feel bold
// @input speed number 0.5 0..2 Speed
// @input band number 24 4..120 Width
// @input tilt number 35 -90..90 Angle
// @input first color var(--color-ink, #111111) First
// @input second color var(--color-brand, #ffd400) Second
void main() {
  float a = radians(tilt);
  float x = dot(uv * u_size, vec2(cos(a), sin(a))) / band - u_time * speed;
  float v = sin(x * PI);
  float s = clamp(0.5 + v / (2.0 * fwidth(v) + 1e-4), 0.0, 1.0);
  fragColor = vec4(mix(first.rgb, second.rgb, s), 1.0);
}
`,
  halftone: `// @name Halftone
// @feel bold
// @input speed number 0.4 0..2 Speed
// @input dots number 60 10..200 Across
// @input paper color var(--color-paper, #f7f3ea) Paper
// @input ink color var(--color-brand, #e4004f) Ink
void main() {
  float t = u_time * speed;
  vec2 g = rot(0.785) * vec2(uv.x * dots, uv.y * dots / aspect());
  vec2 at = floor(g) + 0.5;
  vec2 back = rot(-0.785) * at;
  vec2 place = vec2(back.x / dots, back.y * aspect() / dots);
  float tone = fbm(place * 2.5 + vec2(t * 0.2, -t * 0.1));
  float r = sqrt(clamp(tone * 1.3 - 0.15, 0.0, 1.0)) * 0.7;
  float d = length(g - at);
  float aa = fwidth(d);
  fragColor = vec4(mix(paper.rgb, ink.rgb, 1.0 - smoothstep(r - aa, r + aa, d)), 1.0);
}
`,
  frosted: `// @name Frosted glass
// @feel light
// @input speed number 0.25 0..1 Speed
// @input first color var(--color-brand, #5b6cff) First
// @input second color #ff8fb1 Second
// @input frost color var(--color-paper, #f5f6fa) Frost
// @input clear number 0.55 0..1 Clear
void main() {
  float t = u_time * speed;
  vec2 p = centered();
  // Colour standing behind the glass, out of focus.
  vec3 back = frost.rgb;
  back = mix(back, first.rgb, exp(-pow(length(p - vec2(-0.35 + 0.1 * sin(t), 0.1)) / 0.38, 2.0)));
  back = mix(back, second.rgb, exp(-pow(length(p - vec2(0.3, -0.15 + 0.1 * cos(t * 0.8))) / 0.32, 2.0)));
  // The glass: fine frost that scatters a little of the light, and a soft edge of light.
  float frostGrain = hash(floor(uv * u_size / 1.5)) * 0.06 + fbm(uv * u_size / 60.0) * 0.08;
  vec3 col = mix(back, frost.rgb, 1.0 - clear) + frostGrain - 0.05;
  col += vec3(smoothstep(0.08, 0.0, uv.y) * 0.12);
  fragColor = vec4(col, 1.0);
}
`,
  checker: `// @name Warped checker
// @feel bold
// @input speed number 0.4 0..2 Speed
// @input count number 8 2..30 Across
// @input first color var(--color-ink, #121212) First
// @input second color var(--color-paper, #f2f2f2) Second
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  p *= 1.0 + 0.35 * sin(length(p) * 4.0 - t * 2.0);
  p = rot(0.3 * sin(t * 0.5)) * p;
  vec2 g = p * count;
  float v = sin(g.x * PI) * sin(g.y * PI);
  float s = clamp(0.5 + v / (2.0 * fwidth(v) + 1e-4), 0.0, 1.0);
  fragColor = vec4(mix(first.rgb, second.rgb, s), 1.0);
}
`,
  horizon: `// @name Horizon grid
// @feel technical
// @input speed number 0.5 0..2 Speed
// @input ground color var(--color-ink, #05070d) Ground
// @input line color var(--color-brand, #39d0ff) Lines
void main() {
  vec2 p = centered();
  float sky = -0.05;
  vec3 col = ground.rgb;
  if (p.y > sky) {
    float z = 0.3 / (p.y - sky);
    vec2 g = vec2(p.x * z * 2.0, z + u_time * speed);
    vec2 near = 0.5 - abs(fract(g) - 0.5);
    vec2 w = fwidth(g) * 1.5;
    float grid = max(1.0 - smoothstep(0.0, w.x, near.x), 1.0 - smoothstep(0.0, w.y, near.y));
    col = mix(col, line.rgb, grid * clamp(1.3 - z * 0.12, 0.0, 1.0));
  }
  col += line.rgb * exp(-abs(p.y - sky) * 28.0) * 0.5;
  col += line.rgb * exp(-pow((uv.y - fract(u_time * speed * 0.25)) * 30.0, 2.0)) * 0.1;
  fragColor = vec4(col, 1.0);
}
`,
  matrix: `// @name Dot matrix
// @feel technical
// @input speed number 0.6 0..2 Speed
// @input gap number 14 6..40 Spacing
// @input ground color var(--color-ink, #0b0d12) Ground
// @input light color var(--color-brand, #6ee7b7) Dots
void main() {
  vec2 px = uv * u_size;
  vec2 at = floor(px / gap) * gap + gap * 0.5;
  vec2 q = at / u_size;
  float t = u_time * speed;
  float h = 0.5 + 0.5 * sin(q.x * 6.0 + t * 1.5 + sin(q.y * 4.0 + t) * 1.5);
  float r = gap * (0.12 + 0.3 * h);
  float m = 1.0 - smoothstep(r - 0.75, r + 0.75, length(px - at));
  fragColor = vec4(mix(ground.rgb, light.rgb * (0.4 + 0.6 * h), m), 1.0);
}
`,
  threads: `// @name Threads
// @feel technical
// @input speed number 0.4 0..2 Speed
// @input count number 40 10..120 Lines
// @input ground color var(--color-ink, #0e1116) Ground
// @input line color var(--color-paper, #e6e9ef) Lines
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float v = sin((p.y + fbm(p * 1.2 + vec2(t * 0.15, 0.0)) * 0.9) * count);
  float mark = 1.0 - smoothstep(0.0, 1.5 * fwidth(v), abs(v));
  fragColor = vec4(mix(ground.rgb, line.rgb, mark * 0.85), 1.0);
}
`,
  orbits: `// @name Orbits
// @feel technical
// @input speed number 0.3 0..2 Speed
// @input rings number 9 3..20 Rings
// @input ground color var(--color-ink, #0a0c10) Ground
// @input line color var(--color-brand, #ffb020) Lines
void main() {
  vec2 p = centered();
  float r = length(p) * rings * 2.0;
  float ring = floor(r);
  float turn = atan(p.y, p.x) / TAU + 0.5;
  float way = mod(ring, 2.0) < 1.0 ? 1.0 : -1.0;
  float seg = fract(turn * (ring * 2.0 + 3.0) + u_time * speed * way * (0.3 + hash(vec2(ring, 1.0))));
  float band = 1.0 - smoothstep(0.07, 0.07 + fwidth(r) * 1.5, abs(fract(r) - 0.5));
  float dash = smoothstep(0.3, 0.32, seg) * (1.0 - smoothstep(0.9, 0.92, seg));
  fragColor = vec4(mix(ground.rgb, line.rgb, band * mix(0.25, 1.0, dash)), 1.0);
}
`,
  waveform: `// @name Waveform
// @feel technical
// @input speed number 0.8 0..3 Speed
// @input count number 4 1..8 Lines
// @input ground color var(--color-ink, #071013) Ground
// @input line color var(--color-brand, #4dffb8) Trace
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec2 g = uv * vec2(12.0 * aspect(), 12.0);
  vec2 near = 0.5 - abs(fract(g) - 0.5);
  vec2 w = fwidth(g);
  float grid = max(1.0 - smoothstep(0.0, w.x, near.x), 1.0 - smoothstep(0.0, w.y, near.y));
  vec3 col = ground.rgb + line.rgb * grid * 0.07;
  for (int i = 0; i < 8; i++) {
    float f = float(i);
    if (f >= floor(count)) break;
    float y = 0.2 * sin(p.x * (3.0 + f) + t * (1.0 + 0.3 * f) + f) * sin(t * 0.5 + f * 1.3);
    float d = abs(p.y - y);
    col += line.rgb * (smoothstep(0.006, 0.0, d) * 0.8 + exp(-d * 45.0) * 0.18) * (1.0 - 0.12 * f);
  }
  fragColor = vec4(col, 1.0);
}
`,
  starfield: `// @name Starfield
// @feel technical
// @input speed number 0.3 0..2 Speed
// @input space color var(--color-ink, #04050b) Space
// @input star color #ffffff Stars
// @input nebula color var(--color-brand, #5b3cc4) Nebula
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec3 col = space.rgb + nebula.rgb * 0.35 * smoothstep(0.45, 0.85, fbm(p * 2.0 + t * 0.03));
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    vec2 q = p * (40.0 + 50.0 * f) + vec2(t * (2.0 + 3.0 * f), 0.0);
    vec2 id = floor(q);
    vec2 h = hash2(id + f * 17.0);
    float d = length(q - id - 0.2 - 0.6 * h);
    float shown = step(0.8, hash(id + 3.0 + f));
    float twinkle = 0.6 + 0.4 * sin(t * 3.0 + h.x * 20.0);
    col += star.rgb * shown * twinkle * smoothstep(0.1 + 0.05 * (2.0 - f), 0.0, d) * (1.0 - 0.25 * f);
  }
  fragColor = vec4(col, 1.0);
}
`,
  synth: `// @name Synth sun
// @feel retro
// @input speed number 0.5 0..2 Speed
// @input sky color var(--color-ink, #1a0b3d) Sky
// @input sunTop color #ffd166 Sun top
// @input sunBottom color var(--color-brand, #ff3c8e) Sun bottom
// @input grid color #ff4fd8 Grid
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float floor_ = 0.12;
  vec3 col = mix(sky.rgb * 0.6, sky.rgb * 1.6, smoothstep(-0.5, floor_, p.y));
  vec2 c = p - vec2(0.0, -0.05);
  float r = length(c);
  if (p.y < floor_) {
    float k = smoothstep(-0.3, 0.12, c.y);
    float gap = step(0.5 + 0.45 * k, fract((c.y - t * 0.05) * 22.0)) * step(-0.08, c.y);
    float sun = (1.0 - smoothstep(0.3, 0.303, r)) * (1.0 - gap);
    col = mix(col, mix(sunTop.rgb, sunBottom.rgb, smoothstep(-0.3, 0.15, c.y)), sun);
    col += sunBottom.rgb * exp(-max(r - 0.3, 0.0) * 9.0) * 0.25;
  } else {
    float z = 0.25 / (p.y - floor_ + 0.001);
    vec2 g = vec2(p.x * z * 3.0, z + t);
    vec2 near = 0.5 - abs(fract(g) - 0.5);
    vec2 w = fwidth(g) * 1.5;
    float lines = max(1.0 - smoothstep(0.0, w.x, near.x), 1.0 - smoothstep(0.0, w.y, near.y));
    col = mix(sky.rgb * 0.4, grid.rgb, lines * clamp(1.5 - z * 0.15, 0.0, 1.0));
  }
  fragColor = vec4(col, 1.0);
}
`,
  vhs: `// @name Tape
// @feel retro
// @input speed number 1 0..3 Speed
// @input first color var(--color-brand, #ff5ea8) First
// @input second color #3ad6ff Second
vec3 ground(vec2 q, float t) {
  return mix(first.rgb, second.rgb, clamp(q.x * 0.8 + 0.25 * sin(q.y * 3.0 + t * 0.3), 0.0, 1.0));
}
void main() {
  float t = u_time * speed;
  float band = exp(-pow((uv.y - fract(t * 0.11)) * 22.0, 2.0));
  float shift = 0.003 * sin(uv.y * 140.0 + t * 9.0) + band * 0.03 * (hash(vec2(floor(uv.y * 160.0), floor(t * 20.0))) - 0.5);
  vec2 q = uv + vec2(shift, 0.0);
  vec3 col = vec3(ground(q + vec2(0.006, 0.0), t).r, ground(q, t).g, ground(q - vec2(0.006, 0.0), t).b);
  col *= 0.86 + 0.14 * sin(uv.y * u_size.y * 1.6);
  col += (hash(uv * u_size + floor(t * 30.0)) - 0.5) * 0.09 + band * 0.08;
  fragColor = vec4(col, 1.0);
}
`,
  "glow-mesh": `// @name Glow mesh
// @feel calm
// @input speed number 0.2 0..1 Speed
// @input ground color var(--color-paper, #f7f3ee) Ground
// @input first color var(--color-brand, #ff7a59) First
// @input second color var(--color-surface, #d9e4ff) Second
// @input third color #ffd8a8 Third
void main() {
  float t = u_time * speed;
  vec2 p = uv * vec2(aspect(), 1.0);
  vec3 col = ground.rgb;
  vec3 tones[3] = vec3[3](first.rgb, second.rgb, third.rgb);
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    vec2 at = vec2((0.2 + 0.3 * f) * aspect(), 0.3 + 0.35 * mod(f, 2.0))
      + 0.18 * vec2(sin(t * (0.7 + 0.2 * f) + f * 2.0) * aspect(), cos(t * (0.5 + 0.15 * f) + f));
    float w = exp(-pow(length(p - at) / (0.45 + 0.1 * f), 2.0));
    col = mix(col, tones[i], w * 0.8);
  }
  col += (hash(uv * u_size) - 0.5) * 0.025;
  fragColor = vec4(col, 1.0);
}
`,
  dither: `// @name Dither
// @feel retro
// @input speed number 0.3 0..2 Speed
// @input pixel number 3 1..8 Pixel
// @input dark color var(--color-ink, #1b1b2f) Dark
// @input light color var(--color-paper, #f0e6d2) Light
float order2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float order4(vec2 a) { return order2(0.5 * a) * 0.25 + order2(a); }
void main() {
  vec2 px = floor(uv * u_size / pixel);
  vec2 q = px * pixel / u_size.y;
  float tone = clamp(0.15 + 0.7 * uv.x + 0.45 * (fbm(q * 2.0 + u_time * speed * 0.2) - 0.5), 0.0, 1.0);
  fragColor = vec4(tone > order4(px) ? light.rgb : dark.rgb, 1.0);
}
`,
  bands: `// @name Sunset bands
// @feel retro
// @input speed number 0.3 0..2 Speed
// @input count number 7 3..16 Bands
// @input top color var(--color-paper, #ffcf5c) Top
// @input bottom color var(--color-brand, #e2365b) Bottom
void main() {
  float y = uv.y + 0.03 * sin(uv.x * aspect() * 6.0 + u_time * speed * 2.0);
  float k = floor(clamp(y, 0.0, 0.999) * count) / max(count - 1.0, 1.0);
  fragColor = vec4(mix(top.rgb, bottom.rgb, k), 1.0);
}
`,
  caustics: `// @name Caustics
// @feel light
// @input speed number 0.5 0..2 Speed
// @input water color var(--color-brand, #0b6e8a) Water
// @input light color #e8fbff Light
void main() {
  vec2 p = centered() * 3.0;
  float t = u_time * speed;
  vec2 c1 = cell(p + vec2(t * 0.1, 0.0), t);
  vec2 c2 = cell(p * 1.7 - vec2(0.0, t * 0.12) + 3.0, t * 1.3);
  float glow = pow(1.0 - smoothstep(0.0, 0.35, c1.y - c1.x), 3.0)
    + 0.6 * pow(1.0 - smoothstep(0.0, 0.3, c2.y - c2.x), 3.0);
  vec3 col = water.rgb * (0.7 + 0.3 * (1.0 - uv.y));
  fragColor = vec4(col + light.rgb * glow * 0.55, 1.0);
}
`,
  bokeh: `// @name Bokeh
// @feel light
// @input speed number 0.3 0..2 Speed
// @input ground color var(--color-ink, #120d1f) Ground
// @input first color var(--color-brand, #ff9a3c) First
// @input second color #5ad1ff Second
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec3 col = ground.rgb;
  for (int i = 0; i < 18; i++) {
    float f = float(i);
    vec2 h = hash2(vec2(f, 7.0));
    vec2 at = (h - 0.5) * vec2(aspect(), 1.0) * 1.1 + 0.08 * vec2(sin(t * (0.3 + h.y) + f), cos(t * (0.25 + h.x) + f));
    float r = 0.04 + 0.1 * hash(vec2(f, 1.0));
    float d = length(p - at);
    float disc = smoothstep(r, r * 0.9, d) * (0.5 + 0.5 * smoothstep(r * 0.5, r, d));
    col += (mod(f, 3.0) < 1.0 ? second.rgb : first.rgb) * disc * 0.35;
  }
  fragColor = vec4(col, 1.0);
}
`,
  pearl: `// @name Pearl
// @feel light
// @input speed number 0.2 0..1 Speed
// @input base color var(--color-surface, #eeeae6) Base
// @input sheen number 0.35 0..1 Sheen
void main() {
  vec2 p = centered() * 1.6;
  float t = u_time * speed;
  float h = fbm(p * 1.1 + vec2(t * 0.2, -t * 0.12));
  vec3 film = wave(h * 1.4 + p.x * 0.3, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.2, 0.45));
  float lit = smoothstep(0.3, 0.85, h);
  vec3 col = mix(base.rgb, base.rgb * (0.85 + 0.3 * film), sheen * lit);
  col += vec3(pow(lit, 4.0) * 0.12 * sheen);
  fragColor = vec4(col, 1.0);
}
`,
  chrome: `// @name Liquid chrome
// @feel light
// @input speed number 0.4 0..2 Speed
// @input dark color var(--color-ink, #0d0f14) Dark
// @input light color var(--color-paper, #e9eef5) Light
// @input tint color var(--color-brand, #8fb5ff) Tint
void main() {
  vec2 p = centered() * 2.0;
  float t = u_time * speed;
  float h = fbm(p * 1.2 + fbm(p * 0.8 + t * 0.15) * 1.6 + t * 0.05);
  float r = sin(h * 14.0 + p.y * 2.0);
  vec3 col = mix(dark.rgb, light.rgb, smoothstep(-0.25, 0.65, r));
  col += tint.rgb * pow(max(r, 0.0), 12.0) * 0.6;
  col = mix(col, tint.rgb * col, 0.25 * (1.0 - uv.y));
  fragColor = vec4(col, 1.0);
}
`,
  prism: `// @name Prism
// @feel light
// @input speed number 0.3 0..2 Speed
// @input ground color var(--color-ink, #0a0a0f) Ground
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float x = dot(p, normalize(vec2(1.0, -0.6))) + 0.05 * sin(t + p.y * 3.0);
  vec3 spectrum = wave(x * 1.6 + t * 0.1, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67));
  vec3 col = ground.rgb + spectrum * exp(-pow(x * 3.0, 2.0)) * 1.1 + vec3(exp(-pow(x * 14.0, 2.0)) * 0.5);
  fragColor = vec4(col, 1.0);
}
`,
  metal: `// @name Brushed metal
// @feel light
// @input tone color var(--color-surface, #c9ccd1) Metal
// @input sheen number 0.5 0..1 Sheen
// @input speed number 0.1 0..1 Speed
void main() {
  vec2 px = uv * u_size;
  float brush = noise(vec2(px.x / 90.0, px.y * 1.3)) * 0.6 + noise(vec2(px.x / 30.0, px.y * 3.1)) * 0.4;
  float band = exp(-pow((uv.y - 0.35 - 0.15 * sin(u_time * speed)) * 3.0, 2.0));
  vec3 col = tone.rgb * (0.82 + 0.2 * brush);
  col += vec3(band * sheen * 0.35);
  col *= 0.92 + 0.08 * (1.0 - uv.y);
  fragColor = vec4(col, 1.0);
}
`,
  "follow-lines": `// @name Lines that follow
// @feel technical
// @input count number 46 10..120 Lines
// @input ground color var(--color-paper, #f6f5f2) Ground
// @input line color var(--color-ink, #1f2328) Lines
// @input pull number 0.5 0..1 Pull
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  // The pointer bends the lines; with none, a slow drift stands in for it.
  vec2 at = pointed() ? u_pointer : vec2(0.5 + 0.3 * sin(u_time * 0.3), 0.5 + 0.2 * cos(u_time * 0.23));
  at *= vec2(aspect(), 1.0);
  vec2 d = p - at;
  float bend = pull * 0.12 * exp(-dot(d, d) * 9.0);
  float v = sin((p.y + bend * sign(d.y + 1e-4)) * count * PI);
  float mark = 1.0 - smoothstep(0.0, 1.4 * fwidth(v), abs(v));
  fragColor = vec4(mix(ground.rgb, line.rgb, mark * 0.7), 1.0);
}
`,
  "grain-gradient": `// @name Grain gradient
// @feel calm
// @input speed number 0.1 0..1 Speed
// @input from color var(--color-brand, #e9644a) From
// @input to color var(--color-paper, #f3ede4) To
// @input grain number 0.6 0..1 Grain
void main() {
  float t = u_time * speed;
  float k = uv.y * 0.8 + uv.x * 0.25 + 0.08 * sin(uv.x * 3.0 + t) + 0.12 * (fbm(uv * 2.0 + t * 0.2) - 0.5);
  vec3 col = mix(from.rgb, to.rgb, smoothstep(0.0, 1.0, k));
  col += (hash(floor(uv * u_size)) - 0.5) * 0.09 * grain;
  fragColor = vec4(col, 1.0);
}
`,
};

export const SHADER_GALLERY: ReadonlyArray<GalleryShader> = Object.entries(SOURCES).map(
  ([id, text]) => {
    const head = readCodeHead(`shaders/${id}.glsl`, text);
    return { id, name: head.name, feel: head.feel ?? "calm", text };
  },
);

/** The file a gallery shader is copied to in a design. */
export const galleryFile = (id: string): string => `shaders/${id}.glsl`;
