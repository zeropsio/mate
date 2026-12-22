import { SOURCE_KINDS, type SourceKind } from "./projectAutomation.logic";

/**
 * The Board's address: `?work=<Work key>`, the work whose sheet stands open (HQ's key: `t:<task>`
 * or `c:<n>`); or `?sub=sources`, its Task sources page in the column, with
 * `&source=<kind>` for one source's form below it (rule A). `&mate=<project>,<project>` shows
 * those Mates' work alone, beside either.
 */
export interface BoardSearch {
  readonly work?: string;
  readonly sub?: "sources";
  readonly source?: SourceKind;
  readonly mate?: string;
}

export function boardSearch(raw: Record<string, unknown>): BoardSearch {
  const mate = typeof raw.mate === "string" && raw.mate !== "" ? { mate: raw.mate } : {};
  if (raw.sub === "sources") {
    const source = SOURCE_KINDS.find((entry) => entry.kind === raw.source)?.kind;
    return source === undefined ? { sub: "sources", ...mate } : { sub: "sources", source, ...mate };
  }
  return typeof raw.work === "string" && raw.work !== ""
    ? { work: raw.work, ...mate }
    : { ...mate };
}

/** The Mates an address names, once each; none: everyone's work. */
export const searchMates = (mate: string | undefined): ReadonlyArray<string> => [
  ...new Set((mate ?? "").split(",").filter((each) => each !== "")),
];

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
