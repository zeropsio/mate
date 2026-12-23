/**
 * The Overview row's second line: the organization in one plain sentence, as the overview page
 * opens on it. The first rule that applies: a project whose production or stage failed or is down,
 * then a release on its way, then how many projects run. Until every place that could be down is
 * read, it does not say that all of them run.
 */
import { oneOrMany } from "@t3tools/shared/listWords";
import { PRODUCTION_RELEASING } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { GroupEnvironmentTier, GroupRowTone } from "@t3tools/client-runtime/zerops";

import type { StopServing } from "@t3tools/client-runtime/data/projections/place";

/** One project as the headline weighs it. */
export interface OverviewProject {
  readonly name: string;
  /** Its production or a stage failed or is down. */
  readonly attention: boolean;
  /** A release is on its way to its production. */
  readonly releasing: boolean;
}

export function overviewHeadline(
  projects: ReadonlyArray<OverviewProject>,
  /** Whether it is known which places are down (`shownPlacesServeKnownAtom`). */
  servingKnown: boolean,
): string {
  const troubled = projects.filter((project) => project.attention);
  const [first] = troubled;
  if (first !== undefined) {
    const more = troubled.length - 1;
    return `${first.name} needs attention${more > 0 ? ` · ${String(more)} more` : ""}`;
  }
  const releasing = projects.find((project) => project.releasing);
  if (releasing !== undefined) return `${PRODUCTION_RELEASING} ${releasing.name}…`;
  if (projects.length === 0) return "No projects yet";
  if (!servingKnown) return "";
  return `${String(projects.length)} project${oneOrMany(projects.length, "", "s")}, all running`;
}

/** The places a person manages: a dev's trouble is its Mate's work, not the headline's. */
const MANAGED: ReadonlySet<GroupEnvironmentTier> = new Set(["stage", "production"]);

export function overviewProjectOf(input: {
  readonly name: string;
  /** Each environment: its tier, its last deploy's tone, and how the platform says it serves. */
  readonly environments: ReadonlyArray<{
    readonly tier: GroupEnvironmentTier;
    readonly tone: GroupRowTone;
    readonly serving: StopServing["kind"];
  }>;
  /** Production's last release ended without landing (`projectRelease.failed`). */
  readonly releaseFailed: boolean;
  readonly releasing: boolean;
}): OverviewProject {
  const attention =
    input.releaseFailed ||
    input.environments.some(
      (environment) =>
        MANAGED.has(environment.tier) &&
        (environment.tone === "bad" || environment.serving === "down"),
    );
  return { name: input.name, attention, releasing: input.releasing };
}

/**
 * ⌥0 selects Overview, wherever the focus is but a field: by the key's place, since ⌥0 types a
 * character on a Mac keyboard.
 */
export function overviewKeyPressed(event: {
  readonly code: string;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  /** The key was typed into a field, whose key it is. */
  readonly typing: boolean;
}): boolean {
  return (
    event.code === "Digit0" &&
    event.altKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.typing
  );
}
