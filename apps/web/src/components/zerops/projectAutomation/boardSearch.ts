import { SOURCE_KINDS, type SourceKind } from "./projectAutomation.logic";

/**
 * The Board's address: `?work=<Work key>`, the work whose sheet stands open (HQ's key: `t:<task>`
 * or `c:<repo>:<n>`), and `?who=<Zerops user id>`, the one person whose rows it shows; or
 * `?sub=sources`, its Task sources page in the column, with `&source=<kind>` for one source's form
 * below it (rule A).
 */
export interface BoardSearch {
  readonly work?: string;
  readonly who?: string;
  readonly sub?: "sources";
  readonly source?: SourceKind;
}

export function boardSearch(raw: Record<string, unknown>): BoardSearch {
  if (raw.sub === "sources") {
    const source = SOURCE_KINDS.find((entry) => entry.kind === raw.source)?.kind;
    return source === undefined ? { sub: "sources" } : { sub: "sources", source };
  }
  return {
    ...(typeof raw.work === "string" && raw.work !== "" ? { work: raw.work } : {}),
    ...(typeof raw.who === "string" && raw.who !== "" ? { who: raw.who } : {}),
  };
}

/** Where the Board stands: its Task sources page, one kind's form open on it or the list; `null`: its lanes. */
export type SourcesAt = { readonly kind: SourceKind | null } | null;

/**
 * The Board head's Task sources press, a toggle in one place: from the lanes it opens the sources
 * list; while the sources page shows (its list or one source's form) it stands pressed and takes
 * the Board back to its lanes, as Esc there does.
 */
export function sourcesToggle(at: SourcesAt): {
  readonly pressed: boolean;
  readonly next: SourcesAt;
} {
  return at === null ? { pressed: false, next: { kind: null } } : { pressed: true, next: null };
}
