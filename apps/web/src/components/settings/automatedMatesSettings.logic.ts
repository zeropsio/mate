/**
 * What Settings › Zerops › HQ says of automated Mates: the organization's API key — set or not,
 * never its value — and, per application, where its automated Mates take tasks from.
 */
import { clockWords, dayWords, type HourClock } from "@t3tools/shared/dateWords";
import type { Says } from "@t3tools/shared/says";
import type { HqAiKeyView, HqIntakeView } from "@t3tools/shared/hqIntake";
import type { HqNavigationIntake } from "@t3tools/shared/hqStream";

import { type NameOf, sealedWords } from "./automationSettings.logic";

/** The key's line: who set it and when, or that it is not set. */
export function aiKeyLine(
  view: Pick<HqAiKeyView, "set" | "setAt" | "setBy"> | undefined,
  day: (iso: string) => string,
  nameOf: NameOf,
): string {
  if (view === undefined || !view.set) return "Not set";
  return `Set${sealedWords(view.setBy, view.setAt, nameOf, day)}`;
}

/** Where an application's automated Mates take tasks from, in a line. */
export function intakeLine(intake: Pick<HqNavigationIntake, "repo" | "label" | "public">): string {
  const line = `Takes issues labelled “${intake.label}” from ${intake.repo}`;
  return intake.public === true ? `${line}, a public repository` : line;
}

type SourceHealth = NonNullable<HqNavigationIntake["health"]>;

/** Why a source is down; one place for every source's causes. */
const HEALTH_CAUSE: Record<Extract<SourceHealth["cause"], string>, string> = {
  "access-lost": "Mate lost access to the repository.",
  "token-revoked": "Mate's token was revoked.",
  unreachable: "It was not reachable.",
  "bot-removed": "The bot was removed.",
  "channel-gone": "The channel is gone.",
  "repository-archived":
    "The repository is archived on GitHub. Unarchive it there and the intake takes issues again.",
  "repository-gone":
    "The repository is gone from GitHub or out of the app's reach. Connect another repository, or stop the intake.",
  disconnected:
    "The repository's GitHub connection was removed. Connect it again under Repositories.",
  "connection-stopped": "The repository's GitHub connection stopped. Repair it under Repositories.",
};

/** What a source's or a schedule's standing says; `readingWords` puts it in the reader's words. */
export interface SourceStanding {
  readonly word: string;
  readonly label: string;
  readonly line: string;
  readonly tone: Says["tone"];
  /** The moment it speaks of: heard last, ran last, down since. */
  readonly since: string | null;
  /** Whose asks start at once and whose wait: its form says it, a row does not. */
  readonly policy: string | null;
  readonly nextAt?: string | null;
}

/** The moment as the reader's clock has it, its year said once it is not this one. */
function momentWords(at: string, clock: HourClock, now: number): string {
  const year = (of: string | number) => dayWords(of, "dayYear").slice(-4);
  return clockWords(at, year(at) === year(now) ? "dayTime" : "dayYearTime", clock);
}

/**
 * A standing in the reader's words and time. One that works, or was never heard, is one line with no
 * label over it; what is wrong keeps its label and why.
 */
export function readingWords(
  { word, label, line, tone, since }: SourceStanding,
  clock: HourClock,
  now: number = Date.now(),
): { readonly label: string | null; readonly line: string } {
  const at = since === null ? "" : momentWords(since, clock, now);
  if (at !== "") {
    if (word === "heard") return { label: null, line: `Last heard ${at}` };
    if (word === "ran") return { label: null, line: `Last ran ${at}` };
    if (word === "down") return { label: `Down since ${at}`, line };
  }
  return { label: tone === "warning" || tone === "danger" ? label : null, line };
}

export function sourceReading(
  source: Pick<HqIntakeView, "approval" | "stands"> & { readonly health?: SourceHealth | null },
  kind: "webhook" | "channel" | "github" = "github",
  refusal?: Pick<Says, "label" | "line" | "tone">,
): SourceStanding {
  const { stands, approval, health } = source;
  const down = stands === undefined && health?.state === "down" ? health : null;
  const status =
    stands ??
    (refusal !== undefined
      ? { ...refusal, word: "refused", since: null }
      : down === null
        ? {
            word: "unknown",
            label: "Unknown",
            line: "It is unknown whether anything has come from it.",
            tone: "neutral" as const,
            since: null,
          }
        : {
            word: "down",
            label: "Down",
            // A cause this client does not know says no why.
            line: typeof down.cause === "string" ? HEALTH_CAUSE[down.cause] : "",
            tone: "warning" as const,
            since: down.since,
          });
  const policy =
    approval === "all"
      ? "Every ask waits for an Owner or Admin."
      : approval === "outside"
        ? "Asks from outside the team wait for an Owner or Admin."
        : approval !== "none"
          ? null
          : kind === "webhook"
            ? "Every ask starts at once."
            : "Team members’ asks start at once. Other asks are refused.";
  const { word, label, line, tone, since } = status;
  return { word, label, line, tone, since, policy };
}

/**
 * What HQ answered as the intake was set: the webhook it made, that the organization's GitHub app
 * (`app`, its name where read) tells Mate with nothing to paste, or what to paste.
 */
export function intakeAnswerLine(answer: HqIntakeView, app?: string): string {
  switch (answer.hook.kind) {
    case "made":
      return `Webhook made on ${answer.repo}`;
    case "app":
      return `Takes issues labelled “${answer.label}” from ${answer.repo} — GitHub tells Mate through ${app ?? "your organization's GitHub app"}.`;
    case "paste":
      return `Add this webhook to ${answer.repo}, in its settings › Webhooks. The secret is shown once.`;
  }
}
