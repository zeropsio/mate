import { create } from "zustand";
import { accountLocalStorage } from "./accountLifetime";

/**
 * Where the left menu's collapsed projects are remembered, under the signed-in
 * account's key. A new key, not the stops' fold's: that folded something else,
 * and a project a person had folded the stops of is not one they collapsed.
 */
const COLLAPSED_PROJECTS_KEY = "zerops.sidebar.collapsedProjects";

/** Where the groups the person opened against the folded default are remembered. */
const OPENED_PROJECTS_KEY = "zerops.sidebar.openedProjects";

/** What the person chose of each project: folded, or opened against the default. */
export interface ProjectFolds {
  readonly closed: ReadonlySet<string>;
  readonly opened: ReadonlySet<string>;
}

type FoldStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * A set of project ids the signed-in account left under `key`.
 *
 * Storage can throw outright (a private window, blocked site data) and can
 * hold anything at all, so a bad read is an empty set rather than a crash on
 * boot. With no account open there is nothing to read.
 */
function readProjectSet(storage: FoldStorage, key: string): ReadonlySet<string> {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((entry): entry is string => typeof entry === "string"));
  } catch {
    return new Set();
  }
}

function writeProjectSet(storage: FoldStorage, key: string, projects: ReadonlySet<string>): void {
  try {
    storage.setItem(key, JSON.stringify([...projects]));
  } catch {
    // A menu that cannot remember what was folded still works; one that
    // throws on a fold does not.
  }
}

function readProjectFolds(storage: FoldStorage): ProjectFolds {
  return {
    closed: readProjectSet(storage, COLLAPSED_PROJECTS_KEY),
    opened: readProjectSet(storage, OPENED_PROJECTS_KEY),
  };
}

function writeProjectFolds(storage: FoldStorage, folds: ProjectFolds): void {
  writeProjectSet(storage, COLLAPSED_PROJECTS_KEY, folds.closed);
  writeProjectSet(storage, OPENED_PROJECTS_KEY, folds.opened);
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

export function createProjectFoldsStore(storage: FoldStorage) {
  const useFolds = create<ProjectFoldState>((set, get) => ({
    folds: readProjectFolds(storage),
    fold: (groupId, open) => {
      const current = get().folds;
      const folds = withProjectFold(current, groupId, !open);
      if (folds === current) return;
      writeProjectFolds(storage, folds);
      set({ folds });
    },
  }));
  return {
    useFolds,
    load: () => useFolds.setState({ folds: readProjectFolds(storage) }),
    clear: () => useFolds.setState({ folds: NO_FOLDS }),
  };
}

export function createAccountProjectFoldsStore() {
  return createProjectFoldsStore(accountLocalStorage);
}
