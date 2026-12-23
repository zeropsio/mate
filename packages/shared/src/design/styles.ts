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
  {
    id: "deco",
    name: "Deco",
    line: "A 1920s cocktail card in black-green lacquer: a fan of thin gold rays over a half sun, double hairline frames with stepped corners, one enormous word in Poiret One. For hotels, bars, theatres and evening programmes.",
    tags: ["luxury", "hospitality", "events", "ornament", "night-first", "dark"],
    load: () => import("./styles/deco.ts"),
  },
  {
    id: "cells",
    name: "Cells",
    line: "Everything a spreadsheet: column letters and row numbers, a formula bar, one cell selected with its handle, a chart floating over the grid, sheet tabs at the foot. For budgets, plans and data tools.",
    tags: ["grid", "data", "table", "finance", "technical", "light"],
    load: () => import("./styles/cells.ts"),
  },
  {
    id: "scriptorium",
    name: "Scriptorium",
    line: "An illuminated manuscript leaf: a blackletter title, two ruled and justified columns with red and lapis pilcrows, one gold-leaf initial and a vine of gold ivy down the margin. For libraries, museums, history and fantasy worlds.",
    tags: ["editorial", "heritage", "serif", "illustrated", "light"],
    load: () => import("./styles/scriptorium.ts"),
  },
  {
    id: "faceplate",
    name: "Faceplate",
    line: "An instrument's front panel: knobs with printed scales, toggles, slide switches and keys on moulded off-white, read-outs in an LCD window, orange only for pointers and lit LEDs. For audio, devices, smart home and settings.",
    tags: ["technical", "hardware", "controls", "audio", "light"],
    load: () => import("./styles/faceplate.ts"),
  },
  {
    id: "panel",
    name: "Panel",
    line: "A comic book page: uneven panels with 3 px borders and white gutters, halftone dots, speech balloons, yellow caption boxes and one red burst for the action. For stories, launches, clubs and onboarding.",
    tags: ["playful", "illustrated", "bold", "print", "events"],
    load: () => import("./styles/panel.ts"),
  },
  {
    id: "bourse",
    name: "Bourse",
    line: "A financial daily on salmon paper: serif headlines over dense share tables in a condensed sans, triangles in teal and oxblood, a plain line chart, an index strip across the top. For markets, finance and data journalism.",
    tags: ["editorial", "finance", "data", "table", "serif", "light"],
    load: () => import("./styles/bourse.ts"),
  },
  {
    id: "broadside",
    name: "Broadside",
    line: "A Victorian playbill: one tall sheet where every line is a different wood type sized to fill the measure, thick-and-thin rules, pointing hands, black and one red on yellowed paper. For fairs, theatres, markets and loud announcements.",
    tags: ["print", "bold", "retro", "events", "serif", "light"],
    load: () => import("./styles/broadside.ts"),
  },
  {
    id: "circuit",
    name: "Circuit",
    line: "A printed circuit board: solder-mask green, gold traces that turn only at 45 degrees and join the page's blocks, silkscreen labels with reference designators, gold edge fingers at the foot. For hardware, kits, makers and devices.",
    tags: ["technical", "engineering", "mono", "hardware", "night-first", "dark"],
    load: () => import("./styles/circuit.ts"),
  },
  {
    id: "arcana",
    name: "Arcana",
    line: "A deck of celestial cards at night: midnight indigo, fine pale-gold line drawings of moon, sun and an open hand in arched frames, roman numerals above and tracked capitals below. For journals, rituals, astrology and boutiques.",
    tags: ["luxury", "illustrated", "cards", "serif", "night-first", "dark"],
    load: () => import("./styles/arcana.ts"),
  },
  {
    id: "amphora",
    name: "Amphora",
    line: "Greek black-figure pottery: flat black silhouettes with scratched lines on fired clay, a meander band at head and foot, a frieze of dolphins across the page; the dark theme is red-figure. For museums, tavernas, olive oil and anything antique.",
    tags: ["bold", "illustrated", "heritage", "museum", "two-colour", "light"],
    load: () => import("./styles/amphora.ts"),
  },
  {
    id: "banknote",
    name: "Banknote",
    line: "Security engraving: a guilloche rosette of fine green and blush line under the text, wave-band frames with a numeral in each corner, a hatched vignette in an oval, serials printed twice. For certificates, credentials, vouchers and shares.",
    tags: ["luxury", "finance", "engraving", "certificate", "serif", "light"],
    load: () => import("./styles/banknote.ts"),
  },
  {
    id: "teletext",
    name: "Teletext",
    line: "Broadcast text pages at night: 40 characters a row in one dot face, eight saturated colours, double-height headings on full-width bars, a weather map in block mosaics, four coloured keys at the foot. For listings, results, status pages and retro services.",
    tags: ["retro", "bold", "mono", "grid", "night-first", "dark"],
    load: () => import("./styles/teletext.ts"),
  },
  {
    id: "neon",
    name: "Neon",
    line: "Glass-tube signs on a brick wall at night: a huge double-line script lit pink, capitals in cyan and amber tubes, a drawn sign of bent outline, dark glass panels with a glowing edge; by day the same wall painted white, tubes unlit. For bars, late venues, shops and nightlife.",
    tags: ["bold", "retro", "nightlife", "signage", "night-first", "dark"],
    load: () => import("./styles/neon.ts"),
  },
  {
    id: "crossword",
    name: "Crossword",
    line: "A newspaper's puzzle page: a 13 by 13 grid with pencilled answers, the word in hand tinted yellow, clues tight in a narrow sans, every button, heading number and progress mark a square. For puzzles, quizzes, games and daily habits.",
    tags: ["editorial", "paper", "grid", "games", "monochrome", "light"],
    load: () => import("./styles/crossword.ts"),
  },
  {
    id: "poolside",
    name: "Poolside",
    line: "A summer afternoon painted flat: a cerulean sky, white walls that throw hard shadows one way, a pool with wavy light lines, a palm's shadow across a wall, pink and sun yellow; at night the pool is the lamp. For hotels, pools, summer events and playlists.",
    tags: ["calm", "illustrated", "hospitality", "summer", "travel", "light"],
    load: () => import("./styles/poolside.ts"),
  },
  {
    id: "facts",
    name: "Facts",
    line: "Everything a food label's facts panel: a 2 px black box, a heavy title filling its width, bars of three thicknesses between groups, percentages bold and hard right, one green claim badge. For food, comparisons, pricing and specs.",
    tags: ["bold", "print", "data", "table", "commerce", "light"],
    load: () => import("./styles/facts.ts"),
  },
  {
    id: "shadowbox",
    name: "Shadowbox",
    line: "Layered cut paper in a deep frame: rounded holes of one teal stepping from pale to deep, each casting a soft shadow on the next, a moonlit valley in the innermost; the dark theme is the box lit from behind. For bedtime, nature, meditation and gentle apps.",
    tags: ["calm", "illustrated", "kids", "depth", "light"],
    load: () => import("./styles/shadowbox.ts"),
  },
  {
    id: "op",
    name: "Op",
    line: "Optical art of the 1960s: pure black and white, half the screen a field of upright stripes pushed out as a sphere, huge tight capitals, nested rings and squares as pictures, one blue for the one action. For eyewear, galleries, conferences and loud identities.",
    tags: ["bold", "high contrast", "monochrome", "geometric", "illustrated", "light"],
    load: () => import("./styles/op.ts"),
  },
  {
    id: "cutout",
    name: "Cutout",
    line: "Paper cut with scissors: big lobed leaves, a faceted sun, a bird and a star in flat blue, orange, yellow, green and pink on warm white, letters cut crooked with one word in a block of ink. For festivals, small presses, museums and anything joyful.",
    tags: ["bold", "illustrated", "playful", "events", "paper", "light"],
    load: () => import("./styles/cutout.ts"),
  },
  {
    id: "folk",
    name: "Folk",
    line: "Embroidery on linen: a mirrored tree of life with two birds in red, deep blue and mustard, cross-stitch bands of diamonds across the page, panels stitched along top and bottom only; the dark theme is indigo cloth. For bakeries, craft markets, folk festivals and family tables.",
    tags: ["warm", "craft", "illustrated", "heritage", "ornament", "light"],
    load: () => import("./styles/folk.ts"),
  },
  {
    id: "isometric",
    name: "Isometric",
    line: "A small town in true isometric projection: a depot, vans, containers and firs as flat boxes in three shades each, no outlines and no shadows, small isometric objects for icons; at night the windows light up. For logistics, city services and infrastructure.",
    tags: ["illustrated", "playful", "product", "logistics", "geometric", "light"],
    load: () => import("./styles/isometric.ts"),
  },
  {
    id: "bento",
    name: "Bento",
    line: "A keynote's summary slide as a page: one grid of 28 px tiles of different spans on soft grey, each one fact said big, a huge numeral, one drawn object or one word in a gradient; one black tile, three in colour. For releases, devices and product summaries.",
    tags: ["bold", "product", "launch", "grid", "minimal", "light"],
    load: () => import("./styles/bento.ts"),
  },
  {
    id: "circular",
    name: "Circular",
    line: "A grocer's weekly flyer: a crowded grid of offer boxes with flat drawn products, prices set huge with raised, underlined cents, the best ones in a yellow starburst with a red shadow, red banners with a slanted end. For shops, offers, deals and price lists.",
    tags: ["bold", "print", "commerce", "retail", "illustrated", "light"],
    load: () => import("./styles/circular.ts"),
  },
  {
    id: "dossier",
    name: "Dossier",
    line: "A case file on a desk: a manila folder with a tab, typed sheets with black redaction bars and turned rubber stamps, a paper-clipped grainy photograph, a routing slip with pen initials; at night the same file under a lamp. For archives, investigations, incident reviews and mystery games.",
    tags: ["paper", "editorial", "mono", "archive", "illustrated", "light"],
    load: () => import("./styles/dossier.ts"),
  },
  {
    id: "diagonal",
    name: "Diagonal",
    line: "A constructivist poster as a page: a red wedge driving into a black circle, heavy condensed capitals set along a 20 degree slant, a halftone megaphone, leaning chips and striped bands, three inks only. For co-operatives, film clubs, programmes and calls to join.",
    tags: ["bold", "print", "retro", "events", "condensed", "light"],
    load: () => import("./styles/diagonal.ts"),
  },
  {
    id: "pictogram",
    name: "Pictogram",
    line: "Picture statistics of the 1930s: every amount a row of identical flat figures, ships, loaves and houses, each standing for a stated number, in brick red, slate blue, ochre and black on warm grey, read by counting. For yearbooks, annual reports and public figures.",
    tags: ["data", "illustrated", "technical", "report", "civic", "light"],
    load: () => import("./styles/pictogram.ts"),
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
