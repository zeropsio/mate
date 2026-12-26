// @effect-diagnostics nodeBuiltinImport:off -- Host tooling for the openings count.
/** `openings-ledger.json`: what each opening may ask and draw at most, and when it may grow. */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export const openingsLedger = "scripts/openings-ledger.json";
const file = NodePath.join(import.meta.dirname, "../openings-ledger.json");

/** Questions are held to the one; files and elements, which any change of the build moves, by a tenth. */
export const questions = ["hq", "zerops", "mate"] as const;
export const sizes = ["files", "elements"] as const;
export const counted = [...questions, ...sizes];
export type Counts = Readonly<Record<(typeof counted)[number], number>>;
export interface Ceiling extends Counts {
  /** The decision that let this opening grow. */
  readonly decision?: string;
}
export type OpeningsLedger = Readonly<Record<string, Ceiling>>;

export const readOpeningsLedger = () =>
  JSON.parse(NodeFS.readFileSync(file, "utf8")) as OpeningsLedger;
export const writeOpeningsLedger = (ledger: OpeningsLedger) =>
  NodeFS.writeFileSync(
    file,
    `{\n${Object.entries(ledger)
      .map(
        ([opening, ceiling]) =>
          `  ${JSON.stringify(opening)}: { ${Object.entries(ceiling)
            .map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`)
            .join(", ")} }`,
      )
      .join(",\n")}\n}\n`,
  );

/** The ceiling of what was counted. A size that still fits its room keeps the ceiling it had. */
export function ceilingOf(counts: Counts, before: Ceiling | undefined): Ceiling {
  const size = (what: (typeof sizes)[number]) =>
    before !== undefined && counts[what] <= before[what] && counts[what] > before[what] * 0.8
      ? before[what]
      : Math.ceil((counts[what] * 11) / 10);
  return { ...before, ...counts, files: size("files"), elements: size("elements") };
}

/** The most of each thing over several counts of one opening. */
export const highest = (counts: readonly Counts[]) =>
  Object.fromEntries(
    counted.map((what) => [what, Math.max(...counts.map((one) => one[what]))]),
  ) as Counts;

/** What an opening counts above its ceiling. */
export const above = (counts: Counts, ceiling: Ceiling) =>
  counted.filter((what) => counts[what] > ceiling[what]);

/** Every ceiling that rose against the base without a decision of its own, and every opening lost. */
export function openingsGrowth(ledger: OpeningsLedger, base: OpeningsLedger): string[] {
  const problems = Object.keys(base)
    .filter((opening) => ledger[opening] === undefined)
    .map((opening) => `${opening}: no longer counted`);
  for (const [opening, ceiling] of Object.entries(ledger)) {
    const { decision } = ceiling;
    const before = base[opening];
    if (decision !== undefined && !/^d_[0-9a-f]{8,}$/u.test(decision))
      problems.push(`${opening}: ${decision} is no decision id`);
    if (before === undefined || (decision !== undefined && decision !== before.decision)) continue;
    for (const what of above(ceiling, before))
      problems.push(
        `${opening}: ${what} ${before[what]} → ${ceiling[what]} needs a decision id of its own; the ledger only shrinks`,
      );
  }
  return problems;
}
