/**
 * The Mate directory's door: the one place a surface reads what a Mate is and how it stands.
 *
 * @module data/projections/mate
 */

/** `mate.connection`: is the Mate up — its container runs, or HQ holds a link open. Demand: navigation and the Zerops listing. */
export { mateAwake } from "./mateUp.ts";
/** `mate.serverVersion` on a row, `mate.state`'s failed update, HQ's link: one placed Mate. Demand: navigation. */
export { mateRow, type MateRowFacts } from "./mateRow.ts";
/** `project.mates`, `mate.automated`: an application's Mates in HQ's order, marked. Demand: navigation. */
export { projectMates, type ProjectMate, type ProjectMatesKey } from "./projectMates.ts";
