import type { HqMateWork } from "@t3tools/shared/hqStream";

import { mateStandingRows, type MateStandingLine, type StandingReader } from "./mateNextStep.ts";
import { isBrowsableUrl } from "./mateParts.ts";
import type { MateFlowChange } from "./projectFlow.ts";
import { standingRow } from "./standingTable.ts";

type WorkLine = HqMateWork["lines"][number];
type WorkChange = Pick<MateFlowChange, "repo" | "title"> & { readonly branch?: string | undefined };

interface WorkWriter {
  readonly piece: string;
  readonly name?: string | undefined;
}

export interface MateWorkRow {
  readonly key: string;
  readonly branch: string;
  readonly kind: WorkLine["kind"];
  readonly phraseKey: "workspace" | "crew-copy" | "helper" | "branch";
  readonly unsaved: number;
  readonly unpushed: number;
  readonly writer?: WorkWriter | undefined;
  readonly address?: string | undefined;
}

interface ChangeWriters {
  readonly crewmates: number;
  readonly helpers: number;
}

export interface MateWorkRows {
  readonly notDraftYet: ReadonlyArray<MateWorkRow>;
  /** Change numbers belong to their repository. */
  readonly writersByChange: ReadonlyMap<string, ReadonlyMap<number, ChangeWriters>>;
  readonly beads: number;
  readonly lastSeen: string | null;
}

const noWork: MateWorkRows = {
  notDraftYet: [],
  writersByChange: new Map(),
  beads: 0,
  lastSeen: null,
};

const workPhrases = {
  lease: "workspace",
  worktree: "workspace",
  "crew-copy": "crew-copy",
  helper: "helper",
  branch: "branch",
} as const;

/** HQ supplies the attachment. The branch title only supplies words for an unattached writer. */
export function mateWorkRows(
  work: HqMateWork | undefined,
  changes: ReadonlyArray<WorkChange>,
  linked: boolean,
): MateWorkRows {
  if (work === undefined) return noWork;
  const titles = new Map(
    changes.flatMap((change) =>
      change.branch === undefined
        ? []
        : [[JSON.stringify([change.repo, change.branch]), change.title] as const],
    ),
  );
  const unattached: WorkLine[] = [];
  const writersByChange = new Map<string, Map<number, ChangeWriters>>();
  for (const line of work.lines) {
    if (line.change === undefined) {
      if (line.unsaved > 0 || line.unpushed > 0 || line.writes !== undefined) unattached.push(line);
      continue;
    }
    if (!linked || line.writes === undefined) continue;
    if (line.kind !== "crew-copy" && line.kind !== "helper") continue;
    const repo = writersByChange.get(line.repo) ?? new Map<number, ChangeWriters>();
    const writers = repo.get(line.change) ?? { crewmates: 0, helpers: 0 };
    repo.set(line.change, {
      crewmates: writers.crewmates + Number(line.kind === "crew-copy"),
      helpers: writers.helpers + Number(line.kind === "helper"),
    });
    writersByChange.set(line.repo, repo);
  }
  const notDraftYet = unattached
    .sort(
      (left, right) =>
        Number(right.writes !== undefined) - Number(left.writes !== undefined) ||
        right.unsaved - left.unsaved ||
        left.branch.localeCompare(right.branch, "en") ||
        left.repo.localeCompare(right.repo, "en") ||
        left.host.localeCompare(right.host, "en"),
    )
    .map((line): MateWorkRow => {
      const { repo, host, branch, kind, unsaved, unpushed, writes, address } = line;
      return {
        key: JSON.stringify([repo, host, branch]),
        branch,
        kind,
        phraseKey: workPhrases[kind],
        unsaved,
        unpushed,
        ...(linked && writes !== undefined
          ? {
              writer: {
                piece: titles.get(JSON.stringify([repo, writes])) ?? writes,
                name: line.holder?.crewmate?.name,
              },
            }
          : {}),
        ...(address !== undefined && isBrowsableUrl(address) ? { address } : {}),
      };
    });
  return {
    notDraftYet,
    writersByChange,
    beads: notDraftYet.length,
    lastSeen: linked ? null : work.at,
  };
}

/** The strip can describe live crew work on a Draft even when the pill has no reason to show it. */
export function mateWorkStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  work: MateWorkRows,
): ReadonlyArray<MateStandingLine> {
  const rows = mateStandingRows(changes, reader);
  if (work.writersByChange.size === 0) return rows;
  const working = changes.flatMap((change): ReadonlyArray<MateStandingLine> => {
    if (change.heldBy !== undefined) return [];
    const writers = work.writersByChange.get(change.repo)?.get(change.number);
    if (writers === undefined || standingRow(change)?.phraseKey !== "working") return [];
    const { crewmates } = writers;
    const words =
      crewmates === 0
        ? "Working"
        : `${crewmates} ${crewmates === 1 ? "crewmate" : "crewmates"} building`;
    return [
      {
        repository: change.repo,
        number: change.number,
        title: change.title,
        kind: "draft",
        phraseKey: "working",
        asks: false,
        busy: true,
        button: "View",
        words: { title: words, detail: change.title, summary: words },
      },
    ];
  });
  if (working.length === 0) return rows;
  return [
    ...rows.map((row) =>
      row.phraseKey.startsWith("ready") && row.words.summary === undefined
        ? { ...row, words: { ...row.words, summary: row.words.title } }
        : row,
    ),
    ...working,
  ].sort(
    (left, right) =>
      Number(right.asks) - Number(left.asks) || Number(right.busy) - Number(left.busy),
  );
}

/** The same inventory line in the pill and in a bead's detail. */
export function mateWorkLine(row: MateWorkRow, mateName: string) {
  const { branch, phraseKey, writer, unsaved, unpushed } = row;
  let title = branch;
  let place: string;
  switch (phraseKey) {
    case "workspace":
      place = `in ${mateName}'s workspace`;
      break;
    case "crew-copy":
      place =
        writer === undefined
          ? `in a crew copy of ${mateName}'s code`
          : `in its own copy of ${mateName}'s code`;
      if (writer !== undefined) title = `${writer.name ?? "A crewmate"} builds "${writer.piece}"`;
      break;
    case "helper":
      place = `in a helper's copy of ${mateName}'s code`;
      if (writer !== undefined) title = `A helper builds "${writer.piece}"`;
      break;
    case "branch":
      place = "no copy";
      break;
  }
  const detail = [
    place,
    ...(unsaved === 0 ? [] : [`${unsaved} ${unsaved === 1 ? "file" : "files"} not saved`]),
    ...(unpushed === 0 ? [] : [`${unpushed} ${unpushed === 1 ? "commit" : "commits"} not pushed`]),
  ].join(" · ");
  return { title, detail };
}
