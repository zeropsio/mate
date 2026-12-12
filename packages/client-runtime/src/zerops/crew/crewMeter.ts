/**
 * Whether a crew's logins are on a plan or metered. A login on a plan (Claude Pro or Max, ChatGPT)
 * is limited by its plan's usage, which a run stops short of; a metered login (an API key, Amazon
 * Bedrock) has no plan to watch.
 *
 * What each login is comes from its provider instance's own account, as its CLI reported it
 * (`ServerProvider.auth.type`): Claude's subscription type or `apiKey`, Codex's `chatgpt` or
 * `apiKey`. A login whose agent reports no account, or one not read yet, is `unknown`, and a
 * crew with one is `unknown` too: it keeps the plan's stop, never a guess.
 */
import type { ServerProvider } from "@t3tools/contracts";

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

/**
 * A plan may limit this crew: its usage is shown and its stop offered. Only a crew all on metered
 * logins has no plan to watch; one not known keeps the stop, as it always had.
 */
export const crewShowsPlan = (meter: CrewMeter): boolean => meter !== "metered";
