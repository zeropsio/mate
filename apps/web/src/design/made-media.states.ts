const menu = "The Picture menu";
const picture = "A picture";
const film = "A film";
const making = "Being made";
const nokey = "No key";
const trouble = "The key in trouble";

export default {
  title: "Pictures and films on a key",
  area: "Panels",
  states: [
    { id: "menu-box", group: menu, label: "A box selected: the key's rows" },
    { id: "menu-photo", group: menu, label: "A picture selected, on Ana's own key" },
    { id: "menu-codex", group: menu, label: "Codex signed in beside it: its own group" },
    { id: "menu-none", group: menu, label: "No key anywhere: the rows stay" },
    { id: "picture", group: picture, label: "Make a picture, on the organisation's key" },
    { id: "picture-own", group: picture, label: "Make a picture, on Ana's own key" },
    { id: "picture-sending", group: picture, label: "Pressed: the Mate takes it" },
    { id: "picture-busy", group: picture, label: "Refused at the press: four in the making" },
    { id: "another", group: picture, label: "Make another like this" },
    { id: "change", group: picture, label: "Change it by words" },
    { id: "wider", group: picture, label: "Make it wider" },
    { id: "cutout", group: picture, label: "Remove background" },
    { id: "film", group: film, label: "Make a film: its price on the press" },
    { id: "film-eight", group: film, label: "Eight seconds" },
    { id: "alive", group: film, label: "Bring a picture to life" },
    { id: "film-never", group: film, label: "The key is on OpenAI: no films" },
    { id: "making", group: making, label: "Four pictures and a film at once" },
    { id: "failed", group: making, label: "A film and a picture failed" },
    { id: "member", group: nokey, label: "A member: ask, or bring her own" },
    { id: "member-asked", group: nokey, label: "A member who asked" },
    { id: "member-own", group: nokey, label: "A member brings her own key" },
    { id: "owner", group: nokey, label: "An Owner gives the organisation's key" },
    { id: "owner-checking", group: nokey, label: "The key is tried" },
    { id: "owner-refused", group: nokey, label: "OpenRouter refuses the key" },
    { id: "not-here", group: nokey, label: "On Mira's Mate: only the organisation's key" },
    { id: "not-here-owner", group: nokey, label: "An Owner on Ben's Mate" },
    { id: "calls-only", group: nokey, label: "The key pays for calls only, a member" },
    { id: "calls-only-giver", group: nokey, label: "The key pays for calls only, its giver" },
    { id: "spent-member", group: trouble, label: "No credit left, a member" },
    { id: "spent-owner", group: trouble, label: "No credit left, an Owner" },
    { id: "limit-member", group: trouble, label: "Ana's share this month spent" },
    { id: "limit-owner", group: trouble, label: "The key's month spent, an Owner" },
    { id: "refused-owner", group: trouble, label: "The key refused, an Owner" },
    { id: "refused-member", group: trouble, label: "The key refused, a member" },
  ],
} as const;
