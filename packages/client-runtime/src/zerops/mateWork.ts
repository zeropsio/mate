import type { HqMateWork } from "@t3tools/shared/hqStream";

import { inventoryCopyAddress, isUnattachedWork } from "./addressCopies.ts";
import type { AppAddress } from "./appAddresses.ts";
import type { StandingReader } from "./changeStatus.ts";
import { mateStandingRows, type MateStandingLine } from "./mateNextStep.ts";
import { displayChangeTitle, type MateFlowChange } from "./projectFlow.ts";

type WorkLine = HqMateWork["lines"][number];
type WorkChange = Pick<MateFlowChange, "repo" | "title"> & { readonly branch?: string | undefined };

interface WorkWriter {
  readonly piece: string;
  readonly name?: string | undefined;
}

interface MateWorkRow {
  readonly key: string;
  readonly branch: string;
  readonly kind: WorkLine["kind"];
  readonly phraseKey: "workspace" | "crew-copy" | "helper" | "branch";
  readonly unsaved: number;
  readonly unpushed: number;
  readonly writer?: WorkWriter | undefined;
  readonly address?: AppAddress | undefined;
}

interface ChangeWriters {
  readonly crewmates: ReadonlyArray<string | undefined>;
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
  mate?: AppAddress["mate"],
): MateWorkRows {
  if (work === undefined) return noWork;
  const titles = new Map(
    changes.flatMap((change) =>
      change.branch === undefined
        ? []
        : [[JSON.stringify([change.repo, change.branch]), displayChangeTitle(change)] as const],
    ),
  );
  const unattached: WorkLine[] = [];
  const writersByChange = new Map<string, Map<number, ChangeWriters>>();
  for (const line of work.lines) {
    if (isUnattachedWork(line)) {
      unattached.push(line);
      continue;
    }
    if (line.change === undefined || line.writes === undefined) continue;
    if (line.kind !== "crew-copy" && line.kind !== "helper") continue;
    const repo = writersByChange.get(line.repo) ?? new Map<number, ChangeWriters>();
    const writers = repo.get(line.change) ?? { crewmates: [], helpers: 0 };
    const name = line.holder?.crewmate?.name;
    repo.set(line.change, {
      crewmates: line.kind === "crew-copy" ? [...writers.crewmates, name] : writers.crewmates,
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
      const { repo, host, branch, kind, unsaved, unpushed, writes } = line;
      return {
        key: JSON.stringify([repo, host, branch]),
        branch,
        kind,
        phraseKey: workPhrases[kind],
        unsaved,
        unpushed,
        ...(writes !== undefined
          ? {
              writer: {
                piece: titles.get(JSON.stringify([repo, writes])) ?? writes,
                name: line.holder?.crewmate?.name,
              },
            }
          : {}),
        address:
          mate === undefined
            ? undefined
            : inventoryCopyAddress(mate, line, { at: work.at, linked }),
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
  return mateStandingRows(
    changes,
    reader,
    "strip",
    ({ repo, number }) => work.writersByChange.get(repo)?.get(number)?.crewmates,
  );
}

/**
 * Whether the chat that holds this change's copy works now: `true`, or `undefined` while it does
 * not or nothing proves it. A helper's copy is not its chat's own.
 */
export function draftChatWorking(
  lines: ReadonlyArray<WorkLine> | undefined,
  repo: string,
  number: number,
  working: (conversationId: string) => boolean,
): true | undefined {
  const holders = (lines ?? []).filter(
    (line) => line.repo === repo && line.change === number && line.kind !== "helper",
  );
  return holders.some(({ holder }) => {
    const chat = holder?.conversationId;
    return chat !== undefined && working(chat);
  })
    ? true
    : undefined;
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
