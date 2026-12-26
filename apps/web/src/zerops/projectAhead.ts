import { ProjectId } from "@t3tools/contracts";

/** The place of a Mate's project in a conversation that stands before the Mate named it. */
export const PROJECT_AHEAD = ProjectId.make("ahead");
export const isProjectAhead = (id: ProjectId): boolean => id === PROJECT_AHEAD;
