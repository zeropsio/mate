const working = "Working on a design";
const standing = "How the design stands";
const real = "A page as a style draws it";
const played = "Played";

export default {
  title: "Design canvas",
  area: "Panels",
  states: [
    { id: "drawing", group: working, label: "Juno draws a screen" },
    { id: "new-pages", group: working, label: "Juno draws three new pages and ends her turn" },
    {
      id: "helpers",
      group: working,
      label: "Juno's three helpers draw Home, Rooms and Room, each whole in one write",
    },
    {
      id: "theirs",
      group: working,
      label: "Another Mate's helpers draw here, each hand gone as its helper ends",
    },
    {
      id: "back-beside",
      group: working,
      label: "Ben brings back his Menu, deleted by Ana, while a new Menu stands",
    },
    { id: "selected", group: working, label: "One element selected" },
    { id: "several", group: working, label: "Several selected" },
    { id: "many", group: working, label: "Sixty screens" },
    {
      id: "bars",
      group: working,
      label: "The top edge full: faces at work, their Stop, and new pages out of view",
    },
    { id: "fonts", group: real, label: "Two faces taken from another site" },
    { id: "empty", group: standing, label: "No screens yet" },
    { id: "starting", group: standing, label: "Started from words: Juno is starting" },
    { id: "away", group: standing, label: "The Mate is away" },
    { id: "gone", group: standing, label: "The design is gone" },
    { id: "look-only", group: standing, label: "Look only" },
    { id: "slow", group: standing, label: "A busy Mate: late answers, writes meanwhile" },
    {
      id: "slow-writes",
      group: standing,
      label: "A busy Mate: late answers, writes every 1.5 s whatever is asked",
    },
    {
      id: "slow-colleague",
      group: standing,
      label: "A busy Mate: late answers, a colleague's change every 1.5 s",
    },
    { id: "ledger", group: real, label: "A long page: a ledger with tables" },
    { id: "sixty-long", group: real, label: "Sixty long screens while Juno draws one more" },
    {
      id: "twelve-long",
      group: real,
      label: "Twelve long screens, nobody drawing: a hand's own pace",
    },
    {
      id: "held-free",
      group: real,
      label: "A free group in a hero, a list of rows round links, sections under them",
    },
    {
      id: "hands",
      group: real,
      label: "Laid-out pages for a hand: a form, a table, steps, cards, a photo",
    },
    { id: "bench", group: real, label: "An empty bench: three grey boxes for the everyday acts" },
    {
      id: "row-hands",
      group: real,
      label:
        "Rows a hand pulls items in and pads: a grid, a flex row, a column, a wrap, right to left",
    },
    { id: "rows", group: real, label: "Screens that stand in rows, as a Mate drew them" },
    {
      id: "opening",
      group: real,
      label: "Opened anew: the Mate answers late; six pages, faces from another site",
    },
    {
      id: "close",
      group: real,
      label: "A page to look at close up: words large and small, an icon, a photo, a phone beside",
    },
    {
      id: "grain",
      group: real,
      label: "A style's grain over the whole page: a press goes through",
    },
    { id: "words", group: working, label: "A headline whose words follow a variable" },
    {
      id: "use-words",
      group: working,
      label: "The hero is a component in use: its headline has a slanted word and a line break",
    },
    {
      id: "tidied",
      group: standing,
      label: "Tidied: rows that wrap, Home's versions, an app page",
    },
    {
      id: "notes",
      group: working,
      label: "Five notes: a thread, a Mate's, one done, one beside the screens",
    },
    { id: "notes-drawing", group: working, label: "The same notes while Juno draws a screen" },
    {
      id: "system",
      group: real,
      label: "Fernwood's design system: the pages drawn from its app's theme",
    },
    {
      id: "system-components",
      group: real,
      label:
        "The same once its components came in: each in its states, and the Button's every state",
    },
    {
      id: "system-apart",
      group: real,
      label: "The app moved on since: its brand and its cards' corners, said where they differ",
    },
    {
      id: "system-unread",
      group: real,
      label: "A design system where no stylesheet held the app's look: its pages wait for it",
    },
    { id: "played", group: played, label: "Home played: the way back, every screen, its devices" },
    { id: "played-phone", group: played, label: "Home's phone page played, in a phone's shape" },
  ],
} as const;
