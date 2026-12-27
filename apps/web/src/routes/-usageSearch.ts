/** Keep the URL's search keys when the router validates and serializes them. */
import { EnvironmentId } from "@t3tools/contracts";

function presentString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function validateUsageSearch(raw: Record<string, unknown>) {
  const person = presentString(raw.person);
  const app = presentString(raw.app);
  const project = app === undefined ? presentString(raw.project) : undefined;
  const mate = presentString(raw.mate);
  const voice = raw.view === "voice";
  return {
    ...(person === undefined ? {} : { person }),
    ...(app === undefined ? {} : { app }),
    ...(project === undefined ? {} : { project }),
    ...(mate === undefined ? {} : { mate: EnvironmentId.make(mate) }),
    ...(voice ? { view: "voice" as const } : {}),
  };
}
