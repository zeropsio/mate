/**
 * The design styles a person or an agent starts from: each a theme and one screen that shows it.
 *
 * The list holds only each style's id, name, line and tags, so it stays a few kilobytes; a style's
 * theme, guidance and sample live in its own file under `styles/` and load only when asked for.
 */
export interface DesignStyleSummary {
  readonly id: string;
  readonly name: string;
  /** What it feels like and where it fits, one line. */
  readonly line: string;
  readonly tags: ReadonlyArray<string>;
}

/** What a style's own file holds. */
export interface DesignStyleBody {
  /** `theme.css`, whole: font imports, `@theme` variables, `[data-theme="dark"]`. */
  readonly theme: string;
  /** How to compose in it: what to do and what never to do, for the agent. */
  readonly guidance: string;
  /** A finished screen in it, the picker's picture and the agent's example. */
  readonly sample: string;
}

export interface DesignStyle extends DesignStyleSummary, DesignStyleBody {}

interface StyleEntry extends DesignStyleSummary {
  readonly load: () => Promise<{ readonly default: DesignStyleBody }>;
}

const ENTRIES: ReadonlyArray<StyleEntry> = [
  {
    id: "broadsheet",
    name: "Broadsheet",
    line: "A newspaper's front page: serif headlines, hairline column rules, one red for kickers.",
    tags: ["editorial", "publishing", "long read", "serif", "light"],
    load: () => import("./styles/broadsheet.ts"),
  },
  {
    id: "raster",
    name: "Raster",
    line: "A Swiss poster as a page: one grotesque, a 12-column grid broken once, black rules, one red block. For institutions and programmes.",
    tags: ["swiss", "grid", "institutional", "museum", "timetable", "light"],
    load: () => import("./styles/raster.ts"),
  },
  {
    id: "riso",
    name: "Riso",
    line: "Two-ink risograph: fluorescent pink and blue overprinted to purple, misregistered type, halftone and grain. For community spaces, zines and events.",
    tags: ["print", "risograph", "playful", "community", "events", "light"],
    load: () => import("./styles/riso.ts"),
  },
  {
    id: "observatory",
    name: "Observatory",
    line: "A telescope's night console: dim reds on near-black, monospaced figures with units, time as a dusk-to-dawn axis. For night-time tools and instruments.",
    tags: ["technical", "instrument", "night-first", "monospace", "dense", "dark"],
    load: () => import("./styles/observatory.ts"),
  },
  {
    id: "dispatch",
    name: "Dispatch",
    line: "A working operations board: 13 px Geist, tabular figures, 1 px rules, square status glyphs, orange only for exceptions. For logistics, ops and admin tables.",
    tags: ["technical", "data-dense", "table", "operations", "light"],
    load: () => import("./styles/dispatch.ts"),
  },
  {
    id: "kiln",
    name: "Kiln",
    line: "Warm studio craft: soft, wonky Fraunces on oat paper, terracotta and celadon, hand-drawn circles and rubber stamps. For small makers and booking.",
    tags: ["craft", "booking", "small business", "warm", "illustrated", "serif", "light"],
    load: () => import("./styles/kiln.ts"),
  },
  {
    id: "field-guide",
    name: "Field Guide",
    line: "A naturalist's notebook: Garamond and typed codes on graph paper, plants drawn in line, specimen labels. For science, surveys and nature.",
    tags: ["nature", "science", "survey", "editorial", "serif", "mono", "light"],
    load: () => import("./styles/field-guide.ts"),
  },
  {
    id: "civic",
    name: "Civic",
    line: "A public service form: one 640 px column, 19 px Public Sans, a thick yellow focus and plain words. For anything a citizen must finish.",
    tags: ["government", "forms", "accessible", "plain language", "light"],
    load: () => import("./styles/civic.ts"),
  },
  {
    id: "system-one",
    name: "System One",
    line: "A 1-bit desktop of the mid-1980s: striped title bars, dithered grounds, hard 2 px shadows. For archives, tools and playful catalogues.",
    tags: ["retro", "desktop", "monochrome", "pixel", "playful"],
    load: () => import("./styles/system-one.ts"),
  },
  {
    id: "maison",
    name: "Maison",
    line: "A quiet luxury hotel: light Cormorant on bone paper, forest ink, brass hairlines, tiny tracked caps and a painted landscape. For things sold slowly.",
    tags: ["luxury", "hospitality", "serif", "editorial", "light"],
    load: () => import("./styles/maison.ts"),
  },
  {
    id: "meeple",
    name: "Meeple",
    line: "A board-game café as game pieces: heavy Bricolage, thick ink outlines, hard offset shadows, tomato, mustard and teal. For playful venues, bookings and clubs.",
    tags: ["playful", "hospitality", "booking", "events", "bold", "illustrated", "light"],
    load: () => import("./styles/meeple.ts"),
  },
  {
    id: "early-reader",
    name: "Early Reader",
    line: "A picture-book app for children of 6 to 9: Andika for reading, wobbly hand-cut shapes, a drawn path of stops, 56 px taps, a moonlit bedtime theme.",
    tags: ["kids", "education", "reading", "illustrated", "accessible", "light"],
    load: () => import("./styles/early-reader.ts"),
  },
  {
    id: "track",
    name: "Track",
    line: "A running club's results board: forward-leaning italic Barlow Condensed, lane-stripe rules, a skewed orange bar behind the times that matter. For sport and results.",
    tags: ["sport", "results", "table", "data", "condensed", "bold", "light"],
    load: () => import("./styles/track.ts"),
  },
  {
    id: "hearth",
    name: "Hearth",
    line: "A member's account book: Source Serif figures set on the decimal, double rules under totals, plain words beside every number. For pensions, savings and money.",
    tags: ["finance", "ledger", "serif", "calm", "data", "light"],
    load: () => import("./styles/hearth.ts"),
  },
  {
    id: "skillet",
    name: "Skillet",
    line: "A maker's product page: a big quiet stage, the product as an engineering drawing, specs in a title block, ember only on the buy button. For well-made goods.",
    tags: ["commerce", "product", "engineering", "serif", "whitespace", "light"],
    load: () => import("./styles/skillet.ts"),
  },
  {
    id: "clinic",
    name: "Clinic",
    line: "A calm patient app in Atkinson Hyperlegible: 19 px type, sage panels, segmented progress rings, states shown by shape and word. For health and care.",
    tags: ["health", "accessible", "large type", "patient", "light"],
    load: () => import("./styles/clinic.ts"),
  },
  {
    id: "manual",
    name: "Manual",
    line: "A printed developer manual at night: numbered sections in the margin, margin notes, code set large on a deep well, one orange accent. For docs and API guides.",
    tags: ["documentation", "developer", "technical", "code", "night-first", "dark"],
    load: () => import("./styles/manual.ts"),
  },
  {
    id: "preprint",
    name: "Preprint",
    line: "A LaTeX paper on screen: justified STIX text, numbered small-caps sections, a plotted figure, set equations, three-rule tables and footnotes. For research and reports.",
    tags: ["academic", "research", "paper", "serif", "long read", "light"],
    load: () => import("./styles/preprint.ts"),
  },
  {
    id: "workbench",
    name: "Workbench",
    line: "A quiet working tool on warm greys: Onest and Martian Mono on a 4 px grid, keyboard hints, highlighter yellow only for selection. For trackers and internal tools.",
    tags: ["product", "app", "issue tracker", "keyboard", "calm", "light"],
    load: () => import("./styles/workbench.ts"),
  },
  {
    id: "wayfinding",
    name: "Wayfinding",
    line: "Railway signage as a screen: Overpass caps, departure-board rows, platform badges, a 45-degree line map, line colours as the only colour. For transit and venues.",
    tags: ["transit", "signage", "timetable", "map", "high contrast", "light"],
    load: () => import("./styles/wayfinding.ts"),
  },
  {
    id: "tidal",
    name: "Tidal",
    line: "A record label's night stage: enormous cropped Syne, one acid chartreuse, vertical edge type and a vinyl drawn in CSS. For music, releases and loud launches.",
    tags: ["music", "editorial", "night-first", "bold", "events", "dark"],
    load: () => import("./styles/tidal.ts"),
  },
  {
    id: "blueprint",
    name: "Blueprint",
    line: "A cyanotype drawing sheet: white and pale-cyan line work on prussian blue, hatched walls, dimension ticks and a title block. For configurators and things made to measure.",
    tags: ["architecture", "technical", "drawing", "configurator", "mono", "dark"],
    load: () => import("./styles/blueprint.ts"),
  },
  {
    id: "raw",
    name: "Raw",
    line: "The browser's own page, used on purpose: Times and Courier, blue underlined links, 3 px black boxes and one yellow highlighter mark. For notices and no-nonsense pages.",
    tags: ["brutalist", "plain", "community", "table", "serif", "mono", "light"],
    load: () => import("./styles/raw.ts"),
  },
  {
    id: "ma",
    name: "Ma",
    line: "A six-seat tea room on washi: a vertical Mincho title, composed emptiness, a thin-line tatami plan and one vermilion seal. For quiet, seasonal hospitality.",
    tags: ["japanese", "minimal", "hospitality", "booking", "serif", "light"],
    load: () => import("./styles/ma.ts"),
  },
];

export const DESIGN_STYLES: ReadonlyArray<DesignStyleSummary> = ENTRIES.map(
  ({ id, name, line, tags }) => ({ id, name, line, tags }),
);

/** One style whole; null for an id the list does not have. */
export const loadDesignStyle = async (id: string): Promise<DesignStyle | null> => {
  const entry = ENTRIES.find((candidate) => candidate.id === id);
  if (entry === undefined) return null;
  const { default: body } = await entry.load();
  return { id: entry.id, name: entry.name, line: entry.line, tags: entry.tags, ...body };
};
