/**
 * What happened in the work, as a call tells it: compared picture to picture, so nothing is told
 * twice and nothing that stood there before the call is told as new.
 *
 * The words around it are for the voice, which says them as its own: in Czech for a Czech call, in
 * English for every other, as the call's own instructions are (`callPrompts.ts` on the server).
 */
import type { CallNews } from "./callEngine";
import { clock, toldText, type WorkNow, type WorkWait } from "./callWork";

/** Between two remarks told along one work. */
const REMARKS_APART_MS = 60_000;

/** What the call has told of the work. */
export interface ToldOfWork {
  /** When it last spoke of the work; `null`: not since the last message left. */
  readonly at: number | null;
  /** The remark told last: a result in the same words is not told again. */
  readonly remarkId: string | null;
}

export const NOTHING_TOLD: ToldOfWork = { at: null, remarkId: null };

const quoted = (text: string) => `"${toldText(text)}"`;

const waitWords = (waits: WorkWait, czech: boolean): string => {
  switch (waits.kind) {
    case "question": {
      const choices = waits.choices.map(({ label }) => label).join(" / ");
      return czech
        ? `Práce se ho ptá a čeká na odpověď: ${quoted(waits.text)}${choices === "" ? "" : ` Může vybrat: ${choices}.`} Zeptej se ho na to jako ty.`
        : `The work asks them and waits for the answer: ${quoted(waits.text)}${choices === "" ? "" : ` They may choose: ${choices}.`} Ask it as your own question.`;
    }
    case "questions":
      return czech
        ? `Práce má na něj otázky, počet: ${waits.count}. Jsou na obrazovce, po hlase je nejde zodpovědět. Řekni mu to.`
        : `The work has ${waits.count} questions for them. They are on the screen and cannot be answered by voice. Tell them.`;
    case "press":
      return czech
        ? `Práce čeká, až něco sám potvrdí nebo napíše na obrazovce: ${quoted(waits.words)} Řekni mu, co od něj potřebuješ; po hlase to nejde.`
        : `The work waits for them to press or write something on the screen: ${quoted(waits.words)} Tell them what you need; it cannot be done by voice.`;
  }
};

/** How the last work ended; `null` where its person stopped it, and knows. */
function endWords(now: WorkNow, told: ToldOfWork, czech: boolean, at: number): string | null {
  const end = now.run?.end ?? null;
  const result = now.messages.find(({ id }) => id === now.run?.answerId);
  switch (end?.kind) {
    case "stopped":
    case "folded":
      return null;
    case "failed":
    case "crashed": {
      const why = [end.reason, end.kind === "failed" ? (end.next ?? "") : ""].join(" ").trim();
      return czech
        ? `Práce se nepovedla a nepokračuje.${why === "" ? "" : ` Důvod: ${quoted(why)}`} Řekni mu to prostě a co s tím může udělat.`
        : `The work failed and does not go on.${why === "" ? "" : ` Why: ${quoted(why)}`} Tell them plainly, and what they can do.`;
    }
    case "usage-limit": {
      const until = end.resetsAt === null ? null : clock(end.resetsAt, at);
      return czech
        ? `Práci zastavil limit používání${until === null ? "" : `, trvá do ${until}`}. Není hotová. Řekni mu to.`
        : `A usage limit stopped the work${until === null ? "" : `; it lasts until ${until}`}. It is not done. Tell them.`;
    }
    case "cut-by-restart":
      return czech
        ? "Práci přerušil restart a sama nepokračuje. Řekni mu to; stačí, když řekne, ať pokračuješ."
        : "A restart cut the work off and it does not go on by itself. Tell them; it is enough that they tell you to go on.";
    default:
      if (result !== undefined && result.id === told.remarkId)
        return czech
          ? "Práce skončila. Výsledek jsi mu už řekl; jen pár slovy řekni, že je to hotové."
          : "The work ended. You told them its result already; only say in a few words that it is done.";
      return result === undefined
        ? czech
          ? "Práce skončila, k výsledku nic nenapsala. Řekni to jednou větou."
          : "The work ended and wrote nothing of its result. Say so in one sentence."
        : czech
          ? `Práce skončila. Výsledek: ${quoted(result.text)} Řekni nejvýš třemi větami, co je hotové, kde to uvidí a co má udělat on; celý text má na obrazovce.`
          : `The work ended. Its result: ${quoted(result.text)} Say in three sentences at most what is done, where they see it and what they should do; the whole text is on their screen.`;
  }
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
  const known = new Set(before.messages.flatMap(({ id, closed }) => (closed ? [id] : [])));
  const fresh = now.messages.filter(({ id, closed }) => closed && !known.has(id));

  for (const message of fresh) {
    if (message.by !== "person") continue;
    // What comes back to it is told as the first remark of a new work.
    next = { ...next, at: null };
    if (!message.fromCall)
      news.push({
        kind: "know",
        text: czech
          ? `Sám napsal do chatu: ${quoted(message.text)}`
          : `They wrote in the chat themselves: ${quoted(message.text)}`,
      });
  }

  const over =
    now.run !== null &&
    !now.run.on &&
    (now.run.id !== before.run?.id || before.run.on) &&
    now.run.end !== null;
  const remark = fresh.findLast(({ by }) => by === "mate");
  if (remark !== undefined && !(over && remark.id === now.run?.answerId)) {
    const tells = !over && (next.at === null || at - next.at >= REMARKS_APART_MS);
    news.push({
      kind: tells ? "say" : "know",
      passing: true,
      text: czech
        ? `Z průběhu práce, ještě není hotová: ${quoted(remark.text)}${tells ? " Řekni z toho jednou větou jen to, co ještě neslyšel." : ""}`
        : `From the work, which is not done yet: ${quoted(remark.text)}${tells ? " Say in one sentence only what they have not heard." : ""}`,
    });
    if (tells) next = { at, remarkId: remark.id };
  }

  if (now.waits !== null && now.waits.id !== before.waits?.id) {
    news.push({ kind: "say", text: waitWords(now.waits, czech) });
    next = { ...next, at };
  } else if (before.waits !== null && now.waits === null && now.run?.on === true) {
    news.push({
      kind: "know",
      text: czech ? "Na co práce čekala, to už má." : "What the work waited for, it has now.",
    });
  }

  if (over) {
    const words = endWords(now, next, czech, at);
    if (words !== null) {
      news.push({ kind: "say", text: words });
      next = { ...next, at };
    }
  }
  return { news, told: next };
}
