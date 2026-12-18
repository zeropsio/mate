/**
 * What a project's page says: its recent changes from the reads its overview card already takes,
 * what the live release brought from HQ's Work on the application, and its code's copies
 * elsewhere. Pure: no React.
 */
import type { AppWorkRead } from "@t3tools/client-runtime/data";
import type { EnvironmentSlotRow, GroupFlow } from "@t3tools/client-runtime/zerops";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import type {
  NextReleaseLinks,
  NextReleaseMate,
} from "@t3tools/client-runtime/data/projections/work";
import type { ChangePartMark } from "@t3tools/client-runtime/zerops/changeSites";
import { type AppProduction, LINK_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

import { costWords } from "../projectAutomation/taskBoard.logic";
import {
  cardChanges,
  type CardChange,
  type PlaceDot,
  type PlaceLine,
} from "../projects/projectCard.logic";

/** How many recent changes the page holds for *All changes*. */
export const CHANGES_HELD = 40;

/**
 * The page's recent changes: the open ones first, then the merged ones newest first, each by where
 * it went — "Merged · waits for production", "Live in v0.1.3".
 */
export function pageChanges(input: {
  readonly flow: Pick<GroupFlow, "pullRequests">;
  readonly read: ZeropsProjectFlow | undefined;
  /** The application's Production (`appProductionOf`). */
  readonly production: AppProduction | undefined;
}): ReadonlyArray<CardChange> {
  const { flow, read, production } = input;
  return cardChanges({
    open: flow.pullRequests.map((change) => change.pull),
    merged: read?.merged ?? [],
    limit: CHANGES_HELD,
    production,
  });
}

/** How many of what the live release brought are named before "+ N". */
export const BROUGHT_SHOWN = 3;

/** Production's slot, then every stage's — the order the project's card says them in. */
export function productionFirst(
  slots: ReadonlyArray<EnvironmentSlotRow>,
): ReadonlyArray<EnvironmentSlotRow> {
  const production = (slot: EnvironmentSlotRow) => "tier" in slot && slot.tier === "production";
  return [...slots.filter(production), ...slots.filter((slot) => !production(slot))];
}

/** Production's line, then every stage's. */
export function linesProductionFirst(lines: ReadonlyArray<PlaceLine>): ReadonlyArray<PlaceLine> {
  return [
    ...lines.filter((line) => line.kind === "production"),
    ...lines.filter((line) => line.kind === "stage"),
  ];
}

/**
 * What the release production runs brought, by title: the Work HQ says its latest landed release
 * carries (`phases.live`), when that release is the one `tag` names, each by the title its Work row
 * gives. None while HQ's answer is unread or names another release.
 */
export function liveBrought(
  work: { readonly answer: AppWorkRead["answer"] | undefined; readonly rows: AppWorkRead["rows"] },
  tag: string | undefined,
): ReadonlyArray<string> {
  const { answer, rows } = work;
  if (tag === undefined || answer?.live?.tag !== tag) return [];
  return (answer.phases.live ?? []).flatMap((key) => {
    const row = rows.get(key);
    return row === undefined ? [] : [row.title];
  });
}

/** The page's line over its Mates where some take tasks by themselves. */
export function automatedMatesLine(names: ReadonlyArray<string>): string {
  return oneOrMany(
    names.length,
    `${names[0] ?? ""} takes tasks from the Board by itself`,
    `${listWords(names)} take tasks from the Board by themselves`,
  );
}

/** What one automated Mate spent this month, at its card's line end: "$2.10 this month". */
export function automatedMateSpent(usd: number): string {
  return `${costWords(usd)} this month`;
}

/**
 * An automated Mate's month from the report by project (`automatedSpendByMate`): one the report
 * holds nothing of spent nothing; no report, or tokens HQ cannot price (`null`), no figure.
 */
export function mateSpent(
  spent: ReadonlyMap<string, number | null> | undefined,
  projectId: string,
): string | undefined {
  const usd = spent?.get(projectId);
  return spent === undefined || usd === null ? undefined : automatedMateSpent(usd ?? 0);
}

/** A main's preview as its dot says it, by its mark against main. */
const MAIN_PREVIEW_DOT: Readonly<Record<ChangePartMark, PlaceDot>> = {
  running: "running",
  busy: "releasing",
  asleep: "none",
  stopped: "none",
  unknown: "unknown",
  failed: "failed",
};

/**
 * The stage row of a project that has no Stage: being set up once its press went; while its Mates'
 * main's previews run the next release (`nextReleaseLinksOf`), the row named Next release, its
 * Mates' tiles at its end, a part that did not build said as the row's trouble; else what a Stage
 * is for. Until its press went it always offers *Add*, as product.md's Stage row says: the previews
 * are each Mate's own, and the project's Stage is made only from here or the project's menu.
 */
export function missingStageRow(input: {
  readonly name: string;
  readonly adding: boolean;
  readonly nextRelease: NextReleaseLinks;
  readonly settingUp: string;
  readonly isFor: string;
}): {
  readonly line: PlaceLine;
  /** The Mates whose main's previews run the next release, each a group of tiles. */
  readonly mates: ReadonlyArray<NextReleaseMate>;
  readonly add: boolean;
} {
  const { name, adding, nextRelease } = input;
  const base = {
    projectId: undefined,
    kind: "stage",
    name,
    trouble: false,
    addresses: [],
  } as const;
  if (adding)
    return { line: { ...base, dot: "releasing", words: [input.settingUp] }, mates: [], add: false };
  const { where } = nextRelease;
  const mates = where.kind === "mates" ? where.mates : [];
  if (mates.length === 0)
    return {
      line: { ...base, dot: "none", words: [input.isFor] },
      mates,
      add: true,
    };
  const parts = mates.flatMap((mate) => mate.failure?.parts ?? []);
  const built = mates
    .flatMap((mate) => mate.sites?.changed ?? [])
    .find((part) => part.mark !== "failed");
  return {
    line: {
      ...base,
      name: LINK_WORDS.next,
      dot:
        parts.length > 0
          ? "failed"
          : built === undefined
            ? "running"
            : MAIN_PREVIEW_DOT[built.mark],
      words: parts.length > 0 ? [LINK_WORDS.didntBuild(parts)] : [],
      trouble: parts.length > 0,
    },
    mates,
    add: true,
  };
}
