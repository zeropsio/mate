/**
 * Mate's own scripts that draw: a person puts one on an element and it is copied into the design as
 * `scripts/<id>.js`. A script is a function's body: it gets `input` (its `@input`s, numbers as
 * numbers) and `size` (the element's width and height in CSS pixels) and returns the element's
 * content as HTML or SVG. It runs only inside a screen's sandboxed page. Colours may be variables
 * (`var(--color-brand)`): use them in a `style`, where CSS reads them.
 */
import { readCodeHead } from "../shaders/code.ts";

export interface GalleryScript {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

const SOURCES: Readonly<Record<string, string>> = {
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
  line: `// @name Line chart
// @input values text "8, 11, 9, 14, 13, 18, 17, 22, 26" Values
// @input color color var(--color-brand, #0ea5e9) Line
// @input fill number 0.18 0..1 Area
// @input weight number 2.5 1..8 Weight
const values = input.values.split(",").map(Number).filter((n) => Number.isFinite(n));
const width = Math.max(size.width, 40);
const height = Math.max(size.height, 40);
const pad = input.weight * 2;
const low = Math.min(...values);
const high = Math.max(...values);
const span = high - low || 1;
const points = values.map((value, index) => [
  pad + (index * (width - pad * 2)) / Math.max(values.length - 1, 1),
  pad + (1 - (value - low) / span) * (height - pad * 2),
]);
const path = points.map(([x, y], index) => \`\${index === 0 ? "M" : "L"}\${x.toFixed(1)} \${y.toFixed(1)}\`).join(" ");
const last = points[points.length - 1] ?? [0, 0];
const area = \`\${path} L\${last[0]} \${height} L\${points[0]?.[0] ?? 0} \${height} Z\`;
return \`<svg width="100%" height="100%" viewBox="0 0 \${width} \${height}" role="img">
<path d="\${area}" style="fill:\${input.color};opacity:\${input.fill}"/>
<path d="\${path}" style="fill:none;stroke:\${input.color};stroke-width:\${input.weight};stroke-linejoin:round;stroke-linecap:round"/>
<circle cx="\${last[0]}" cy="\${last[1]}" r="\${input.weight * 1.8}" style="fill:\${input.color}"/>
</svg>\`;
`,
  donut: `// @name Donut
// @input values text "48, 27, 15, 10" Shares
// @input colors text "var(--color-brand, #4f46e5), var(--color-ink, #111827), var(--color-muted, #9ca3af), var(--color-line, #e5e7eb)" Colours
// @input thickness number 18 2..60 Thickness
// @input label text "48%" Middle
// @input ink color var(--color-ink, #111827) Words
const values = input.values.split(",").map(Number).filter((n) => n > 0);
const colors = input.colors.split(/,(?![^(]*\\))/).map((color) => color.trim());
const side = Math.max(Math.min(size.width, size.height), 40);
const r = (side - input.thickness) / 2;
const around = 2 * Math.PI * r;
const total = values.reduce((sum, value) => sum + value, 0) || 1;
let start = 0;
const arcs = values
  .map((value, index) => {
    const length = (value / total) * around;
    const arc = \`<circle cx="\${side / 2}" cy="\${side / 2}" r="\${r}" style="fill:none;stroke:\${colors[index % colors.length]};stroke-width:\${input.thickness}" stroke-dasharray="\${length} \${around - length}" stroke-dashoffset="\${-start}" transform="rotate(-90 \${side / 2} \${side / 2})"/>\`;
    start += length;
    return arc;
  })
  .join("");
return \`<svg width="100%" height="100%" viewBox="0 0 \${side} \${side}" role="img">\${arcs}<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" style="fill:\${input.ink};font:600 \${Math.round(side / 6)}px system-ui">\${input.label}</text></svg>\`;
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
  pattern: `// @name Pattern
// @input kind choice dots|grid|diagonal|plus Kind
// @input gap number 16 4..80 Spacing
// @input color color var(--color-line, #d4d4d8) Colour
// @input weight number 1.5 0.5..6 Weight
const g = input.gap;
const w = input.weight;
const shapes = {
  dots: \`<circle cx="\${g / 2}" cy="\${g / 2}" r="\${w}" style="fill:\${input.color}"/>\`,
  grid: \`<path d="M\${g} 0V\${g}H0" style="fill:none;stroke:\${input.color};stroke-width:\${w}"/>\`,
  diagonal: \`<path d="M0 \${g}L\${g} 0" style="fill:none;stroke:\${input.color};stroke-width:\${w}"/>\`,
  plus: \`<path d="M\${g / 2 - w * 2} \${g / 2}h\${w * 4}M\${g / 2} \${g / 2 - w * 2}v\${w * 4}" style="fill:none;stroke:\${input.color};stroke-width:\${w}"/>\`,
};
return \`<svg width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none" aria-hidden="true"><defs><pattern id="p" width="\${g}" height="\${g}" patternUnits="userSpaceOnUse">\${shapes[input.kind] ?? shapes.dots}</pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>\`;
`,
};

export const SCRIPT_GALLERY: ReadonlyArray<GalleryScript> = Object.entries(SOURCES).map(
  ([id, text]) => ({ id, name: readCodeHead(`scripts/${id}.js`, text).name, text }),
);

/** The file a gallery script is copied to in a design. */
export const galleryScriptFile = (id: string): string => `scripts/${id}.js`;
