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
  {
    id: "atelier",
    name: "Atelier",
    line: "A fashion house's lookbook: towering Didone, black and bone, pictures cropped full bleed and one red for the season. For fashion, design studios and luxury retail.",
    tags: ["editorial", "luxury", "fashion", "serif", "light"],
    load: () => import("./styles/atelier.ts"),
  },
  {
    id: "letterpress",
    name: "Letterpress",
    line: "A personal newsletter pressed into cotton paper: one Garamond column, Fell small capitals, fleurons and a red drop cap. For essays, letters and newsletters.",
    tags: ["editorial", "long read", "newsletter", "serif", "calm", "light"],
    load: () => import("./styles/letterpress.ts"),
  },
  {
    id: "white-cube",
    name: "White Cube",
    line: "A museum catalogue: works alone in white space, wall labels with accession numbers, rooms by year. For galleries, museums and portfolios.",
    tags: ["minimal", "editorial", "museum", "whitespace", "light"],
    load: () => import("./styles/white-cube.ts"),
  },
  {
    id: "gridfield",
    name: "Gridfield",
    line: "An energy co-op's live board: field green at night, sun, wind and grid in their own colours, every figure with its unit. For energy, climate and utility dashboards.",
    tags: ["technical", "data", "energy", "dashboard", "night-first", "dark"],
    load: () => import("./styles/gridfield.ts"),
  },
  {
    id: "arcade",
    name: "Arcade",
    line: "An arcade cabinet: pixel titles on an 8 px grid, hard offset shadows, sprites built from squares, INSERT COIN. For games and game studios.",
    tags: ["playful", "retro", "pixel", "games", "night-first", "dark"],
    load: () => import("./styles/arcade.ts"),
  },
  {
    id: "almanac",
    name: "Almanac",
    line: "A farmer's almanac: two inks on old paper, double-ruled boxes, tables of days with moons and advice. For gardening, seasonal guides and local calendars.",
    tags: ["editorial", "illustrated", "nature", "serif", "calm", "light"],
    load: () => import("./styles/almanac.ts"),
  },
  {
    id: "bauhaus",
    name: "Bauhaus",
    line: "A school poster of 1927: red square, yellow triangle, blue circle, thick black bars and lower-case Futura. For schools, events and cultural programmes.",
    tags: ["bold", "swiss", "geometric", "events", "light"],
    load: () => import("./styles/bauhaus.ts"),
  },
  {
    id: "memphis",
    name: "Memphis",
    line: "An 80s party: pastels outlined in black, squiggles and confetti, cards tilted, hard shadows. For nightlife, food and youthful brands.",
    tags: ["playful", "bold", "events", "illustrated", "light"],
    load: () => import("./styles/memphis.ts"),
  },
  {
    id: "terminal",
    name: "Terminal",
    line: "A TUI in the browser: one monospace on a character grid, boxed panes titled in their border, inverted selection, a status bar. For developer tools and CLIs.",
    tags: ["technical", "developer", "code", "monospace", "night-first", "dark"],
    load: () => import("./styles/terminal.ts"),
  },
  {
    id: "nordic",
    name: "Nordic",
    line: "Home goods in daylight: oat, birch and wool grey, products on soft rounded plinths, one pine green to act. For interiors and calm commerce.",
    tags: ["calm", "commerce", "home", "whitespace", "light"],
    load: () => import("./styles/nordic.ts"),
  },
  {
    id: "zine",
    name: "Zine",
    line: "A photocopied zine: cut-out headline blocks, tilted scraps held with tape, typewriter text and orange marker. For music scenes, communities and DIY projects.",
    tags: ["bold", "print", "community", "collage", "light"],
    load: () => import("./styles/zine.ts"),
  },
  {
    id: "orbit",
    name: "Orbit",
    line: "A launch page at night: thin type, a planet drawn in one gradient with its rings, specs in mono with units, one cyan. For space, deep tech and hardware launches.",
    tags: ["technical", "launch", "startup", "night-first", "dark"],
    load: () => import("./styles/orbit.ts"),
  },
  {
    id: "apothecary",
    name: "Apothecary",
    line: "A botanical shop: every product a double-bordered label with its Latin name, bottles in sage and amber, dotted ingredient lists. For herbal, skincare and tea shops.",
    tags: ["craft", "commerce", "botanical", "serif", "warm", "light"],
    load: () => import("./styles/apothecary.ts"),
  },
  {
    id: "cartography",
    name: "Cartography",
    line: "An atlas plate: the map is the hero, drawn with contours, condensed place labels, a scale bar and one red route. For travel, outdoor and place-based guides.",
    tags: ["editorial", "map", "travel", "illustrated", "light"],
    load: () => import("./styles/cartography.ts"),
  },
  {
    id: "statute",
    name: "Statute",
    line: "A legal text people can read: numbered clauses in a rail, a plain-language note beside each, amendments marked in amber. For terms, policies, contracts and rules.",
    tags: ["plain language", "accessible", "legal", "documentation", "light"],
    load: () => import("./styles/statute.ts"),
  },
  {
    id: "cloud",
    name: "Cloud",
    line: "A soft product launch: a pastel glow behind the hero, frosted panels, a drawn app window and one violet. For SaaS and modern software products.",
    tags: ["calm", "product", "saas", "startup", "light"],
    load: () => import("./styles/cloud.ts"),
  },
  {
    id: "wireframe",
    name: "Wireframe",
    line: "A hand-drawn wireframe: grey lines with uneven corners, crossed boxes for pictures, one blue for links, yellow notes for the team. For early product thinking.",
    tags: ["playful", "sketch", "product", "illustrated", "light"],
    load: () => import("./styles/wireframe.ts"),
  },
  {
    id: "poster",
    name: "Poster",
    line: "A type poster: words in a condensed face run off the page, acid yellow and black only, facts in a single band. For protests, festivals and bold campaigns.",
    tags: ["bold", "high contrast", "events", "poster", "light"],
    load: () => import("./styles/poster.ts"),
  },
  {
    id: "diner",
    name: "Diner",
    line: "A 1950s roadside diner: a script sign, cherry, teal and mustard on cream, checkerboard strips and priced lists with leaders. For restaurants, cafés and menus.",
    tags: ["playful", "retro", "restaurant", "menu", "light"],
    load: () => import("./styles/diner.ts"),
  },
  {
    id: "hud",
    name: "HUD",
    line: "A starship's heads-up display: cyan lines on blue-black, cut-corner panels, segmented meters, one orange alert. For sci-fi, monitoring and control rooms.",
    tags: ["technical", "dense", "instrument", "night-first", "dark"],
    load: () => import("./styles/hud.ts"),
  },
  {
    id: "receipt",
    name: "Receipt",
    line: "Everything a thermal receipt: narrow strips with torn edges, one monospace, dashed rules, barcodes. For cafés, orders and playful commerce.",
    tags: ["playful", "mono", "commerce", "print", "light"],
    load: () => import("./styles/receipt.ts"),
  },
  {
    id: "chalkboard",
    name: "Chalkboard",
    line: "A café blackboard in a wooden frame: chalk script, drawn underlines, prices after a dash. The light theme is the whiteboard. For cafés, specials and schools.",
    tags: ["playful", "illustrated", "menu", "hand-drawn", "dark"],
    load: () => import("./styles/chalkboard.ts"),
  },
  {
    id: "festival",
    name: "Festival",
    line: "A summer festival by day: a sunset band, a line-up in a huge wide face, round stickers and chunky day tabs. For festivals and outdoor events.",
    tags: ["bold", "events", "music", "playful", "light"],
    load: () => import("./styles/festival.ts"),
  },
  {
    id: "departure",
    name: "Departure",
    line: "Travel as boarding passes: huge station codes, perforated stubs with barcodes, amber only for what changed. For travel, bookings and tickets.",
    tags: ["technical", "travel", "tickets", "data", "light"],
    load: () => import("./styles/departure.ts"),
  },
  {
    id: "wellness",
    name: "Wellness",
    line: "A yoga house by the sea: sand, clay and sage, arches, a soft italic serif, quiet rows of classes. For wellness, studios and slow hospitality.",
    tags: ["calm", "warm", "hospitality", "booking", "serif", "light"],
    load: () => import("./styles/wellness.ts"),
  },
  {
    id: "wire",
    name: "Wire",
    line: "A live news file: entries newest first on a timeline rail, a pulsing LIVE mark, key points boxed, updates tagged. For live blogs, incidents and status pages.",
    tags: ["editorial", "news", "live", "dense", "light"],
    load: () => import("./styles/wire.ts"),
  },
  {
    id: "periodic",
    name: "Periodic",
    line: "Everything an element tile: number, huge symbol, name and one figure, four tints by family, one tile open beside the grid. For courses, catalogues and systems.",
    tags: ["technical", "grid", "education", "data", "light"],
    load: () => import("./styles/periodic.ts"),
  },
  {
    id: "brewery",
    name: "Brewery",
    line: "A taproom at night: every beer a badge with a double copper rule, a western display face, strength as filled squares. For breweries, bars and makers.",
    tags: ["craft", "warm", "badge", "night-first", "dark"],
    load: () => import("./styles/brewery.ts"),
  },
  {
    id: "origami",
    name: "Origami",
    line: "Folded paper: shapes of flat coral and sky triangles lit from the top left, panels with folded corners, light airy type. For children, studios and gentle brands.",
    tags: ["playful", "illustrated", "geometric", "calm", "light"],
    load: () => import("./styles/origami.ts"),
  },
  {
    id: "glass",
    name: "Glass",
    line: "Frosted glass at night: blurred orbs of colour behind, translucent panels with a light edge, light numbers. For smart home, music and dashboards.",
    tags: ["calm", "app", "dashboard", "night-first", "dark"],
    load: () => import("./styles/glass.ts"),
  },
  {
    id: "screenplay",
    name: "Screenplay",
    line: "The screenplay page as the interface: one Courier, scene headings, centred characters, blue revision marks. For writing tools and scripts.",
    tags: ["editorial", "mono", "writing", "paper", "light"],
    load: () => import("./styles/screenplay.ts"),
  },
  {
    id: "neobrutal",
    name: "Neo-brutal",
    line: "Flat bright fills with 2 px black outlines and hard offset shadows; buttons press into them. For fintech, consumer apps and bold products.",
    tags: ["bold", "brutalist", "product", "playful", "light"],
    load: () => import("./styles/neobrutal.ts"),
  },
  {
    id: "collegiate",
    name: "Collegiate",
    line: "An old college: maroon and gold on cream, a drawn crest, varsity slab capitals, scarf stripes. For universities, schools and clubs.",
    tags: ["editorial", "education", "heritage", "serif", "light"],
    load: () => import("./styles/collegiate.ts"),
  },
  {
    id: "darkroom",
    name: "Darkroom",
    line: "A photographer's contact sheet: film strips with edge numbers on neutral grey, grease-pencil circles on the chosen frames. For photography and portfolios.",
    tags: ["minimal", "photography", "portfolio", "night-first", "dark"],
    load: () => import("./styles/darkroom.ts"),
  },
  {
    id: "trailhead",
    name: "Trailhead",
    line: "A park-service trail page: an earth-brown band, a heavy slab, the elevation profile as the picture, signpost facts. For outdoors, parks and routes.",
    tags: ["plain language", "outdoor", "map", "illustrated", "light"],
    load: () => import("./styles/trailhead.ts"),
  },
  {
    id: "cinema",
    name: "Cinema",
    line: "Letterboxed at night: a 2.39:1 golden-hour frame, credits in wide capitals, gold laurels and quiet showtimes. For films, cinemas and premieres.",
    tags: ["editorial", "film", "luxury", "night-first", "dark"],
    load: () => import("./styles/cinema.ts"),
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

/**
 * "Surprise me": a style of `among` (all of them, or those a person narrowed to), picked by
 * `random` (0 ≤ r < 1), and never `after`, the one just shown, while there is another.
 */
export const surpriseStyle = (
  random: () => number,
  among: ReadonlyArray<DesignStyleSummary> = DESIGN_STYLES,
  after: string | null = null,
): DesignStyleSummary | null => {
  const others = among.filter((style) => style.id !== after);
  const pool = others.length > 0 ? others : among;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] ?? null;
};
