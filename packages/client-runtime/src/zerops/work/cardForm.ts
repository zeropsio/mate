/**
 * The change card's form: its words, its crosses, what stands in its press's seat and its ask, as
 * one step over the finished card (`offeredCard`). What HQ offers and what a press sends are the
 * card's; the form only picks among them. A word it does not know stays as the card says it.
 */
import {
  PROCESS_STEP_WORDS as PROCESS_STEP,
  WORK_PRESS_WORDS,
  workPhaseLine,
} from "../phaseWords.ts";
import type { CardFacts, CardStatus, ChangeCardModel } from "./changeCard.ts";
import { reposRead } from "./changeRepos.ts";
import type { CheckWords } from "./checkWords.ts";
import { MERGE_ASK_WORDS } from "./mergeAsk.ts";
import {
  draftAcceptor,
  mergeAsksNobody,
  mergeWord,
  type ProcessReader,
  whoIsReader,
  type WorkProcess,
} from "./processSteps.ts";

type Offered = NonNullable<WorkProcess["offered"]>;

interface Wrong {
  readonly whole: string;
  readonly lead: string;
  readonly is: "clash" | "checks" | "failed" | "refused";
}

/** How many letters the card's one line holds: a longer reason stands whole under it. */
const LINE_HOLDS = 44;
const THEN_MERGES = "then merges";
const NEEDS_GITHUB = "Needs GitHub";

export function cardForm(
  card: ChangeCardModel,
  work: WorkProcess,
  reader: ProcessReader,
  facts: CardFacts,
  { reading }: Offered,
  check: CheckWords | undefined,
): ChangeCardModel {
  if (card.press && "running" in card.press) return card;
  const { mate } = work;
  const { word } = reading.now;
  const at = reading.mateWork?.at;
  const named = reposRead(reading.facts.repos ?? []);
  const repo =
    ("repoMerges" in work && work.repoMerges) || (reading.facts.repos?.length ?? 0) > 1
      ? named
      : undefined;
  const wrong = wrongOf(word, repo, work, facts, check);
  const offers = card.press && "offers" in card.press ? (card.press.offers ?? []) : [];
  const held = {
    held: card.stop === 0 ? WORK_PRESS_WORDS.accept : mergeWord(work, wrong !== undefined),
  };
  const merge = offers.find(({ act }) => act === "merge");
  const byHand =
    card.mergeNow ??
    (merge && mergeAsksNobody(work) ? { ...merge, label: PROCESS_STEP.mergeNow } : undefined);

  /** Its Mate has it, or is to: the stop's press waits, and no ask to fix stands beside it. */
  const waits = (said: CardStatus, moves: boolean, fixes = false): ChangeCardModel => ({
    ...card,
    moves,
    status: withWrong(wrong, said),
    press: held,
    mergeNow: byHand ?? (merge && { ...merge, label: PROCESS_STEP.mergeNow }),
    reply: replyOf(work, reader, false, fixes),
  });
  const works = (does: string, short?: string) =>
    waits(
      {
        who: { face: mate, at: "work" },
        says: `${mate.name} ${does}`,
        ...(short && { short: { says: `${mate.name} ${short}` } }),
      },
      true,
      does === "is fixing it",
    );

  if (at === "asking" || word === "clash-asks" || reading.next?.waitsAnswer === true)
    return waits(
      {
        who: { face: mate, at: "rest" },
        says: `${mate.name} ${wrong ? "is asking" : "waits for an answer"}`,
      },
      false,
      true,
    );
  if (work.crew?.run)
    return waits(
      {
        who: { face: work.crew.lead ?? mate, at: "work" },
        says: `${work.crew.name} is working on it`,
      },
      true,
    );
  if (at === "paused") {
    const until = reading.mateWork?.resumes;
    return waits(
      {
        who: { face: mate, at: "asleep" },
        says:
          until === undefined || Date.parse(until) <= reader.now
            ? `${mate.name} resumes soon`
            : `${mate.name} resumes at ${reader.clock(until)}`,
      },
      false,
    );
  }
  if (at !== undefined && wrong?.is === "failed") return works("is fixing it");
  if (word === "making" && at === undefined)
    return waits(
      {
        says: `Waits for ${mate.name} to finish it`,
        short: { says: `Waits for ${mate.name}` },
      },
      false,
    );
  if (at === "holds") return works("is working");
  if (at === "changing")
    return card.stop === 0 ? works("is changing it", "is working") : works("is fixing it");
  if (word === "clash-mate" || wrong?.is === "checks") return works("is fixing it");
  if (word === "clash-mate-away")
    return waits({ who: { face: mate, at: "rest" }, says: `${mate.name} hasn’t seen it` }, false);
  if (word === "failed-mate" || word === "recheck-failed-mate")
    return waits({ who: { face: mate, at: "rest" }, says: `${mate.name} knows` }, false);

  // A newer Draft over a check under way: its own press stands, and the card says both.
  if (check?.active && !wrong && offers.length > 0) return card;
  if (check?.active && !wrong) return checking(card, work, reader, check, held);

  const automatic = work.mergesItself === true && word !== "nothing-left";
  const seated = automatic
    ? offers.filter(({ act }) => act !== "merge")
    : wrong?.is === "failed"
      ? offers.filter(({ act }) => act === "ask-to-fix")
      : wrong?.is === "clash"
        ? offers.filter(({ act }) => act !== "ask-to-fix")
        : offers;
  const said = quiet(word, { card, work, reader, check, repo: named, offers: seated.length > 0 });
  const status = wrong ? withWrong(wrong, {}) : (said ?? card.status);
  const press =
    seated.length > 0 ? { offers: seated } : card.press && work.at !== "setup" ? held : card.press;
  return {
    ...card,
    status: automatic && status && !wrong ? { ...status, then: THEN_MERGES } : status,
    press,
    mergeNow: byHand,
    reply: replyOf(
      work,
      reader,
      wrong?.is === "clash" || seated.length > 0,
      false,
      seated.some(({ act }) => act === "ask-to-fix"),
    ),
  };
}

/** HQ's check under way: one that runs stands in the seat, one that waits is said beside it. */
function checking(
  card: ChangeCardModel,
  work: WorkProcess,
  reader: ProcessReader,
  check: CheckWords,
  held: { readonly held: string },
): ChangeCardModel {
  const merges = check.wish !== undefined || ("merges" in work && work.merges === true);
  const again = check.says.word === "checking_again";
  const { meter } = card.status ?? {};
  const reply = replyOf(work, reader, true, false);
  const [away, tries] = [check.says.word === "mate_offline", check.says.word === "retrying"];
  if (away || tries) {
    const line = check.says.line.replace(/(?:\. |\.)?Then it merges\.$/u, "").replace(/\.$/u, "");
    return {
      ...card,
      moves: false,
      status: {
        says: `${line}${merges ? `, ${THEN_MERGES}` : ""}`,
        short: { says: tries && merges ? "Tries again" : (line.split(" · ")[0] ?? line) },
        ...(merges && { then: THEN_MERGES }),
      },
      press: held,
      reply,
    };
  }
  const queued = !check.says.word.startsWith("checking");
  const lead = queued ? "Waits its turn" : again ? "Checking again" : check.says.label;
  const seat = merges && !queued ? (again ? "Rechecks" : "Checking") : lead;
  return {
    ...card,
    status: {
      ...(check.says.word === "queued_main" && { says: "The last merge builds first" }),
      short: { says: lead },
      ...(meter && { meter }),
      ...(merges && { then: THEN_MERGES }),
    },
    press: { runs: merges ? `${seat}, ${THEN_MERGES}` : seat },
    reply,
  };
}

/** What is wrong with it, by HQ's word: whole, and short where words stand beside it. */
function wrongOf(
  word: string,
  repo: string | undefined,
  work: WorkProcess,
  { links }: CardFacts,
  check: CheckWords | undefined,
): Wrong | undefined {
  const place = repo === undefined ? "" : ` in ${repo}`;
  if (word.startsWith("clash-"))
    return repo === undefined
      ? { is: "clash", whole: "Clashes with merged code", lead: "Clashes" }
      : { is: "clash", whole: `Clashes${place}`, lead: `Clashes${place}` };
  if (word === "github-checks-mate" || word === "github-optional-mate")
    return {
      is: "checks",
      whole: `${PROCESS_STEP.githubChecks} failed${place}`,
      lead: `${PROCESS_STEP.githubChecks} failed`,
    };
  if (word === "github-refused") {
    const said = "hold" in work ? work.hold?.reason : undefined;
    const refused = "GitHub refused the push";
    return { is: "refused", whole: said ? `${refused}. ${said}` : refused, lead: refused };
  }
  if (!/(?:^|-)failed-(?:mate|people)$/u.test(word)) return undefined;
  const first = check?.failed?.[0];
  const why = (first?.reason ?? check?.detail)?.trim();
  const part =
    links?.kind === "failed" ? links.parts.find(({ mark }) => mark === "failed")?.name : undefined;
  if (!why && part !== undefined)
    return { is: "failed", whole: `${part} didn’t build`, lead: `${part} didn’t build` };
  const several =
    (check?.parts?.length ?? 0) > 1 || (links?.kind === "failed" && links.parts.length > 1);
  const where = several && (first?.part ?? part) ? ` in ${first?.part ?? part}` : "";
  return {
    is: "failed",
    whole: `${why || "Check failed"}${where}`,
    lead: `${why || "Check failed"}${where}`,
  };
}

/** What is wrong after its cross, then what is said beside it: both on one line, or the reason whole. */
function withWrong(wrong: Wrong | undefined, said: CardStatus): CardStatus {
  if (!wrong) return said;
  const reason = wrong.whole.length > LINE_HOLDS ? wrong.whole : undefined;
  const beside = said.says !== undefined && said.who?.at !== "work";
  return {
    ...said,
    wrong: reason
      ? wrong.is === "failed"
        ? "Check failed"
        : wrong.lead
      : beside && wrong.is === "clash"
        ? wrong.lead
        : wrong.whole,
    ...(reason && { reason }),
    short: { wrong: wrong.lead, ...said.short },
  };
}

/** A quiet fact beside the next step, or whom it waits for; undefined keeps the card's own words. */
function quiet(
  word: string,
  {
    card,
    work,
    reader,
    check,
    repo,
    offers,
  }: {
    readonly card: ChangeCardModel;
    readonly work: WorkProcess;
    readonly reader: ProcessReader;
    readonly check: CheckWords | undefined;
    readonly repo: string | undefined;
    readonly offers: boolean;
  },
): CardStatus | undefined {
  const { mate } = work;
  const ended = check?.says.word;
  if (word.endsWith("mate-old")) return { says: `Update ${mate.name} first` };
  if (word === "rule-stopped") return { says: "Its rule didn’t accept it" };
  if (word === "accept-undone") return { says: "Changed after Accept" };
  if (word === "main-moved") return { says: `Behind merged code${repo ? ` in ${repo}` : ""}` };
  if (word === "nothing-left") return { says: PROCESS_STEP.nothingToMerge };
  if (word === "github-off")
    return {
      says:
        offers ||
        !("hold" in work) ||
        work.hold?.github === undefined ||
        work.hold.who.kind === "mate"
          ? NEEDS_GITHUB
          : `${NEEDS_GITHUB} · ask an Owner`,
      short: { says: NEEDS_GITHUB },
    };
  if (word === "ready-stopped" || word === "stopped") {
    const by = check?.source.stoppedBy;
    const who =
      by === reader.person.id ? "You" : card.status?.says?.match(/^(.+) stopped its check/u)?.[1];
    return { says: who ? `${who} stopped its check` : "Its check was stopped" };
  }
  if (word === "not-checked" || (word === "not_checked" && ended === "not_checked"))
    return { says: "Couldn’t be checked" };
  if (work.at === "draft" && word === "ready") {
    const includes = work.includes && { says: "Includes", drafts: work.includes };
    if (offers) return includes ?? {};
    const acceptor = draftAcceptor(work, reader);
    return acceptor.kind === "held"
      ? { says: "Waits for", drafts: [{ number: acceptor.by }] }
      : acceptor.kind === "person"
        ? { who: { face: acceptor.person, at: "rest" }, says: `Waits for ${acceptor.person.name}` }
        : acceptor.kind === "role"
          ? { says: `Waits for ${acceptor.words}` }
          : { says: workPhaseLine(work.step) };
  }
  if (work.at !== "checked") return undefined;
  if (work.mergesItself === true) return { says: workPhaseLine(work.step) };
  if (!/^(?:mergeable|asked-by-you|github-checks$)/u.test(word)) return undefined;
  const asked = card.mergeAsking?.asked ?? [];
  const [one] = asked;
  if (one)
    return {
      ...(asked.length === 1 && { who: { face: one, at: "rest" } }),
      says: MERGE_ASK_WORDS.waits(asked.map(({ name }) => name)),
    };
  if (offers || (card.mergeAsking?.choices.length ?? 0) > 0) return {};
  const { turn } = work;
  if (word !== "github-checks" && turn?.kind === "role") return { says: `Waits for ${turn.words}` };
  if (turn?.kind === "person" && !whoIsReader(turn, reader))
    return { who: { face: turn.person, at: "rest" }, says: `Waits for ${turn.person.name}` };
  return { says: workPhaseLine(work.step) };
}

/** Its ask: open on a Draft only beside the reader's own step, after it all the way to its merge. */
function replyOf(
  work: WorkProcess,
  reader: ProcessReader,
  theirs: boolean,
  fixes: boolean,
  asksAlready = false,
): ChangeCardModel["reply"] {
  if (reader.asks === false || work.crew?.run || asksAlready) return undefined;
  const own = work.owner.id === reader.person.id;
  if (work.maySendBack !== true) return work.at === "checking" && own ? "held" : undefined;
  if (work.at === "draft") return theirs ? "free" : "held";
  if (work.at !== "checking" && work.at !== "checked") return undefined;
  const word = work.offered?.reading.now.word ?? "";
  const keeps =
    word.startsWith("clash-") || (work.fixMerges === true && word.startsWith("github-"));
  return fixes && keeps && word !== "clash-mate-away" ? "held" : "free";
}
