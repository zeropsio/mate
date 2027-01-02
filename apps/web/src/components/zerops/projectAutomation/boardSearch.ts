/**
 * The Board's address: `?work=<Work key>`, the work whose sheet stands open (HQ's key: `t:<task>`
 * or `c:<n>`); `&mate=<project>,<project>` shows those Mates' work alone.
 */
export interface BoardSearch {
  readonly work?: string;
  readonly mate?: string;
}

export function boardSearch(raw: Record<string, unknown>): BoardSearch {
  const mate = typeof raw.mate === "string" && raw.mate !== "" ? { mate: raw.mate } : {};
  return typeof raw.work === "string" && raw.work !== ""
    ? { work: raw.work, ...mate }
    : { ...mate };
}

/** The Mates an address names, once each; none: everyone's work. */
export const searchMates = (mate: string | undefined): ReadonlyArray<string> => [
  ...new Set((mate ?? "").split(",").filter((each) => each !== "")),
];
