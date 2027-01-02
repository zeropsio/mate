import { DateTime } from "effect";
import { agoWords } from "@t3tools/shared/timeWords";
import type { ProcessCrew } from "./work/processSteps.ts";
import type { DraftWork } from "./work/turnSubject.ts";
import type { StandingReader } from "./standingReader.ts";
import type { HqChangePress } from "@t3tools/shared/hqChanges";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { Says } from "@t3tools/shared/says";
import type { ChangeAdditions, ChangeOffer } from "@t3tools/shared/hqChangeSaid";
import type { GithubFreeMove } from "./standingTable.ts";
import { explainRefusal, refusalQuote } from "./mergeRefusal.ts";
import { isDesignChange } from "./projectFlow.ts";
import { changeCheck, type CheckSubject, type CheckWords } from "./work/checkWords.ts";

type Said = NonNullable<ChangeAdditions["said"]>;
type Facts = Said["facts"];
type Work = NonNullable<ChangeAdditions["mateWork"]>;

interface Subject {
  readonly appId: string;
  readonly number: number;
  readonly mateId: string;
  readonly link: string;
}

export interface ChangeContext {
  /** It merges one design alone (`isDesignChange`), which HQ words as setup. */
  readonly design?: boolean;
  readonly atWork?: DraftWork | null | undefined;
  readonly crewActive?: boolean;
  readonly mate: string;
  readonly reader: string;
  readonly person: (id: string) => string | undefined;
  readonly time?: (instant: string) => string;
  readonly when?: (instant: string) => string;
  readonly now: number;
  readonly subject?: Subject;
  readonly direct?: Subject & { readonly work: Work };
  readonly offline?: boolean;
  readonly related?: (number: number) => { title?: string; accept?: boolean } | undefined;
  readonly candidates?: readonly string[];
  readonly continuingMerge?: boolean;
  readonly canKeep?: boolean;
  readonly canRemove?: boolean;
  readonly canCheckRepository?: boolean;
  readonly repositoryAct?: GithubFreeMove;
  readonly selectedVersion?: number;
  readonly check?: CheckWords | undefined;
  readonly mergeRefusal?: Parameters<typeof explainRefusal>[0];
}

function observation(relay: Work | undefined, { subject, direct }: ChangeContext) {
  if (
    !subject ||
    !direct ||
    direct.appId !== subject.appId ||
    direct.number !== subject.number ||
    direct.mateId !== subject.mateId ||
    direct.link !== subject.link
  )
    return relay;
  if (
    !relay ||
    (direct.work.seen && relay.seen && Date.parse(direct.work.seen) > Date.parse(relay.seen))
  )
    return direct.work;
  return relay;
}

function observed(
  says: Says,
  work: Work,
  context: ChangeContext,
  clash: boolean,
  canAccept: boolean,
): Says | undefined {
  const { mate, reader, person, time } = context;
  const last = context.offline && work.seen && time ? ` Last report ${time(work.seen)}.` : "";
  function report(word: string, label: string, line: string, tone: Says["tone"], moving: boolean) {
    return {
      ...says,
      word,
      label,
      line: line + last,
      tone,
      moving: moving && !context.offline,
      seen: work.seen,
    };
  }
  if (work.at === "asking") {
    const signer = work.asks && (reader === work.asks ? "you" : person(work.asks));
    const label = signer ? `${mate} asks ${signer}` : `${mate} waits for an answer`;
    const line = `${label}.${clash ? " It’s about the clash." : ""}`;
    return report(clash ? "clash-asks" : "asks", label, line, "info", false);
  }
  if (clash) return;
  // An old report is what there is to know: it takes the place of what comes after.
  const held = canAccept && !last;
  const after = held ? " Accept it when it stops." : "";
  switch (work.at) {
    case "changing":
      return report(
        "ready-changing",
        `${mate} is changing it`,
        `${mate} is changing it.${after}`,
        "info",
        true,
      );
    case "holds":
      return report(
        "ready-held",
        `waits for ${mate}`,
        `Waits for ${mate}. It is on other work here.`,
        "neutral",
        true,
      );
    case "paused": {
      const until = work.resumes && time?.(work.resumes);
      return report(
        "ready-paused",
        until ? `paused until ${until}` : "paused",
        `${mate} waits for its usage limit${until ? ` until ${until}` : " to end"}.`,
        "warning",
        false,
      );
    }
  }
}

/**
 * HQ words every change of the project's own repository as setup. One that merges a design alone
 * holds no setup file, so its words speak of the design.
 */
function designWords(says: Says, mate: string, atIt?: boolean): Says {
  const say = (label: string, line: string): Says => ({ ...says, label, line });
  switch (says.word) {
    case "judging":
      return say(
        "Checking the design",
        "The design merges by itself. If it can’t, it says why here.",
      );
    case "filling":
      return say("Not merged yet", "The design isn’t merged yet.");
    case "setup-mergeable":
      return say(says.label, "The design isn’t merged yet.");
    case "refused-people":
      return say("Design needs review", "Design needs review.");
    case "refused-mate":
      return atIt === false
        ? { ...say(`Waits for ${mate} to fix it`, `Waits for ${mate} to fix it.`), moving: false }
        : say(`${mate} is fixing it`, `${mate} is fixing it.`);
    case "waits-setup":
      return say(says.label, "It merges by itself once the code it needs is merged.");
    case "merged":
      return say(says.label, "The design is in the merged code.");
    default:
      return says;
  }
}

/**
 * `aside`: somebody else's words or a second reason, too long for the sentence, whole under it.
 * `names`: the change its sentence ends with; the card says `lead` and then opens that change.
 */
type Spoken = Says & {
  readonly aside?: string;
  readonly names?: { readonly lead: string; readonly number: number; readonly title?: string };
};

/** What a sentence says past its label, where the label already stands before it. */
export function pastLabel(label: string, told: string): string {
  if (!told.toLowerCase().startsWith(label.toLowerCase())) return told;
  const rest = told.slice(label.length);
  return rest === "" ? rest : (/^(?:\. · |\. ?| · )(.*)$/su.exec(rest)?.[1] ?? told);
}

/** Names a sentence can carry: past these many letters together it counts them instead. */
const NAMES_HOLD = 24;
/** Two lines of the narrowest card: what would pass them gives way to its shorter form. */
const LINE_HOLDS = 60;
/** One GitHub check's own name, in a sentence; a longer one stands in the details. */
const CHECK_HOLDS = 16;
/** A change's own title, in a refusal; a longer one goes by its number. */
const TITLE_HOLDS = 32;

/** Named, or counted where their names would push out what the sentence is about. */
const named = (names: readonly string[], one: string, many?: string) => {
  const said = listWords(names);
  return names.length > 1 && said.length > NAMES_HOLD ? countWords(names.length, one, many) : said;
};
const repositories = (repos: readonly string[] = []) => named(repos, "repository", "repositories");

/**
 * Every sentence of a card, the one place of its words. The shortest true one: what is so, then what
 * to do, and nothing of a press that stands beside it. One whose label a seat or a cross can say
 * first opens with that label, so `pastLabel` leaves only what follows. It stands whole in two lines
 * of the narrowest card, whatever the names (`scripts/kit-render.ts` measures it).
 */
function sideWords(
  given: Says,
  facts: Facts,
  input: ChangeAdditions,
  context: ChangeContext & { readonly atIt: boolean | undefined },
  may: readonly ChangeOffer[],
  lead: boolean,
): Spoken {
  const { side, related, checks = [], by } = facts;
  const { mate, reader, person, selectedVersion, atIt } = context;
  const design = side === "setup" && context.design === true;
  const says = design ? designWords(given, mate, atIt) : given;
  // What HQ found wrong in the setup files says nothing of a design.
  const reason = design && facts.reason === "recipe_validation_invalid" ? undefined : facts.reason;
  const { word } = says;
  const draft = side === "draft";
  const setup = side === "setup";
  if (!draft && !setup && side !== "change") return says;
  const next = lead ? input.next : undefined;
  if (next && (next.waitsAnswer || (next.why && !knownWhy.has(next.why)))) return says;
  const who = next?.who;
  const ids = who && typeof who !== "string" ? who : [];
  const mine = ids.includes(reader);
  const mover = ids.length === 1 && ids[0] ? person(ids[0]) : undefined;
  const actor = by === reader && by ? "you" : by && person(by);
  const can = (act: HqChangePress) => may.some((item) => item.act === act && "basis" in item);
  const say = (line: string, label = says.label): Says => ({ ...says, label, line });
  /** The label, and the first of what may follow it that fits; the label alone where none does. */
  const so = (label: string, ...afters: readonly (string | undefined)[]) => {
    const after = afters.find((one) => one && label.length + one.length + 2 <= LINE_HOLDS);
    return say(`${label}.${after ? ` ${after}` : ""}`, label);
  };
  /** The Mate's repair, said as going on unless its work is known to stand: then it is waited for. */
  const repairs = (doing: string, todo: string, ...afters: readonly (string | undefined)[]) =>
    atIt === false
      ? { ...so(`Waits for ${mate} to ${todo}`, ...afters), moving: false }
      : so(`${mate} ${doing}`, ...afters);
  const looks = mover && !mine ? `${mover} looks at it.` : "";
  const observer = () => (looks ? say(looks) : says);
  const when = says.since && context.when?.(says.since);
  const date = when ? ` ${when}` : "";
  const repo = repositories(facts.repos);
  const landed = repositories(facts.landed);
  const base = related ? context.related?.(related) : undefined;
  const title = base?.title;
  const names = (lead: string, label = says.label): Spoken =>
    related
      ? {
          ...say(`${lead} #${related}.`, label),
          names: { lead, number: related, ...(title && { title }) },
        }
      : says;
  const failing =
    checks.length === 1 && checks[0] && checks[0].length > CHECK_HOLDS
      ? "a check"
      : named(
          checks.map((check) => `“${check}”`),
          "check",
        );
  const failed = `${failing === "a check" ? "A check" : failing} failed on GitHub`;
  const check = context.check;
  const selected =
    check &&
    (draft
      ? check.origin === "accept" && check.version === undefined
      : !setup &&
        check.origin === "rebuild" &&
        (selectedVersion === undefined || check.version === selectedVersion))
      ? check
      : undefined;

  if (reason && word === "not-merged") {
    const refusal = context.mergeRefusal;
    const line =
      refusal?.reason === reason
        ? explainRefusal(refusal, (number) => {
            const title = context.related?.(number)?.title;
            return title && title.length <= TITLE_HOLDS ? title : undefined;
          })
        : reason !== "github_refused" && reason !== "held_work_dropped"
          ? explainRefusal({ reason }, () => undefined)
          : undefined;
    const quote = refusal?.reason === reason ? refusalQuote(refusal) : undefined;
    const aside = [landed && line, quote].filter(Boolean).join(" ");
    const told = landed ? `${landed} merged, the rest didn’t.` : line;
    return told ? { ...say(told), ...(aside && { aside }) } : says;
  }
  // A reason HQ sends with a word is matched with it: an unknown pair keeps HQ's own answer.
  switch (reason ? `${word} ${reason}` : word) {
    case "making":
      // HQ says this word until the Mate hands the Draft over, whether or not it is at it.
      return atIt
        ? so(`${mate} is making it`)
        : { ...so(`${mate} hasn’t finished it yet`), moving: false };
    case "pushed-to":
      return actor
        ? say(
            `First ${mate} takes in ${by === reader ? "your" : `${actor}’s`} push.`,
            `${actor} pushed to it`,
          )
        : says;
    case "newer-not-ready":
      // HQ says this word until the Mate hands the newer work over, whether or not it is at it.
      return atIt
        ? { ...so(`${mate} is changing it`), tone: "info", moving: true }
        : {
            ...say(`${mate} hasn’t finished its newer version yet.`, "newer version not ready"),
            moving: false,
          };
    case "mate-old":
    case "ready-mate-old":
    case "main-moved-mate-old":
    case "github-ahead-people mate_old":
      return say(`Update ${mate} first.`, `${mate} needs an update`);
    case "ready-stopped":
      if (!draft || selected?.says.word !== "stopped") return says;
      return say([selected.says.line, !can("accept") && looks].filter(Boolean).join(" "));
    case "not-checked":
      return selected?.says.word === "not_checked" ? selected.says : says;
    case "accept-undone":
      return so(`Changed after ${actor && actor !== "you" ? `${actor}’s ` : ""}Accept`);
    case "clash-mate":
      return repairs(
        "is fixing a clash",
        "fix a clash",
        draft ? "Accept comes after that." : "Then it’s checked again.",
      );
    case "clash-asks":
      return say(`${mate} waits for an answer.`);
    case "clash-mate-away":
      return say(`${mate} is offline. It fixes the clash once it’s back.`);
    case "clash-people":
    case "clash-handed":
      return so(
        "Clashes with merged code",
        [(facts.repos?.length ?? 0) > 1 && `In ${repo}.`, looks].filter(Boolean).join(" "),
        looks,
      );
    case "ready":
      return can("accept") || mine ? says : observer();
    case "in-combination":
      return names("Part of", `goes with #${related}`);
    case "base-not-accepted base_not_accepted":
    case "waits-base":
      return names("Waits for", `waits for #${related}`);
    case "waits-base-merges":
    case "waits-setup":
      return names("Merges by itself after", `waits for #${related}`);
    case "base-dropped base_dropped":
      return names("Still holds the dropped");
    case "holds-other-work holds_other_work":
      return names("Also holds");
    case "checking":
    case "rechecking":
      return selected && selected.active !== false ? selected.says : says;
    case "failed-mate":
    case "recheck-failed-mate":
      return repairs("is fixing it", "fix it", selected?.cause && `${selected.cause}.`);
    case "failed-people":
    case "recheck-failed-people":
      return so(selected?.cause ?? says.label, looks);
    case "rule-stopped":
    case "rule-stopped limit":
      return so(reason === "limit" ? "3 checks failed" : says.label);
    case "mergeable":
      if (atIt)
        return {
          ...so(`${mate} is changing it`, "Merge takes the accepted version."),
          word: "mergeable-changing",
          tone: "info",
          moving: true,
        };
      return actor
        ? say(`${actor === "you" ? "You" : actor} accepted it, and its check passed.`)
        : says;
    case "mergeable-others": {
      const people = context.candidates?.flatMap((id) => person(id) ?? []) ?? [];
      if (can("ask") && people.length > 0) return say("Its check passed.");
      return mover ? say(`Waits for ${mover}.`, `waits for ${mover}`) : says;
    }
    case "asked-by-you":
      return actor ? say(`Waits for ${actor}.`, `waits for ${actor}`) : says;
    case "asked-of-you":
      return actor ? say(`${actor} asks you to merge.`, `${actor} asks you to merge`) : says;
    case "ask-declined":
      return actor ? say(`${actor} said not now.`) : says;
    case "merging-itself":
      return check?.says.word === "skipped" &&
        (selectedVersion === undefined || check.version === selectedVersion)
        ? say("It was accepted without a check.")
        : says;
    case "unchecked":
      return say("Nobody checked it yet.");
    case "nothing-left":
      return say("All of it is in the merged code already.");
    case "unrelated":
    case "unrelated unrelated_history":
      return repo
        ? say(
            can("send-back") && !reason
              ? `It doesn’t start from main. Ask ${mate} to make it again.`
              : `Its code in ${repo} shares no history with main.`,
          )
        : says;
    case "github-checks":
      return failing ? say(`Waits for ${failing} on GitHub.`, `waits for ${failing}`) : says;
    case "github-checks-mate":
      return repairs(
        "is fixing it",
        "fix it",
        ...(context.continuingMerge
          ? [
              failing && failing !== "a check"
                ? `It merges once ${failing} ${oneOrMany(checks.length, "passes", "pass")}.`
                : "",
              "Then it merges.",
            ]
          : [failing && `${failed}.`]),
      );
    case "github-optional-mate":
      return repairs(
        "is fixing it",
        "fix it",
        ...(failing ? [`${failed}. It isn’t required.`, "GitHub doesn’t require it."] : []),
      );
    case "github-checks-people":
      return failing || looks ? so(failing ? failed : says.label, looks) : says;
    case "github-changes":
      return say(`GitHub asks for changes.${looks && ` ${looks}`}`);
    case "github-refused":
      return context.canCheckRepository ? say("Fix it on GitHub.") : says;
    case "github-ahead-mate":
      return repairs("takes in a push", "take in a push", "It came from GitHub.");
    case "github-ahead-people":
      return mine ? say(`${mate} isn’t there to take in a push on GitHub.`) : observer();
    case "github-wrong-base":
      return repo && mine ? say(`Set its base to main on GitHub in ${repo}.`) : says;
    // HQ sends the state of the first repository only.
    case "github-off archived": {
      const first = facts.repos?.[0];
      return first && next?.move === "unarchive" && context.repositoryAct === "unarchive"
        ? so(`${first} is archived on GitHub`)
        : says;
    }
    case "github-off":
      return so(says.label);
    case "main-moved":
      return so("Behind merged code");
    case "never-checked":
      return so("Not on the Preview yet");
    case "newer-work":
      return say("A newer version waits.");
    case "merging":
      return repo ? say(`Merging ${repo}…`) : says;
    case "merging-part":
      return landed && repo ? say(`${landed} merged, ${repo} is next.`) : says;
    case "merging-asked":
    case "merge-not-known":
      if (!repo) return says;
      if (word === "merging-asked" && says.since && context.now - Date.parse(says.since) < 300_000)
        return say(`Merging ${repo}…`);
      return {
        ...say(`The merge of ${repo} hasn’t been confirmed yet.`, "merge not confirmed"),
        word: "merge-not-known",
        tone: "warning",
      };
    case "no-right no right":
      return actor
        ? say(`Didn’t merge. ${actor === "you" ? "You weren’t" : `${actor} wasn’t`} allowed to.`)
        : says;
    case "merged":
      return actor ? say(`Merged by ${actor}${date}`.replace(/\.$/u, "") + ".") : says;
    case "merged-outside":
      return say(`Merged on GitHub${date}.`);
    case "merged-with":
      return names("Merged with");
    case "dropped":
      return actor ? say(`${actor} dropped it${date}. Its code is kept.`) : says;
    case "dropped-by-mate":
      return say(`${mate} closed it${date}. Its code is kept.`, `closed by ${mate}`);
    case "dropped-outside":
      return say(`Closed on GitHub${date}. Its code is kept.`);
    case "dropped-part":
      return landed ? say(`${landed} merged before the drop. The rest is kept.`) : says;
    case "refused-mate recipe_validation_invalid":
      return repairs("is fixing it", "fix it", "The setup files are invalid.");
    case "refused-people recipe_validation_invalid":
      return so("The setup files are invalid", looks);
    case "setup-mergeable":
      return can("merge")
        ? say("It doesn’t merge by itself.")
        : mover
          ? say(`Waits for ${mover}.`, `waits for ${mover}`)
          : says;
    default:
      return says;
  }
}

/** The reasons for a turn this client can word; another keeps HQ's own answer. */
const knownWhy = new Set([
  "repository",
  "unfinished",
  "pushed_to",
  "build_failed",
  "refused",
  "checks_failed",
  "changes_requested",
  "github_ahead",
]);

/** A failure HQ hands to people, by the word it has while its Mate repairs it. */
const REPAIRED_BY_ITS_MATE: Readonly<Record<string, string | undefined>> = {
  "failed-people": "failed-mate",
  "recheck-failed-people": "recheck-failed-mate",
  "clash-people": "clash-mate",
  "clash-handed": "clash-mate",
  "github-checks-people": "github-checks-mate",
};

export function wordsOfChange(input: ChangeAdditions, context: ChangeContext) {
  const { said, next } = input;
  if (!said) return;
  const { now, facts, beside, besideFacts } = said;
  const direct = context.atWork;
  const mateWork =
    context.crewActive || direct === "changing"
      ? { at: "changing", seen: null }
      : (input.mateWork ??
        (direct === "waits"
          ? { at: "holds", seen: null }
          : direct
            ? {
                at: "paused",
                seen: null,
                ...(direct.resumesAt === null
                  ? {}
                  : { resumes: DateTime.formatIso(DateTime.makeUnsafe(direct.resumesAt)) }),
              }
            : undefined));
  const work = observation(mateWork, context);
  // An old report of its work is no word of what it does now.
  const atIt = context.offline ? false : work && work.at === "changing";
  const making = facts.side === "draft" && now.word === "making";
  const ready = facts.side === "draft" && now.word === "ready";
  const clash = facts.side === "change" && (now.word === "clash-mate" || now.word === "clash-asks");
  const accepts = ({ act }: ChangeOffer) =>
    act === "accept" || act === "accept-merge" || act === "force-merge";
  const canAccept = said.may.some((item) => item.act === "accept" && "basis" in item);
  const report =
    work &&
    !facts.reason &&
    (!next?.why || knownWhy.has(next.why)) &&
    (ready || clash || (making && work.at !== "changing"))
      ? observed(now, work, context, clash, canAccept)
      : undefined;
  // The Mate's work holds every offered Accept, whichever side leads.
  const hold = work && observed(now, work, context, false, canAccept);
  const may = said.may.map((item): ChangeOffer =>
    hold && item.act !== "review" && "basis" in item && accepts(item)
      ? { act: item.act, not: "mate-works", line: hold.line }
      : item,
  );
  const told = { ...context, atIt };
  // Asked to fix what HQ handed to people, its Mate is at it before HQ hears of its repair.
  const repaired = <Now extends typeof now>(says: Now): Now => {
    const word =
      atIt === true && !facts.reason && (!next?.why || knownWhy.has(next.why))
        ? REPAIRED_BY_ITS_MATE[says.word]
        : undefined;
    return word === undefined ? says : { ...says, word, tone: "info", moving: true };
  };
  const mended = repaired(now);
  // The next move is the Mate's as well: its seat says so in place of a press nobody can make.
  const moves = next && mended !== now ? { ...next, who: "mate" as const } : next;
  // What keeps the Mate from a Draft it has not handed over leaves the Draft's own word and rests.
  const spoken: Spoken = report
    ? { ...report, ...(making && { word: now.word, moving: false }) }
    : sideWords(mended, facts, input, told, may, true);
  return {
    ...said,
    ...("next" in input && { next: moves }),
    may,
    now: spoken,
    ...(beside &&
      besideFacts && { beside: sideWords(repaired(beside), besideFacts, input, told, may, false) }),
  };
}

export type ChangeWords = NonNullable<ReturnType<typeof wordsOfChange>>;

type ListChange = CheckSubject & {
  readonly [Key in keyof ChangeAdditions]?: ChangeAdditions[Key] | undefined;
} & {
  readonly title?: string | undefined;
  readonly repos?: ReadonlyArray<{ readonly repo: string }> | undefined;
  readonly atWork?: DraftWork | undefined;
  readonly crew?: Pick<ProcessCrew, "run"> | undefined;
  readonly mergeCandidates?: readonly string[] | undefined;
  readonly mergeRefusal?: ChangeContext["mergeRefusal"];
  readonly automaticMerge?: boolean | undefined;
};

export function listChangeWords(
  change: ListChange,
  reader: Pick<StandingReader, "mateName" | "person" | "userId" | "relatedChange" | "now"> &
    Partial<Pick<StandingReader, "clock" | "mate">>,
  check?: CheckWords,
) {
  const { said, next, mateWork, mergeCandidates, atWork, crew } = change;
  if (!said) return;
  const { clock, now } = reader;
  return wordsOfChange(
    {
      said,
      ...(next !== undefined && { next }),
      ...(mateWork && { mateWork }),
    },
    {
      check:
        check ??
        changeCheck(change, {
          mate: reader.mateName,
          ...(reader.mate?.stopped && { host: { stopped: true, canStart: true } }),
          person: reader.person,
          ...(clock && { time: clock }),
        }),
      design: isDesignChange({ repos: change.repos ?? [], title: change.title }),
      mate: reader.mateName,
      reader: reader.userId ?? "",
      person: reader.person,
      now: now ?? 0,
      ...(clock && { time: clock }),
      ...(now !== undefined && {
        when: (at: string) => agoWords(at, now, { style: "sentence" }) ?? "",
      }),
      ...(reader.relatedChange && { related: reader.relatedChange }),
      ...(mergeCandidates && { candidates: mergeCandidates }),
      mergeRefusal: change.mergeRefusal,
      continuingMerge: change.automaticMerge === true,
      atWork,
      crewActive: crew?.run !== undefined,
    },
  );
}

export function changeUsesClock(change: ListChange | null | undefined) {
  return change?.said?.now.since != null;
}

/**
 * Whether a Draft's Accept runs its failed check again, whatever HQ calls the way there. The check
 * of an earlier version beside it says nothing of the Draft.
 */
export function checksAgain(
  { facts, now }: Pick<NonNullable<ChangeAdditions["said"]>, "facts" | "now">,
  check: Pick<CheckWords, "origin" | "version" | "failure"> | undefined,
): boolean {
  if (facts.side !== "draft") return false;
  if (now.word.startsWith("failed-")) return true;
  return (
    now.word.startsWith("clash-") &&
    check?.failure === true &&
    check.origin === "accept" &&
    check.version === undefined
  );
}

export function changeListTone(now: Says) {
  return now.tone === "danger" ? "failed" : now.moving ? "busy" : "quiet";
}
