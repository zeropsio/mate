import { clientPreference } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { storedValue } from "../../lib/storedState";

const STORAGE_KEY = "t3code:usage-page-preferences:v1";
// Limits is what most people open the page for (how much subscription quota is
// left, and when it resets), so it is the first-visit default; the last picked
// tab sticks after that.
const DEFAULT_PREFERENCES = { metric: "limits", windowDays: 30 } as const;
const UsagePagePreferencesSchema = Schema.Struct({
  metric: clientPreference(
    Schema.Literals(["cost", "tokens", "voice", "made", "limits"]),
    DEFAULT_PREFERENCES.metric,
  ),
  windowDays: clientPreference(Schema.Literals([1, 7, 30, 90]), DEFAULT_PREFERENCES.windowDays),
});
export type UsagePagePreferences = typeof UsagePagePreferencesSchema.Type;

const usagePagePreferences = storedValue(
  STORAGE_KEY,
  UsagePagePreferencesSchema,
  DEFAULT_PREFERENCES,
);

/** A project entry starts with a metric that can show that project's usage. */
export function readUsagePagePreferences(projectId?: string): UsagePagePreferences {
  const saved = usagePagePreferences.read();
  return projectId !== undefined &&
    (saved.metric === "limits" || saved.metric === "voice" || saved.metric === "made")
    ? { ...saved, metric: "cost" }
    : saved;
}

export const saveUsagePagePreferences = usagePagePreferences.write;
