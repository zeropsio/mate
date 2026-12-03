/** The `/usage` search params as the page's scope; blank or non-string values are absent. */
import { EnvironmentId } from "@t3tools/contracts";
import type { SearchSchemaInput } from "@tanstack/react-router";

import type { UsageScope } from "../components/usage/usageDimensions";

interface UsageSearchInput extends SearchSchemaInput {
  readonly app?: string | undefined;
  readonly person?: string | undefined;
  readonly project?: string | undefined;
  readonly mate?: string | undefined;
}

function presentString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function validateUsageSearch(raw: UsageSearchInput): UsageScope {
  const person = presentString(raw.person);
  const project = presentString(raw.app);
  const legacyProject = project === undefined ? presentString(raw.project) : undefined;
  const mate = presentString(raw.mate);
  return {
    ...(person === undefined ? {} : { person }),
    ...(project === undefined ? {} : { project }),
    ...(legacyProject === undefined ? {} : { legacyProject }),
    ...(mate === undefined ? {} : { mate: EnvironmentId.make(mate) }),
  };
}
