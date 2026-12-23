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
export const SHADER_FEELS = [
  { id: "calm", name: "Calm" },
  { id: "organic", name: "Organic" },
  { id: "bold", name: "Bold" },
  { id: "technical", name: "Technical" },
  { id: "retro", name: "Retro" },
  { id: "light", name: "Light and glass" },
  { id: "material", name: "Materials" },
  { id: "weather", name: "Weather" },
  { id: "pattern", name: "Patterns" },
  { id: "playful", name: "Playful" },
] as const;

const SOURCES: Readonly<Record<string, string>> = {
  aurora: `// @name Aurora
// @feel calm
// @input speed number 0.4 0..2 Speed
// @input sky color var(--color-ink, #060b1a) Sky
// @input glow color var(--color-brand, #3ee6b0) Light
// @input haze color var(--color-muted, #6a5cff) Haze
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
// @input sun color var(--color-surface, #ffd9a0) Sun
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
// @input second color var(--color-muted, #7aa2ff) Second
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
// @input sun color var(--color-surface, #fff1cf) Light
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
// @input warm color var(--color-surface, #ffb347) Warm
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
// @input light color var(--color-paper, #a8f0ff) Light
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
// @input d color var(--color-muted, #7b5cff) Bottom right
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
// @input second color var(--color-muted, #ff8fb1) Second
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
// @input star color var(--color-paper, #ffffff) Stars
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
// @input sunTop color var(--color-surface, #ffd166) Sun top
// @input sunBottom color var(--color-brand, #ff3c8e) Sun bottom
// @input grid color var(--color-muted, #ff4fd8) Grid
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
// @input second color var(--color-muted, #3ad6ff) Second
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
// @input third color var(--color-surface, #ffd8a8) Third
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
// @input light color var(--color-paper, #e8fbff) Light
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
// @input second color var(--color-muted, #5ad1ff) Second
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
  wood: `// @name Oak grain
// @feel material
// @input light color #d9b98c Wood
// @input dark color #8a6440 Grain
// @input scale number 1 0.3..3 Scale
void main() {
  vec2 p = uv * vec2(aspect(), 1.0) * scale;
  // Planks run across; the rings are thin late-wood lines bent by a slow warp.
  float warp = fbm(p * vec2(0.8, 3.0)) * 2.2 + 0.25 * sin(p.x * 2.1);
  float ring = fract(p.y * 9.0 + warp);
  float late = smoothstep(0.82, 0.97, ring) * (1.0 - smoothstep(0.97, 1.0, ring));
  float fibre = noise(vec2(p.x * 2.0, p.y * 220.0));
  float plank = step(0.985, fract(p.y * 1.6));
  vec3 col = mix(light.rgb, dark.rgb, clamp(late * 0.8 + fibre * 0.18 + plank * 0.9 + 0.08 * fbm(p * 4.0), 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}
`,
  linen: `// @name Linen
// @feel material
// @input thread color var(--color-surface, #e8e1d4) Thread
// @input shade color var(--color-muted, #9c9284) Shade
// @input weave number 3 1.5..8 Thread size
void main() {
  vec2 px = uv * u_size / weave;
  vec2 id = floor(px), f = fract(px);
  // Each thread has its own thickness and thickens in slubs along its length.
  float warpW = 0.4 + 0.1 * hash(vec2(id.x, 7.0)) + 0.18 * (noise(vec2(id.x * 3.1, px.y * 0.07)) - 0.5);
  float weftW = 0.4 + 0.1 * hash(vec2(3.0, id.y)) + 0.18 * (noise(vec2(px.x * 0.07, id.y * 3.1)) - 0.5);
  float warp = 1.0 - smoothstep(warpW - 0.25, warpW, abs(f.x - 0.5));
  float weft = 1.0 - smoothstep(weftW - 0.25, weftW, abs(f.y - 0.5));
  // Plain weave: over one, under one; the thread on top is lit at its crown.
  bool warpOver = mod(id.x + id.y, 2.0) > 0.5;
  float top = warpOver ? warp : weft;
  float under = warpOver ? weft : warp;
  float crown = 1.0 - abs((warpOver ? f.y : f.x) - 0.5) * 1.6;
  float tone = 0.07 * (hash(vec2(id.x, 1.0)) - 0.5) + 0.07 * (hash(vec2(1.0, id.y)) - 0.5) + 0.14 * (fbm(uv * 3.0) - 0.5);
  float lit = max(top * (0.8 + 0.2 * crown), under * 0.75);
  fragColor = vec4(mix(shade.rgb, thread.rgb, clamp(0.4 + 0.6 * lit + tone * 1.4, 0.0, 1.0)), 1.0);
}
`,
  concrete: `// @name Concrete
// @feel material
// @input base color var(--color-surface, #b9b6b0) Concrete
// @input pore color var(--color-ink, #3c3b39) Pores
void main() {
  vec2 px = uv * u_size;
  float cloudy = fbm(px / 180.0) * 0.6 + fbm(px / 40.0) * 0.4;
  float speck = step(0.985, hash(floor(px / 2.0)));
  vec2 c = cell(px / 26.0, 0.0);
  float pores = (1.0 - smoothstep(0.06, 0.12, c.x)) * step(0.7, hash(floor(px / 26.0)));
  vec3 col = base.rgb * (0.82 + 0.3 * cloudy);
  col = mix(col, pore.rgb, pores * 0.55 + speck * 0.25);
  fragColor = vec4(col, 1.0);
}
`,
  cork: `// @name Cork
// @feel material
// @input light color #c99a63 Light
// @input dark color #7a5230 Dark
void main() {
  vec2 px = uv * u_size;
  // Granules of bark pressed together: each its own brown, dark where they meet.
  vec2 c = cell(px / 3.5, 0.0);
  float gap = smoothstep(0.0, 0.25, c.y - c.x);
  float tone = hash(floor(px / 3.5 + 0.5 * (c.y - c.x)));
  float spread = fbm(px / 50.0);
  vec3 grain = mix(dark.rgb, light.rgb, clamp(0.2 + 0.7 * tone * (0.7 + 0.6 * spread), 0.0, 1.0));
  fragColor = vec4(mix(dark.rgb * 0.7, grain, 0.35 + 0.65 * gap), 1.0);
}
`,
  velvet: `// @name Velvet
// @feel material
// @input speed number 0.3 0..2 Speed
// @input pile color var(--color-brand, #6d2140) Pile
// @input sheen number 0.6 0..1 Sheen
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float fold = fbm(p * 2.2 + vec2(t * 0.1, 0.0));
  float lit = pow(abs(sin(fold * 6.0 + p.x * 1.5 + t * 0.3)), 3.0);
  float fibre = noise(uv * u_size / 1.5) * 0.08;
  vec3 col = pile.rgb * (0.45 + 0.4 * fold) + (0.6 + pile.rgb) * lit * sheen * 0.22 - fibre;
  fragColor = vec4(col, 1.0);
}
`,
  rain: `// @name Rain on glass
// @feel weather
// @input speed number 1 0..3 Speed
// @input behind color var(--color-ink, #1b2430) Behind
// @input glow color var(--color-brand, #ffb35c) City lights
// The blurred city behind the glass.
vec3 city(vec2 p) {
  vec3 col = behind.rgb;
  for (int i = 0; i < 7; i++) {
    vec2 at = hash2(vec2(float(i), 3.0)) * vec2(aspect(), 1.0);
    col += glow.rgb * 0.22 * exp(-length(p - at) * 6.0);
  }
  return col;
}
// A bead of water at d from its centre, radius r: how far inside it is (0 to 1), its bend as a normal.
float bead(vec2 d, float r, inout vec2 bend) {
  float inside = 1.0 - smoothstep(r * 0.82, r, length(d));
  bend += d / r * inside;
  return inside;
}
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec2 bend = vec2(0.0);
  float wet = 0.0;
  // Beads that stay where they landed.
  vec2 q = p * 26.0;
  vec2 id = floor(q), f = fract(q) - 0.5;
  float r = 0.1 + 0.24 * hash(id + 1.3);
  wet = max(wet, step(0.55, hash(id + 7.7)) * bead(f - (hash2(id) - 0.5) * (0.9 - 2.0 * r), r, bend));
  // Larger drops that slide down, a column each, leaving smaller beads behind them.
  vec2 c = p * vec2(9.0, 3.0);
  vec2 col2 = floor(c), g = fract(c) - 0.5;
  float h = hash(col2 + 4.1);
  if (h > 0.35) {
    float y = fract(h * 5.3 + t * (0.12 + h * 0.2)) - 0.5;
    float x = 0.1 * sin(col2.y * 3.0 + y * 7.0);
    float size = 0.15 + 0.07 * h;
    wet = max(wet, bead(vec2(g.x - x, (g.y - y) * 3.0), size, bend));
    for (int k = 1; k <= 3; k++) {
      float above = y - 0.11 * float(k);
      wet = max(wet, step(-0.5, above) * bead(vec2(g.x - x * 0.8, (g.y - above) * 3.0), size * (0.5 - 0.1 * float(k)), bend));
    }
  }
  // A bead is a small lens: it shows the city turned over, brighter, with a light top left and a darker rim.
  vec3 col = mix(city(p), city(p - bend * 0.07) * 1.25, wet);
  float shine = 1.0 - smoothstep(0.1, 0.45, length(bend - vec2(-0.4, -0.45)));
  float rim = smoothstep(0.65, 1.0, length(bend));
  col += wet * (shine * 0.45 - rim * 0.12);
  fragColor = vec4(col, 1.0);
}
`,
  snow: `// @name Snowfall
// @feel weather
// @input speed number 0.6 0..2 Speed
// @input sky color var(--color-ink, #20283a) Sky
// @input snow color var(--color-paper, #f4f6fb) Snow
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = mix(sky.rgb * 1.15, sky.rgb * 0.8, uv.y);
  for (int i = 3; i >= 0; i--) {
    float layer = float(i);
    vec2 q = p * (8.0 + layer * 7.0);
    q.y -= t * (2.6 - layer * 0.5);
    q.x += sin(q.y * 0.4 + layer + t * 0.6) * 0.6;
    vec2 id = floor(q), f = fract(q) - 0.5;
    vec2 off = (hash2(id + layer * 17.0) - 0.5) * 0.6;
    float size = 0.06 + 0.08 * hash(id + 3.1);
    float flake = (1.0 - smoothstep(size * 0.3, size, length(f - off))) * step(0.4, hash(id + 9.2 + layer));
    col = mix(col, snow.rgb, flake * (0.95 - layer * 0.18));
  }
  fragColor = vec4(col, 1.0);
}
`,
  clouds: `// @name Drifting clouds
// @feel weather
// @input speed number 0.25 0..2 Speed
// @input sky color var(--color-brand, #7fb2e5) Sky
// @input cloud color var(--color-paper, #ffffff) Cloud
// @input cover number 0.65 0..1 Cover
void main() {
  vec2 p = centered() * 2.4;
  float t = u_time * speed;
  float d = fbm(p + vec2(t * 0.2, 0.0) + fbm(p * 0.6 - t * 0.05) * 0.8);
  float c = smoothstep(0.7 - cover * 0.45, 0.9 - cover * 0.35, d);
  float shade = smoothstep(0.4, 1.0, fbm(p * 1.3 + vec2(t * 0.2, 0.3)));
  vec3 skyCol = mix(sky.rgb * 1.08, sky.rgb * 0.85, uv.y);
  fragColor = vec4(mix(skyCol, cloud.rgb * (0.88 + 0.12 * (1.0 - shade)), c), 1.0);
}
`,
  embers: `// @name Embers
// @feel weather
// @input speed number 0.6 0..2 Speed
// @input dark color var(--color-ink, #140b08) Night
// @input fire color var(--color-brand, #ff6a2a) Fire
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = dark.rgb + fire.rgb * 0.35 * pow(uv.y, 3.0);
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    vec2 q = p * (7.0 + layer * 5.0);
    q.y += t * (1.5 + layer * 0.6);
    q.x += sin(q.y * 0.5 + layer * 2.0) * 0.5;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5 - (hash2(id + layer) - 0.5) * 0.5;
    float live = step(0.7, hash(id + layer * 7.0));
    float flicker = 0.6 + 0.4 * sin(t * 6.0 + hash(id) * 30.0);
    float spark = (1.0 - smoothstep(0.0, 0.1, length(f))) * live * flicker;
    col += fire.rgb * spark * (0.5 + 1.2 * uv.y) * (1.0 - layer * 0.25) + fire.rgb * spark * spark * 0.6;
  }
  fragColor = vec4(col, 1.0);
}
`,
  fireflies: `// @name Fireflies
// @feel weather
// @input speed number 0.5 0..2 Speed
// @input night color var(--color-ink, #0d1712) Night
// @input glow color var(--color-brand, #d9f26a) Glow
// @input count number 24 4..60 Count
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = night.rgb * (0.8 + 0.4 * uv.y);
  for (int i = 0; i < 60; i++) {
    if (float(i) >= count) break;
    vec2 seed = hash2(vec2(float(i), 1.7));
    vec2 at = vec2(seed.x * aspect(), 0.3 + 0.65 * seed.y) + 0.06 * vec2(sin(t * (0.7 + seed.y) + seed.x * 9.0), cos(t * (0.5 + seed.x) + seed.y * 7.0));
    float blink = pow(max(0.0, sin(t * 1.3 + seed.x * 40.0)), 4.0);
    float d = length(p - at);
    col += glow.rgb * blink * (exp(-d * 90.0) * 1.2 + exp(-d * 18.0) * 0.25);
  }
  fragColor = vec4(col, 1.0);
}
`,
  tartan: `// @name Tartan
// @feel pattern
// @input ground color var(--color-brand, #7a1f2b) Ground
// @input band color var(--color-ink, #1d2a3a) Band
// @input stripe color var(--color-surface, #e0b84f) Stripe
// @input scale number 1 0.3..3 Scale
// One repeat of the sett: ground, a wide band, a fine stripe, the band again.
float sett(float x) {
  float f = fract(x);
  if (f < 0.42) return 0.0;
  if (f < 0.7) return 1.0;
  if (f < 0.74) return 2.0;
  return f < 0.9 ? 1.0 : 0.0;
}
vec3 thread(float k) { return k < 0.5 ? ground.rgb : (k < 1.5 ? band.rgb : stripe.rgb); }
void main() {
  vec2 px = uv * u_size / (120.0 * scale);
  vec3 warp = thread(sett(px.x));
  vec3 weft = thread(sett(px.y));
  vec2 fine = floor(uv * u_size / 2.0);
  float twill = mod(fine.x + fine.y, 4.0) < 2.0 ? 1.0 : 0.0;
  fragColor = vec4(mix(warp, weft, 0.25 + 0.5 * twill), 1.0);
}
`,
  truchet: `// @name Truchet
// @feel pattern
// @input ground color var(--color-paper, #f3efe6) Ground
// @input line color var(--color-ink, #1f2a44) Lines
// @input size number 48 16..160 Tile
// @input speed number 0.2 0..1 Turn
void main() {
  vec2 q = uv * u_size / size;
  vec2 id = floor(q), f = fract(q);
  float turn = floor(u_time * speed + hash(id) * 5.0);
  if (hash(id + 13.1 * turn) > 0.5) f.x = 1.0 - f.x;
  float d = min(abs(length(f) - 0.5), abs(length(f - 1.0) - 0.5));
  float mark = 1.0 - smoothstep(0.09 - fwidth(d) * 1.5, 0.09, d);
  fragColor = vec4(mix(ground.rgb, line.rgb, mark), 1.0);
}
`,
  cubes: `// @name Cubes
// @feel pattern
// @input top color var(--color-surface, #e8e2d6) Top
// @input left color var(--color-brand, #c4553b) Left
// @input right color var(--color-ink, #2b2a28) Right
// @input size number 60 20..200 Size
void main() {
  vec2 p = uv * u_size / size;
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5;
  vec2 b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  // Seen from above, each hexagon is a cube: the top face between 30° and 150°, then left, then right.
  float ang = degrees(atan(-g.y, g.x));
  vec3 col = ang > 30.0 && ang < 150.0 ? top.rgb : (ang >= 150.0 || ang < -90.0 ? left.rgb : right.rgb);
  fragColor = vec4(col, 1.0);
}
`,
  moire: `// @name Moiré
// @feel pattern
// @input speed number 0.3 0..2 Speed
// @input ground color var(--color-paper, #f2f0ea) Ground
// @input line color var(--color-ink, #121212) Lines
// @input rings number 60 10..160 Rings
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  vec2 one = vec2(-0.12 + 0.08 * sin(t), 0.04 * cos(t * 0.7));
  vec2 two = vec2(0.12 + 0.08 * cos(t * 0.8), -0.04 * sin(t));
  float a = sin(length(p - one) * rings * PI);
  float b = sin(length(p - two) * rings * PI);
  float v = abs(smoothstep(-0.25, 0.25, a) - smoothstep(-0.25, 0.25, b));
  fragColor = vec4(mix(ground.rgb, line.rgb, v), 1.0);
}
`,
  "stained-glass": `// @name Stained glass
// @feel pattern
// @input lead color var(--color-ink, #1a1612) Lead
// @input first color var(--color-brand, #c2412d) First
// @input second color var(--color-muted, #2f5d8a) Second
// @input third color var(--color-surface, #e3b341) Third
// @input size number 70 20..200 Pane
void main() {
  vec2 q = uv * u_size / size;
  vec2 c = cell(q, 0.0);
  vec2 i = floor(q), f = fract(q), pane = i;
  float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y);
    float d = length(o + 0.5 + 0.42 * sin(TAU * hash2(i + o)) - f);
    if (d < best) { best = d; pane = i + o; }
  }
  float k = hash(pane);
  vec3 glass = k < 0.33 ? first.rgb : (k < 0.66 ? second.rgb : third.rgb);
  float lit = 0.75 + 0.35 * fbm(q * 1.5 + pane) + 0.05 * sin(u_time + k * 10.0);
  fragColor = vec4(mix(lead.rgb, glass * lit, smoothstep(0.04, 0.09, c.y - c.x)), 1.0);
}
`,
  polka: `// @name Polka
// @feel playful
// @input ground color var(--color-brand, #f25c78) Ground
// @input spot color var(--color-paper, #fff4e8) Dots
// @input size number 44 12..140 Spacing
// @input speed number 0.6 0..2 Wobble
void main() {
  vec2 q = uv * u_size / size;
  q.x += mod(floor(q.y), 2.0) * 0.5;
  vec2 id = floor(q), f = fract(q) - 0.5;
  float r = 0.24 + 0.05 * sin(u_time * speed * 2.0 + hash(id) * TAU);
  float d = length(f) - r;
  float mark = 1.0 - smoothstep(-fwidth(d), fwidth(d), d);
  fragColor = vec4(mix(ground.rgb, spot.rgb, mark), 1.0);
}
`,
  confetti: `// @name Confetti
// @feel playful
// @input speed number 0.7 0..2 Speed
// @input ground color var(--color-paper, #fff8ef) Ground
// @input first color var(--color-brand, #ff5a5f) First
// @input second color var(--color-muted, #3bb3c3) Second
// @input third color var(--color-ink, #2b2a28) Third
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = ground.rgb;
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    vec2 q = p * (9.0 + layer * 4.0);
    q.y -= t * (0.9 + layer * 0.3);
    vec2 id = floor(q), f = fract(q) - 0.5;
    float r = hash(id + layer * 11.0);
    if (r < 0.55) continue;
    float a = t * (2.0 + r * 3.0) + r * 20.0;
    vec2 g = rot(a) * (f - (hash2(id) - 0.5) * 0.4);
    g.y /= 0.25 + 0.75 * abs(sin(a * 0.7));
    float piece = step(max(abs(g.x) - 0.16, abs(g.y) - 0.07), 0.0);
    col = mix(col, r < 0.7 ? first.rgb : (r < 0.85 ? second.rgb : third.rgb), piece);
  }
  fragColor = vec4(col, 1.0);
}
`,
  bubbles: `// @name Bubbles
// @feel playful
// @input speed number 0.5 0..2 Speed
// @input water color var(--color-brand, #2a7fc4) Water
// @input rim color var(--color-paper, #e9f6ff) Rim
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = mix(water.rgb * 1.15, water.rgb * 0.7, uv.y);
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    vec2 q = p * (5.0 + layer * 4.0);
    q.y += t * (1.0 + layer * 0.4);
    q.x += sin(q.y * 0.8 + layer * 3.0 + t) * 0.15;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5 - (hash2(id + layer) - 0.5) * 0.4;
    float r = 0.1 + 0.18 * hash(id + 5.0 + layer);
    float d = length(f);
    float ring = smoothstep(r - 0.07, r - 0.03, d) * (1.0 - smoothstep(r - 0.03, r, d));
    float shine = 1.0 - smoothstep(0.0, 0.05, length(f + vec2(r * 0.4)));
    col = mix(col, rim.rgb, clamp(ring * 0.6 + shine * 0.8, 0.0, 1.0) * step(0.5, hash(id + layer * 3.3)) * (0.5 + layer * 0.2));
  }
  fragColor = vec4(col, 1.0);
}
`,
  radar: `// @name Radar
// @feel technical
// @input speed number 0.5 0..2 Speed
// @input ground color var(--color-ink, #04140c) Ground
// @input sweep color var(--color-brand, #45ff9a) Sweep
void main() {
  vec2 p = centered() * 2.2;
  float beam = u_time * speed * 2.0;
  float r = length(p);
  float behind = mod(beam - atan(p.y, p.x), TAU);
  float trail = exp(-behind * 2.2) * step(r, 1.0);
  float ring = 1.0 - smoothstep(0.0, 0.006, abs(fract(r * 4.0 + 0.5) - 0.5) / 4.0);
  float cross = 1.0 - smoothstep(0.0, 0.006, min(abs(p.x), abs(p.y)));
  vec3 col = mix(ground.rgb, sweep.rgb, clamp((ring + cross) * step(r, 1.02) * 0.35 + trail * 0.5, 0.0, 1.0));
  for (int i = 0; i < 6; i++) {
    vec2 at = (hash2(vec2(float(i), 4.2)) * 2.0 - 1.0) * 0.7;
    float since = mod(beam - atan(at.y, at.x), TAU);
    col = mix(col, sweep.rgb, exp(-since * 1.2) * (1.0 - smoothstep(0.0, 0.03, length(p - at))));
  }
  fragColor = vec4(col, 1.0);
}
`,
  "pulse-grid": `// @name Pulse grid
// @feel technical
// @input speed number 0.5 0..2 Speed
// @input ground color var(--color-ink, #0b1220) Ground
// @input line color var(--color-brand, #3d7bff) Lines
// @input size number 40 12..120 Cell
void main() {
  vec2 px = uv * u_size;
  vec2 g = abs(fract(px / size + 0.5) - 0.5) * size;
  float lines = 1.0 - smoothstep(0.0, 1.2, min(g.x, g.y));
  float nodes = 1.0 - smoothstep(1.5, 2.5, length(g));
  vec2 at = pointed() ? u_pointer * u_size : u_size * 0.5;
  float d = length(px - at) / max(u_size.x, u_size.y);
  float ring = exp(-pow((d - fract(u_time * speed * 0.3) * 1.2) * 14.0, 2.0));
  fragColor = vec4(mix(ground.rgb, line.rgb, clamp(lines * (0.18 + 0.6 * ring) + nodes * (0.3 + 0.7 * ring), 0.0, 1.0)), 1.0);
}
`,
  beams: `// @name Light beams
// @feel light
// @input speed number 0.3 0..2 Speed
// @input angle number 0.25 -0.7..0.7 Angle
// @input shafts number 7 2..16 Shafts
// @input ground color var(--color-ink, #0c1420) Ground
// @input light color var(--color-surface, #ffe9b8) Light
void main() {
  float t = u_time * speed;
  vec2 p = vec2(uv.x * aspect(), uv.y);
  // Every shaft leaves one source above the top edge, so they fan out as they fall.
  vec2 from = p - vec2((0.5 - angle * 0.7) * aspect(), -0.45);
  float turn = atan(from.x, from.y);
  float far = length(from);
  float sway = 0.3 * sin(t * 0.3);
  float wide = noise(vec2(turn * shafts * 1.1 + sway, t * 0.05));
  float fine = noise(vec2(turn * shafts * 3.3 - sway * 2.0, 3.7 + t * 0.08));
  float shaft = smoothstep(0.38, 0.72, wide * 0.72 + fine * 0.4);
  float fall = exp(-max(far - 0.45, 0.0) * 1.25) * (0.8 + 0.2 * fbm(p * 2.0 + vec2(t * 0.05, -t * 0.03)));
  float haze = 0.22 * exp(-max(far - 0.45, 0.0) * 2.6);
  // Dust: one soft mote in some cells of a slowly sinking grid, seen only where the light falls.
  vec2 g = uv * u_size / 46.0 + vec2(t * 0.25, -t * 0.4);
  vec2 id = floor(g);
  vec2 at = 0.2 + 0.6 * hash2(id);
  float mote = (1.0 - smoothstep(0.0, 0.05, length(fract(g) - at))) * step(0.55, hash(id + 9.1));
  float amount = clamp(shaft * fall * 0.9 + haze, 0.0, 1.0);
  vec3 col = mix(ground.rgb, light.rgb, amount);
  col += light.rgb * mote * shaft * fall * 0.5;
  fragColor = vec4(col, 1.0);
}
`,
  carbon: `// @name Carbon
// @feel material
// @input speed number 0.3 0..2 Light speed
// @input weave number 14 6..48 Weave size
// @input sheen number 0.6 0..1 Sheen
// @input base color var(--color-ink, #121417) Base
// @input light color var(--color-muted, #8c97a8) Light
void main() {
  vec2 px = uv * u_size;
  vec2 q = px / weave;
  vec2 id = floor(q), f = fract(q);
  // Two over, two under, each tow one step along from its neighbour: a 2 x 2 twill.
  float k = mod(id.x + id.y, 4.0);
  bool warp = k < 2.0;
  float along = warp ? (k + f.y) * 0.5 : (k - 2.0 + f.x) * 0.5;
  float across = warp ? f.x : f.y;
  // The light: where the pointer is, else circling slowly.
  float a = 0.7 + u_time * speed * 0.4;
  vec2 l = pointed() ? normalize((u_pointer - uv) * vec2(aspect(), 1.0) + 1e-4) : vec2(cos(a), sin(a));
  // Fibres shine when the light falls across them: one direction of tow lights up, the other
  // stays dark, and the twill's diagonal shows. The shine slides along a tow as it rises and dips.
  float facing = warp ? abs(l.x) : abs(l.y);
  float tilt = cos(PI * along) * (warp ? l.y : l.x);
  float gloss = pow(facing, 1.5) * (0.55 + 0.45 * tilt);
  // The tow's own fibres, and the thin dark seams where it meets its neighbours and dives under.
  float fibre = hash(vec2(floor(across * weave * 0.9) + (warp ? id.x : id.y) * 7.0, warp ? 0.0 : 91.0));
  float seam = smoothstep(0.0, 0.1, across) * smoothstep(1.0, 0.9, across) * smoothstep(0.0, 0.05, along) * smoothstep(1.0, 0.95, along);
  float sweep = exp(-pow(dot(centered(), l) * 1.6, 2.0));
  vec3 col = base.rgb * (0.7 + 0.5 * fibre) * (0.45 + 0.55 * seam);
  col += light.rgb * sheen * seam * gloss * (0.45 + 0.55 * fibre) * (0.35 + 0.65 * sweep);
  fragColor = vec4(col, 1.0);
}
`,
  "dot-wave": `// @name Dot wave
// @feel technical
// @input speed number 0.4 0..2 Speed
// @input pitch number 0.22 0.1..0.8 Spacing
// @input swell number 0.6 0..1 Swell
// @input ground color var(--color-ink, #0b0f1a) Ground
// @input dots color var(--color-brand, #7cf0c8) Dots
float rise(vec2 w, float t) {
  return 0.6 * sin(w.x * 0.7 + t) * sin(w.y * 0.45 - t * 0.7) + 0.4 * sin(w.x * 0.31 - w.y * 0.8 + t * 0.5);
}
void main() {
  float t = u_time * speed;
  vec2 p = centered();
  float horizon = -0.3, eye = 0.5;
  float below = p.y - horizon;
  vec3 col = ground.rgb + dots.rgb * 0.07 * exp(-abs(below) * 9.0);
  // A floor of dots seen from above it: a row's depth is the eye's height over its distance
  // under the horizon. The swell lifts each dot, so a pixel asks the rows just before and behind
  // the one it would see on a flat floor.
  float row = floor(eye / max(below, 0.02) / pitch);
  float amount = 0.0;
  float soft = 1.0 / u_size.y;
  for (int k = -2; k <= 2; k++) {
    float z = (row + float(k) + 0.5) * pitch;
    if (z < pitch * 0.4) continue;
    float x = (floor(p.x * z / pitch) + 0.5) * pitch;
    float high = rise(vec2(x, z) / pitch, t);
    float lift = high * swell * 0.2 / (1.0 + 0.6 * z);
    vec2 at = vec2(x / z, horizon + (eye - lift) / z);
    float r = 0.1 * pitch / z;
    float body = (1.0 - smoothstep(r - soft, r + soft, length(p - at))) * clamp(r / soft, 0.0, 1.0);
    amount = max(amount, body * exp(-z * 0.3) * mix(1.0, 0.45 + 0.55 * (0.5 + 0.5 * high), swell));
  }
  fragColor = vec4(mix(col, dots.rgb, amount), 1.0);
}
`,
  equaliser: `// @name Equaliser
// @feel technical
// @input speed number 0.6 0..2 Speed
// @input bars number 24 6..64 Bars
// @input gap number 0.3 0..0.8 Gap
// @input ground color var(--color-ink, #0e1218) Ground
// @input bar color var(--color-brand, #2fd3a3) Bars
// @input peak color var(--color-paper, #f3f6fa) Peaks
// How loud bar i is at time t, 0 to 1: a slow swell and a quicker beat, the low bars carrying more.
float level(float i, float n, float t) {
  float tilt = 1.0 - 0.45 * i / n;
  float swell = noise(vec2(i * 0.31, t * 0.35));
  float beat = noise(vec2(i * 1.7 + 9.0, t * 1.4));
  return clamp(tilt * (0.16 + 0.55 * swell + 0.42 * beat * beat), 0.03, 1.0);
}
void main() {
  float n = floor(bars + 0.5);
  float t = u_time * speed;
  vec2 edge = vec2(0.05, 0.1);
  vec2 at = vec2((uv.x - edge.x) / (1.0 - 2.0 * edge.x), (1.0 - uv.y - edge.y) / (1.0 - 2.0 * edge.y));
  vec3 col = ground.rgb;
  if (at.x > 0.0 && at.x < 1.0) {
    float i = floor(at.x * n);
    float barWidth = u_size.x * (1.0 - 2.0 * edge.x) / n;
    float inBar = smoothstep(-0.5, 0.5, (0.5 - 0.5 * gap - abs(fract(at.x * n) - 0.5)) * barWidth);
    // Segments from the foot up; the top lit one fades in as the level rises through it.
    float pitch = clamp(barWidth * 0.42, 5.0, 22.0);
    float rows = floor(u_size.y * (1.0 - 2.0 * edge.y) / pitch);
    float y = at.y * u_size.y * (1.0 - 2.0 * edge.y) / pitch;
    float segment = floor(y);
    float inSegment = smoothstep(-0.5, 0.5, (0.36 - abs(fract(y) - 0.5)) * pitch) * step(0.0, y) * step(y, rows);
    float now = level(i, n, t) * rows;
    // The cap stands where the bar last reached and falls from there.
    float cap = now;
    for (int k = 1; k < 4; k++) {
      float back = float(k) * 0.25;
      cap = max(cap, (level(i, n, t - back) - back * 0.5) * rows);
    }
    float lit = clamp(now - segment, 0.0, 1.0);
    vec3 tone = mix(bar.rgb, peak.rgb, 0.3 * segment / rows);
    col = mix(col, bar.rgb, 0.1 * inBar * inSegment);
    col = mix(col, tone, inBar * inSegment * lit);
    float capMark = 1.0 - smoothstep(-0.5, 0.5, (abs(y - cap - 1.0) - 0.36) * pitch);
    col = mix(col, peak.rgb, inBar * capMark * step(y, rows + 1.0));
  }
  fragColor = vec4(col, 1.0);
}
`,
  fluted: `// @name Fluted glass
// @feel light
// @input speed number 0.3 0..2 Speed
// @input width number 28 8..120 Flute width
// @input strength number 0.6 0..1 Refraction
// @input first color var(--color-brand, #ff7a45) First
// @input second color var(--color-paper, #f6ecff) Second
// @input deep color var(--color-ink, #3a2a8c) Depth
// What stands behind the glass: two broad lights drifting over a deep ground.
vec3 behind(vec2 p, float t) {
  float a = noise(p * 0.8 + vec2(t * 0.09, -t * 0.06));
  float b = noise(p * 0.6 + vec2(-t * 0.05, t * 0.07) + 7.3);
  vec3 col = mix(deep.rgb, first.rgb, smoothstep(0.25, 0.8, a));
  return mix(col, second.rgb, smoothstep(0.4, 0.9, b));
}
void main() {
  float t = u_time * speed;
  float x = uv.x * u_size.x / width;
  float i = floor(x), f = fract(x);
  // Each flute is a lens: it shows a wider, mirrored slice of what is behind its own middle.
  float lens = (f - 0.5) * (1.0 + strength * 5.0);
  vec2 at = vec2((i + 0.5 - lens) * width / u_size.y, uv.y);
  vec3 col = behind(at * 1.6, t);
  float lit = pointed() ? u_pointer.x : 0.5 + 0.35 * sin(t * 0.5);
  float side = 0.5 + 0.36 * clamp((lit - uv.x) * 2.5, -1.0, 1.0);
  float edge = exp(-pow((f - side) / 0.05, 2.0));
  float px = 1.0 / width;
  float seam = smoothstep(0.0, 1.5 * px, min(f, 1.0 - f));
  col *= mix(0.86, 1.0, sin(f * PI)) * mix(0.82, 1.0, seam);
  col += edge * (0.05 + 0.12 * strength);
  fragColor = vec4(col, 1.0);
}
`,
  guilloche: `// @name Guilloche
// @feel technical
// @input speed number 0.2 0..2 Speed
// @input petals number 12 3..32 Petals
// @input rings number 6 2..16 Lines
// @input ground color var(--color-paper, #eef0e6) Ground
// @input line color var(--color-brand, #2f6b55) Lines
void main() {
  vec2 p = centered() * 2.0;
  float r = length(p), th = atan(p.y, p.x);
  float n = floor(petals + 0.5), lines = floor(rings + 0.5);
  float t = u_time * speed * 0.25;
  float pixel = 2.0 / u_size.y;
  float halfLine = 0.55 * pixel;
  // Bands of waves stand 0.3 apart; each is one wave drawn once per line, a step of its phase
  // on, which braids it. Neighbouring bands turn against each other.
  float apart = 0.3, swing = 0.19;
  float nearest = floor(r / apart + 0.5);
  // Each line takes three quarters of what is still bare, so crowded lines stay lines.
  float bare = 1.0;
  for (int db = -1; db <= 1; db++) {
    float b = nearest + float(db);
    if (b < 1.0) continue;
    float waves = n * floor((b + 1.0) * 0.5);
    float turn = (mod(b, 2.0) < 0.5 ? 1.0 : -1.0) * t;
    for (int k = 0; k < 16; k++) {
      if (float(k) >= lines) break;
      float a = waves * th + TAU * float(k) / lines + turn;
      float steep = swing * waves * cos(a) / max(r, 0.05);
      float away = abs(r - b * apart - swing * sin(a)) / sqrt(1.0 + steep * steep);
      bare *= 1.0 - 0.75 * (1.0 - smoothstep(halfLine - 0.5 * pixel, halfLine + 0.5 * pixel, away));
    }
  }
  // The middle: a rose of the same lines.
  if (nearest <= 1.0) {
    // Where the rose's lines crowd under a pixel or two each, they thin out: a small one keeps a clear eye.
    float room = 0.75 * smoothstep(0.0, 1.0, r / (lines * n * 0.5 * pixel));
    for (int k = 0; k < 16; k++) {
      if (float(k) >= lines) break;
      float a = 0.5 * n * th + PI * float(k) / lines + t;
      float reach = 0.17 * abs(sin(a));
      float steep = 0.085 * n * cos(a) / max(r, 0.02);
      float away = abs(r - reach) / sqrt(1.0 + steep * steep);
      bare *= 1.0 - room * (1.0 - smoothstep(halfLine - 0.5 * pixel, halfLine + 0.5 * pixel, away));
    }
  }
  fragColor = vec4(mix(line.rgb, ground.rgb, bare), 1.0);
}
`,
  honeycomb: `// @name Honeycomb
// @feel pattern
// @input speed number 0.4 0..2 Speed
// @input size number 44 14..160 Cell
// @input wall number 0.08 0.02..0.3 Wall
// @input ground color var(--color-ink, #1b1407) Walls
// @input comb color var(--color-brand, #e9a21b) Cells
// @input glow color var(--color-surface, #ffe9a6) Glow
void main() {
  float t = u_time * speed;
  vec2 p = uv * u_size / size;
  // Two offset square grids; the nearer centre of the two is the hexagon's.
  vec2 s = vec2(1.0, 1.7320508), h = s * 0.5;
  vec2 a = mod(p, s) - h, b = mod(p - h, s) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  // The cell's own number, whole: a centre a hair off zero would read another cell's.
  vec2 id = floor((p - g) * vec2(2.0, 1.1547005) + 0.5);
  vec2 q = abs(g);
  float edge = 0.5 - max(q.x, dot(q, s * 0.5));
  float px = 1.0 / size;
  float inside = smoothstep(wall * 0.5 - px * 0.75, wall * 0.5 + px * 0.75, edge);
  float lit = 0.5 + 0.5 * sin(dot(id, vec2(0.28, 0.27)) - t * 1.2 + hash(id) * 1.8);
  lit = pow(lit, 4.0);
  if (pointed()) lit = max(lit, exp(-length(p - g - u_pointer * u_size / size) * 0.55));
  vec3 cellCol = mix(comb.rgb, glow.rgb, lit * 0.85) * (0.86 + 0.28 * smoothstep(0.0, 0.5, edge));
  fragColor = vec4(mix(ground.rgb, cellCol, inside), 1.0);
}
`,
  houndstooth: `// @name Houndstooth
// @feel pattern
// @input speed number 0.1 0..1 Drift
// @input size number 56 16..240 Size
// @input angle number 0 0..90 Angle
// @input ground color var(--color-paper, #f1ece2) Ground
// @input tooth color var(--color-ink, #1d1c1a) Tooth
// 1 over the first half of every whole step of x, 0 over the second, about a pixel soft between.
float firstHalf(float x) {
  float d = abs(fract(x - 0.25) - 0.5) - 0.25;
  float w = fwidth(x) * 0.7 + 1e-5;
  return smoothstep(-w, w, d);
}
void main() {
  vec2 px = rot(radians(angle)) * (uv - 0.5) * u_size + u_time * speed * size * 0.25;
  // Four dark threads, four light, both ways, woven two over two under: where a dark thread
  // crosses a light one the twill's diagonal decides which shows, and that draws the tooth.
  float warp = firstHalf(px.x / size);
  float weft = firstHalf(px.y / size);
  float over = firstHalf((px.x + px.y) / size * 2.0);
  fragColor = vec4(mix(ground.rgb, tooth.rgb, mix(weft, warp, over)), 1.0);
}
`,
  kaleidoscope: `// @name Kaleidoscope
// @feel playful
// @input speed number 0.3 0..2 Speed
// @input wedges number 8 3..16 Mirrors
// @input zoom number 2.5 1..6 Zoom
// @input first color var(--color-brand, #ff5a3c) First
// @input second color var(--color-paper, #fff3d6) Second
// @input third color var(--color-ink, #1d2a6b) Third
void main() {
  vec2 p = centered();
  float t = u_time * speed;
  float wedge = TAU / floor(wedges);
  float a = atan(p.y, p.x) + t * 0.08;
  a = abs(mod(a, wedge) - wedge * 0.5);
  // The same slice of the picture in every mirror: flat glass shards, each picked from the three
  // colours by a slow wash under them.
  vec2 q = length(p) * vec2(cos(a), sin(a)) * zoom + vec2(t * 0.11, t * 0.07);
  vec2 shard = cell(q * 1.5, t * 0.5);
  float wash = noise(q * 0.7 - t * 0.05);
  float pick = fract(wash * 2.2 + floor(shard.x * 4.0) * 0.37);
  float px = zoom * 1.5 / u_size.y;
  float lead = smoothstep(px, 0.015 + px * 3.0, shard.y - shard.x);
  vec3 col = pick < 0.34 ? first.rgb : pick < 0.67 ? second.rgb : third.rgb;
  col = mix(col, mix(first.rgb, second.rgb, wash), 0.18);
  col *= mix(0.45, 1.0, lead) * (0.92 + 0.08 * shard.x);
  fragColor = vec4(col, 1.0);
}
`,
  knit: `// @name Knit
// @feel material
// @input stitch number 22 8..64 Stitch size
// @input stripeEvery number 6 0..12 Stripe every
// @input wool color var(--color-brand, #b5483a) Wool
// @input stripe color var(--color-paper, #f1e7d6) Stripe
void main() {
  vec2 px = uv * u_size;
  vec2 q = px / vec2(stitch, stitch * 0.72);
  float side = fract(q.x) - 0.5;
  float ax = abs(side);
  // Each stitch is a V: its two legs run down to the middle of the column.
  float along = q.y + ax * 1.5;
  float row = floor(along);
  float v = fract(along);
  // The yarn is round: lit on its crown, dark where one row tucks under the next.
  float crown = 1.0 - pow(abs(v - 0.5) * 2.0, 2.0);
  float lit = 0.3 + 0.7 * pow(max(crown, 0.0), 0.6);
  lit *= 0.72 + 0.28 * smoothstep(0.5, 0.36, ax);
  lit *= 0.84 + 0.16 * smoothstep(0.0, 0.1, ax);
  lit *= 1.0 + 0.07 * sign(side);
  // Its plies, only where a stitch is large enough to show them.
  float plies = 0.5 + 0.5 * sin((v * 2.0 - ax * 6.0) * TAU);
  lit *= 1.0 - 0.1 * plies * smoothstep(12.0, 28.0, stitch);
  // Fuzz and uneven dye.
  lit += 0.1 * (noise(px * 0.7) - 0.5) + 0.07 * (noise(q * 0.4 + 7.0) - 0.5);
  if (pointed()) {
    vec2 d = (uv - u_pointer) * vec2(aspect(), 1.0);
    lit *= 1.0 + 0.22 * exp(-dot(d, d) * 9.0);
  }
  float every = floor(stripeEvery + 0.5);
  bool striped = every >= 1.0 && mod(row, every) < 0.5;
  vec3 yarn = striped ? stripe.rgb : wool.rgb;
  fragColor = vec4(yarn * mix(0.36, 1.1, clamp(lit, 0.0, 1.0)), 1.0);
}
`,
  network: `// @name Network
// @feel technical
// @input speed number 0.4 0..2 Speed
// @input density number 7 3..16 Density
// @input reach number 1.1 0.7..1.6 Reach
// @input ground color var(--color-ink, #0a1020) Ground
// @input line color var(--color-brand, #5ea0ff) Lines
// One point drifts in every cell of a grid, so a pixel only asks its nine nearest cells.
vec2 point_(vec2 id, float t) {
  vec2 h = hash2(id);
  return id + 0.5 + 0.38 * sin(t * (0.4 + 0.6 * h.yx) + TAU * h);
}
float segment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
void main() {
  float t = u_time * speed;
  float n = floor(density);
  vec2 p = uv * vec2(aspect(), 1.0) * n;
  float px = n / u_size.y;
  vec2 id = floor(p);
  vec2 pts[9];
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) pts[(y + 1) * 3 + x + 1] = point_(id + vec2(x, y), t);
  vec2 near = pointed() ? u_pointer * vec2(aspect(), 1.0) * n : vec2(-99.0);
  float lines = 0.0, dots = 0.0;
  float dotR = max(1.6 * px, 0.022);
  for (int i = 0; i < 9; i++) {
    float lift = 1.0 + 2.0 * exp(-length(pts[i] - near) * 1.2);
    float d = length(p - pts[i]);
    dots = max(dots, (1.0 - smoothstep(dotR, dotR + 1.2 * px, d)) * min(lift, 1.6) / 1.6 + 0.25 * exp(-d * d / (px * px * 60.0)) * (lift - 1.0));
    if (i == 4) continue;
    float far = length(pts[4] - pts[i]);
    float w = (1.0 - smoothstep(0.4 * px, 1.4 * px, segment(p, pts[4], pts[i]))) * smoothstep(reach, reach * 0.45, far);
    lines = max(lines, w);
  }
  // The four lines that cross this cell between its side neighbours.
  for (int i = 0; i < 4; i++) {
    vec2 a = pts[i < 2 ? 1 : 7], b = pts[mod(float(i), 2.0) < 1.0 ? 3 : 5];
    float w = (1.0 - smoothstep(0.4 * px, 1.4 * px, segment(p, a, b))) * smoothstep(reach, reach * 0.45, length(a - b));
    lines = max(lines, w);
  }
  vec3 col = mix(ground.rgb, line.rgb, clamp(lines * 0.6 + dots, 0.0, 1.0));
  fragColor = vec4(col, 1.0);
}
`,
  petals: `// @name Petals
// @feel weather
// @input speed number 0.35 0..2 Speed
// @input amount number 0.55 0..1 Amount
// @input wind number 0.3 -1..1 Wind
// @input ground color var(--color-paper, #f3ecec) Ground
// @input petal color var(--color-brand, #f0a2b6) Petals
void main() {
  vec2 p = uv * vec2(aspect(), 1.0);
  float t = u_time * speed;
  vec3 col = mix(ground.rgb, petal.rgb, 0.05 + 0.1 * uv.y + 0.08 * (noise(p * 1.6 + 4.0) - 0.5));
  // Four depths, far to near: the far ones small and sharp, the near ones large and out of focus.
  for (int i = 3; i >= 0; i--) {
    float depth = float(i) / 3.0;
    float cells = 2.6 + depth * 7.5;
    vec2 q = p * cells;
    q.y -= t * cells * (0.34 - 0.2 * depth);
    q.x -= t * wind * cells * 0.22 + 0.35 * sin(q.y * 0.7 + float(i) * 2.1);
    vec2 id = floor(q), f = fract(q) - 0.5;
    float r = hash(id + float(i) * 17.3);
    if (r > amount) continue;
    float own = hash(id + 2.7);
    float turn = t * (0.6 + own * 1.3) + own * 40.0;
    vec2 g = rot(0.7 * turn + own * 9.0) * (f - (hash2(id + 5.1) - 0.5) * 0.4);
    g.y /= 0.3 + 0.7 * abs(cos(turn));
    vec2 s = g / (0.13 + 0.08 * own);
    // Round at one end with a small notch, narrow at the other.
    float d = length(vec2(s.x, s.y * (1.5 + 0.5 * s.x))) - 1.0;
    d = max(d, 0.24 - length(s + vec2(1.06, 0.0)));
    float blur = mix(0.42, 0.07, depth);
    float cover = 1.0 - smoothstep(-blur, blur, d);
    vec3 tint = mix(petal.rgb, ground.rgb, 0.4 * hash(id + 8.3) + 0.12 * s.x);
    col = mix(col, tint, cover * mix(0.78, 0.5, depth));
  }
  fragColor = vec4(col, 1.0);
}
`,
  ridges: `// @name Ridgelines
// @feel retro
// @input speed number 0.3 0..2 Speed
// @input count number 22 8..40 Lines
// @input height number 0.5 0..1 Height
// @input ground color var(--color-ink, #0c0c0e) Ground
// @input line color var(--color-paper, #f2f0ea) Lines
void main() {
  float t = u_time * speed;
  float n = floor(count);
  float x = (uv.x - 0.5) * aspect();
  float top = 0.2, gap = 0.68 / n;
  float tall = height * 0.36;
  // Tallest in the middle, flat at the sides, as a pulse seen many times over.
  float middle = 0.12 + 0.88 * exp(-pow(x * 2.1, 2.0));
  float w = 1.1 / u_size.y;
  float amount = 0.0;
  // From the front line back: the first whose crest stands above this pixel hides the rest.
  for (int i = 39; i >= 0; i--) {
    float f = float(i);
    if (f >= n) continue;
    float base = top + (f + 1.0) * gap;
    if (base - tall > uv.y + w * 2.0) continue;
    float crest = noise(vec2(x * 5.0 + f * 13.7, t * 0.35 + f * 0.37));
    crest = (crest * crest * 1.6 + 0.25 * noise(vec2(x * 17.0 - f * 5.1, t * 0.5 + f))) / 1.85;
    float d = uv.y - (base - crest * tall * middle);
    amount = max(amount, 1.0 - smoothstep(w * 0.5, w * 1.6, abs(d)));
    if (d > 0.0) break;
  }
  float edge = smoothstep(0.5, 0.42, abs(uv.x - 0.5) * (1.0 + 0.1 * aspect()));
  fragColor = vec4(mix(ground.rgb, line.rgb, amount * (0.25 + 0.75 * edge)), 1.0);
}
`,
  sand: `// @name Sand
// @feel material
// @input speed number 0.15 0..1 Creep
// @input ripple number 44 14..160 Ripple size
// @input lightAngle number 30 0..360 Light angle
// @input sand color var(--color-paper, #e2c79a) Sand
// @input shade color var(--color-muted, #8a6a45) Shade
// How high the sand stands: ripples across the wind, a short steep face then a long gentle one.
float height(vec2 p, float t) {
  // Crests wander and crowd from place to place, so they fork and die out.
  float bend = 2.8 * noise(p * vec2(0.08, 0.15) + 3.0) + 1.2 * noise(p * vec2(0.2, 0.33) + 21.0);
  float s = fract(p.x + bend - t);
  float face = s < 0.34 ? s / 0.34 : (1.0 - s) / 0.66;
  face = face * face * (3.0 - 2.0 * face);
  return face * smoothstep(0.12, 0.7, noise(p * 0.19 + 40.0));
}
void main() {
  vec2 px = uv * u_size;
  vec2 p = px / ripple;
  float t = u_time * speed * 0.3;
  float a = radians(lightAngle);
  vec2 l = vec2(cos(a), -sin(a));
  float here = height(p, t);
  float slope = (height(p + l * 0.07, t) - here) / 0.07;
  // A face that climbs toward the light turns away from it.
  float lean = 0.5 * slope;
  float lit = clamp(0.5 + 0.5 * (0.5 - lean) / sqrt(1.0 + lean * lean), 0.0, 1.0);
  lit *= 0.86 + 0.28 * fbm(p * 0.13 + 9.0);
  float grain = hash(floor(px));
  lit += 0.07 * (grain - 0.5) + 0.16 * step(0.994, hash(floor(px) + 3.3)) * lit;
  fragColor = vec4(mix(shade.rgb, sand.rgb, 0.18 + 0.82 * clamp(lit, 0.0, 1.0)), 1.0);
}
`,
  scallops: `// @name Scallops
// @feel pattern
// @input speed number 0.3 0..2 Shimmer
// @input size number 72 24..240 Size
// @input rings number 4 2..8 Rings
// @input ground color var(--color-paper, #f2ede3) Ground
// @input line color var(--color-brand, #1f4e79) Lines
void main() {
  // One scale is 1 wide; rows stand a quarter apart, every other one half a scale along,
  // and a lower row lies over the one above it.
  vec2 p = uv * u_size / size;
  float n = floor(rings + 0.5);
  float lowest = floor((p.y + 0.5) / 0.25);
  vec2 centre = vec2(0.0);
  float d = 1.0;
  for (int k = 0; k < 6; k++) {
    float j = lowest - float(k);
    float along = 0.5 * mod(j, 2.0);
    vec2 c = vec2(floor(p.x - along + 0.5) + along, j * 0.25);
    float dist = length(p - c) * 2.0;
    if (dist < 1.0) { centre = c; d = dist; break; }
  }
  // Rings at even steps, the outermost whole inside its scale.
  float halfLine = max(0.7, size * 0.011);
  float radius = 0.5 * size;
  float x = d / (1.0 - 1.3 * halfLine / radius) * n;
  float nearest = max(1.0, floor(x + 0.5));
  float away = abs(x - nearest) / n * radius;
  float mark = 1.0 - smoothstep(halfLine - 0.6, halfLine + 0.6, away);
  float glint = 0.5 + 0.5 * sin(TAU * (0.22 * centre.x + 0.5 * centre.y) - u_time * speed * 1.2);
  float core = 1.0 - smoothstep(-0.6, 0.6, (x - 1.0) / n * radius);
  vec3 col = mix(ground.rgb, line.rgb, 0.05 * (1.0 - d) + core * 0.3 * glint);
  col = mix(col, line.rgb, mark * (0.55 + 0.45 * glint));
  fragColor = vec4(col, 1.0);
}
`,
  sunflower: `// @name Sunflower
// @feel pattern
// @input speed number 0.3 0..2 Turn
// @input seeds number 900 100..2400 Seeds
// @input seedSize number 0.8 0.3..1 Seed size
// @input ground color var(--color-brand, #f2b632) Ground
// @input seed color var(--color-ink, #2a2018) Seeds
// Seed k stands at the golden angle times k, at a distance of the root of k.
const float GOLDEN = 2.39996323;
void main() {
  float turn = u_time * speed * 0.05;
  vec2 p = rot(turn) * centered();
  float n = floor(seeds);
  float rim = 0.5 * length(vec2(aspect(), 1.0));
  float c = rim / sqrt(n);
  float r = length(p), th = atan(p.y, p.x);
  float k0 = r * r / (c * c);
  // Seeds k + F stand beside seed k for the two Fibonacci numbers F near 2.4 roots of k; with
  // them as steps, the seed nearest this pixel is one of a few around where the steps meet it.
  float order = max(2.0, floor(log(2.37 * sqrt(max(k0, 1.0)) * 2.236068) / 0.4812118));
  float fa = floor(pow(1.618034, order) / 2.236068 + 0.5);
  float fb = floor(pow(1.618034, order + 1.0) / 2.236068 + 0.5);
  float da = (fract(fa * GOLDEN / TAU + 0.5) - 0.5) * TAU;
  float db = (fract(fb * GOLDEN / TAU + 0.5) - 0.5) * TAU;
  float det = fa * db - fb * da;
  float i0 = floor((k0 * db - fb * th) / det);
  float j0 = floor((fa * th - k0 * da) / det);
  float best = 9.0, bestK = 0.0;
  for (int a = -1; a <= 2; a++) for (int b = -1; b <= 2; b++) {
    float k = (i0 + float(a)) * fa + (j0 + float(b)) * fb;
    if (k < 0.0 || k >= n) continue;
    float away = length(p - c * sqrt(k) * vec2(cos(k * GOLDEN), sin(k * GOLDEN)));
    if (away < best) { best = away; bestK = k; }
  }
  // Seeds grow toward the rim, and where the pointer is.
  float grown = mix(0.45, 1.0, sqrt(bestK / n));
  if (pointed()) {
    vec2 d = p - rot(turn) * ((u_pointer - 0.5) * vec2(aspect(), 1.0));
    grown = min(1.0, grown + 0.5 * exp(-dot(d, d) * 26.0));
  }
  float radius = 0.92 * c * seedSize * grown;
  float pixel = 1.0 / u_size.y;
  float mark = 1.0 - smoothstep(-0.75 * pixel, 0.75 * pixel, best - radius);
  vec3 col = mix(ground.rgb, seed.rgb, 0.16 * (1.0 - smoothstep(0.0, rim, r)));
  col = mix(col, seed.rgb, mark);
  fragColor = vec4(col, 1.0);
}
`,
  watercolour: `// @name Watercolour
// @feel organic
// @input speed number 0.1 0..1 Speed
// @input scale number 1 0.4..3 Bloom size
// @input edge number 0.6 0..1 Dried edge
// @input paper color var(--color-paper, #f6f1e6) Paper
// @input first color var(--color-brand, #2f6db0) First
// @input second color var(--color-muted, #d76c7c) Second
// How much pigment one wash left here: thin in its middle, gathered where its edge dried.
float wash(float field, float level, float dried) {
  float body = smoothstep(level - 0.03, level + 0.03, field);
  float rim = body * (1.0 - smoothstep(level + 0.015, level + 0.09, field));
  float pool = 0.3 + 0.3 * smoothstep(level, level + 0.3, field);
  return body * pool + rim * dried * 0.6;
}
void main() {
  vec2 px = uv * u_size;
  vec2 p = px / (230.0 * scale);
  float t = u_time * speed * 0.15;
  vec2 bend = vec2(noise(p * 1.7 + 2.0), noise(p * 1.7 + 23.0)) - 0.5;
  float a = fbm(p * 1.1 + bend * 0.7 + vec2(t, 0.0));
  float b = fbm(p * 0.9 - bend * 0.6 + vec2(11.0, 5.0 - t));
  // The paper's tooth: pigment settles into it.
  float tooth = 0.6 * noise(px / 2.3) + 0.4 * noise(px / 6.0);
  float one = clamp(wash(a, 0.52, edge) * (0.78 + 0.44 * tooth), 0.0, 1.0);
  float two = clamp(wash(b, 0.56, edge) * (0.78 + 0.44 * tooth), 0.0, 1.0);
  vec3 col = paper.rgb * (0.965 + 0.05 * tooth);
  col = mix(col, first.rgb, one);
  col = mix(col, second.rgb, two * (1.0 - 0.35 * one));
  // Where the two lie over each other the paper shows through less.
  col *= 1.0 - 0.14 * one * two;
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
