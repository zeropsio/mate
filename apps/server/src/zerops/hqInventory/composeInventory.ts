import type { ConversationId } from "@t3tools/contracts";
import type { InventoryValue } from "@t3tools/shared/mateLink";

import type { ZcpInventory } from "../ZeropsCli.ts";

export interface InventoryBinding {
  readonly conversationId: ConversationId;
  readonly branch: string;
  readonly alias: string;
}

interface InventoryRun {
  readonly conversationId: ConversationId;
  readonly running: boolean;
  readonly helpersOnDraft: boolean;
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

type Line = InventoryValue["lines"][number];

export function composeInventory(
  observed: ZcpInventory,
  { bindings, runs, crew }: InventoryWriters,
): Pick<InventoryValue, "lines" | "unobserved"> {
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

    if (line.kind !== "lease") return line;
    const binding = bindings.find(
      (bound) => bound.alias === line.alias && bound.branch === line.branch,
    );
    if (binding === undefined) return line;
    const run = runsByChat.get(binding.conversationId);
    return {
      ...line,
      holder: { conversationId: binding.conversationId },
      ...(run?.running || run?.helpersOnDraft ? { writes: line.branch } : {}),
    };
  });
  return {
    lines,
    unobserved: observed.hosts.filter(({ answered }) => !answered).map(({ host }) => host),
  };
}
