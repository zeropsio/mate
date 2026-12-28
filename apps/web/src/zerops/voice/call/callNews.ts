/**
 * What happened in the work, as a call tells it: compared picture to picture, so nothing is told
 * twice and nothing that stood there before the call is told as new.
 *
 * The words around it are for the voice, which says them as its own: in Czech for a Czech call, in
 * English for every other, as the call's own instructions are (`callPrompts.ts` on the server).
 */
import type { CallNews } from "./callEngine";
import {
  asksAgain,
  choicesOf,
  clock,
  DOES,
  hereOf,
  lastRun,
  toldResult,
  toldText,
  type WorkNow,
  type WorkRun,
  type WorkWait,
} from "./callWork";

/** Between two remarks told along one work. */
const REMARKS_APART_MS = 60_000;

/** What the call has told of the work. */
export interface ToldOfWork {
  /** When it last spoke of the work; `null`: not since the last message left. */
  readonly at: number | null;
}

export const NOTHING_TOLD: ToldOfWork = { at: null };

const quoted = (text: string) => `"${toldText(text)}"`;

type Words = Pick<CallNews, "text" | "quote" | "quoteEnd">;

const waitWords = (waits: WorkWait, czech: boolean): Words => {
  switch (waits.kind) {
    case "question": {
      const choices = choicesOf(waits).join(" / ");
      const may = czech ? "Může vybrat" : "They may choose";
      const quote = `${quoted(waits.text)}${choices === "" ? "" : ` ${may}: ${choices}.`}`;
      if (waits.optional)
        return {
          quote,
          quoteEnd: true,
          text: czech
            ? `Práce se ho ptá, ale jede dál i bez odpovědi: ${quote} Zeptej se ho na to jako ty.`
            : `The work asks them, but goes on without the answer: ${quote} Ask it as your own question.`,
        };
      return {
        quote,
        quoteEnd: true,
        text: czech
          ? `Práce se ho ptá a čeká na odpověď: ${quote} Zeptej se ho na to jako ty.`
          : `The work asks them and waits for the answer: ${quote} Ask it as your own question.`,
      };
    }
    case "questions":
      return {
        text: czech
          ? `Práce má na něj otázky, počet: ${waits.count}.${waits.optional ? " Zatím jede dál." : ""} Jsou na obrazovce, po hlase je nejde zodpovědět. Řekni mu to.`
          : `The work has ${waits.count} questions for them.${waits.optional ? " It goes on meanwhile." : ""} They are on the screen and cannot be answered by voice. Tell them.`,
      };
    case "press": {
      const quote = quoted(waits.words);
      return {
        quote,
        text: czech
          ? `Práce čeká, až něco sám potvrdí nebo napíše na obrazovce: ${quote} Řekni mu, co od něj potřebuješ; po hlase to nejde.`
          : `The work waits for them to press or write something on the screen: ${quote} Tell them what you need; it cannot be done by voice.`,
      };
    }
  }
};

const asking = (waits: WorkWait, czech: boolean): CallNews => ({
  kind: "say",
  ...waitWords(waits, czech),
  waits: waits.id,
  ...(waits.kind === "question" ? { asks: waits.id } : {}),
});

/** How a work ended; `null` where it goes on in another run. */
function endWords(
  { end, answerId }: WorkRun,
  now: WorkNow,
  czech: boolean,
  at: number,
): Words | null {
  const result = now.messages.find(({ id }) => id === answerId);
  switch (end?.kind) {
    case "stopped":
    case "folded":
      return null;
    case "failed":
    case "crashed":
      // Its reason may quote what a tool gave, and is read on the screen.
      return {
        text: czech
          ? "Práce se nepovedla a nepokračuje; proč, stojí na obrazovce. Řekni mu to prostě a zeptej se, jestli to máš zkusit znovu."
          : "The work failed and does not go on; why stands on the screen. Tell them plainly, and ask whether you should try again.",
      };
    case "usage-limit": {
      const until = end.resetsAt === null ? null : clock(end.resetsAt, at);
      return {
        text: czech
          ? `Práci zastavil limit používání${until === null ? "" : `, trvá do ${until}`}. Není hotová. Řekni mu to.`
          : `A usage limit stopped the work${until === null ? "" : `; it lasts until ${until}`}. It is not done. Tell them.`,
      };
    }
    case "cut-by-restart":
      return {
        text: czech
          ? "Práci přerušil restart a sama nepokračuje. Řekni mu to; stačí, když řekne, ať pokračuješ."
          : "A restart cut the work off and it does not go on by itself. Tell them; it is enough that they tell you to go on.",
      };
    default: {
      if (result === undefined && answerId !== null)
        return {
          text: czech
            ? "Práce skončila, výsledek stojí na obrazovce. Řekni to jednou větou."
            : "The work ended and its result stands on the screen. Say so in one sentence.",
        };
      if (result === undefined)
        return {
          text: czech
            ? "Práce skončila, k výsledku nic nenapsala. Řekni to jednou větou."
            : "The work ended and wrote nothing of its result. Say so in one sentence.",
        };
      const quote = toldResult(result.text);
      return {
        quote,
        text: czech
          ? `Práce skončila. Výsledek: "${quote}" Řekni nejvýš dvěma krátkými větami, co je hotové a kde to uvidí nebo co má udělat on. Co už od tebe slyšel, neopakuj; celý text má na obrazovce.`
          : `The work ended. Its result: "${quote}" Say in two short sentences at most what is done and where they see it or what they should do. Do not repeat what they heard from you already; the whole text is on their screen.`,
      };
    }
  }
}

const stoppedWords = (another: boolean, czech: boolean): string =>
  czech
    ? `${another ? "Práce před touhle byla zastavená" : "Práce byla zastavená"} a nepokračuje; co stihla změnit, zůstává.`
    : `${another ? "The work before this one" : "The work"} was stopped and does not go on; what it had changed stays.`;

/** The work a message was said in; the last one where nothing says which. */
const workOf = (work: WorkNow, card: string | null): WorkRun | null =>
  work.runs.findLast((run) => run.card === card) ?? lastRun(work);

/** What stands on their screen beside the conversation: a design, and its page in view where one is. */
export interface CallScreen {
  readonly design: string;
  readonly page: string | null;
}

/** What they have on their screen, told as it begins to stand there and as it changes. */
export function screenNews(screen: CallScreen | null, czech: boolean): CallNews {
  if (screen === null)
    return {
      kind: "know",
      picture: true,
      text: czech ? "Žádný návrh teď na obrazovce nemá." : "No design is on their screen now.",
    };
  const design = toldText(screen.design);
  const page = screen.page === null ? null : toldText(screen.page);
  return {
    kind: "know",
    picture: true,
    text: czech
      ? `Na obrazovce má teď návrh "${design}"${page === null ? "" : `, stránku "${page}"`}.`
      : `On their screen now: the design "${design}"${page === null ? "" : `, its page "${page}"`}.`,
  };
}

/**
 * The work as it stands, for a call that began before the page had read it: known, and only what
 * waits on its person is said.
 */
export function standsNews(
  work: WorkNow,
  { czech, at }: { readonly czech: boolean; readonly at: number },
): ReadonlyArray<CallNews> {
  const { work: stands, last_remark, last_result } = hereOf(work, at);
  const now = last_remark === null ? stands : `${stands}; ${quoted(last_remark)}`;
  const last = last_result === null ? null : quoted(last_result);
  const { waits } = work;
  return [
    {
      kind: "know",
      ...(last_result === null ? {} : { quote: toldText(last_result) }),
      text: czech
        ? `Jak práce stojí, je známo až teď: ${now}. Naposledy hotové: ${last ?? "nic"}.`
        : `How the work stands is known only now: ${now}. Last finished: ${last ?? "nothing"}.`,
    },
    ...(waits === null ? [] : [asking(waits, czech)]),
  ];
}

/**
 * Every work that ended between two pictures, oldest first: a short one may begin and end between
 * them. Before the conversation's work was read, nothing in it is new.
 */
function endedSince(before: WorkNow, now: WorkNow): ReadonlyArray<WorkRun> {
  if (before.runs.length === 0 && before.messages.some(({ card }) => card !== null)) return [];
  const latest = lastRun(before)?.ordinal ?? -Infinity;
  const ran = new Map(before.runs.map(({ id, on }) => [id, on]));
  return now.runs.filter(
    ({ id, on, end, ordinal }) => !on && end !== null && (ran.get(id) ?? ordinal > latest),
  );
}

/** What to tell between two pictures of the work, and what has been told once it is. */
export function newsOf(
  before: WorkNow,
  now: WorkNow,
  told: ToldOfWork,
  { czech, at }: { readonly czech: boolean; readonly at: number },
): { readonly news: ReadonlyArray<CallNews>; readonly told: ToldOfWork } {
  const news: CallNews[] = [];
  let next = told;
  const known = new Map(before.messages.map(({ id, closed }) => [id, closed]));
  // What stands before the first one known was read from the past, by a scroll up.
  const from = known.size === 0 ? 0 : now.messages.findIndex(({ id }) => known.has(id));
  const fresh = (from === -1 ? [] : now.messages.slice(from)).filter(
    ({ id, closed }) => closed && known.get(id) !== true,
  );

  for (const message of fresh) {
    if (message.by !== "person") continue;
    // What comes back to it is told as the first remark of a new work.
    next = NOTHING_TOLD;
    if (!message.fromCall)
      news.push({
        kind: "know",
        quote: toldText(message.text),
        text: czech
          ? `Sám napsal do chatu: ${quoted(message.text)}`
          : `They wrote in the chat themselves: ${quoted(message.text)}`,
      });
  }

  for (const run of endedSince(before, now)) {
    if (run.end?.kind === "stopped") {
      // They know: it is not said aloud, and nothing it said on its way is any more.
      news.push({ kind: "know", over: true, text: stoppedWords(lastRun(now)?.on === true, czech) });
      continue;
    }
    if (run.id === lastRun(now)?.id && asksAgain(now)) {
      // Its question, told below, says what to do: the work waits for it and has not failed.
      news.push({
        kind: "know",
        over: true,
        text: czech
          ? "Práci něco přerušilo; po odpovědi na otázku pokračuje."
          : "Something broke the work off; it goes on once its question is answered.",
      });
      continue;
    }
    const words = endWords(run, now, czech, at);
    if (words === null) continue;
    news.push({ kind: "say", over: true, ...words });
    next = { at };
  }

  const remark = fresh.findLast(({ by }) => by === "mate");
  const saidIn = remark === undefined ? undefined : workOf(now, remark.card);
  // What a work said before it ended is told by its end alone.
  if (remark !== undefined && saidIn?.on !== false) {
    const tells = next.at === null || at - next.at >= REMARKS_APART_MS;
    news.push({
      kind: tells ? "say" : "know",
      passing: true,
      quote: toldText(remark.text),
      text: czech
        ? `Z průběhu práce, ještě není hotová: ${quoted(remark.text)}`
        : `From the work, which is not done yet: ${quoted(remark.text)}`,
    });
    if (tells) next = { at };
  }

  // Only known, never said: what is told of the work stays what its remarks and its end say. That a
  // work just begun thinks first is no news.
  if (now.step !== null && now.step.kind !== (before.step?.kind ?? "thinks"))
    news.push({
      kind: "know",
      step: true,
      text: czech
        ? `Práce teď: ${DOES[now.step.kind].cs}. Platí místo toho, co dělala předtím.`
        : `The work now: ${DOES[now.step.kind].en}. This replaces what it did before.`,
    });

  const settledNow = before.waits !== null && before.waits.id !== now.waits?.id;
  const settled = settledNow ? { settled: before.waits!.id } : {};
  if (now.waits !== null && now.waits.id !== before.waits?.id) {
    news.push({ ...asking(now.waits, czech), ...settled });
    next = { at };
  } else if (settledNow) {
    news.push({
      kind: "know",
      text: czech
        ? "Na co práce čekala, na to už nečeká."
        : "What the work waited for, it no longer waits for.",
      ...settled,
    });
  }
  return { news, told: next };
}
