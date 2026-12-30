/**
 * OpenAI's side of a call as the page hears it: the events of its data channel turned into what
 * happens on the call, the head's functions run by the page's hands, and what happened in the work
 * told when nobody speaks.
 *
 * What the person says is read here for three things only: that they speak, what they said after the
 * head was asked, which goes back to the head with an order made without it, and the end of the talk,
 * which goes back to OpenAI alone when a new session takes a dropped line over. It is never shown or
 * logged. What was said while a window is shared is kept longer, for the line after a dropped one.
 */
import { maskSecrets } from "@t3tools/shared/messagePreview";
import { openAiRefusal } from "@t3tools/shared/openAiRefusal";

import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import { sameWords } from "./callHands";
import {
  type CallCounts,
  type CallEnding,
  type CallEvent,
  type CallFigures,
  type CallHands,
  type CallNews,
  endingOf,
  type SendAnswer,
} from "./callEngine";
import { FITS, FITS_SHORTER, type Fitting, fitted, tokensAtMost } from "./callFits";
import { rulesItem } from "./callRules";
import { clock as timeOf } from "./callWork";

/** Quiet this long, they have finished. */
const FINISHED_MS = 1200;
/** An order is turned back only once they are quiet, or have gone on for this long. */
const GOES_ON_MOST_MS = 10_000;
/** The same message turned back this often goes the next time: a radio cannot hold it for ever. */
const TURNED_BACK_MOST = 2;
/** A word that ends this soon after what the head has heard is the same word still. */
const SAME_WORD_MS = 150;
/** An order turned back, and nothing more came of it: quiet this long, the head is asked once more. */
const LET_LIE_MS = 3000;
/** The Mate's words come ahead of its voice: said once neither came for this long. */
const MATE_DONE_MS = 700;
/** News in passing waits for the end that may follow it, and is told only while it is fresh. */
const PASSING_SETTLES_MS = 1500;
const PASSING_FRESH_MS = 8000;
/** After it was given something to tell, its voice is on its way. */
const TELLS_WITHIN_MS = 2500;
/** Between two steps of the work made known: a run changes them by the second. */
const STEPS_APART_MS = 15_000;
/** Between two pictures of what stands around the call. */
const PICTURES_APART_MS = 5000;
/** An unchanged picture is given again: a long call leaves it far behind. */
const PICTURE_AGAIN_MS = 600_000;
const IT_IS = {
  cs: (time: string) => `Teď je ${time}.`,
  en: (time: string) => `It is ${time} now.`,
};
/** An order in the head's hand may still finish after the call's end. */
const FINISHES_MS = 8000;
/** OpenAI has the voice say by itself that it takes the order up, this long after a hand-over. */
const SAYS_IT_ITSELF_MS = 800;
/** Its goodbye may still come before the call it was told to end ends. */
const GOODBYE_MS = 2000;
/** The head's answer is given up for lost: what waits to be told goes on without it. */
const HEAD_LOST_MS = 30_000;
/** A Stop waits this long for an order already on its way out, so that it stops that one too. */
const STOP_WAITS_MS = 3000;
const SAID_STOP: SendAnswer = { sent: false, why: "they said to stop, so it was taken back" };

const LOOK_AGAIN = {
  cs: '[Domluvil a mlčí. Nic zatím neodešlo a dál už se nečeká: pošli, co chce a je jasné, nebo se jednou větou zeptej na to, co chybí. Když si to rozmyslel, vrať "(nic)".]',
  en: '[They have finished and are silent. Nothing has left yet and there is no more waiting: send what they want and what is clear, or ask in one sentence for what is missing. If they changed their mind, return "(nothing)".]',
};
/** Tells the voice that it has taken the order up already: it does not say so again. */
const BEING_HANDED_OVER = { cs: "Předává se to.", en: "It is being handed over." };
const SAY_IN_PASSING = {
  cs: " Řekni z toho jednou větou jen to, co ještě neslyšel.",
  en: " Say in one sentence only what they have not heard.",
};
/** Told in its opening alone, the voice waits for them to speak first. */
const GREET = {
  cs: "Hovor začal. Hned ho krátce pozdrav, nejvýš šest slov; když na něj něco čeká, řekni to jednou větou. Pak poslouchej.",
  en: "The call has begun. Greet them now in the language of the call, six words at most; when something waits for them, say it in one sentence. Then listen.",
};
/** A new session has taken a dropped line over: for the one on the call it is the same call. */
const TAKEN_OVER = {
  cs: (orders: string) =>
    `Linka na chvíli vypadla a tohle je pokračování téhož hovoru, ne nový. Nezdrav, nepředstavuj se, nic neopakuj a mlč, dokud nepromluví nebo ti něco nepřijde z práce.${orders} Z toho, co zaznělo dřív, sám nic nepředávej.`,
  en: (orders: string) =>
    `The line dropped for a moment and this is the same call going on, not a new one. Do not greet, do not introduce yourself, repeat nothing, and stay silent until they speak or something comes from the work.${orders} Hand over nothing of what was said earlier by yourself.`,
};
const ARRIVED = {
  cs: (orders: string) =>
    ` Tahle zadání už odešla a sám je znovu nepředávej, jen když si o ně teď řekne: ${orders}.`,
  en: (orders: string) =>
    ` These requests have left already; hand none of them over again by yourself, only when they ask for it now: ${orders}.`,
};
const UNSURE = {
  cs: (orders: string) => ` O těchhle se ještě neví, jestli odešla: ${orders}.`,
  en: (orders: string) => ` Of these it is not known yet whether they left: ${orders}.`,
};
const ASKED_BEFORE =
  "it was asked for before the line dropped; when they ask for it now once more, send it again";
const TALKED = {
  cs: (talk: string) => `Konec dosavadního hovoru: ${talk}`,
  en: (talk: string) => `How the call went until now, its end: ${talk}`,
};
const TALK_TOLD_CHARS = 1000;
/** They share a window: told at once, or their first question about it is answered blind. */
const SHARES = {
  cs: "Teď ti sdílí okno a vidíš ho živě.",
  en: "They are sharing a window with you now and you see it live.",
};
/** What they say meanwhile is a remark on that window already. */
const SHARES_UNSEEN = {
  cs: "Vybral okno, které ti chce sdílet, ale zatím ho nevidíš. Co chce, sbírej, jako když sdílí. Až ho uvidíš, dozvíš se to.",
  en: "They picked a window to share with you, but you do not see it yet. Collect what they want as while they share. You will be told once you see it.",
};
const SHARES_NO_MORE = {
  cs: "Přestal sdílet okno. Nevidíš ho a poslední obraz už nemusí platit.",
  en: "They have stopped sharing the window. You do not see it, and the last picture may be out of date.",
};
const SHARES_LOST = {
  cs: "Okno, které vybral, k tobě nedorazilo. Nevidíš ho a už se nesdílí. Sám nic nezastavil.",
  en: "The window they picked did not reach you. You do not see it and it is shared no more. They stopped nothing.",
};
/** The browser's own question about a window, which it may never answer. */
export type WindowQuestion = "open" | "unanswered" | "over";
const QUESTION = {
  cs: {
    open: 'Stiskl Share a prohlížeč se ho ptá, které okno ti chce ukázat. Zatím nevidíš nic. Zeptá-li se, jestli něco vidíš, řekni: "Ještě nevidím, čekám na to okno z prohlížeče." Až ho uvidíš, dozvíš se to.',
    unanswered:
      'Stiskl Share, ale z prohlížeče k tobě žádné okno nedorazilo. Buď ještě vybírá, nebo už vybral a okno se cestou ztratilo. Zeptá-li se, jestli něco vidíš, řekni: "Nevidím, žádné okno ke mně nedorazilo. Jestli jsi ho už vybral, prohlížeč úplně ukonči a otevři znovu." O tlačítku Share teď nemluv.',
    over: "Prohlížeč se už na okno neptá a žádné okno k tobě nepřišlo. Nevidíš nic a nic se nesdílí.",
  },
  en: {
    open: 'They pressed Share and the browser asks them which window to show you. You see nothing yet. If they ask whether you see something, say in the language of the call: "Not yet, I am waiting for that window from the browser." You will be told once you see it.',
    unanswered:
      'They pressed Share, but no window has reached you from the browser. Either they are still choosing, or they have picked one and it got lost on the way. If they ask whether you see something, say in the language of the call: "I can\'t, no window has reached me. If you have picked one, quit the browser completely and open it again." Do not speak of the Share button now.',
    over: "The browser no longer asks for a window and none came to you. You see nothing and nothing is shared.",
  },
} satisfies Record<string, Record<WindowQuestion, string>>;
/** Said aloud: the browser darkens the page under its question, and the lane with it. */
export const SAYS_UNANSWERED = {
  cs: "Stiskl Share, ale z prohlížeče k tobě žádné okno nedorazilo. Řekni mu to teď dvěma krátkými větami: že nic nevidíš, a jestli už okno vybral, ať prohlížeč úplně ukončí, znovu otevře a zavolá ti znovu. O tlačítku Share nemluv.",
  en: "They pressed Share, but no window has reached you from the browser. Tell them now in two short sentences: that you see nothing, and that if they have picked a window already, they should quit the browser completely, open it again and call you again. Do not speak of the Share button.",
};
const isUnanswered = ({ text }: CallNews) =>
  text === SAYS_UNANSWERED.cs || text === SAYS_UNANSWERED.en;
/** They look at that window, not at the lane that says it too. */
const SAYS_LOST = {
  cs: "Okno, které vybral, k tobě nedorazilo. Řekni mu to jednou krátkou větou, ať v okně s Matem stiskne znovu Share. Chtěl-li mezitím něco změnit a ještě to neodešlo, zeptej se, jestli to máš poslat i tak.",
  en: "The window they picked did not reach you. Tell them in one short sentence, and to press Share again in the window with the Mate. If they wanted something changed meanwhile and it has not left yet, ask whether to send it anyway.",
};
const ASK_TO_SEND = {
  cs: 'Přestal sdílet okno. Chtěl-li při tom něco změnit a ještě to neodešlo, zeptej se jednou: "Mám to poslat?" Jinak nic neříkej.',
  en: 'They have stopped sharing the window. If they wanted something changed meanwhile and it has not left yet, ask once: "Shall I send it?" Otherwise say nothing.',
};
/** Clicking elsewhere they do not see that the line fell, and what they said meanwhile is lost. */
const HEARD_LAST = {
  cs: "Spojení na chvíli vypadlo a co říkal mezitím, neslyšel jsi. Řekni to jednou krátkou větou i s poslední věcí, kterou od něj máš, a zeptej se, co říkal potom.",
  en: "The connection was gone for a moment and you did not hear what they said meanwhile. Say so in one short sentence with the last thing you have from them, and ask what they said after it.",
};
/** What was said since Share, for the line after a dropped one: its voice and its head begin anew. */
const WALKED = {
  cs: (talk: string) =>
    `Od chvíle, kdy začal sdílet okno, zaznělo tohle a nic z toho ještě neodešlo. Co z toho chtěl, předej s ostatním, až řekne, že je to všechno nebo ať to uděláš: ${talk}`,
  en: (talk: string) =>
    `Since they began to share a window this was said, and nothing of it has left yet. Hand over what they wanted of it with the rest, when they say that is all or to do it: ${talk}`,
};
/** OpenAI takes this much in one text, the words around it with it. */
const WALK_PART_CHARS = 600;
/** Of a call's shared windows this many answers and hand-overs are counted one by one. */
const SIGHTS_KEPT = 12;
/** The Mate speaks this long after their last word, with nothing given to it to say: into their silence. */
const INTO_SILENCE_MS = 8000;
const ORDERS_TOLD = 4;
const ORDER_TOLD_CHARS = 120;
export const NOT_HANDED_OVER = {
  cs: "Předání se nepovedlo, nic neodešlo. Řekni mu to jednou větou, ať to zopakuje.",
  en: "Handing it over failed, nothing left. Tell them in one sentence and ask them to say it once more.",
};

/** What came of a hand-over, the least of it first: it counts as the most that was done on it. */
const CAME = [
  /** Not answered by the call's end. */
  "open",
  /** The head let it be. */
  "nothing",
  /** It gave the voice a sentence to say: a question, or that this is not done by voice. */
  "said",
  "failed",
  "looked",
  "shown",
  /** What it asked for was not done: an order held back, a Stop or an answer with nothing to take it. */
  "held",
  "hungUp",
  "stopped",
  "answered",
  "sent",
] as const;
type Came = (typeof CAME)[number];
/** The head's word that nothing is to be said. */
const NOTHING_SAID = /^\s*\(?(?:nic|nothing)\)?[.\s]*$/iu;
/** What is asked for or stopped this soon after an order left is about that order. */
const RIGHT_AFTER_MS = 30_000;
/** As many refused texts are told of one by one. */
const REFUSED_KEPT = 10;

/** One time the voice asked the head. Times are the call's own, in ms from its start. */
interface HandOver {
  /** What they said from here on, the head has not heard. */
  heardTo: number;
  /** Something was done on it: no failure after that may say that nothing left. */
  done: boolean;
  /** Too late for anything to be done on it: given up for lost, or handed over after the end. */
  lost: boolean;
  /** It only asked how the work stands. */
  looked: boolean;
  /** Something opened beside the call on it: that nothing came of it would be false. */
  shown: boolean;
  /** The send by which it was told that these words left already: a later one goes. */
  toldAlready: number;
  /** The Mate said by itself that it takes it up, and OpenAI's own word of it was called off. */
  takenUp: boolean;
  /** By the page's clock: their last word before it, when it came, the Mate's first word to it. */
  readonly wordAt: number;
  readonly at: number;
  /** Of what was said while sharing, all up to here is in its order. */
  tookAt: number;
  answeredAt: number | null;
  /** The head's answers to it under way. */
  answers: number;
  came: Came;
  /** The work that ran then, and the question they had heard by their last words. */
  readonly runs: string | null;
  readonly heard: string | null;
  /** A window was shared as it was asked. */
  readonly saw: boolean;
  /** For the call's numbers: the head's tokens in, and when it was through last. */
  tokensIn: number;
  throughAt: number | null;
}

/** An order that left, for the call's numbers. */
interface Left {
  readonly handOver: HandOver;
  readonly calledAt: number;
  /** When it left; `at`: when that was known. */
  readonly leftAt: number;
  readonly at: number;
}

/** What they said is kept this far back: more than a hand-over ever misses. */
const PIECES_KEPT = 400;
/** As many orders are counted one by one. */
const ORDERS_KEPT = 40;

type Json = Readonly<Record<string, unknown>>;

const jsonOf = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
const numberOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const secondsOf = (ms: number): number => Math.round(ms / 1000);

const parsed = (raw: string): Json => {
  try {
    return jsonOf(JSON.parse(raw));
  } catch {
    return {};
  }
};

/** What the head gave the voice to say, where the item is its answer. */
const saidIn = ({ type, content }: Json): string =>
  type !== "message" || !Array.isArray(content)
    ? ""
    : content.map((part) => textOf(jsonOf(part).text)).join("");

/** An order that left, or is not known yet to have: `sure`. */
interface Order {
  readonly text: string;
  readonly sure: boolean;
}

interface Turn {
  readonly by: "person" | "mate";
  readonly text: string;
}

interface WalkTurn extends Turn {
  /** When its last word came. */
  readonly at: number;
}

/** What a dropped line leaves to the session that takes the call over. */
export interface CallLeft {
  /** The end of what was said, the newest last. */
  readonly talk: ReadonlyArray<Turn>;
  /** What was said since a window was shared, until an order left; `null` where none was. */
  readonly walk: {
    readonly turns: ReadonlyArray<WalkTurn>;
    /** It was still shared as the line fell. */
    readonly shared: boolean;
  } | null;
  readonly went: ReadonlyArray<Order>;
  /** The question the Mate had asked aloud. */
  readonly asked: string | null;
}

/** `at`: when it came, where that was before this line. */
export type ToldNews = CallNews & {
  readonly at?: number;
  /** OpenAI refused it at its full length: it is told once more, shorter. */
  readonly shorter?: true;
};

export interface CallChannel {
  /** One event as it came over the line. */
  readonly receive: (raw: string) => void;
  /** Whether the Mate's voice is heard now. */
  readonly heard: (mateAudible: boolean) => void;
  readonly tell: (news: ToldNews) => void;
  /** The line is gone: from now on nothing leaves for a voice nobody can correct any more. */
  readonly lost: () => void;
  /**
   * Lets what was handed over by now finish in silence and ends the session. Resolves once OpenAI
   * closed it, or did not say so in time, to whether an order of theirs was lost with it.
   */
  readonly close: () => Promise<boolean>;
  /** What waits to be told, for the line after this one. */
  readonly untold: () => ReadonlyArray<ToldNews>;
  /** They share a window, share it no more, or its picture never came. */
  readonly shares: (to: boolean | "lost") => void;
  /** How the browser's question about a window stands. */
  readonly asksWindow: (now: WindowQuestion) => void;
  /** Whether a frame of the shared window has left on this line. */
  readonly sees: (on: boolean) => void;
  /** They asked to hang up: it only says goodbye. */
  readonly leaving: () => boolean;
  /** What another session needs to go on with this call. */
  readonly left: () => CallLeft;
  /** The call in numbers, so far. */
  readonly counts: () => Omit<CallCounts, "sight">;
  /** What went on while a window was shared, in numbers. */
  readonly sight: () => ChannelSight;
  /** What it costs, so far: each only grows. */
  readonly figures: () => CallFigures;
}

type ChannelSight = Omit<NonNullable<CallCounts["sight"]>, "taken" | "frames" | "width" | "height">;

export function callChannel({
  on,
  hands,
  post,
  dropped,
  czech,
  arrives = () => true,
  before = null,
  rules = () => null,
  unruled = () => undefined,
  clock = BROWSER_CLOCK,
}: {
  readonly on: (event: CallEvent) => void;
  readonly hands: CallHands;
  /** `false`: the line did not take it. */
  readonly post: (event: Json) => boolean;
  /** OpenAI closed the session because it lost the line. */
  readonly dropped: () => void;
  readonly czech: boolean;
  /** Whether what is told now arrives: until then it waits. */
  readonly arrives?: () => boolean;
  /** The line this one takes over from; `null`: the call begins. */
  readonly before?: CallLeft | null;
  /** What the head decides by, where its session does not hold it; asked as the session starts. */
  readonly rules?: () => string | null;
  /** The head never got its rules: this line cannot carry the call. */
  readonly unruled?: () => void;
  readonly clock?: CallClock;
}): CallChannel {
  const pause = pauseOn(clock);
  let events = 0;
  const send = (event: Json): string => {
    events += 1;
    const id = `mate_${events}`;
    took = post({ event_id: id, ...event });
    return id;
  };
  /** The line took the last event. */
  let took = true;
  /** The event that gave the head its rules: only its refusal is ever told. */
  let ruledBy: string | null = null;
  const givesRules = () => {
    const text = rules();
    if (text === null) return;
    ruledBy = send({ type: "response.item.create", item: rulesItem(text) });
    if (!took) unruled();
  };

  /** Its ending was said. */
  let over = false;
  /** Nobody hears what it still says; what was handed over finishes. */
  let closing: Promise<boolean> | null = null;
  /** The line is gone or let go: nothing more is done on it. */
  let gone = false;
  let closed: () => void = () => undefined;
  const whenClosed = new Promise<void>((resolve) => {
    closed = resolve;
  });

  // Both, as it was said.
  let talk = before?.talk ?? [];
  let walk = before?.walk?.turns.slice() ?? null;
  const remember = (by: Turn["by"], text: string) => {
    const last = talk.at(-1);
    if (last?.by === by) {
      text = last.text + text;
      talk = talk.slice(0, -1);
    }
    talk = [...talk.slice(-19), { by, text: text.slice(-TALK_TOLD_CHARS) }];
  };
  const says = (by: Turn["by"], text: string) => {
    if (walk === null) return remember(by, text);
    // Said after the head was asked, it stands by itself: an order may take only what came before.
    const last = walk.at(-1);
    if (last?.by === by && last.at > (latest?.tookAt ?? -Infinity)) {
      text = last.text + text;
      walk.pop();
    }
    walk.push({ by, text, at: clock.now() });
  };

  // The person.
  let heardAt = -Infinity;
  let speaking = false;
  let quietTimer: (() => void) | undefined;
  let pieces: ReadonlyArray<{
    readonly start: number;
    readonly end: number;
    readonly text: string;
  }> = [];

  // The Mate.
  /** Its first word since theirs, by the page's clock. */
  let answeredAt: number | null = null;
  let prompted: string | undefined;
  /** The question the Mate has asked aloud, and the one it had by the time they last spoke. */
  let askedAloud: string | null = before?.asked ?? null;
  let heardByThen: string | null = askedAloud;
  let line: {
    readonly id: string;
    readonly question: ReturnType<CallHands["asked"]>;
    text: string;
  } | null = null;
  let lines = 0;
  let audible = false;
  let talkedOver = false;
  let doneTimer: (() => void) | undefined;

  // The head behind the voice.
  /** The hand-overs it still answers. */
  const open = new Set<HandOver>();
  /** Its functions under way. */
  let running = 0;
  const seen = new Set<string>();
  const handOvers = new Map<string, HandOver>();
  let latest: HandOver | null = null;
  /** Their words up to here, in the call's time, were used last by `spentOn`. */
  let spent = 0;
  let spentOn: {
    readonly handOver: HandOver;
    /** The words that went; `null`: the running work was stopped with them. */
    readonly text: string | null;
  } | null = null;
  /** The message turned back last, because they went on speaking, and how often in a row. */
  let turned: { readonly text: string; readonly times: number } | null = null;
  /** The orders go one after another. */
  let sending: Promise<unknown> = Promise.resolve();
  /** The orders that left, and how far they had spoken by then: none leaves twice on the same words. */
  let went: ReadonlyArray<Order & { readonly saidTo: number }> = [];
  let sends = 0;
  /** The one on its way out. */
  let leavesNow: string | null = null;
  /** When the head was asked for the order on its way. */
  let leavesFrom = -Infinity;
  /** Left on the line before this one: none leaves again unless they ask for it on this one. */
  let arrived = before?.went ?? [];
  /** How far they had spoken by each Stop: an order made of those words does not leave after it. */
  let stops: ReadonlyArray<number> = [];
  /** Refused or broken as the call ended, with the order's words where the head made one. */
  const unsent = new Map<HandOver, string | null>();
  /** `armed`: an order was turned back, and nothing came of it yet; `asked`: the head looks again. */
  let net: "armed" | "asked" | null = null;
  let netTimer: (() => void) | undefined;
  let through: () => void = () => undefined;
  let lostTimer: (() => void) | undefined;
  /** Told to hang up: it ends once its goodbye was said. */
  let leaving = false;
  let leaves: (() => void) | undefined;

  // What waits to be told.
  let news: Array<ToldNews & { readonly at: number }> = [];
  /** Given to the voice and not taken by OpenAI yet; `item` where it may be told once more. */
  const given = new Map<
    string,
    {
      readonly what: string;
      readonly length: number;
      readonly item: ToldNews | null;
      /** What the Mate had said by then: while it says nothing more, this is not said. */
      readonly lines: number;
    }
  >();
  // What the work does now, until it is made known: the newest alone, never a queue.
  let step: CallNews | null = null;
  let stepKnown: string | null = null;
  let stepAt = -Infinity;
  let tellTimer: (() => void) | undefined;
  /** What stands around the call, the newest alone: told or not, the line after this one needs it. */
  let picture: ToldNews | null = null;
  let pictured: { readonly text: string; readonly at: number } | null = null;
  let pictureTimer: (() => void) | undefined;
  let toldAt = -Infinity;

  // The window they share.
  let question: WindowQuestion = "over";
  let sharing = false;
  let seeing = false;
  /** The line before this one fell while they shared: how it stands now is told in any case. */
  let sharedBefore = before?.walk?.shared === true;
  let sharedFrom = 0;
  let sharedMs = 0;
  let sharedTimes = 0;
  let contextRatio = 0;
  let intoSilence = 0;
  let answersSeen: ReadonlyArray<{ readonly ms: number; readonly head: boolean }> = [];

  // The call in numbers, for HQ's log and its bill.
  const born = clock.now();
  const counted = {
    handOvers: 0,
    sent: 0,
    unknown: 0,
    turnedBack: 0,
    alreadySent: 0,
    secondLooks: 0,
    failed: 0,
    takenUp: 0,
    said: 0,
    known: 0,
    /** Orders they took back: on their way out, or by a Stop right after. */
    takenBack: 0,
    askedAgain: 0,
    tokensIn: 0,
    tokensCached: 0,
    tokensOut: 0,
  };
  /** Tokens written to OpenAI's cache, a part of what went in. */
  let tokensWritten = 0;
  let connectedMs: number | null = null;
  let goneAt: number | null = null;
  let firstSoundMs: number | null = null;
  let seconds: number | null = null;
  let lefts: ReadonlyArray<Left> = [];
  let error: CallCounts["error"];
  let refused: NonNullable<CallCounts["refused"]> = [];
  /** Neither of them is heard, on a line that costs by the minute. */
  let silentFrom: number | null = null;
  let silentMs = 0;
  let longestSilentMs = 0;

  const soundMoved = () => {
    const silent = connectedMs !== null && !speaking && !audible;
    if (silent === (silentFrom !== null)) return;
    if (silentFrom === null) {
      silentFrom = clock.now();
      return;
    }
    const lasted = clock.now() - silentFrom;
    silentMs += lasted;
    longestSilentMs = Math.max(longestSilentMs, lasted);
    silentFrom = null;
  };

  const silentNow = () =>
    silentFrom === null ? 0 : Math.max(0, (goneAt ?? clock.now()) - silentFrom);

  const lastWord = () => pieces.at(-1)?.end ?? 0;
  const handedOver = (heardTo: number): HandOver => ({
    heardTo,
    done: false,
    lost: false,
    looked: false,
    shown: false,
    toldAlready: Infinity,
    takenUp: false,
    wordAt: heardAt,
    at: clock.now(),
    tookAt: clock.now(),
    answeredAt,
    answers: 0,
    came: "open",
    runs: hands.running(),
    heard: heardByThen,
    saw: sharing,
    tokensIn: 0,
    throughAt: null,
  });
  const comes = (handOver: HandOver | null, came: Came) => {
    if (handOver !== null && CAME.indexOf(came) > CAME.indexOf(handOver.came)) handOver.came = came;
  };
  const thinks = () => open.size > 0 || running > 0;
  const asks = (handOver: HandOver) => {
    handOver.answers += 1;
    open.add(handOver);
  };
  const answered = (handOver: HandOver | null) => {
    // What came too late for its hand-over ends no other one's wait.
    if (handOver?.lost === true && !open.has(handOver)) return;
    // An answer that names no hand-over is to one of those still open.
    const of = handOver !== null && open.has(handOver) ? handOver : [...open][0];
    if (of === undefined) return;
    of.answers -= 1;
    if (of.answers <= 0) open.delete(of);
  };

  const stopTimers = () => {
    for (const cancel of [
      quietTimer,
      doneTimer,
      tellTimer,
      pictureTimer,
      lostTimer,
      netTimer,
      leaves,
    ])
      cancel?.();
  };

  const end = (why: CallEnding) => {
    if (over) return;
    over = true;
    stopTimers();
    if (closing === null) on({ kind: "ended", why });
  };

  /** One text for the voice: `say` it is to tell, `know` it only knows. */
  const give = (
    kind: CallNews["kind"],
    what: string,
    words: Fitting,
    item: ToldNews | null = null,
  ) => {
    const content = fitted(words, item?.shorter === true ? FITS_SHORTER : FITS);
    const id =
      kind === "say"
        ? send({ type: "session.commentary.append", delegation_id: null, content })
        : send({ type: "session.thinking.append", delegation_id: null, content });
    given.set(id, { what, length: content.length, item, lines });
  };

  /** It is not to be told any more, neither now nor once more. */
  const letBe = (which: (item: ToldNews) => boolean) => {
    news = news.filter((item) => !which(item));
    for (const [id, text] of given)
      if (text.item !== null && which(text.item)) given.set(id, { ...text, item: null });
  };

  /** Refused, a text is told once more, shorter: else the voice would never know of it. */
  const notTaken = (of: string, param: unknown) => {
    // Another error is no word of a text's length: a session that closes says one of each text on its way.
    if (param !== "content") return;
    // Where OpenAI does not name the text, the longest on its way is the one too long.
    const id = of === "" ? [...given].toSorted(([, a], [, b]) => b.length - a.length)[0]?.[0] : of;
    const text = id === undefined ? undefined : given.get(id);
    if (id === undefined || text === undefined) return;
    given.delete(id);
    const { what, length, item } = text;
    const again = item?.shorter === true;
    refused = [...refused, { kind: what, length, ...(again ? { again } : {}) }].slice(
      -REFUSED_KEPT,
    );
    if (what === "picture" && !again && item !== null && item.text === picture?.text) {
      picture = { ...picture, shorter: true };
      pictured = null;
      return flush();
    }
    if (item === null || again || over || closing !== null || what === "picture") return;
    const newer = item.passing === true && news.some(({ passing }) => passing);
    news.unshift({ ...item, kind: newer ? "know" : item.kind, shorter: true, at: clock.now() });
    flush();
  };

  const whatOf = ({ over: ended, asks, waits, passing, kind }: CallNews): string =>
    ended === true
      ? "end"
      : asks !== undefined
        ? "question"
        : waits !== undefined
          ? "press"
          : passing === true
            ? "remark"
            : kind === "say"
              ? "told"
              : "known";

  /** What the voice says would be cut or crossed by a text now. */
  const isTalking = () => !arrives() || line !== null || audible;
  const isBusy = () => isTalking() || thinks() || speaking;

  /**
   * The picture that stands, where the voice does not know it or has long had it. It says nothing
   * aloud, so a person who speaks does not hold it up: they may be asking about it.
   */
  const paints = () => {
    pictureTimer?.();
    if (picture === null || connectedMs === null || over || closing !== null) return;
    const now = clock.now();
    const known = pictured?.text === picture.text;
    const due =
      pictured === null || (!known && (speaking || news.some(({ change }) => change !== undefined)))
        ? now
        : pictured.at + (known ? PICTURE_AGAIN_MS : PICTURES_APART_MS);
    if (due > now || isTalking()) {
      pictureTimer = clock.after(known ? Math.max(due - now, 250) : 250, paints);
      return;
    }
    if (!known) counted.known += 1;
    const text = `${IT_IS[czech ? "cs" : "en"](timeOf(now, now))} ${picture.text}`;
    give("know", "picture", { text }, picture);
    pictured = { text: picture.text, at: now };
    paints();
  };

  /** Tells what waits, once nobody speaks and the head is through. */
  const flush = () => {
    tellTimer?.();
    paints();
    if (step?.text === stepKnown) step = null;
    // What comes before the session has begun is told after it.
    if (connectedMs === null) return;
    if (over || closing !== null || (news.length === 0 && step === null)) return;
    const now = clock.now();
    news = news.map((item) =>
      item.kind === "say" && item.passing && now - item.at > PASSING_FRESH_MS
        ? { ...item, kind: "know" }
        : item,
    );
    const again = (ms: number) => {
      tellTimer = clock.after(ms, flush);
    };
    if (isBusy()) return again(250);
    for (const item of news.filter(({ kind }) => kind === "know")) {
      if (item.shorter !== true) counted.known += 1;
      give("know", whatOf(item), item, item);
    }
    news = news.filter(({ kind }) => kind === "say");
    if (step !== null && now - stepAt >= STEPS_APART_MS) {
      counted.known += 1;
      give("know", "step", step);
      stepKnown = step.text;
      stepAt = now;
      step = null;
    }
    const stepWaits = step === null ? Infinity : stepAt + STEPS_APART_MS - now;
    const [next] = news;
    if (next === undefined) {
      if (step !== null) again(stepWaits);
      return;
    }
    const wait = Math.max(
      toldAt + TELLS_WITHIN_MS - now,
      next.passing ? next.at + PASSING_SETTLES_MS - now : 0,
    );
    if (wait > 0) return again(Math.min(wait, stepWaits));
    news = news.slice(1);
    toldAt = now;
    if (next.shorter !== true) counted.said += 1;
    const text = next.passing ? next.text + SAY_IN_PASSING[czech ? "cs" : "en"] : next.text;
    give("say", whatOf(next), { ...next, text }, next);
    prompted = next.asks;
    if (next.asks !== undefined) hands.told(next.asks);
    if (news.length > 0 || step !== null) again(TELLS_WITHIN_MS);
  };

  /** The order went or was let be: the next one begins anew. */
  const orderOver = () => {
    turned = null;
    net = null;
    netTimer?.();
  };

  const forgets = (heardTo: number) => {
    for (const [other] of unsent) if (other.heardTo <= heardTo) unsent.delete(other);
  };

  /** Their words went into something: no other hand-over makes a message of them again. */
  const uses = (handOver: HandOver, text: string | null) => {
    handOver.done = true;
    spent = Math.max(spent, handOver.heardTo);
    spentOn = { handOver, text };
    // The words it was made of include all that was said before them.
    forgets(handOver.heardTo);
    orderOver();
  };

  /** The head's answer broke, or never came: they learn it, unless something was done on it. */
  const notHandedOver = (handOver: HandOver | null) => {
    counted.failed += 1;
    comes(handOver, "failed");
    orderOver();
    if (handOver?.done === true) return;
    if (closing !== null && handOver !== null) unsent.set(handOver, null);
    if (over || closing !== null || handOver?.shown === true) return;
    news.push({ kind: "say", text: NOT_HANDED_OVER[czech ? "cs" : "en"], at: clock.now() });
  };

  const headMoved = (was: boolean) => {
    lostTimer?.();
    if (open.size > 0)
      lostTimer = clock.after(HEAD_LOST_MS, () => {
        const before = thinks();
        const given = [...open];
        open.clear();
        for (const handOver of given) {
          handOver.answers = 0;
          handOver.lost = true;
        }
        if (running === 0) notHandedOver(given.find(({ done }) => !done) ?? given[0] ?? null);
        headMoved(before);
      });
    if (!thinks()) through();
    if (was === thinks()) return;
    on({ kind: "thinks", on: !was });
    if (thinks()) return;
    // It looked again, and let it be.
    if (net === "asked") orderOver();
    flush();
  };

  /** Lets the head go on; it waits for what it still says by itself. */
  const goOn = (handOver: HandOver) => {
    const was = thinks();
    asks(handOver);
    send({ type: "response.create" });
    headMoved(was);
  };

  /** One text for the head: it stands in what it reads next. */
  const headReads = (text: string) =>
    send({
      type: "response.item.create",
      item: { type: "message", role: "user", content: [{ type: "input_text", text }] },
    });

  /** An order was turned back and nothing more came of it: once they are silent the head decides. */
  const lookAgain = () => {
    netTimer?.();
    // While they share a window, silence means that they click through it.
    if (sharing) return;
    if (net !== "armed" || latest === null || over || closing !== null || leaving) return;
    const quiet = clock.now() - heardAt;
    if (thinks() || line !== null || audible || quiet < LET_LIE_MS) {
      netTimer = clock.after(Math.max(250, LET_LIE_MS - quiet), lookAgain);
      return;
    }
    net = "asked";
    counted.secondLooks += 1;
    latest.done = false;
    latest.heardTo = Math.max(latest.heardTo, lastWord());
    headReads(LOOK_AGAIN[czech ? "cs" : "en"]);
    goOn(latest);
  };

  const wordsAfter = (at: number) =>
    pieces.filter(({ end, text }) => end > at + SAME_WORD_MS && text.trim() !== "");

  /** They said to stop since then, and meant this order too. */
  const isTakenBack = ({ heardTo }: HandOver, stopped: number) =>
    stops.slice(stopped).some((saidTo) => saidTo >= heardTo);

  /** Whether words of theirs stand in it that are in nothing that left. */
  const isNew = (handOver: HandOver) =>
    spentOn === null || wordsAfter(spent).some(({ start }) => start < handOver.heardTo);

  /** They have finished, or have gone on for long enough. */
  const hushed = async (handOver: HandOver, stopped: number) => {
    const until = clock.now() + GOES_ON_MOST_MS;
    for (;;) {
      const now = clock.now();
      const waits = Math.min(heardAt + FINISHED_MS, until) - now;
      if (waits <= 0 || closing !== null || over || isTakenBack(handOver, stopped)) return;
      await pause(waits);
    }
  };

  /** What the head is told instead, where its order may not leave now; `null`: it goes. */
  const heldBack = (
    handOver: HandOver,
    text: string,
    stopped: number,
    turn: number,
  ): (() => Promise<SendAnswer>) | "let-lie" | null => {
    if (gone) return "let-lie";
    if (isTakenBack(handOver, stopped))
      return async () => {
        counted.takenBack += 1;
        return SAID_STOP;
      };
    const twin = went.find(
      (order) => sameWords(order.text, text) && wordsAfter(order.saidTo).length === 0,
    );
    if (twin !== undefined)
      return async () => {
        counted.alreadySent += 1;
        return { sent: false, why: "already sent", it_was: twin.text };
      };
    const earlier = arrived.find((order) => sameWords(order.text, text));
    if (earlier !== undefined && (pieces.length === 0 || turn <= handOver.toldAlready))
      return async () => {
        counted.alreadySent += 1;
        if (pieces.length === 0) return { sent: false, why: "already sent", it_was: earlier.text };
        handOver.toldAlready = Math.min(handOver.toldAlready, sends);
        return { sent: false, why: ASKED_BEFORE, it_was: earlier.text };
      };
    const used = spentOn;
    if (
      used !== null &&
      used.handOver !== handOver &&
      turn <= handOver.toldAlready &&
      !isNew(handOver)
    )
      return async () => {
        handOver.toldAlready = sends;
        if (used.text === null)
          return { sent: false, why: "they stopped the work with these words" };
        counted.alreadySent += 1;
        return { sent: false, why: "already sent", it_was: used.text };
      };
    const times = turned?.text === text ? turned.times : 0;
    if (times >= TURNED_BACK_MOST || wordsAfter(handOver.heardTo).length === 0) return null;
    return async () => {
      turned = { text, times: times + 1 };
      counted.turnedBack += 1;
      // Asked at once, an order still being made would come again with every breath they take.
      await hushed(handOver, stopped);
      if (isTakenBack(handOver, stopped)) {
        counted.takenBack += 1;
        return SAID_STOP;
      }
      const since = wordsAfter(handOver.heardTo);
      handOver.heardTo = Math.max(handOver.heardTo, lastWord());
      handOver.tookAt = clock.now();
      return {
        sent: false,
        why: "he went on speaking",
        he_said_since: since
          .map((piece) => piece.text)
          .join("")
          .trim(),
      };
    };
  };

  const hearsQuestion = (finished: boolean) => {
    if (line === null || line.question === null || line.question.id === askedAloud) return;
    const { id, text: prompt } = line.question;
    const presents = (text: string) => sameWords(text, prompt);
    const sentences = line.text.trim().split(/(?<=[.?!…])\s+/u);
    if (!finished && !/[.?!…]["”“»]?\s*$/u.test(line.text)) sentences.pop();
    if (
      (prompted === id && sentences.some((text) => /\?["”“»]?$/u.test(text))) ||
      (!sameWords(prompt, "") && (sentences.some(presents) || presents(sentences.join(" "))))
    )
      askedAloud = id;
  };

  const mateDone = () => {
    doneTimer?.();
    if (line === null) return;
    const cut = talkedOver && !/[.?!…]["”“»]?\s*$/u.test(line.text);
    if (!cut) hearsQuestion(true);
    prompted = undefined;
    line = null;
    talkedOver = false;
    on({ kind: "mate-said", cut });
    if (leaving) return end("said");
    flush();
  };
  const mateGoesOn = () => {
    doneTimer?.();
    if (line !== null && !audible) doneTimer = clock.after(MATE_DONE_MS, mateDone);
  };

  /** Asked for soon after an order left; what one hand-over asks for twice is one request. */
  const rightAfter = ({ at }: HandOver) => {
    const left = lefts.at(-1)?.leftAt;
    return left !== undefined && at >= left && at - left < RIGHT_AFTER_MS;
  };

  const run = async (
    name: string,
    args: Json,
    callId: string,
    handOver: HandOver,
  ): Promise<unknown> => {
    if (handOver.lost)
      return {
        error: handOver.done
          ? "it came too late, and nothing more is done on it"
          : "it came too late, they were asked to say it again",
      };
    switch (name) {
      case "send": {
        const text = textOf(args.text).trim();
        const calledAt = clock.now();
        const turn = (sends += 1);
        const stopped = stops.length;
        // What they say from its leaving on may ask for the same once more.
        let saidTo = lastWord();
        let leftAt = calledAt;
        const going = sending.then(() =>
          hands.send(text, callId, () => {
            const instead = heldBack(handOver, text, stopped, turn);
            if (instead === null) {
              saidTo = lastWord();
              leftAt = clock.now();
              leavesNow = text;
              leavesFrom = handOver.tookAt;
            }
            return instead;
          }),
        );
        sending = Promise.allSettled([going]);
        going.catch(() => (leavesNow = null));
        const answer = await going;
        leavesNow = null;
        comes(handOver, answer.sent === false ? "held" : "sent");
        if (answer.sent !== false) {
          uses(handOver, text);
          const rest = walkedSince(handOver.tookAt);
          for (const turn of walk ?? []) {
            if (turn.at <= handOver.tookAt) remember(turn.by, turn.text);
          }
          walk = sharing || rest.length > 0 ? rest : null;
          if (rest.length === 0)
            letBe(({ text: asks }) => asks === ASK_TO_SEND[czech ? "cs" : "en"]);
          arrived = arrived.filter((order) => !sameWords(order.text, text));
          went = [...went, { text, saidTo, sure: answer.sent === true }].slice(-ORDERS_KEPT);
          if (answer.sent === "unknown") {
            counted.unknown += 1;
            return answer;
          }
          counted.sent += 1;
          if (rightAfter(handOver)) counted.askedAgain += 1;
          lefts = [...lefts, { handOver, calledAt, leftAt, at: clock.now() }].slice(-ORDERS_KEPT);
          return answer;
        }
        if (answer.it_was !== undefined || isTakenBack(handOver, stopped)) return answer;
        // The head may have no more answer to give: then it is known that the order did not leave.
        if (closing !== null || leaving || gone) unsent.set(handOver, text);
        if (answer.he_said_since === undefined) {
          orderOver();
          return answer;
        }
        // Once for an order: the head was asked again already, and said it so once more.
        if (net !== "asked") net = "armed";
        lookAgain();
        return answer;
      }
      case "stop": {
        orderOver();
        forgets(handOver.heardTo);
        stops = [...stops, handOver.heardTo];
        const before = counted.takenBack;
        await Promise.race([sending, pause(STOP_WAITS_MS)]);
        if (gone) return { stopped: false, why: "the line is gone" };
        const done = await hands.stop(handOver.runs);
        const answer =
          !done.stopped && counted.takenBack > before && hands.running() === null
            ? { stopped: true, was: "the order on its way was taken back, and nothing else runs" }
            : done;
        comes(handOver, answer.stopped ? "stopped" : "held");
        if (answer.stopped) {
          if (counted.takenBack === before && rightAfter(handOver)) counted.takenBack += 1;
          uses(handOver, null);
          // What the stopped work said on its way would sound as if it still went on.
          letBe(({ passing }) => passing === true);
        }
        return answer;
      }
      case "answer": {
        const text = typeof args.text === "string" ? args.text : null;
        const choice = numberOf(args.choice);
        const answer = await hands.answer(choice, text, handOver.heard);
        comes(handOver, answer.answered ? "answered" : "held");
        if (answer.answered) uses(handOver, text ?? String(choice));
        return answer;
      }
      case "here":
        handOver.looked = true;
        comes(handOver, "looked");
        return hands.here();
      case "show": {
        // It gives nothing to the work: their words stay unspent, and an order beside it leaves.
        if (closing !== null || leaving || gone) return { shown: false, why: "the call is over" };
        const answer = hands.show(
          textOf(args.what),
          typeof args.which === "string" ? args.which : null,
        );
        handOver.shown ||= answer.shown;
        comes(handOver, "shown");
        return answer;
      }
      case "hang_up":
        handOver.done = true;
        comes(handOver, "hungUp");
        leaving = true;
        leaves = clock.after(GOODBYE_MS, () => {
          if (line === null) end("said");
        });
        return { ended: true };
      default:
        return { error: "there is no such function" };
    }
  };

  const call = (item: Json, handOver: HandOver) => {
    const callId = textOf(item.call_id);
    if (item.type !== "function_call" || callId === "" || seen.has(callId)) return;
    seen.add(callId);
    // After the end nothing more leaves, and it is only known whether an order was lost.
    if (closing !== null && handOver.lost) {
      if (item.name === "send") unsent.set(handOver, textOf(parsed(textOf(item.arguments)).text));
      return;
    }
    const was = thinks();
    running += 1;
    headMoved(was);
    void run(textOf(item.name), parsed(textOf(item.arguments)), callId, handOver)
      .catch(() => ({ error: "it broke, and nothing says whether it was done" }))
      .then((output) => {
        send({
          type: "response.item.create",
          item: { type: "function_call_output", call_id: callId, output },
        });
        const before = thinks();
        running -= 1;
        // Every function's result first, then the head goes on once.
        if (running > 0) return headMoved(before);
        if (gone || leaving) return headMoved(before);
        goOn(handOver);
      });
  };

  const personSays = (event: Json) => {
    const text = textOf(event.delta);
    const start = numberOf(event.start_ms);
    // Said at no known time, nothing tells whether the head heard it.
    if (start !== null)
      pieces = [
        ...pieces.slice(-PIECES_KEPT),
        { start, end: numberOf(event.end_ms) ?? start, text },
      ];
    says("person", text);
    if (text.trim() === "") return;
    heardAt = clock.now();
    answeredAt = null;
    if (line !== null) talkedOver = true;
    prompted = undefined;
    heardByThen = askedAloud;
    if (!speaking) {
      speaking = true;
      soundMoved();
      on({ kind: "you-speak" });
    }
    quietTimer?.();
    quietTimer = clock.after(FINISHED_MS, () => {
      speaking = false;
      soundMoved();
      on({ kind: "you-spoke" });
      flush();
    });
  };

  /** The Mate has said something to the order by itself: OpenAI's own word of it is one too many. */
  const takesUp = (handOver: HandOver) => {
    if (handOver.takenUp || closing !== null) return;
    handOver.takenUp = true;
    counted.takenUp += 1;
    give("know", "taken-up", { text: BEING_HANDED_OVER[czech ? "cs" : "en"] });
  };

  const mateSays = (delta: string) => {
    if (delta === "") return;
    if (delta.trim() !== "") {
      const now = clock.now();
      if (sharing && answeredAt === null && heardAt !== -Infinity)
        answersSeen = [
          ...answersSeen,
          { ms: Math.round(now - heardAt), head: latest?.wordAt === heardAt },
        ].slice(0, SIGHTS_KEPT);
      answeredAt ??= now;
      if (latest !== null) {
        latest.answeredAt ??= now;
        if (now - latest.at < SAYS_IT_ITSELF_MS) takesUp(latest);
      }
    }
    if (line === null) {
      if (delta.trim() === "") return;
      const quietSince = Math.max(heardAt, toldAt, latest?.throughAt ?? 0);
      if (sharing && clock.now() - quietSince > INTO_SILENCE_MS) intoSilence += 1;
      lines += 1;
      line = { id: `said-${lines}`, question: hands.asked(), text: "" };
      says("mate", " ");
      talkedOver = false;
    }
    const glued = /[.?!…]$/u.test(line.text) && /^[^\s.,;:?!…)"”]/u.test(delta);
    line.text += glued ? ` ${delta}` : delta;
    hearsQuestion(false);
    says("mate", glued ? ` ${delta}` : delta);
    on({ kind: "mate-says", id: line.id, words: line.text.trim().split(/\s+/u) });
    mateGoesOn();
  };

  /** What they said since the head was asked is in no order yet. */
  const walkedSince = (asked: number) => walk?.filter(({ at }) => at > asked) ?? [];

  const sharedNow = () => sharedMs + (sharing ? (goneAt ?? clock.now()) - sharedFrom : 0);

  /** Told to both the voice and the head, at once. */
  const tellsShares = (isLost = false) => {
    const words = isLost
      ? SHARES_LOST
      : !sharing
        ? SHARES_NO_MORE
        : seeing
          ? SHARES
          : SHARES_UNSEEN;
    const text = words[czech ? "cs" : "en"];
    give("know", sharing ? "shares" : "shares-no-more", { text });
    headReads(`[${text}]`);
  };

  const sees = (to: boolean) => {
    if (!sharing || to === seeing || over || closing !== null) return;
    seeing = to;
    tellsShares();
  };

  const asksWindow = (now: WindowQuestion) => {
    if (over || connectedMs === null || closing !== null) return;
    if (now !== "unanswered") letBe(isUnanswered);
    if (now === question) return;
    question = now;
    const text = QUESTION[czech ? "cs" : "en"][now];
    give("know", "window-question", { text });
    headReads(`[${text}]`);
  };

  const hasRemarks = () => walk?.some(({ by }) => by === "person") === true;

  const shares = (now: boolean | "lost") => {
    const to = now === true;
    if (connectedMs === null || over || closing !== null) return;
    if (to === sharing && !sharedBefore) return;
    const isBack = to && sharedBefore;
    sharedBefore = false;
    if (to) letBe(isUnanswered);
    if (to) {
      question = "over";
      sharedFrom = clock.now();
      sharedTimes += 1;
      walk ??= [];
    } else sharedMs = sharedNow();
    sharing = to;
    seeing = false;
    tellsShares(now === "lost");
    if (isBack && hasRemarks()) {
      news.push({ kind: "say", text: HEARD_LAST[czech ? "cs" : "en"], at: clock.now() });
      return flush();
    }
    const [asks, lost] = [ASK_TO_SEND, SAYS_LOST].map((words) => words[czech ? "cs" : "en"]);
    if (sharing) return letBe(({ text }) => text === asks || text === lost);
    if (!hasRemarks()) {
      for (const turn of walk ?? []) remember(turn.by, turn.text);
      walk = null;
      if (now !== "lost") return lookAgain();
    }
    // It asks, so the head is not asked to look again beside it.
    news.push({ kind: "say", text: (now === "lost" ? lost : asks)!, at: clock.now() });
    flush();
  };

  const talkOf = (turns: ReadonlyArray<Turn>) => {
    const names = czech ? { person: "on", mate: "ty" } : { person: "they", mate: "you" };
    return (
      turns
        // Masked before it is cut: past the cut a secret stands without the word that gives it away.
        .map(({ by, text }) => `${names[by]}: ${maskSecrets(text).replace(/\s+/gu, " ").trim()}`)
        .join(" / ")
    );
  };

  /** Known, never said: the call goes on where it was. */
  const takesOver = ({ went: orders, talk: said }: CallLeft) => {
    const words = czech ? "cs" : "en";
    const listed = (sure: boolean) =>
      orders
        .slice(-ORDERS_TOLD)
        .filter((order) => order.sure === sure)
        .map(({ text }) => `"${text.slice(0, ORDER_TOLD_CHARS)}"`)
        .join(", ");
    const [left, unsure] = [listed(true), listed(false)];
    const told: ToldNews[] = [
      {
        kind: "know",
        text: TAKEN_OVER[words](
          (left === "" ? "" : ARRIVED[words](left)) + (unsure === "" ? "" : UNSURE[words](unsure)),
        ),
        // Of the orders the latest matter.
        quote: left === "" ? unsure : left,
        quoteEnd: true,
      },
    ];
    const walked = walk === null ? "" : talkOf(walk);
    const last = talkOf(said).slice(-TALK_TOLD_CHARS);
    if (last !== "")
      told.push({ kind: "know", text: TALKED[words](last), quote: last, quoteEnd: true });
    for (const item of told) give("know", "taken-over", item, item);
    if (walked === "") return;
    const signs = [...walked];
    for (let from = 0; from < signs.length;) {
      let part = signs.slice(from, from + WALK_PART_CHARS);
      while (part.length > 1 && tokensAtMost(WALKED[words](part.join(""))) > FITS)
        part = part.slice(0, Math.floor(part.length / 2));
      const space = part.lastIndexOf(" ");
      if (from + part.length < signs.length && space > part.length / 2)
        part = part.slice(0, space + 1);
      const text = WALKED[words](part.join(""));
      give("know", "walked", { text });
      headReads(`[${text}]`);
      from += part.length;
    }
  };

  const hear = (event: Json) => {
    switch (event.type) {
      case "session.started":
        if (connectedMs === null) {
          connectedMs = clock.now() - born;
          // Ahead of everything else: nothing the head reads may stand before its rules.
          givesRules();
          soundMoved();
          // Two things at once are told as one: what waits comes after the greeting.
          toldAt = clock.now();
          if (before === null) {
            prompted = hands.asked()?.id;
            give("say", "greeting", { text: GREET[czech ? "cs" : "en"] });
          } else takesOver(before);
          flush();
        }
        return on({ kind: "connected" });
      case "session.output_transcript.delta":
        return mateSays(textOf(event.delta));
      case "session.input_transcript.delta":
        return personSays(event);
      case "session.delegation.created": {
        counted.handOvers += 1;
        const handOver = handedOver(numberOf(event.offset_ms) ?? lastWord());
        handOvers.set(textOf(jsonOf(event.delegation).id), handOver);
        // Often no more than their goodbye: the head's answer still tells.
        handOver.lost = closing !== null;
        if (closing === null) {
          latest = handOver;
          if (answeredAt !== null) takesUp(latest);
        }
        const was = thinks();
        asks(handOver);
        return headMoved(was);
      }
      case "response.event": {
        const inner = jsonOf(event.event);
        const handOver = handOvers.get(textOf(event.delegation_id)) ?? latest;
        if (inner.type === "response.output_item.done") {
          const said = saidIn(jsonOf(inner.item));
          if (said !== "") comes(handOver, NOTHING_SAID.test(said) ? "nothing" : "said");
          return handOver === null && closing !== null
            ? undefined
            : call(jsonOf(inner.item), handOver ?? (latest = handedOver(lastWord())));
        }
        if (
          inner.type === "response.completed" ||
          inner.type === "response.failed" ||
          inner.type === "response.incomplete"
        ) {
          const usage = jsonOf(jsonOf(inner.response).usage);
          counted.tokensIn += numberOf(usage.input_tokens) ?? 0;
          if (handOver !== null) {
            handOver.tokensIn += numberOf(usage.input_tokens) ?? 0;
            handOver.throughAt = clock.now();
          }
          counted.tokensCached += numberOf(jsonOf(usage.input_tokens_details).cached_tokens) ?? 0;
          tokensWritten += numberOf(jsonOf(usage.input_tokens_details).cache_write_tokens) ?? 0;
          counted.tokensOut += numberOf(usage.output_tokens) ?? 0;
          const was = thinks();
          answered(handOver);
          // What it had asked for by then is still done, and it goes on after it.
          if (inner.type !== "response.completed" && running === 0 && handOver?.lost !== true)
            notHandedOver(handOver);
          headMoved(was);
          const { code, type, message } = jsonOf(jsonOf(inner.response).error);
          const failed = openAiRefusal({ code, type });
          // Every further answer would fail on it too; another failure may be this answer's alone.
          if (failed?.refusal === "no-credit") {
            error = {
              code: (textOf(code) || textOf(type)).slice(0, 100),
              message: textOf(message).slice(0, 400),
            };
            return end(endingOf(failed));
          }
        }
        return;
      }
      case "error": {
        const { code, type, param, message, client_event_id } = jsonOf(event.error);
        const refusal = openAiRefusal({ code, type });
        const why = refusal === null ? null : endingOf(refusal);
        error = {
          code: (textOf(code) || textOf(type)).slice(0, 100),
          ...(typeof param === "string" ? { param: param.slice(0, 200) } : {}),
          // Of a command it refused, the message may hold the words that were in it.
          ...(why === null ? {} : { message: textOf(message).slice(0, 400) }),
        };
        if (why === null) {
          if (ruledBy !== null && client_event_id === ruledBy) return unruled();
          return notTaken(textOf(client_event_id), param);
        }
        gone = true;
        return end(why);
      }
      case "session.thinking.appended":
      case "session.commentary.appended":
        given.delete(textOf(event.client_event_id));
        return;
      case "session.usage.updated":
        seconds = numberOf(jsonOf(event.usage).seconds) ?? seconds;
        contextRatio = Math.max(
          contextRatio,
          numberOf(jsonOf(event.context_window).usage_ratio) ?? 0,
        );
        return;
      case "session.closed":
        seconds = numberOf(jsonOf(event.usage).seconds) ?? seconds;
        gone = true;
        closed();
        // Its own word of why it closed, for the Mate's log.
        if (closing === null && !over)
          error = { code: `closed:${textOf(event.reason)}`.slice(0, 100) };
        if (event.reason === "connection_lost" || event.reason === "remote_hangup")
          return dropped();
        return end(
          event.reason === "expired"
            ? "longest"
            : event.reason === "content"
              ? "openai-failed"
              : "not-restored",
        );
      default:
        return;
    }
  };

  const finish = async (): Promise<boolean> => {
    stopTimers();
    // Turned back, and nothing came of it yet.
    if (net === "armed" && latest !== null) unsent.set(latest, null);
    // Begins only once `closing` stands: what finishes meanwhile knows it by that.
    await Promise.resolve();
    if (!gone && thinks())
      await Promise.race([
        new Promise<void>((resolve) => {
          through = resolve;
        }),
        pause(FINISHES_MS),
      ]);
    gone = true;
    over = true;
    stopTimers();
    goneAt ??= clock.now();
    send({ type: "session.close" });
    await Promise.race([whenClosed, pause(2000)]);
    // One on its way out of the box still tells what became of it.
    await sending;
    const isLost = ([handOver, text]: readonly [HandOver, string | null]) =>
      (!handOver.lost || isNew(handOver)) &&
      !(text !== null && went.some((order) => sameWords(order.text, text)));
    return (
      [...unsent].some(isLost) ||
      [...open].some((handOver) => !handOver.done && !handOver.looked && isNew(handOver))
    );
  };

  return {
    receive: (raw) => {
      const event = parsed(raw);
      // Let go, it is only waited for to say that it closed.
      if (!gone || event.type === "session.closed") hear(event);
    },
    heard: (mateAudible) => {
      if (audible === mateAudible) return;
      if (mateAudible) firstSoundMs ??= clock.now() - born;
      audible = mateAudible;
      soundMoved();
      mateGoesOn();
      if (!audible) flush();
    },
    tell: (item) => {
      if (over || closing !== null) return;
      if (item.step) {
        step = item;
        flush();
        return;
      }
      if (item.picture) {
        picture = item;
        letBe(({ change }) => {
          if (change === undefined || item.still === undefined) return false;
          const now = item.still.find(({ of }) => of === change.of);
          return now?.are.includes(change.is) !== true;
        });
        return paints();
      }
      if (item.over) {
        step = null;
        stepKnown = null;
      }
      if (item.over || item.waits !== undefined) letBe((each) => each.passing === true);
      if (item.change !== undefined) letBe(({ change }) => change?.of === item.change?.of);
      // Answered on the screen before it was said, a question is not asked any more.
      if (item.settled !== undefined) letBe(({ waits }) => waits === item.settled);
      // Of two things said along the way only the newer one is told, the older one is known.
      const older = item.passing && news.some(({ kind, passing }) => passing && kind === "say");
      if (older) news = news.map((each) => (each.passing ? { ...each, kind: "know" } : each));
      news.splice(isUnanswered(item) ? 0 : news.length, 0, {
        ...item,
        kind: older ? "say" : item.kind,
        at: item.at ?? clock.now(),
      });
      flush();
    },
    lost: () => {
      goneAt ??= clock.now();
      gone = true;
      closed();
    },
    close: () => (closing ??= finish()),
    untold: () => [
      // Sent into a line that was going, it was not said: a finished work would stay untold.
      ...[...given.values()].flatMap(({ what, item, lines: by }) =>
        item !== null && what !== "taken-over" && what !== "picture" && by === lines ? [item] : [],
      ),
      ...news,
      ...(step === null ? [] : [step]),
      ...(picture === null ? [] : [picture]),
    ],
    leaving: () => leaving,
    asksWindow,
    shares,
    sees,
    left: () => ({
      talk,
      walk:
        walk === null
          ? null
          : {
              turns: leavesNow === null ? walk.slice() : walkedSince(leavesFrom),
              shared: sharing || sharedBefore,
            },
      went: [
        ...arrived,
        ...went.map(({ text, sure }) => ({ text, sure })),
        ...(leavesNow === null ? [] : [{ text: leavesNow, sure: false }]),
      ].slice(-ORDERS_KEPT),
      asked: askedAloud,
    }),
    figures: () => ({
      // OpenAI's own count comes only as it closes the session.
      seconds: Math.ceil(
        seconds ??
          (connectedMs === null ? 0 : ((goneAt ?? clock.now()) - born - connectedMs) / 1000),
      ),
      tokensIn: counted.tokensIn,
      tokensCached: counted.tokensCached,
      tokensWritten,
      tokensOut: counted.tokensOut,
    }),
    sight: () => ({
      shares: sharedTimes,
      seconds: secondsOf(sharedNow()),
      contextPercent: Math.round(contextRatio * 100),
      intoSilence,
      answers: answersSeen,
      heads: [...handOvers.values()]
        .slice(-SIGHTS_KEPT)
        .map(({ saw, at, throughAt, tokensIn }) => ({
          saw,
          ms: throughAt === null ? null : Math.round(throughAt - at),
          tokensIn,
        })),
    }),
    counts: () => ({
      ...counted,
      notSent: [...handOvers.values()].reduce<Partial<Record<Exclude<Came, "sent">, number>>>(
        (of, { came }) => (came === "sent" ? of : { ...of, [came]: (of[came] ?? 0) + 1 }),
        {},
      ),
      silentSeconds: secondsOf(silentMs + silentNow()),
      longestSilentSeconds: secondsOf(Math.max(longestSilentMs, silentNow())),
      ...(refused.length === 0 ? {} : { refused }),
      connectedMs,
      firstSoundMs,
      seconds,
      orders: lefts.map(({ handOver: { wordAt, answeredAt: wordTo }, calledAt, at }) => {
        const since = (then: number | null) =>
          then === null || wordAt === -Infinity ? null : Math.max(0, Math.round(then - wordAt));
        return { wordMs: since(wordTo), callMs: since(calledAt), bubbleMs: since(at) };
      }),
      ...(error === undefined ? {} : { error }),
    }),
  };
}
