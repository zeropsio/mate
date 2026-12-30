/**
 * The cards a Mate draws in its answer: a fence holding one JSON object, which the web client draws
 * as a card with its press. `crew-ask` sets up a crew, `crew-run` gives the crew it has work,
 * `schedule-ask` proposes a schedule, `picture-ask` asks for a picture.
 *
 * The one reader of all four, on both sides: the web draws the card it reads (`AgentCardFence`), and
 * the engine tells the agent why one did not read, so it draws it again (`decide.cards.ts`). A card
 * that does not read is drawn nowhere: its JSON is never the person's to see.
 *
 * Pure: no I/O.
 */
import { CrewRunDraftKey, type CrewMemberKind } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { failureWords } from "./failureWords.ts";
import type { HqScheduleRule } from "./hqIntake.ts";
import { listWords } from "./listWords.ts";

/** A short name for an ask a Mate set up in its words (a fence's), the same each time they are read. */
export function askKeyOf(source: string): string {
  let hash = 5381;
  for (let index = 0; index < source.length; index++) {
    hash = ((hash << 5) + hash + source.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** What a fence's JSON reads as: its card, or why it is none, in words for the agent that wrote it. */
export type CardRead<Card> = { readonly card: Card } | { readonly why: string };

type Fields = Readonly<Record<string, unknown>>;

/** Reads a fence's one JSON object, and its card from the fields. */
function readFields<Card>(source: string, read: (fields: Fields) => Card | string): CardRead<Card> {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    return {
      why: `its JSON does not parse: ${failureWords(error, "invalid")}`,
    };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return { why: "it is not one JSON object" };
  const card = read(raw as Fields);
  return typeof card === "string" ? { why: card } : { card };
}

/** Words, trimmed and cut at `longest`; none for a value that is no words. */
function text(value: unknown, longest = Infinity): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed.slice(0, longest);
}

const oneLine = (value: unknown): unknown =>
  typeof value === "string" ? value.replace(/\s+/gu, " ") : value;

/** One line of words, as a row says it: its breaks folded into spaces. */
const line = (value: unknown, longest?: number): string | undefined =>
  text(oneLine(value), longest);

/** A card's title in plain words: a Mate that copies a brief's heading copies its `#` too. */
const titleOf = (value: unknown): string | undefined =>
  line(typeof value === "string" ? value.replace(/^\s*#{1,6}\s+/u, "") : value, LONGEST_LINE);

const LONGEST_NAME = 40;
const LONGEST_LINE = 240;
const LONGEST_TEXT = 4000;

/** The fields a card needs and does not have, said together: one redraw mends them all. */
function missing(fields: Readonly<Record<string, unknown>>): string | null {
  const names = Object.entries(fields).flatMap(([name, value]) =>
    value === undefined ? [`"${name}"`] : [],
  );
  return names.length === 0 ? null : `it has no ${listWords(names)}`;
}

// ── a crew, and work for the crew ───────────────────────────────────────────────────────────

/** What a fence says its run builds on: a Draft it names, main, or nothing. */
export type CrewFenceBase = CrewRunDraftKey | "main" | undefined;

const decodeDraftKey = Schema.decodeUnknownOption(CrewRunDraftKey);

/** A fence's `draft`; `null` for words that name none, so its card never starts from main. */
export const crewFenceBaseOf = (value: unknown): CrewFenceBase | null =>
  value === undefined
    ? undefined
    : value === "main"
      ? "main"
      : Option.getOrNull(decodeDraftKey(value));

/** The most pictures one message of a crew carries: each costs its reader's memory, wanted or not. */
export const CREW_PICTURES_MAX = 8;

/** The pictures a card's run starts with, by the names its Mate gave them, or what is wrong. */
const picturesOf = (value: unknown): ReadonlyArray<string> | string => {
  if (value === undefined) return [];
  const names = Array.isArray(value) ? value.map((name) => text(name)) : [undefined];
  if (names.includes(undefined))
    return '"pictures" must list pictures, each by its file or its shot-N';
  return names.length > CREW_PICTURES_MAX
    ? `"pictures" lists ${names.length}, at most ${CREW_PICTURES_MAX}`
    : (names as ReadonlyArray<string>);
};

const NO_BASE = '"draft" must be {"number": <an open Draft\'s number>} or "main", or be left out';

/** The roles a fence names, as the crew's kinds: a builder changes files, a reviewer reads. */
const ROLES: Readonly<Record<string, CrewMemberKind>> = {
  lead: "lead",
  builder: "writer",
  reviewer: "reader",
};

/** A crew of eight tints, one of them the Mate's. */
const MOST_CREWMATES = 7;
/** One crewmate as the Mate set it up: its agent, model and effort as the Mate named them. */
export interface CrewAskCrewmate {
  readonly name: string;
  readonly kind: CrewMemberKind;
  /** One line: what it is responsible for. */
  readonly part: string;
  readonly agent: string | undefined;
  readonly model: string | undefined;
  readonly effort: string | undefined;
  /** A builder's dev service or dev pool as the Mate named it; never a reader's. */
  readonly host: string | undefined;
  /** A builder's setup as the Mate named it; never a reader's. */
  readonly setup: string | undefined;
  /** A builder's check as the Mate named it; never a reader's. */
  readonly check: string | undefined;
}

export interface CrewAsk {
  /** Its fence's text (`askKeyOf`) as parsed; on its card, the card's own key (`crewCardKeyOf`). */
  readonly key: string;
  /** A verb and its subject: "Set up a crew for the checkout". */
  readonly title: string;
  /** The crew's own name, as its card and the Crew tab head it: "Checkout crew". */
  readonly name: string | undefined;
  readonly why: string | undefined;
  /** What the crew builds and why, as the setup's goal says it. */
  readonly goal: string;
  readonly crew: ReadonlyArray<CrewAskCrewmate>;
  /** What its first run builds on, as the fence says it (`crewRunBase`). */
  readonly draft: CrewFenceBase;
  /** The Board task its fence says the run does, by HQ's id (`useCrewCardTask`). */
  readonly task: string | undefined;
  /** The pictures its lead gets with the goal, by the names the Mate gave them; none: absent. */
  readonly pictures?: ReadonlyArray<string>;
}

/** A crewmate, or what is wrong with it. */
function crewmateOf(value: unknown, index: number): CrewAskCrewmate | string {
  const at = `crew[${index}]`;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return `${at} is not an object`;
  const fields = value as Fields;
  const name = line(fields.name, LONGEST_NAME);
  const part = line(fields.part, LONGEST_LINE);
  const lacks = missing({ name, part });
  if (name === undefined || part === undefined) return `${at}: ${lacks}`;
  const kind = typeof fields.role === "string" ? ROLES[fields.role] : undefined;
  if (kind === undefined) return `${at}: "role" must be lead, builder or reviewer`;
  return {
    name,
    kind,
    part,
    agent: line(fields.agent, LONGEST_NAME)?.toLowerCase(),
    model: line(fields.model, LONGEST_LINE),
    effort: line(fields.effort, LONGEST_NAME)?.toLowerCase(),
    host: kind === "writer" ? line(fields.host, LONGEST_NAME) : undefined,
    setup: kind === "writer" ? line(fields.setup, LONGEST_LINE) : undefined,
    check: kind === "writer" ? line(fields.check, LONGEST_LINE) : undefined,
  };
}

/**
 * What both crew cards say of their run, or what is wrong with it. Its goal is whole: it becomes the
 * crew's brief as the card holds it, and one too long for a brief is refused by the crew's home in
 * words (`CREW_BRIEF_MAX_CHARS`), never cut here.
 */
function crewWorkOf(fields: Fields) {
  const title = titleOf(fields.title);
  const goal = text(fields.goal);
  if (title === undefined || goal === undefined) return missing({ title, goal })!;
  const draft = crewFenceBaseOf(fields.draft);
  if (draft === null) return NO_BASE;
  const pictures = picturesOf(fields.pictures);
  if (typeof pictures === "string") return pictures;
  return {
    title,
    goal,
    draft,
    ...(pictures.length === 0 ? {} : { pictures }),
    why: text(fields.why, LONGEST_TEXT),
    task: line(fields.task, LONGEST_LINE),
  };
}

/** The seats a crew cannot take a task without that stand empty, by the word a card names them. */
export const crewLacks = (kinds: ReadonlyArray<string>): ReadonlyArray<"lead" | "builder"> => [
  ...(kinds.includes("lead") ? [] : (["lead"] as const)),
  ...(kinds.includes("writer") ? [] : (["builder"] as const)),
];

/** The crew a `crew-ask` fence sets up. */
const readCrewAsk = (source: string): CardRead<CrewAsk> =>
  readFields(source, (fields) => {
    const work = crewWorkOf(fields);
    if (typeof work === "string") return work;
    if (!Array.isArray(fields.crew) || fields.crew.length === 0)
      return '"crew" must list its crewmates';
    if (fields.crew.length > MOST_CREWMATES)
      return `"crew" has ${fields.crew.length} crewmates, at most ${MOST_CREWMATES}`;
    const crew: CrewAskCrewmate[] = [];
    for (const [index, value] of fields.crew.entries()) {
      const crewmate = crewmateOf(value, index);
      if (typeof crewmate === "string") return crewmate;
      crew.push(crewmate);
    }
    if (crew.filter((crewmate) => crewmate.kind === "lead").length > 1)
      return '"crew" has more than one lead';
    const lacks = crewLacks(crew.map((crewmate) => crewmate.kind));
    if (lacks.length > 0)
      return `"crew" has no ${lacks.join(" and no ")}: a crew needs one lead and at least one builder`;
    return {
      key: askKeyOf(source.trim()),
      ...work,
      name: line(fields.name, LONGEST_NAME),
      crew,
    };
  });

export interface CrewRunAsk {
  /** Its fence's text (`askKeyOf`) as parsed; on its card, the card's own key (`crewCardKeyOf`). */
  readonly key: string;
  /** A verb and its subject: "Run the crew on the entry count". */
  readonly title: string;
  readonly why: string | undefined;
  /** The crew's new brief: what it builds and why, then its binding decisions and when it is done. */
  readonly goal: string;
  /** What its run builds on, as the fence says it (`crewRunBase`). */
  readonly draft: CrewFenceBase;
  /** The crew its fence names, by the name the person sees; none leaves it to `crewRunCrewOf`. */
  readonly crew: string | undefined;
  /** The Board task its fence says the run does, by HQ's id (`useCrewCardTask`). */
  readonly task: string | undefined;
  /** The pictures its lead gets with the goal, by the names the Mate gave them; none: absent. */
  readonly pictures?: ReadonlyArray<string>;
}

/** The work a `crew-run` fence gives the crew. */
const readCrewRunAsk = (source: string): CardRead<CrewRunAsk> =>
  readFields(source, (fields) => {
    const work = crewWorkOf(fields);
    if (typeof work === "string") return work;
    return { key: askKeyOf(source.trim()), ...work, crew: text(fields.crew, LONGEST_LINE) };
  });

// ── a schedule ──────────────────────────────────────────────────────────────────────────────

/** HQ's caps on a schedule (`mate-hq spec/protocol.md` § Automation and issue intake). */
const LONGEST_SCHEDULE_NAME = 80;
const LONGEST_BRIEF = 16_000;
const LONGEST_ZONE = 64;

/** A weekday as a fence names it, as HQ counts it: 0 Sunday … 6 Saturday. */
const DAYS: Readonly<Record<string, number>> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const EVERY = new Set<string>(["day", "weekday", "week"]);
const CLOCK = /^([01]?\d|2[0-3]):([0-5]\d)$/u;
/** An IANA zone's shape ("Europe/Prague", "UTC", "America/Argentina/Buenos_Aires"); HQ checks it. */
const ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/u;

export interface ScheduleAsk {
  /** The ask's name in its conversation: the same fence is the same ask. */
  readonly key: string;
  /** A verb and its subject: "Update the dependencies every night". */
  readonly title: string;
  readonly why: string | undefined;
  /** The schedule's name in Automation. */
  readonly name: string;
  /** What each task asks of the automated Mate that takes it. */
  readonly brief: string;
  /** When it repeats, but where: the zone is the Mate's, or the person's at the press. */
  readonly rule: Omit<HqScheduleRule, "timeZone">;
  readonly timeZone: string | undefined;
}

/** Words HQ takes whole: none for words longer than it takes, which are never cut here. */
const whole = (value: string | undefined, longest: number): string | undefined =>
  value === undefined || value.length > longest ? undefined : value;

function dayOf(value: unknown): number | undefined {
  if (typeof value === "number")
    return Number.isInteger(value) && value >= 0 && value <= 6 ? value : undefined;
  return typeof value === "string" ? DAYS[value.trim().toLowerCase()] : undefined;
}

/** "3:00" → "03:00": the clock HQ takes, 24-hour. */
function clockOf(value: unknown): string | undefined {
  const match = typeof value === "string" ? CLOCK.exec(value.trim()) : null;
  return match === null ? undefined : `${match[1]!.padStart(2, "0")}:${match[2]!}`;
}

/** The schedule a `schedule-ask` fence proposes. */
const readScheduleAsk = (source: string): CardRead<ScheduleAsk> =>
  readFields(source, (fields) => {
    const title = whole(line(fields.title), LONGEST_LINE);
    const name = whole(line(fields.name), LONGEST_SCHEDULE_NAME);
    const brief = whole(text(fields.brief), LONGEST_BRIEF);
    if (title === undefined || name === undefined || brief === undefined)
      return `${missing({ title, name, brief })!}, or one too long (title ${LONGEST_LINE} characters at most, name ${LONGEST_SCHEDULE_NAME}, brief ${LONGEST_BRIEF})`;
    const at = clockOf(fields.at);
    if (at === undefined) return '"at" must be a time as HH:MM, 24-hour';
    const every = typeof fields.every === "string" ? fields.every.trim().toLowerCase() : "";
    if (!EVERY.has(every)) return '"every" must be day, weekday or week';
    const day = every === "week" ? dayOf(fields.day) : undefined;
    if (every === "week" && day === undefined)
      return 'every week needs "day", a weekday\'s name in English';
    const zone = whole(line(fields.timeZone), LONGEST_ZONE);
    if (zone !== undefined && !ZONE.test(zone))
      return '"timeZone" must be an IANA zone such as Europe/Prague, or be left out';
    return {
      key: askKeyOf(source.trim()),
      title,
      why: whole(text(fields.why), LONGEST_BRIEF),
      name,
      brief,
      rule: {
        every: every as HqScheduleRule["every"],
        ...(day === undefined ? {} : { day }),
        at,
      },
      timeZone: zone,
    };
  });

// ── a picture ───────────────────────────────────────────────────────────────────────────────

/** The shapes a picture from words can have, and the words the card says. */
export const PICTURE_SHAPES = {
  square: "Square",
  portrait: "Portrait",
  landscape: "Landscape",
  widescreen: "Widescreen",
} as const;
type PictureShape = keyof typeof PICTURE_SHAPES;

/**
 * The editing tools an edit can open on, by Adobe's ids, and their names as Adobe Express says
 * them, in sentence case (its partner brand guide).
 */
export const PICTURE_TOOLS = {
  "remove-background": "Remove background",
  "gen-fill": "Generative fill",
  "remove-object": "Remove object",
  "insert-object": "Insert object",
  "crop-image": "Crop image",
  "resize-image": "Resize image",
  "auto-enhance": "Enhance image",
  erase: "Erase",
} as const;
type PictureTool = keyof typeof PICTURE_TOOLS;

/** The places in an app a design can be made for, and the words the card says. */
export const PICTURE_CANVASES = {
  "link-preview": "Link preview, 1200 × 630",
  "page-banner": "Page banner, 1920 × 640",
  "email-header": "Email header, 600 × 200",
  logo: "Logo, 500 × 500",
} as const;
export type PictureCanvas = keyof typeof PICTURE_CANVASES;

/** Each canvas's width over its height: the card draws the design's room in its shape. */
export const PICTURE_CANVAS_RATIOS: Readonly<Record<PictureCanvas, number>> = {
  "link-preview": 1200 / 630,
  "page-banner": 1920 / 640,
  "email-header": 600 / 200,
  logo: 1,
};

/** An edit names a handful of pictures, one press each. */
const MOST_PICTURES = 12;
const LONGEST_PICTURE_TEXT = 2000;

interface PictureAskHead {
  /** The ask's name in its conversation: the same fence is the same ask. */
  readonly key: string;
  /** A verb and its subject: "Make the homepage hero". */
  readonly title: string;
  readonly why: string | undefined;
  /** Where the Mate puts what comes back: a file, a folder. */
  readonly target: string | undefined;
}

export type PictureAsk = PictureAskHead &
  (
    | {
        readonly kind: "generate";
        readonly prompt: string;
        readonly shape: PictureShape;
        /** A picture the new one should look like. */
        readonly styleLike: string | undefined;
      }
    | {
        readonly kind: "edit";
        readonly tool: PictureTool;
        readonly pictures: ReadonlyArray<string>;
      }
    | {
        readonly kind: "design";
        /** What Adobe's template search starts on. */
        readonly templates: string | undefined;
        readonly canvas: PictureCanvas | undefined;
        /** A picture placed on the canvas: a screenshot the Mate took. */
        readonly startWith: string | undefined;
        /** Words for the design, for the person to paste. */
        readonly words: string | undefined;
      }
  );

const words = (value: unknown): string | undefined => text(value, LONGEST_PICTURE_TEXT);

function isKey<T extends object>(table: T, value: unknown): value is keyof T {
  return typeof value === "string" && Object.hasOwn(table, value);
}

/** The ask a `picture-ask` fence sets up. */
const readPictureAsk = (source: string): CardRead<PictureAsk> =>
  readFields<PictureAsk>(source, (fields) => {
    const title = words(fields.title);
    if (title === undefined) return missing({ title })!;
    const head = {
      key: askKeyOf(source.trim()),
      title,
      why: words(fields.why),
      target: words(fields.for),
    };
    switch (fields.do) {
      case "generate": {
        const prompt = words(fields.prompt);
        if (prompt === undefined) return missing({ prompt })!;
        const shape = isKey(PICTURE_SHAPES, fields.shape) ? fields.shape : "landscape";
        return { ...head, kind: "generate", prompt, shape, styleLike: words(fields.styleLike) };
      }
      case "edit": {
        if (!isKey(PICTURE_TOOLS, fields.tool))
          return `"tool" must be ${listWords(Object.keys(PICTURE_TOOLS), "or")}`;
        const pictures = (Array.isArray(fields.pictures) ? fields.pictures : [])
          .map(words)
          .filter((picture): picture is string => picture !== undefined)
          .slice(0, MOST_PICTURES);
        if (pictures.length === 0) return '"pictures" must list the paths of the pictures to edit';
        return { ...head, kind: "edit", tool: fields.tool, pictures };
      }
      case "design":
        return {
          ...head,
          kind: "design",
          templates: words(fields.templates),
          canvas: isKey(PICTURE_CANVASES, fields.size) ? fields.size : undefined,
          startWith: words(fields.startWith),
          words: words(fields.words),
        };
      default:
        return '"do" must be generate, edit or design';
    }
  });

// ── the four, by their fence ────────────────────────────────────────────────────────────────

/** Each card's reader, by the word its fence opens with. */
const READERS = {
  "crew-ask": readCrewAsk,
  "crew-run": readCrewRunAsk,
  "schedule-ask": readScheduleAsk,
  "picture-ask": readPictureAsk,
} as const;

/** The word a card's fence opens with. */
export type AgentCardKind = keyof typeof READERS;

/** The card a fence of each kind holds. */
export interface AgentCards {
  readonly "crew-ask": CrewAsk;
  readonly "crew-run": CrewRunAsk;
  readonly "schedule-ask": ScheduleAsk;
  readonly "picture-ask": PictureAsk;
}

export const isAgentCard = (language: string): language is AgentCardKind =>
  isKey(READERS, language);

/** The card a fence holds, or `null` for JSON that is none. */
export function agentCard<Kind extends AgentCardKind>(
  kind: Kind,
  source: string,
): AgentCards[Kind] | null {
  const read = READERS[kind](source) as CardRead<AgentCards[Kind]>;
  return "card" in read ? read.card : null;
}

interface CardFence {
  readonly kind: AgentCardKind;
  readonly source: string;
  /** Its first line and the one after its last, in the text's lines. */
  readonly from: number;
  readonly to: number;
}

const FENCE_OPENS = /^[ \t]*(`{3,}|~{3,})[ \t]*([^\s`]*)/u;

/**
 * The card fences of an answer, as markdown reads them: a fence shown inside a longer one is that
 * one's text, and one never closed runs to the answer's end.
 */
function cardFences(lines: ReadonlyArray<string>): ReadonlyArray<CardFence> {
  const fences: CardFence[] = [];
  for (let from = 0; from < lines.length; from += 1) {
    const opens = FENCE_OPENS.exec(lines[from]!);
    if (opens === null) continue;
    const marks = opens[1]!;
    const closes = new RegExp(`^[ \\t]*${marks[0]!}{${marks.length},}[ \\t]*$`, "u");
    let end = from + 1;
    while (end < lines.length && !closes.test(lines[end]!)) end += 1;
    const kind = opens[2]!;
    if (isAgentCard(kind))
      fences.push({ kind, source: lines.slice(from + 1, end).join("\n"), from, to: end + 1 });
    from = end;
  }
  return fences;
}

const mayHoldCard = (answer: string): boolean =>
  /(?:crew|schedule|picture)-(?:ask|run)/u.test(answer);

/** The cards of one kind an answer holds, in its order; one that does not read is left out. */
export const cardsOfKind = <Kind extends AgentCardKind>(
  kind: Kind,
  answer: string,
): ReadonlyArray<AgentCards[Kind]> =>
  mayHoldCard(answer)
    ? cardFences(answer.split("\n")).flatMap((fence) =>
        fence.kind === kind ? (agentCard(kind, fence.source) ?? []) : [],
      )
    : [];

/**
 * The pictures of the crew card an answer holds under `ask`: the key its press names, which is the
 * card's text's (`askKeyOf`), with the card's place after a dot where it has one.
 */
export const picturesOfCrewCard = (answer: string, ask: string): ReadonlyArray<string> =>
  [...cardsOfKind("crew-ask", answer), ...cardsOfKind("crew-run", answer)].find(
    ({ key }) => ask === key || ask.startsWith(`${key}.`),
  )?.pictures ?? [];

/** One of an answer's cards: its kind, and why it did not draw; `null` for one that did. */
export interface AnsweredCard {
  readonly kind: AgentCardKind;
  readonly why: string | null;
}

/** The cards an answer holds, in its order, each drawn or not. */
export function cardsDrawn(answer: string): ReadonlyArray<AnsweredCard> {
  if (!mayHoldCard(answer)) return [];
  return cardFences(answer.split("\n")).map(({ kind, source }) => {
    const read = READERS[kind](source);
    return { kind, why: "why" in read ? read.why : null };
  });
}

/** An answer with each card said by its title, and one that did not draw by nothing. */
export function cardTitles(answer: string): string {
  if (!mayHoldCard(answer)) return answer;
  const lines = answer.split("\n");
  for (const { kind, source, from, to } of cardFences(lines).toReversed())
    lines.splice(from, to - from, agentCard(kind, source)?.title ?? "");
  return lines.join("\n");
}
