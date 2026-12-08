import { SOURCE_KINDS, type SourceKind } from "./projectAutomation.logic";

/**
 * The Board's address: `?work=<Work key>`, the work whose sheet stands open (HQ's key: `t:<task>`
 * or `c:<repo>:<n>`); or `?sub=sources`, its Task sources page in the column, with
 * `&source=<kind>` for one source's form below it (rule A).
 */
export interface BoardSearch {
  readonly work?: string;
  readonly sub?: "sources";
  readonly source?: SourceKind;
}

export function boardSearch(raw: Record<string, unknown>): BoardSearch {
  if (raw.sub === "sources") {
    const source = SOURCE_KINDS.find((entry) => entry.kind === raw.source)?.kind;
    return source === undefined ? { sub: "sources" } : { sub: "sources", source };
  }
  return typeof raw.work === "string" && raw.work !== "" ? { work: raw.work } : {};
}
