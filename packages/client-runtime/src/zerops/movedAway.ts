import type { HqStructure } from "./hq/client.ts";

/**
 * What Mate says of a project another organization has now: HQ read Zerops's answer and names when
 * it first heard so (`elsewhereSince`). Its records stay here until someone removes them.
 */
export const MOVED_AWAY = "Moved away";

/** A place the reader's own access does not reach. */
export const PLACE_NO_ACCESS = "No access";

/** A Mate's card and Settings: short enough to stand whole on a card and a phone. */
export const MATE_MOVED_AWAY_LINE = "In another organization now.";

/** A Stage's or Production's row and page. */
export const PLACE_MOVED_AWAY_LINE =
  "In another organization now. Nothing deploys to it from here.";

/** The release gate of an application whose Production went. */
export const PRODUCTION_MOVED_HEAD = "Production moved to another organization";
export const PRODUCTION_MOVED_DETAIL = "Nothing goes live there from here";

/** A place by its title where the reader never reached it. */
export const placeMovedAway = (title: string): string => `${title} moved to another organization.`;

/** The projects of a structure that another organization has now. */
export const movedAwayProjects = (structure: HqStructure | null): ReadonlySet<string> =>
  new Set(
    structure === null
      ? []
      : [
          ...[
            ...structure.ungrouped,
            ...structure.apps.flatMap(({ projects }) => projects),
          ].flatMap(({ projectId, mate }) =>
            mate?.elsewhereSince === undefined ? [] : [projectId],
          ),
          ...structure.apps.flatMap(({ environments = [], hiddenEnvironments = [] }) => [
            ...environments.flatMap(({ target, elsewhereSince }) =>
              target.kind === "zerops" && elsewhereSince !== undefined ? [target.projectId] : [],
            ),
            ...hiddenEnvironments.flatMap(({ id, elsewhere }) => (elsewhere === true ? [id] : [])),
          ]),
        ],
  );

/** `groups` with only what is still here: nobody is given access where another organization is. */
export const groupsHere = <
  Group extends { readonly projects: ReadonlyArray<{ projectId: string }> },
>(
  groups: ReadonlyArray<Group>,
  structure: HqStructure | null,
): ReadonlyArray<Group> => {
  const moved = movedAwayProjects(structure);
  return moved.size === 0
    ? groups
    : groups.map((group) => ({
        ...group,
        projects: group.projects.filter(({ projectId }) => !moved.has(projectId)),
      }));
};

const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric" });

/** A moved Mate's address: what went, what stayed, and who may delete it here. */
export function mateMovedAwayWords(input: {
  readonly mate: string;
  readonly since: string;
  readonly deletes: boolean;
}): { readonly headline: string; readonly sentence: string } {
  const at = Date.parse(input.since);
  return {
    headline: placeMovedAway(input.mate),
    sentence: [
      "Its conversations and files went with its project. Its code, changes and tasks stay here.",
      ...(Number.isNaN(at) ? [] : [`Mate noticed this on ${DAY.format(at)}.`]),
      ...(input.deletes ? [] : ["An owner or admin of the organization can delete it here."]),
    ].join(" "),
  };
}
