/**
 * What the project page's Publishing section says of each place (`PlaceLine`): production's state in
 * its own words ("Published Today, 12:45", "Publishing v0.1.1"), the one box under it that asks or
 * tells (changes ready, a release on its way, one that failed, production down), and a stage's or a
 * Mate's preview state. Pure: no React.
 */
import type { NextReleaseView } from "../system/NextRelease.logic";
import type { CardReady, PlaceLine } from "../projects/projectCard.logic";

/** A state's dot: green running, amber failed, red down, blue under way, grey none. */
export type PublishTone = "success" | "warning" | "danger" | "info" | "neutral";

/** A place's state beside its name: its dot, its words, and whether it is busy (a spinner). */
export interface PublishStatus {
  readonly tone: PublishTone;
  readonly text: string;
  readonly busy?: true;
  /** Said as an alert (a red pill with its icon), not a quiet dot. */
  readonly alert?: true;
}

/** The one box under production: what waits on the person, or what is happening to it. */
export type ProductionBox =
  | { readonly kind: "ready"; readonly title: string }
  | { readonly kind: "publishing"; readonly title: string; readonly detail: string }
  | { readonly kind: "failed"; readonly title: string }
  | { readonly kind: "down"; readonly title: string };

export const PUBLISHED_OUTSIDE = "Published outside Zerops";
export const NOT_RELEASED_YET = "Not released yet";
export const NOTHING_TO_RELEASE = "Nothing to release";
export const PUBLISH_LIVE = "Publish live";
export const REVIEW_CHANGES = "Review changes";
export const CHANGE_PRODUCTION = "Change Production";
export const ADD_STAGE = "Add staging";
export const STAGING_NOT_SET_UP = "Not set up";

const TONE: Record<PlaceLine["dot"], PublishTone> = {
  running: "success",
  failed: "warning",
  down: "danger",
  releasing: "info",
  none: "neutral",
  unknown: "neutral",
};

const CLOCK = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/**
 * When production took what it runs, as the design says it: "Today, 12:45", "Yesterday, 09:10",
 * "Thu, 16:02" within the week, "Sep 18" before; `undefined` for no date or a bad one.
 */
export function publishedWhen(at: string | undefined, nowMs: number): string | undefined {
  if (at === undefined) return undefined;
  const then = Date.parse(at);
  if (Number.isNaN(then)) return undefined;
  const day = new Date(then);
  const today = new Date(nowMs);
  const yesterday = new Date(nowMs - 86_400_000);
  if (day.toDateString() === today.toDateString()) return `Today, ${CLOCK.format(day)}`;
  if (day.toDateString() === yesterday.toDateString()) return `Yesterday, ${CLOCK.format(day)}`;
  if (nowMs - then < 6 * 86_400_000) return `${WEEKDAY.format(day)}, ${CLOCK.format(day)}`;
  return DAY.format(day);
}

/** "3 new changes are ready for publishing"; "1 new change is ready for publishing". */
export function readyTitle(ready: CardReady | undefined): string {
  if (ready === undefined) return "New changes are ready for publishing";
  const count = ready.changeCount ?? ready.count;
  const atLeast = ready.changeCount === undefined && ready.atLeast;
  if (count === 1 && !atLeast) return "1 new change is ready for publishing";
  return `${atLeast ? "At least " : ""}${String(count)} new changes are ready for publishing`;
}

/** A release on its way, as production's line names it ("Releasing v0.1.1") in the design's word. */
function publishingWords(words: ReadonlyArray<string>, tag: string | undefined): string {
  const first = words[0];
  if (first?.startsWith("Releasing ")) return `Publishing ${first.slice("Releasing ".length)}`;
  if (first?.startsWith("Rolling back")) return first;
  return tag === undefined ? "Publishing…" : `Publishing ${tag}`;
}

/**
 * Production's state and its box, from its line (`placeLines`), what goes to it next
 * (`nextReleaseView`) and when it took what it runs. `outside`: somebody said it is deployed
 * outside Mate; `notAdded`: the project has no production yet; `failedTag`: the release that did
 * not go live, where known.
 */
export function productionFace(input: {
  readonly line: PlaceLine | undefined;
  readonly next: NextReleaseView;
  /** What the next release carries (`cardReady`), for its count. */
  readonly ready: CardReady | undefined;
  readonly since: string | undefined;
  readonly nowMs: number;
  readonly outside: boolean;
  readonly notAdded: boolean;
  readonly failedTag?: string | undefined;
}): { readonly status: PublishStatus | undefined; readonly box: ProductionBox | undefined } {
  const { line, next } = input;
  if (input.outside)
    return { status: { tone: "success", text: PUBLISHED_OUTSIDE }, box: undefined };
  if (input.notAdded || line === undefined)
    return { status: { tone: "neutral", text: NOT_RELEASED_YET }, box: undefined };
  const releasing =
    next.kind === "releasing"
      ? {
          kind: "publishing" as const,
          title: "Publishing live",
          detail: line.dot === "releasing" ? "Deploying…" : "Getting ready…",
        }
      : undefined;
  switch (line.dot) {
    case "running": {
      const when = publishedWhen(input.since, input.nowMs);
      return {
        status: { tone: "success", text: when === undefined ? "Published" : `Published ${when}` },
        box:
          releasing ??
          (next.kind === "ready"
            ? { kind: "ready", title: readyTitle(input.ready) }
            : next.kind === "failed"
              ? { kind: "failed", title: failedTitle(input.failedTag) }
              : undefined),
      };
    }
    case "releasing":
      return {
        status: {
          tone: "info",
          text: publishingWords(line.words, input.failedTag),
          busy: true,
        },
        box: releasing ?? {
          kind: "publishing",
          title: "Publishing live",
          detail: "Deploying…",
        },
      };
    case "failed":
      return {
        // The box says it, alone: no state beside the name repeats it.
        status: releasing === undefined ? undefined : { tone: "warning", text: "Release failed" },
        box: releasing ?? { kind: "failed", title: failedTitle(input.failedTag) },
      };
    case "down":
      return {
        status:
          releasing === undefined
            ? undefined
            : { tone: "danger", text: "Production down", alert: true },
        box: releasing ?? { kind: "down", title: "Production is down." },
      };
    case "none":
      if (line.nothingDeployed === true)
        return {
          status: {
            tone: "neutral",
            text: next.kind === "none" ? NOTHING_TO_RELEASE : NOT_RELEASED_YET,
          },
          box:
            releasing ??
            (next.kind === "ready" ? { kind: "ready", title: readyTitle(input.ready) } : undefined),
        };
      return { status: { tone: "neutral", text: line.words[0] ?? "" }, box: releasing };
    case "unknown":
      return { status: { tone: "neutral", text: line.words[0] ?? "" }, box: releasing };
  }
}

function failedTitle(tag: string | undefined): string {
  return tag === undefined ? "The release failed." : `Release ${tag} failed.`;
}

/** A stage's state: its line's first words, in its dot's tone; nothing deployed is said quietly. */
export function stageStatus(line: PlaceLine): PublishStatus {
  const text = line.words[0] ?? "";
  if (line.dot === "releasing") return { tone: "info", text, busy: true };
  if (line.dot === "down") return { tone: "danger", text, alert: true };
  return { tone: TONE[line.dot], text };
}

/** What a stage runs, beside its name: its line's words after its state ("main"). */
export function stageVersion(line: PlaceLine): string | undefined {
  return line.dot === "running" ? line.words[1] : undefined;
}

/** Which of a project's Mates' previews the Previews list shows. */
export type PreviewsShown = "all" | "mine";
