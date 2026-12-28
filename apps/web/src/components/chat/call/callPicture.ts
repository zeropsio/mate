/**
 * What stands around a call, in words: what its person has before them, how the changes stand as
 * their cards say them, the places, and their computers. Written once for the voice, in the call's
 * language and without numbers, and once for the head, which is asked with numbers.
 */
import type {
  CardsAround,
  ChangeCardRead,
} from "@t3tools/client-runtime/data/projections/changeCardOf";
import type { ComputersView } from "@t3tools/client-runtime/zerops/computers";
import type { PlaceLineRead, ProductionChip } from "@t3tools/client-runtime/data/projections/place";
import { STOP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { RELEASE_STATUS_UNKNOWN } from "@t3tools/client-runtime/zerops";
import { changeCard, type ChangeCardModel } from "@t3tools/client-runtime/zerops/work/changeCard";

import { placeStateWord } from "~/components/zerops/SidebarProductionChip.logic";
import { browserView, DRAFT_AWAY_WORDS } from "~/components/zerops/mateBrowser/mateBrowser.logic";
import type { RightPanelSurface } from "~/rightPanelStore";
import type { ReviewTarget } from "~/zerops/review";
import type { ChangeStands, ChangeTruth } from "~/zerops/voice/call/callChanges";
import { FITS, tokensAtMost } from "~/zerops/voice/call/callFits";
import { ago, clock, toldText } from "~/zerops/voice/call/callWork";

import { computersLines } from "./callComputers";
import { type InWork, NOTHING_THERE, type ShowNow, WHERE } from "./callShow";

/** The clock the call puts before each picture takes its part of what one text may hold. */
const MOST_TOKENS = FITS - 30;
const NAME_CHARS = 80;
const WHY_CHARS = 160;

/** What they have before them beside the conversation. */
export type InSight =
  | { readonly is: "hidden" | "nothing" }
  | { readonly is: "design"; readonly name: string; readonly page: string | null }
  | { readonly is: "app"; readonly change?: string; readonly where: string }
  | { readonly is: "page"; readonly label: string }
  | { readonly is: "review"; readonly what: Reviewed; readonly of?: string };

/** What an open review may be of, by the word its key begins with. */
const REVIEWED = {
  change: "change",
  release: "release",
  rollback: "rollback",
  task: "task",
  "crew-task": "task",
  "crew-card": "task",
  "crew-run": "task",
  making: "making",
} as const satisfies Record<ReviewTarget["kind"], string>;
type Reviewed = (typeof REVIEWED)[ReviewTarget["kind"]];

export interface PictureNow {
  readonly at: number;
  /** Since when the page has had no word of it. */
  readonly lostSince: number | null;
  readonly inSight: InSight;
  /** `null`: the conversation belongs to no application. */
  readonly made: InWork["is"] | null;
  /** The change made here now, among the cards' own. */
  readonly now: number | undefined;
  readonly cards: CardsAround | null;
  readonly places: Pick<PlaceLineRead, "production" | "stages"> | null;
  /** What the page Your computers draws; `undefined` while unread, or where it is not offered. */
  readonly computers: ComputersView | "unavailable" | undefined;
}

const oneLine = (text: string, most: number) =>
  toldText(text).replace(/\s+/gu, " ").slice(0, most).trim();
const named = (title: string) => `"${oneLine(title, NAME_CHARS)}"`;

const WORDS = {
  cs: {
    begins: "Co je teď kolem; platí místo toho, co bylo předtím.",
    lost: (at: string) => `Od ${at} nevím, jak to stojí; změny a místa jsou z té doby.`,
    sees: (what: string) => `Před sebou má: ${what}.`,
    hidden: "Mate teď před sebou nemá, dívá se jinam.",
    nothing: "jen konverzaci",
    design: (name: string, page: string | null) =>
      `návrh ${name}${page === null ? "" : `, stránku ${page}`}`,
    app: (what: string) => `prohlížeč, ${what}`,
    page: (label: string) => `stránku panelu ${label}`,
    review: {
      change: "kontrolu změny",
      release: "kontrolu vydání",
      rollback: "kontrolu návratu produkce ke starší verzi",
      task: "otevřený úkol",
      making: "otevřenou kartu práce, která ještě nemá verzi",
    },
    made: "Tady se dělá",
    more: "Odsud taky",
    elsewhere: "Jinde",
    begun: "Práce tady teprve začala, verze z ní ještě není.",
    none: "Žádná verze se tady teď nedělá.",
    unread: "Změny aplikace ještě nejsou načtené.",
    others: (count: number) => `Jinde se něco děje ještě s dalšími, počet: ${count}.`,
    since: (at: string) => `od ${at}`,
    usually: (minutes: number) => `obvykle ${minutes} min`,
    waits: (press: string) => `čeká na něj, na tlačítko ${press}`,
    alone: "po opravě se sama sloučí",
    waiting: (count: number) => `sloučených a nevydaných změn: ${count}`,
  },
  en: {
    begins: "What stands around now; it replaces what stood before.",
    lost: (at: string) => `Not known since ${at}; the changes and places are from then.`,
    sees: (what: string) => `Before them: ${what}.`,
    hidden: "They do not have Mate before them now, they look elsewhere.",
    nothing: "only the conversation",
    design: (name: string, page: string | null) =>
      `the design ${name}${page === null ? "" : `, its page ${page}`}`,
    app: (what: string) => `the browser, ${what}`,
    page: (label: string) => `the panel's page ${label}`,
    review: {
      change: "the review of a change",
      release: "the review of a release",
      rollback: "the review of taking Production back to an older version",
      task: "an open task",
      making: "the open card of work that has no version yet",
    },
    made: "Made here",
    more: "Also from here",
    elsewhere: "Elsewhere",
    begun: "The work here has only begun, no version of it yet.",
    none: "No version is being made here now.",
    unread: "The application's changes are not read yet.",
    others: (count: number) => `Something goes on elsewhere with more of them, how many: ${count}.`,
    since: (at: string) => `since ${at}`,
    usually: (minutes: number) => `usually ${minutes} min`,
    waits: (press: string) => `waits for them, for the press ${press}`,
    alone: "once repaired it merges by itself",
    waiting: (count: number) => `merged and not released: ${count}`,
  },
} as const;

/** What stands in the panel, or over it. */
export function inSightOf(
  now: ShowNow,
  {
    shown,
    surface,
    review,
    design,
  }: {
    readonly shown: boolean;
    /** The panel's page; `null` while it is closed or stepped aside. */
    readonly surface: RightPanelSurface | null;
    /** The open review, by its key. */
    readonly review: string | null;
    readonly design: { readonly name: string; readonly page: string | null } | null;
  },
): InSight {
  if (!shown) return { is: "hidden" };
  const titleOf = (number: number | undefined) =>
    now.changes?.find((change) => change.number === number)?.title;
  if (review !== null) {
    const change = /^change:.*#(\d+)$/u.exec(review)?.[1];
    const of = change === undefined ? undefined : titleOf(Number(change));
    const what = REVIEWED[review.slice(0, review.indexOf(":")) as ReviewTarget["kind"]];
    return { is: "review", what, ...(of === undefined ? {} : { of }) };
  }
  if (design !== null) return { is: "design", ...design };
  if (surface === null) return { is: "nothing" };
  if (surface.kind !== "browser") {
    const kind = surface.kind === "file" ? "files" : surface.kind;
    return { is: "page", label: now.pages.find((page) => page.kind === kind)?.label ?? kind };
  }
  const { url, copy } = surface;
  const follow = copy === undefined ? undefined : now.follow(copy.number);
  const view = browserView(now.addresses, url, now.read, now.from, copy, follow);
  const on = (number: number | undefined, where: string): InSight => {
    const change = titleOf(number);
    return { is: "app", ...(change === undefined ? {} : { change }), where };
  };
  switch (view.kind) {
    case "target":
    case "asleep":
    case "own-tab":
      return on(view.target.change?.number, WHERE[view.target.kind]);
    case "draft-away":
      return on(view.number, `it ${DRAFT_AWAY_WORDS[view.where]}`);
    case "closed-address":
      return on(undefined, NOTHING_THERE);
    default:
      return on(undefined, "nothing of the app opened yet");
  }
}

export const cardModel = ({ process, person, facts }: ChangeCardRead, at: number) =>
  changeCard(process, { person, now: at, clock: (iso) => clock(Date.parse(iso), at) }, facts);

/** What of a change is worth a sentence as it begins to be, the furthest first. */
function truthsOf(card: ChangeCardRead, { now }: ChangeCardModel): ReadonlyArray<ChangeTruth> {
  const { process, check, mergesAlone } = card;
  const merged = { is: "merged" } as const;
  if (process.at === "live") return [{ is: "live", tag: process.live?.tag }, merged];
  if (process.at === "merged")
    return process.release?.state === "failed" ? [{ is: "release-failed" }, merged] : [merged];
  const trouble = "trouble" in now ? now.trouble : undefined;
  return [
    ...(trouble?.is === "not-merged" ? [{ is: "not-merged", why: trouble.why } as const] : []),
    ...(check === undefined
      ? []
      : [
          {
            is: "check",
            build: check.id,
            passed: check.passed,
            runs: check.runs === true,
            why: trouble?.is === "failed" ? trouble.why : undefined,
            mergesAlone: mergesAlone === true,
          } as const,
        ]),
  ];
}

export const changesStand = (
  cards: ReadonlyArray<ChangeCardRead>,
  at: number,
): ReadonlyArray<ChangeStands> =>
  cards.map((card) => ({
    number: card.number,
    title: card.title,
    truths: truthsOf(card, cardModel(card, at)),
  }));

/** For the voice, or for the head: English, with numbers and how long ago. */
export type PictureFor = "cs" | "en" | "head";

function cardLine(card: ChangeCardRead, at: number, reads: PictureFor, whose: boolean): string {
  const words = WORDS[reads === "cs" ? "cs" : "en"];
  const { now, stop, status, press } = cardModel(card, at);
  const meter = status?.meter;
  const numbered = reads === "head";
  const names = (status?.drafts ?? []).flatMap(({ title }) =>
    title === undefined ? [] : [named(title)],
  );
  const since = meter?.since === undefined ? undefined : Date.parse(meter.since);
  const first =
    now.is === "yours" && press !== undefined && "offers" in press ? press.offers[0] : undefined;
  const parts = [
    STOP_WORDS[stop],
    status?.wrong,
    status?.reason,
    // What runs is said on the card's press.
    press !== undefined && "runs" in press ? press.runs : undefined,
    [status?.says, ...names].filter(Boolean).join(" "),
    since === undefined || Number.isNaN(since)
      ? undefined
      : numbered
        ? `began ${ago(since, at)}`
        : words.since(clock(since, at)),
    meter?.usualMs === undefined
      ? undefined
      : words.usually(Math.max(1, Math.round(meter.usualMs / 60_000))),
    card.mergesAlone === true && status?.wrong !== undefined ? words.alone : undefined,
    first === undefined ? undefined : words.waits(first.label),
  ].flatMap((part) => (part === undefined || part === "" ? [] : [oneLine(part, WHY_CHARS)]));
  const title = `${named(card.title)}${numbered ? ` (#${card.number})` : ""}${whose ? ` (${card.mate.name})` : ""}`;
  const line = `${title}: ${parts.join(", ")}`;
  return numbered ? line : line.replace(/\s*#\d+/gu, "");
}

const placeWord = (label: ProductionChip["label"], state: ProductionChip["state"], work?: string) =>
  state === "moving" ? (work ?? "Unknown") : placeStateWord(label, state);

function placesLine(
  { production, stages }: NonNullable<PictureNow["places"]>,
  words: (typeof WORDS)["cs" | "en"],
): string {
  const told = [
    ...(stages === undefined || stages.git !== undefined
      ? []
      : (stages.stages ?? [{ name: "Stage", state: stages.state }]).map(
          ({ name, state }) =>
            `${oneLine(name, NAME_CHARS)}: ${placeWord("stage", state, stages.work)}`,
        )),
    ...(production === undefined || production.git !== undefined
      ? []
      : [
          [
            `Production: ${production.releaseUnknown === true ? RELEASE_STATUS_UNKNOWN : placeWord(production.label, production.state, production.work)}`,
            production.next,
            production.version === undefined
              ? undefined
              : production.state === "stopped" || production.state === "down"
                ? production.version
                : `${production.version} serves`,
            production.waiting === undefined ? undefined : words.waiting(production.waiting),
          ]
            .filter((part) => part !== undefined)
            .join(", "),
        ]),
  ];
  return told.length === 0 ? "" : `${told.join(". ")}.`;
}

function sightWords(inSight: InSight, words: (typeof WORDS)["cs" | "en"]): string {
  switch (inSight.is) {
    case "hidden":
      return words.hidden;
    case "nothing":
      return words.sees(words.nothing);
    case "design":
      return words.sees(
        words.design(named(inSight.name), inSight.page === null ? null : named(inSight.page)),
      );
    case "app":
      return words.sees(
        words.app(
          [inSight.change === undefined ? undefined : named(inSight.change), inSight.where]
            .filter((part) => part !== undefined)
            .join(", ")
            .replace(/\.$/u, ""),
        ),
      );
    case "page":
      return words.sees(words.page(inSight.label));
    case "review":
      return words.sees(
        `${words.review[inSight.what]}${inSight.of === undefined ? "" : ` ${named(inSight.of)}`}`,
      );
  }
}

/** The whole picture; where it is too long, whole lines fall off its end. */
export function aroundWords(now: PictureNow, reads: PictureFor): string {
  const words = WORDS[reads === "cs" ? "cs" : "en"];
  const { at, cards, lostSince, made, places } = now;
  const own = cards?.own ?? [];
  const inWork = own.find(({ number }) => number === now.now);
  const line = (label: string, card: ChangeCardRead, whose: boolean) =>
    `${label}: ${cardLine(card, at, reads, whose)}.`;
  // The first, one that answers if any does, goes before the changes: they are cut from the end.
  const [computer, ...computers] = computersLines(now.computers, at, reads);
  const lines = [
    words.begins,
    ...(lostSince === null
      ? []
      : [
          words.lost(
            reads === "head"
              ? `${clock(lostSince, at)}, ${ago(lostSince, at)}`
              : clock(lostSince, at),
          ),
        ]),
    sightWords(now.inSight, words),
    ...(inWork !== undefined
      ? [line(words.made, inWork, false)]
      : made === null
        ? []
        : [made === "unread" || made === "change" ? words.unread : words[made]]),
    ...(places === null ? [] : [placesLine(places, words)]),
    ...(computer === undefined ? [] : [computer]),
    ...own.filter((card) => card !== inWork).map((card) => line(words.more, card, false)),
    ...computers,
    ...(cards?.others ?? []).map((card) => line(words.elsewhere, card, true)),
    ...(cards === null || cards.more === 0 ? [] : [words.others(cards.more)]),
  ].filter((each) => each !== "");
  while (lines.length > 1 && tokensAtMost(lines.join("\n")) > MOST_TOKENS) lines.pop();
  return lines.join("\n");
}
