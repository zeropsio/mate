/**
 * What a style feels like, in the few words a person narrows the gallery by. A style says what it
 * is in its own tags (`@t3tools/shared/design/styles`); this reads a feel out of them and keeps
 * none of its own, so a new style joins a feel by its tags alone.
 */
export const STYLE_FEELS = ["Editorial", "Bold", "Calm", "Technical", "Playful", "Dark"] as const;
export type StyleFeel = (typeof STYLE_FEELS)[number];

const TAGS: Readonly<Record<StyleFeel, ReadonlyArray<string>>> = {
  Editorial: ["editorial", "publishing", "long read", "academic", "research", "paper", "reading"],
  Bold: [
    "bold",
    "brutalist",
    "risograph",
    "print",
    "high contrast",
    "signage",
    "retro",
    "pixel",
    "swiss",
    "sport",
    "condensed",
  ],
  Calm: [
    "calm",
    "whitespace",
    "minimal",
    "luxury",
    "japanese",
    "plain language",
    "accessible",
    "health",
    "warm",
    "craft",
  ],
  Technical: [
    "technical",
    "data",
    "data-dense",
    "dense",
    "table",
    "operations",
    "developer",
    "code",
    "documentation",
    "engineering",
    "mono",
    "monospace",
    "instrument",
    "finance",
    "ledger",
    "grid",
    "timetable",
  ],
  Playful: ["playful", "illustrated", "kids", "community", "events"],
  Dark: ["dark", "night-first"],
};

const FEEL_OF_TAG: ReadonlyMap<string, StyleFeel> = new Map(
  STYLE_FEELS.flatMap((feel) => TAGS[feel].map((tag) => [tag, feel] as const)),
);

/** A style's feels, the one its first tag names first. */
export function feelsOf(tags: ReadonlyArray<string>): ReadonlyArray<StyleFeel> {
  const feels: StyleFeel[] = [];
  for (const tag of tags) {
    const feel = FEEL_OF_TAG.get(tag);
    if (feel !== undefined && !feels.includes(feel)) feels.push(feel);
  }
  return feels;
}
