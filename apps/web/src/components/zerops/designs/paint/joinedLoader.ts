/**
 * The geometry of joined shapes (`joinedPath.ts`, with the library that joins curves), loaded the
 * first time a screen holds a joined shape or a join is asked for: a design that has none never
 * loads it.
 */
type JoinedPath = typeof import("@t3tools/shared/design/joinedPath");

let loaded: JoinedPath | null = null;
let loading: Promise<JoinedPath> | null = null;

export const loadJoinedPath = (): Promise<JoinedPath> =>
  (loading ??= import("@t3tools/shared/design/joinedPath").then((module) => (loaded = module)));

/** The geometry when it is loaded already; null (and on its way) when not. */
export const joinedPathNow = (): JoinedPath | null => {
  if (loaded === null) void loadJoinedPath();
  return loaded;
};
