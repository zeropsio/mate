const wayIn = "The way in";
const open = "A design open";
const away = "Its Mate away";
const first = "A new Mate";

export default {
  title: "Designs",
  area: "Conversation",
  states: [
    { id: "empty", group: wayIn, label: "No design yet: the name and the wall to start from" },
    {
      id: "system-none",
      group: wayIn,
      label: "The app states no theme in a file: its design system from what the Mate reads",
    },
    { id: "system-reading", group: wayIn, label: "The app's stylesheet still being read" },
    {
      id: "on-system",
      group: wayIn,
      label: "A new design where the design system stands: it starts on it",
    },
    {
      id: "system-open",
      group: open,
      label: "Its design system just started: the pages drawn from its app's theme",
    },
    { id: "several", group: wayIn, label: "Three designs" },
    { id: "ninety", group: wayIn, label: "Ninety designs: only the cards in sight read theirs" },
    { id: "new", group: wayIn, label: "A new design beside three: its name and the wall" },
    { id: "elsewhere", group: wayIn, label: "One not in the project" },
    { id: "one-open", group: open, label: "Checkout open, the conversation beside it" },
    {
      id: "on-its-way",
      group: open,
      label: "Edit in my Mate before the colleague's design is here: it waits, said so",
    },
    { id: "reopened", group: open, label: "Opened again after a reload: Juno's read comes in 4 s" },
    { id: "alone", group: open, label: "The panel maximized: the conversation is away" },
    { id: "past", group: open, label: "Looked at as it was three hours ago" },
    { id: "past-reading", group: open, label: "The same, still being read: nothing is drawn" },
    { id: "past-unread", group: open, label: "Its past cannot be read: a pressed row says why" },
    { id: "history-reading", group: open, label: "Its history open, the saved states still read" },
    { id: "history-failed", group: open, label: "Its history open, the saved states unread" },
    { id: "history-none", group: open, label: "Its history open, nothing saved or changed yet" },
    { id: "visitor", group: open, label: "Its history to one who may only look" },
    { id: "juno-draws", group: open, label: "While Juno draws: its change after my third" },
    { id: "deleted", group: open, label: "A colleague deleted it while it was open here" },
    { id: "newer-than-draft", group: open, label: "Drawn on since its Draft went to review" },
    {
      id: "saving-long",
      group: open,
      label: "Drawn on, and not saved after longer than a save takes: it says Saving in its room",
    },
    { id: "chip", group: open, label: "The Hero pointed at: a chip in the composer" },
    { id: "sent", group: open, label: "The message sent with its chip" },
    { id: "at", group: open, label: "@b in the composer: the Bag, the Button, then files" },
    {
      id: "away-stopped",
      group: away,
      label: "Juno stopped: Checkout as the project saved it, Start",
    },
    { id: "away-starting", group: away, label: "Juno starting: as saved, no press" },
    { id: "away-updating", group: away, label: "Juno updating: as saved, no press" },
    { id: "away-unreachable", group: away, label: "Juno unreachable: as saved, Try now" },
    {
      id: "away-back",
      group: away,
      label: "Juno comes back four seconds in: its unsaved Bag title comes in, the view kept",
    },
    { id: "away-reading", group: away, label: "Juno stopped, the save still read through HQ" },
    { id: "away-unsaved", group: away, label: "Juno stopped, a design the project never saved" },
    { id: "away-list", group: away, label: "The list while Juno is stopped: the project's, Start" },
    { id: "away-list-none", group: away, label: "The list unread while Juno is stopped" },
    {
      id: "first-loading",
      group: first,
      label:
        "A new Mate opens its designs: the project's list at once, its pages and presses waiting",
    },
    {
      id: "first-coming",
      group: first,
      label: "The first design's pages come in their places, the rest still waiting",
    },
    { id: "first-all", group: first, label: "The Mate's own list: every page and press there" },
  ],
} as const;
