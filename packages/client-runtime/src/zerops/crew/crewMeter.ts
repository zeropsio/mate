/**
 * Whether a crew's run costs money (the owner, 2026-12-02: "budget makes no sense when the whole
 * crew is running on subscription"). A login on a plan (Claude Pro or Max, ChatGPT) costs nothing
 * per run: its plan's usage and the run's hours are what limit it. Only a metered login (an API
 * key, Amazon Bedrock) spends money, so only then does a dollar figure mean anything.
 *
 * What each login is comes from its provider instance's own account, as its CLI reported it
 * (`ServerProvider.auth.type`): Claude's subscription type or `apiKey`, Codex's `chatgpt` or
 * `apiKey`. A login whose agent reports no account, or one not read yet, is `unknown`, and a
 * crew with one is `unknown` too: a surface then shows money as it always did, never a guess.
 *
 * A driver reporting what its turns cost (`threadProfile.reportsSpend`) is not this: Claude
 * reports a notional cost on a plan too.
 */
import type { ServerProvider } from "@t3tools/contracts";
import { crewNoBudgetWords, crewSilentSpender } from "@t3tools/shared/crewSpend";

/** What one login costs a run: its plan's usage, money per use, or not known. */
export type CrewLoginMeter = "plan" | "metered" | "unknown";

/** What a whole crew's run costs: every login on a plan, every one metered, both, or not known. */
export type CrewMeter = "plan" | "metered" | "mixed" | "unknown";

/** The account kinds that bill per use. */
const METERED: ReadonlySet<string> = new Set(["apiKey", "bedrock", "amazonBedrock"]);

/** The account kinds of a plan: ChatGPT's for Codex, Claude's subscription types. */
const PLAN: ReadonlySet<string> = new Set([
  "chatgpt",
  "free",
  "pro",
  "max",
  "maxplan",
  "max5",
  "max20",
  "ultra",
  "team",
  "enterprise",
]);

export function crewLoginMeter(provider: Pick<ServerProvider, "auth"> | undefined): CrewLoginMeter {
  const type = provider?.auth.type;
  if (type === undefined) return "unknown";
  if (METERED.has(type)) return "metered";
  // Claude's CLI names a subscription short ("max20") or long ("Claude Max"). The long form is a
  // subscription whatever plan it names, so a plan this list has not met yet is still a plan.
  const kind = type.toLowerCase().replace(/[\s_-]+/g, "");
  return kind.startsWith("claude") || PLAN.has(kind) ? "plan" : "unknown";
}

/** Each crewmate's login by its provider instance id; `providers` unread is `unknown`. */
export function crewMetered(
  loginIds: ReadonlyArray<string>,
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "auth">> | undefined,
): CrewMeter {
  if (providers === undefined || loginIds.length === 0) return "unknown";
  const meters = new Set(
    loginIds.map((id) => crewLoginMeter(providers.find((provider) => provider.instanceId === id))),
  );
  if (meters.has("unknown")) return "unknown";
  if (meters.has("plan") && meters.has("metered")) return "mixed";
  return meters.has("plan") ? "plan" : "metered";
}

/** Money means something for this crew: a dollar figure is shown and may be chosen. */
export const crewShowsMoney = (meter: CrewMeter): boolean => meter !== "plan";

/**
 * A plan may limit this crew: its usage is shown and its stop offered. Only a crew all on metered
 * logins has no plan to watch; one not known keeps the stop, as it always had.
 */
export const crewShowsPlan = (meter: CrewMeter): boolean => meter !== "metered";

/**
 * How a task's spend limit is offered: not at all where money means nothing (`crewShowsMoney`), as
 * a pick, or held at No limit, with why, where a crewmate's agent doesn't report what it spends:
 * the Mate refuses a dollar budget then by the same verdict (`crewSilentSpender`).
 */
export type CrewSpend =
  | { readonly kind: "none" }
  | { readonly kind: "pick" }
  | { readonly kind: "unkept"; readonly why: string };

/** Each crewmate's login by its provider instance id; `providers` unread offers a pick. */
export function crewSpendOf(
  meter: CrewMeter,
  loginIds: ReadonlyArray<string>,
  providers:
    | ReadonlyArray<Pick<ServerProvider, "instanceId" | "displayName" | "threadProfile">>
    | undefined,
): CrewSpend {
  if (!crewShowsMoney(meter)) return { kind: "none" };
  if (providers === undefined) return { kind: "pick" };
  const silent = crewSilentSpender(loginIds, (id) =>
    providers.find((provider) => provider.instanceId === id),
  );
  return silent === null
    ? { kind: "pick" }
    : { kind: "unkept", why: `${crewNoBudgetWords(silent)}.` };
}
