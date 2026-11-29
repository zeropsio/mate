import {
  flowStandingLine,
  mateWorkLine,
  mateWorkRows,
  mostUrgentStanding,
  type ChangeStandingLine,
  type FlowPullRequest,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { MateTintId } from "@t3tools/shared/brand";
import type { HqMateWork } from "@t3tools/shared/hqStream";

import { changeRowLine } from "../system/ChangeRow.logic";
import {
  lineChangeKey,
  type LineBead,
  type LineSegment,
  type LineStation,
  type LineWord,
  type ProjectLineView,
} from "../system/projectLine.logic";
import type { BoardView } from "./boardView";

type BeadKind = "solid" | "waits" | "stuck" | "draft";

interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  readonly words: string | undefined;
  readonly press: ChangeStandingLine["button"] | null;
}

interface BoardBead {
  readonly key: string;
  readonly pull: FlowPullRequest;
  readonly kind: BeadKind;
  readonly words: string | undefined;
}

interface BoardLineMate {
  readonly projectId: string;
  readonly name: string;
  readonly mine?: boolean | undefined;
}

const beadOrder = { draft: 0, solid: 1, stuck: 2, waits: 3 } satisfies Record<BeadKind, number>;

function isStuck(pull: FlowPullRequest) {
  const change = pull.standing?.change;
  return (
    change?.kind === "conflict" ||
    change?.kind === "rebuild-failed" ||
    change?.kind === "base-dropped" ||
    (change?.kind === "sending" && change.reason === "diverged") ||
    pull.pullRequest?.checks === "failing"
  );
}

/** What HQ's change page puts before main on this reader's Board. */
export function overviewSections<Mate extends BoardLineMate>(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mates: ReadonlyArray<Mate> | undefined;
  readonly reader: Omit<StandingReader, "mateName">;
  readonly changeReadFailed?: boolean;
  readonly workReports?:
    | Readonly<Record<string, { readonly work: HqMateWork; readonly linked: boolean }>>
    | undefined;
}) {
  const matesById = new Map(input.mates?.map((mate) => [mate.projectId, mate]));
  const read = (input.changes ?? []).flatMap((pull) => {
    const reader = {
      ...input.reader,
      mateName: matesById.get(pull.mateProjectId)?.name ?? "Its Mate",
    };
    const line = flowStandingLine(pull, reader);
    return line === undefined || pull.standing === undefined
      ? []
      : [{ pull, standing: pull.standing, line }];
  });
  const complete = read.length === input.changes?.length;
  const waiting: BoardChangeRow[] = [];
  const open: BoardChangeRow[] = [];
  const drafts: BoardChangeRow[] = [];
  const beads: BoardBead[] = [];
  const activeByMate = new Map<string, FlowPullRequest[]>();
  const quietMates = new Set<string>();
  let openCount = 0;
  let waitsCount = 0;
  let stuckCount = 0;
  let draftCount = 0;

  if (complete) {
    read.sort(
      ({ pull: left }, { pull: right }) =>
        (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number,
    );
    for (const {
      pull,
      standing: { change, draft },
      line,
    } of read) {
      if (change?.kind === "dropped" || change?.kind === "merged") continue;
      // An Accepted version remains open while HQ withholds its standing during a Rebuild.
      const accepted = change !== null || pull.acceptedVersion !== undefined;
      if (!accepted && draft === null) continue;
      const key = lineChangeKey(pull);
      const asks = line.tone === "asks";
      const words = line.namedAsk ?? line.words;
      const press =
        asks || (line.draft && line.presses.length === 0) ? (line.button ?? null) : null;
      const row: BoardChangeRow = { pull, words, press };
      if (asks) {
        waiting.push(row);
        quietMates.add(pull.mateProjectId);
      } else if (accepted) {
        open.push(row);
      } else {
        drafts.push(row);
      }

      const active = activeByMate.get(pull.mateProjectId);
      if (active === undefined) activeByMate.set(pull.mateProjectId, [pull]);
      else active.push(pull);

      if (accepted) {
        const kind = asks ? "waits" : isStuck(pull) ? "stuck" : "solid";
        beads.push({ key, pull, kind, words });
        openCount++;
        if (kind === "waits") waitsCount++;
        if (kind === "stuck") stuckCount++;
      }
      if (draft !== null) {
        beads.push({
          key: accepted ? `${key}:draft` : key,
          pull,
          kind: "draft",
          words: accepted ? undefined : words,
        });
        draftCount++;
      }
    }
  }

  const inReview = [...open, ...drafts];
  const mates = input.mates?.map((mate) => {
    const quiet = quietMates.has(mate.projectId);
    return {
      mate,
      quiet,
      standing: mostUrgentStanding(activeByMate.get(mate.projectId) ?? [], quiet),
    };
  });
  const trackKnown = complete && (!input.changeReadFailed || beads.length > 0);
  const reports = trackKnown
    ? Object.entries(input.workReports ?? {}).filter(
        ([projectId]) => matesById.get(projectId)?.mine === true,
      )
    : [];
  const changesByMate =
    reports.length > 0 ? Map.groupBy(input.changes ?? [], (pull) => pull.mateProjectId) : undefined;
  const inventory = reports.map(([projectId, { work, linked }]) => ({
    projectId,
    rows: mateWorkRows(
      work,
      (changesByMate?.get(projectId) ?? []).map(({ repository, title, branch }) => ({
        repo: repository,
        title,
        branch,
      })),
      linked,
    ),
  }));
  return {
    waiting: { count: waiting.length, rows: waiting },
    track: trackKnown
      ? {
          open: openCount,
          waits: waitsCount,
          stuck: stuckCount,
          drafts: draftCount,
          inventory,
          beads: beads
            .reverse()
            .sort((left, right) => beadOrder[left.kind] - beadOrder[right.kind]),
        }
      : undefined,
    inReview: { count: inReview.length, rows: inReview },
    mates: mates === undefined ? undefined : { count: mates.length, rows: mates },
  };
}

export type BoardChangeOverview<Mate extends BoardLineMate> = ReturnType<
  typeof overviewSections<Mate>
>;

type BoardWorkTrack = NonNullable<BoardChangeOverview<never>["track"]>;

/** Places name the stations. The changes answer covers the track up to main. */
export function boardChangesLine(
  track: BoardWorkTrack | undefined,
  delivery: { readonly stage: string | undefined } | undefined,
  mateOf: (
    projectId: string,
  ) => { readonly name: string; readonly tint: MateTintId | undefined } | undefined,
): ProjectLineView {
  const stations: LineStation[] = [
    { kind: "mates", name: "Mates' work", node: "solid" },
    { kind: "main", name: "main", node: "solid" },
  ];
  const inventory = track?.inventory ?? [];
  const counts: LineWord[] = [];
  const workLegend: string[] = [];
  if (track !== undefined) {
    if (track.open > 0) counts.push({ text: `${track.open} open` });
    if (track.waits > 0)
      counts.push({
        text: `${track.waits} ${track.waits === 1 ? "waits" : "wait"} on you`,
        tone: "info",
      });
    if (track.stuck > 0) counts.push({ text: `${track.stuck} stuck`, tone: "warning" });
    const { drafts } = track;
    if (drafts > 0) {
      counts.push({ text: `${drafts} ${drafts === 1 ? "draft" : "drafts"}` });
      workLegend.push("a draft");
    }
    const notDraftYet = inventory.reduce((total, { rows }) => total + rows.beads, 0);
    if (notDraftYet > 0) {
      counts.push({ text: `${notDraftYet} not a draft yet` });
      workLegend.push("work that is not a draft yet");
    }
  }
  const caption = counts.flatMap((word, index) => (index === 0 ? [word] : [{ text: " · " }, word]));
  if (track !== undefined && counts.length === 0)
    caption.push({ text: "Nothing waits for review" });
  const segments: LineSegment[] = [
    {
      key: "work",
      track: "solid",
      beads: [
        ...inventory.flatMap(({ projectId, rows }) => {
          const mate = mateOf(projectId);
          return rows.notDraftYet.map<LineBead>((row) => {
            const { title, detail } = mateWorkLine(row, mate?.name ?? "Mate");
            return {
              key: `work:${projectId}:${row.key}`,
              tint: mate?.tint,
              mark: "work",
              title,
              line: detail,
              pull: undefined,
            };
          });
        }),
        ...(track?.beads ?? []).map<LineBead>(({ key, kind, pull, words }) => {
          const mate = mateOf(pull.mateProjectId);
          const mark = kind === "solid" ? undefined : kind === "draft" ? "work" : kind;
          return {
            key,
            tint: mate?.tint,
            mark,
            title: pull.title,
            line: words === undefined ? (mate?.name ?? "") : changeRowLine(mate?.name, words),
            pull,
          };
        }),
      ],
      more: 0,
      caption,
      short: counts.slice(0, 1),
      group: undefined,
      label: counts.map(({ text }) => text).join(", "),
      held: false,
    },
  ];
  if (delivery !== undefined) {
    const emptySegment = (key: "stage" | "release"): LineSegment => ({
      key,
      track: "solid",
      beads: [],
      more: 0,
      caption: [],
      short: [],
      group: undefined,
      label: "",
      held: false,
    });
    if (delivery.stage !== undefined) {
      stations.push({ kind: "stage", name: delivery.stage, node: "solid" });
      segments.push(emptySegment("stage"));
    }
    stations.push({ kind: "production", name: "Production", node: "solid" });
    segments.push(emptySegment("release"));
  }
  return { stations, segments, legend: { work: workLegend.join(" or ") || undefined } };
}

/** Review tasks whose change has a lane row remain linkable by task id. */
export function boardTaskList(
  board: BoardView,
  sections: Pick<BoardChangeOverview<never>, "waiting" | "inReview">,
): BoardView {
  if (board.read.state !== "known" || board.read.board.lanes.review.length === 0) return board;
  const keys = new Set(
    [...sections.waiting.rows, ...sections.inReview.rows].map(({ pull }) => lineChangeKey(pull)),
  );
  const { lanes } = board.read.board;
  const review = lanes.review.filter((row) => !row.changeKeys?.some((key) => keys.has(key)));
  if (review.length === lanes.review.length) return board;
  return {
    ...board,
    read: { ...board.read, board: { ...board.read.board, lanes: { ...lanes, review } } },
  };
}
