type ParsedThemeColor = Readonly<{ l: number; a: number; b: number; alpha: number }>;

const OKLCH_PATTERN = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+(-?[\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/u;

function linearToSrgb(value: number): number {
  const converted = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, converted)) * 255);
}

/** A palette colour as OKLab, or null for one that is not written as OKLCH. */
export function parseThemeColor(value: string): ParsedThemeColor | null {
  const match = OKLCH_PATTERN.exec(value);
  if (!match) return null;
  const chroma = Number(match[2]);
  const hue = (Number(match[3]) * Math.PI) / 180;
  return {
    l: Number(match[1]),
    a: chroma * Math.cos(hue),
    b: chroma * Math.sin(hue),
    alpha: match[4] === undefined ? 1 : Number(match[4]),
  };
}

function srgbChannels(color: ParsedThemeColor): readonly [number, number, number] {
  const l = (color.l + 0.3963377774 * color.a + 0.2158037573 * color.b) ** 3;
  const m = (color.l - 0.1055613458 * color.a - 0.0638541728 * color.b) ** 3;
  const s = (color.l - 0.0894841775 * color.a - 1.291485548 * color.b) ** 3;
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** A browser reads `<meta name="theme-color">` as sRGB, so the palette's OKLCH is converted. */
export function themeColorToSrgb(value: string): string {
  const color = parseThemeColor(value);
  if (!color) return value;
  const channels = srgbChannels(color);
  return color.alpha < 1
    ? `rgba(${channels.join(", ")}, ${Number(color.alpha.toFixed(4))})`
    : `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

function relativeLuminance(value: string): number {
  const color = parseThemeColor(value);
  if (!color) throw new TypeError(`Expected a theme color, received ${value}`);
  const [red, green, blue] = srgbChannels(color)
    .map((channel) => channel / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

/** WCAG 2 contrast for opaque theme and brand colors. */
export function contrastRatio(first: string, second: string): number {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
  );
}
