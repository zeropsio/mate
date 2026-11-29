import {
  flowStandingLine,
  type FlowPullRequest,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  readonly words: string | undefined;
  /** It cannot move on as it is: a conflict, a failed build or checks, a dropped base. */
  readonly stuck: boolean;
}

export type BoardChangeMateOf = (projectId: string) =>
  | {
      readonly name: string;
      readonly tint?: MateTintId | undefined;
      readonly shape?: MateShapeId | undefined;
      readonly mine?: boolean | undefined;
      /** An automated Mate: its rows name it, not a person. */
      readonly automated?: boolean | undefined;
    }
  | undefined;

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

/**
 * The application's open changes as this reader's Board lists them, once HQ's standing of every
 * one is read: the ones that ask the reader (`waiting`, the Board's box), then the rest open —
 * accepted changes first, then Drafts (`inReview`, Up for review), the latest first. A change merged
 * or dropped is in neither.
 */
export function overviewSections(input: {
  readonly changes: ReadonlyArray<FlowPullRequest> | undefined;
  readonly mateOf?: BoardChangeMateOf;
  readonly reader: Omit<StandingReader, "mateName">;
}) {
  const read = (input.changes ?? []).flatMap((pull) => {
    const reader = {
      ...input.reader,
      mateName: input.mateOf?.(pull.mateProjectId)?.name ?? "Its Mate",
    };
    const line = flowStandingLine(pull, reader);
    return line === undefined || pull.standing === undefined
      ? []
      : [{ pull, standing: pull.standing, line }];
  });
  const waiting: BoardChangeRow[] = [];
  const open: BoardChangeRow[] = [];
  const drafts: BoardChangeRow[] = [];
  if (read.length === input.changes?.length) {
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
      const asks = line.tone === "asks";
      const row: BoardChangeRow = {
        pull,
        words: line.namedAsk ?? line.words,
        stuck: isStuck(pull),
      };
      if (asks) waiting.push(row);
      else if (accepted) open.push(row);
      else drafts.push(row);
    }
  }
  return { waiting, inReview: [...open, ...drafts] };
}

export type BoardChangeOverview = ReturnType<typeof overviewSections>;
