/**
 * Set while a `beside` build runs its harness pass (`vite.config.ts`): the config then builds the
 * design harness's page alone.
 */
export const DESIGN_HARNESS_PASS = "MATE_DESIGN_HARNESS_PASS";

/**
 * A builder with no room for work beside the build says so (`MATE_BUILD_WORKERS=0`): the React
 * Compiler runs in the build's own thread, and a `beside` build's harness pass is a process of its
 * own after the app's (`build:harness`), never a worker of it. One pass peaks near 4.5 GB; both in
 * one process, at once or one after the other, near 7 GB.
 */
export const buildHasRoom = process.env.MATE_BUILD_WORKERS !== "0";
