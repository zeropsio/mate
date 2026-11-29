import type { ConversationId } from "@t3tools/contracts";
import type { InventoryUp } from "@t3tools/shared/mateLink";

import type { ZcpInventory } from "../ZeropsCli.ts";

export type InventoryBinding = {
  readonly conversationId: ConversationId;
  readonly branch: string;
} & (
  | { readonly kind: "lease"; readonly alias: string }
  | { readonly kind: "worktree"; readonly host: string; readonly path: string }
);

export interface InventoryRun {
  readonly conversationId: ConversationId;
  readonly running: boolean;
  readonly piece?: { readonly repo?: string; readonly branch: string };
  readonly helpers: ReadonlyArray<{ readonly branch?: string; readonly running: boolean }>;
}

export interface InventoryCrewCopy {
  readonly host: string;
  readonly branch: string;
  readonly handle: string;
  readonly name: string;
  readonly taskId?: string;
  readonly pieceBranch?: string;
  readonly running: boolean;
}

export interface InventoryWriters {
  readonly bindings: ReadonlyArray<InventoryBinding>;
  readonly runs: ReadonlyArray<InventoryRun>;
  readonly crew: ReadonlyArray<InventoryCrewCopy>;
}

type Line = InventoryUp["lines"][number];

export function composeInventory(
  observed: ZcpInventory,
  { bindings, runs, crew }: InventoryWriters,
): Omit<InventoryUp, "type"> {
  const runsByChat = new Map(runs.map((run) => [run.conversationId, run]));
  const lines = observed.lines.map((line): Line => {
    if (line.kind === "worktree") {
      const copy = crew.find(({ host, branch }) => host === line.host && branch === line.branch);
      if (copy !== undefined) {
        return {
          ...line,
          kind: "crew-copy",
          holder: {
            crewmate: { handle: copy.handle, name: copy.name },
            ...(copy.taskId === undefined ? {} : { taskId: copy.taskId }),
          },
          ...(copy.running && copy.pieceBranch !== undefined && copy.pieceBranch !== line.branch
            ? { writes: copy.pieceBranch }
            : {}),
        };
      }
    }

    for (const run of runs) {
      if (run.piece?.repo !== line.repo || run.piece.branch === line.branch) continue;
      const helper = run.helpers.find(({ branch }) => branch === line.branch);
      if (helper !== undefined) {
        return {
          ...line,
          kind: "helper",
          holder: { conversationId: run.conversationId },
          ...(helper.running ? { writes: run.piece.branch } : {}),
        };
      }
    }

    const binding = bindings.find(
      (bound) =>
        bound.branch === line.branch &&
        (bound.kind === "lease"
          ? line.kind === "lease" && bound.alias === line.alias
          : line.kind === "worktree" && bound.host === line.host && bound.path === line.path),
    );
    if (binding === undefined) return line;
    const run = runsByChat.get(binding.conversationId);
    const piece = run?.piece;
    const onPiece =
      piece !== undefined &&
      piece.branch === line.branch &&
      (piece.repo === undefined || piece.repo === line.repo);
    const helperOnPiece =
      onPiece &&
      run?.helpers.some(
        ({ branch, running }) => running && (branch === undefined || branch === line.branch),
      );
    return {
      ...line,
      holder: { conversationId: binding.conversationId },
      ...(run?.running || helperOnPiece ? { writes: line.branch } : {}),
    };
  });
  return {
    at: observed.readAt,
    lines,
    unobserved: observed.hosts.filter(({ answered }) => !answered).map(({ host }) => host),
  };
}
