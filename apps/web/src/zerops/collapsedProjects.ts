import { ForwardCompatibleArray } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { storedValue } from "../lib/storedState";

const ProjectIds = ForwardCompatibleArray(Schema.String);

/**
 * Where the left menu's collapsed projects are remembered, under the signed-in
 * account's key. A new key, not the stops' fold's: that folded something else,
 * and a project a person had folded the stops of is not one they collapsed.
 */
const closedProjects = storedValue("zerops.sidebar.collapsedProjects", ProjectIds, []);

/** Where the groups the person opened against the folded default are remembered. */
const openedProjects = storedValue("zerops.sidebar.openedProjects", ProjectIds, []);

/** What the person chose of each project: folded, or opened against the default. */
export interface ProjectFolds {
  readonly closed: ReadonlySet<string>;
  readonly opened: ReadonlySet<string>;
}

function readProjectFolds(): ProjectFolds {
  return {
    closed: new Set(closedProjects.read()),
    opened: new Set(openedProjects.read()),
  };
}

function writeProjectFolds(folds: ProjectFolds): void {
  closedProjects.write([...folds.closed]);
  openedProjects.write([...folds.opened]);
}

/**
 * Whether a group of Mates is folded: as its person left it, else folded — its one row, its faces
 * together, until a press opens it (the owner, 2026-10-12: "when more it would be project and it
 * would expand instead of going to detail").
 */
export function projectFolded(folds: ProjectFolds, groupId: string): boolean {
  return !folds.opened.has(groupId);
}

/** The person's choice for one project, one choice per project; the same folds where unchanged. */
function withProjectFold(folds: ProjectFolds, groupId: string, fold: boolean): ProjectFolds {
  const into = fold ? folds.closed : folds.opened;
  const from = fold ? folds.opened : folds.closed;
  if (into.has(groupId) && !from.has(groupId)) return folds;
  const nextInto = new Set(into).add(groupId);
  const nextFrom = new Set(from);
  nextFrom.delete(groupId);
  return fold ? { closed: nextInto, opened: nextFrom } : { closed: nextFrom, opened: nextInto };
}

interface ProjectFoldState {
  readonly folds: ProjectFolds;
  readonly fold: (groupId: string, open: boolean) => void;
}

const NO_FOLDS: ProjectFolds = { closed: new Set(), opened: new Set() };

export function createAccountProjectFoldsStore() {
  const useFolds = create<ProjectFoldState>((set, get) => ({
    folds: readProjectFolds(),
    fold: (groupId, open) => {
      const current = get().folds;
      const folds = withProjectFold(current, groupId, !open);
      if (folds === current) return;
      writeProjectFolds(folds);
      set({ folds });
    },
  }));
  return {
    useFolds,
    load: () => useFolds.setState({ folds: readProjectFolds() }),
    clear: () => useFolds.setState({ folds: NO_FOLDS }),
  };
}
