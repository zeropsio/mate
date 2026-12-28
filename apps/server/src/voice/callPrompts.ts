/**
 * What a call is told to be: the voice that hears and speaks as the Mate, the head behind it that
 * decides what leaves for the work, and what the two may do. Czech is written as Czech; every other
 * language is told in English which one it speaks.
 *
 * What the page gives (names, the last messages) stands in it as facts, on one line each and with
 * credentials masked.
 *
 * @module voice/callPrompts
 */
import type { VoiceCallSessionInput, VoiceLanguage, VoiceSound } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import { type CallWords, CZECH, ENGLISH } from "./callWords.ts";

const VOICE_CALL_MODEL = "gpt-live-1.2";
/** What decides. `gpt-6-luna` is the cheaper candidate. */
const VOICE_HEAD_MODEL = "gpt-6.2-sol";

/** What a persona may add to the voice: it is written for the agent's work, not for a talk. */
const PERSONA_CHARS = 1_200;

/** Which voices are a woman's: the Mate speaks of itself as its voice does. */
const WOMANS: ReadonlySet<VoiceSound> = new Set(["marin", "coral", "sage"]);

const LANGUAGE_NAMES: Record<VoiceLanguage, string> = {
  cs: "Czech",
  sk: "Slovak",
  en: "English",
  de: "German",
  pl: "Polish",
  uk: "Ukrainian",
  hu: "Hungarian",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  sv: "Swedish",
  ro: "Romanian",
};

export interface CallFacts {
  readonly input: Omit<VoiceCallSessionInput, "language">;
  readonly language: VoiceLanguage;
  readonly sound: VoiceSound;
  /** The Mate's persona, where it has one. */
  readonly persona: string | undefined;
}

/** One line, no credential, never longer than `limit`. */
const fact = (text: string | undefined, limit = 1_400): string | undefined => {
  const line = maskSecrets(text ?? "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, limit)
    .trim();
  return line === "" ? undefined : line;
};

const about = ({ input, persona, sound }: CallFacts) => ({
  woman: WOMANS.has(sound),
  mate: fact(input.mateName) ?? "Mate",
  person: fact(input.personName),
  project: fact(input.projectName),
  names: [
    ...new Set(
      [...input.names, input.projectName, input.mateName].flatMap((name) => fact(name) ?? []),
    ),
  ].join(", "),
  persona: fact(persona, PERSONA_CHARS),
  work: fact(input.work),
  lastResult: fact(input.lastResult),
  waits: fact(input.waits),
  messages: input.messages.flatMap(({ by, text }) => {
    const line = fact(text, 400);
    return line === undefined ? [] : [{ by, text: line }];
  }),
});

/** Fills the words' `{…}` in one pass: a name that itself holds one fills nothing further. */
const filled = (words: string, by: Readonly<Record<string, string>>): string =>
  words.replace(/\{([^{}]+)\}/gu, (whole, name: string) => by[name] ?? whole);

/** What the Czech words are filled with. */
const czechFacts = (known: ReturnType<typeof about>): Readonly<Record<string, string>> => {
  const { mate, person, project, names, persona, woman, work, lastResult, waits, messages } = known;
  return {
    jméno: mate,
    osoba: person === undefined ? "člověkem, se kterým pracuješ" : `člověkem jménem ${person}`,
    projekt: project ?? "v tomhle chatu",
    rod: woman ? "ženském" : "mužském",
    osobnost:
      persona ??
      `Jsi ${woman ? "klidná, věcná parťačka" : "klidný, věcný parťák"} se suchým humorem. Žádné nadšení, žádné "skvělý nápad".`,
    názvy: names,
    teď: work ?? "nic neběží",
    hotové: lastResult ?? "nic",
    čeká: waits ?? "nic",
    zprávy:
      messages.map(({ by, text }) => `\n- ${by === "mate" ? "ty" : "on"}: ${text}`).join("") ||
      "žádné",
  };
};

const englishFacts = (
  known: ReturnType<typeof about>,
  language: string,
): Readonly<Record<string, string>> => {
  const { mate, person, project, names, persona, work, lastResult, waits, messages } = known;
  return {
    name: mate,
    person: person ?? "the person you work with",
    project: project ?? "in this chat",
    language,
    personality:
      persona ??
      'You are a calm, matter-of-fact partner with a dry humour. No enthusiasm, no "great idea".',
    names,
    now: work ?? "nothing runs",
    finished: lastResult ?? "nothing",
    waits: waits ?? "nothing",
    messages:
      messages.map(({ by, text }) => `\n- ${by === "mate" ? "you" : "they"}: ${text}`).join("") ||
      "none",
  };
};

/** What each function takes, by its name; every value is given, `null` where there is none. */
const TAKES = {
  send: { text: { type: "string" } },
  stop: {},
  answer: { choice: { type: ["integer", "null"] }, text: { type: ["string", "null"] } },
  here: {},
  show: { what: { type: "string" }, which: { type: ["string", "null"] } },
  hang_up: {},
} as const satisfies Record<
  CallWords["functions"][number]["name"],
  Readonly<Record<string, Readonly<Record<string, unknown>>>>
>;

/** What the call is told of showing, and of what only a press signs. */
const showingFacts = ({ showing, signs }: CallWords, shows: boolean) => {
  const { tool, when, rule } = showing;
  const [asTool, asWhen, asRule] = shows ? [`\n${tool}`, `\n${when}`, `\n${rule}`] : ["", "", ""];
  const { voice, head } = shows ? signs.opened : signs.own;
  return {
    podpis: voice,
    podpisy: head,
    signed: voice,
    signing: head,
    ukázat: asTool,
    vidět: asWhen,
    ukazování: asRule,
    tool: asTool,
    when: asWhen,
    showing: asRule,
  };
};

/** Without a picture the voice asks how the work stands, as it did before pages told it. */
const picturedFacts = ({ picture }: CallWords, pictures: boolean) => {
  const told = pictures ? `\n${picture.told}` : "";
  const asks = pictures ? "" : picture.asks;
  return { obraz: told, stojí: asks, picture: told, stands: asks };
};

/** What the head may do. The page runs each and answers what really happened. */
const callTools = (words: CallWords, shows: boolean) => {
  const opened = Object.entries(words.shows).map(([word, opens]) => `${word} = ${opens}`);
  const functions = words.functions.filter(({ name }) => name !== "show" || shows);
  return functions.map(({ name, description, parameters }) => ({
    type: "function",
    name,
    description,
    parameters: {
      type: "object",
      properties: Object.fromEntries(
        Object.entries(TAKES[name]).map(([key, takes]) => [
          key,
          key === "what"
            ? {
                ...takes,
                enum: Object.keys(words.shows),
                description: `${parameters[key]} ${opened.join("; ")}`,
              }
            : { ...takes, description: parameters[key] ?? "" },
        ]),
      ),
      required: Object.keys(TAKES[name]),
      additionalProperties: false,
    },
    strict: true,
  }));
};

/** What the page may send over the call's own channel; it can change neither the model nor the prompts. */
const CLIENT_EVENTS = [
  "response.item.create",
  "response.create",
  "session.thinking.append",
  "session.commentary.append",
  "session.close",
];

/** The one request that begins a call, without the page's offer. */
export const callSessionBody = (facts: CallFacts) => {
  const known = about(facts);
  const czech = facts.language === "cs";
  const words = czech ? CZECH : ENGLISH;
  const shows = facts.input.shows === true;
  const by = {
    ...(czech ? czechFacts(known) : englishFacts(known, LANGUAGE_NAMES[facts.language])),
    ...showingFacts(words, shows),
    ...picturedFacts(words, facts.input.pictures === true),
  };
  const start = filled(words.start, by);
  return {
    model: VOICE_CALL_MODEL,
    instructions: filled(words.voice, by),
    input: [
      {
        type: "message",
        role: "developer",
        content: [{ type: "input_text", text: start }],
      },
    ],
    audio: { output: { voice: facts.sound } },
    speech_eagerness: "low",
    store: false,
    delegation: {
      type: "responses",
      acknowledgement_delay_ms: 800,
      responses: {
        model: VOICE_HEAD_MODEL,
        reasoning: { effort: "low" },
        // `auto` would follow the setting of the project the key belongs to, `priority` costs double.
        service_tier: "default",
        instructions: filled(words.head, { ...by, start: start.split("\n")[0]! }),
        tools: callTools(words, shows),
        tool_choice: "auto",
        parallel_tool_calls: false,
        // Its thinking counts into it: an answer cut short is an order lost.
        max_output_tokens: 2000,
      },
    },
    client: { data_channel: { allowed_client_events: CLIENT_EVENTS } },
  };
};
