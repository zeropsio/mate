/**
 * Code files of the paint flow's design, as a design holds them once copied from the gallery.
 */

export const FIXTURE_SHADERS: Readonly<Record<string, string>> = {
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
};

export const FIXTURE_SCRIPTS: Readonly<Record<string, string>> = {
  bars: `// @name Bar chart
// @input values text "12, 19, 7, 24, 15, 28, 21" Values
// @input labels text "Mon, Tue, Wed, Thu, Fri, Sat, Sun" Labels
// @input color color var(--color-brand, #4f46e5) Bars
// @input ink color var(--color-muted, #6b7280) Words
// @input gap number 10 0..40 Gap
// @input radius number 4 0..20 Corners
const values = input.values.split(",").map(Number).filter((n) => Number.isFinite(n));
const labels = input.labels.split(",").map((label) => label.trim());
const width = Math.max(size.width, 40);
const height = Math.max(size.height, 40);
const foot = labels.some(Boolean) ? 22 : 0;
const top = Math.max(...values, 1);
const step = width / Math.max(values.length, 1);
const bar = Math.max(step - input.gap, 1);
const bars = values
  .map((value, index) => {
    const h = ((height - foot) * value) / top;
    const x = index * step + (step - bar) / 2;
    const label = labels[index]
      ? \`<text x="\${x + bar / 2}" y="\${height - 6}" text-anchor="middle" style="fill:\${input.ink};font:500 11px system-ui">\${labels[index]}</text>\`
      : "";
    return \`<rect x="\${x}" y="\${height - foot - h}" width="\${bar}" height="\${h}" rx="\${input.radius}" style="fill:\${input.color}"/>\${label}\`;
  })
  .join("");
return \`<svg width="100%" height="100%" viewBox="0 0 \${width} \${height}" preserveAspectRatio="none" role="img">\${bars}</svg>\`;
`,
  calendar: `// @name Calendar
// @input month number 3 1..12 Month
// @input year number 2027 1970..2100 Year
// @input start choice monday|sunday Week starts
// @input marked text "4, 12, 13, 26" Marked days
// @input accent color var(--color-brand, #4f46e5) Marks
// @input ink color var(--color-ink, #111827) Days
// @input muted color var(--color-muted, #9ca3af) Week names
const first = new Date(input.year, input.month - 1, 1);
const days = new Date(input.year, input.month, 0).getDate();
const offset = input.start === "sunday" ? first.getDay() : (first.getDay() + 6) % 7;
const names = input.start === "sunday" ? ["S", "M", "T", "W", "T", "F", "S"] : ["M", "T", "W", "T", "F", "S", "S"];
const marked = new Set(input.marked.split(",").map((day) => Number(day.trim())));
const title = first.toLocaleDateString("en", { month: "long", year: "numeric" });
const cell = "display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:999px;font:500 13px system-ui";
const head = names.map((name) => \`<span style="\${cell};color:\${input.muted};font-size:11px">\${name}</span>\`).join("");
const blanks = Array.from({ length: offset }, () => "<span></span>").join("");
const cells = Array.from({ length: days }, (_, index) => {
  const day = index + 1;
  const on = marked.has(day);
  return \`<span style="\${cell};color:\${on ? "#fff" : input.ink};background:\${on ? input.accent : "transparent"}">\${day}</span>\`;
}).join("");
return \`<div style="display:flex;flex-direction:column;gap:10px;width:100%"><strong style="font:600 15px system-ui;color:\${input.ink}">\${title}</strong><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">\${head}\${blanks}\${cells}</div></div>\`;
`,
};
