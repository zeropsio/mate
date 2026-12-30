/**
 * What Settings › Zerops › HQ says of automated Mates: the organization's API key — set or not,
 * never its value — and, per application, where its automated Mates take tasks from.
 */
import { dayWords } from "@t3tools/shared/dateWords";
import type { Says } from "@t3tools/shared/says";
import type { HqAiKeyView, HqIntakeView, HqSourceHealth } from "@t3tools/shared/hqIntake";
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

type SourceDown = Pick<HqSourceHealth, "since" | "cause">;

/** Why a source is down, as a sentence's tail; one place for every source's causes. */
const HEALTH_CAUSE: Record<Extract<SourceDown["cause"], string>, string> = {
  "access-lost": "Mate lost access to the repository",
  "token-revoked": "Mate's token was revoked",
  unreachable: "it was not reachable",
  "bot-removed": "the bot was removed",
  "channel-gone": "the channel is gone",
  "repository-archived":
    "the repository is archived on GitHub. Unarchive it there and the intake takes issues again",
  "repository-gone":
    "the repository is gone from GitHub or out of the app's reach. Connect another repository, or stop the intake",
  disconnected:
    "the repository's GitHub connection was removed. Connect it again under Repositories",
};

/**
 * A down source as its settings say it, since when and why ("Down since Dec 8, 2026 — Mate lost
 * access to the repository."); a cause this client does not know, or none, says no why. Nothing
 * while it delivers; the next delivered message clears it.
 */
export function sourceDownLine(
  down: SourceDown | null,
  day: (iso: string) => string,
): string | null {
  if (down === null) return null;
  const why = typeof down.cause === "string" ? ` — ${HEALTH_CAUSE[down.cause]}` : "";
  return `Down since ${day(down.since)}${why}.`;
}

export function sourceReading(
  source: Pick<HqIntakeView, "approval" | "stands"> & { readonly health?: HqSourceHealth | null },
  kind: "webhook" | "channel" | "github" = "github",
  refusal?: Pick<Says, "label" | "line" | "tone">,
) {
  const { stands, approval, health } = source;
  const down = stands === undefined && health?.state === "down" ? health : null;
  const status =
    stands ??
    refusal ??
    (down === null
      ? {
          label: "Unknown",
          line: "It is unknown whether anything has come from it.",
          tone: "neutral" as const,
        }
      : {
          label: "Down",
          line: sourceDownLine(down, (iso) => dayWords(iso, "dayYear")),
          tone: "warning" as const,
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
  return { label: status.label, line: status.line, tone: status.tone, policy };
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
