/**
 * What the conversation's runs drew: a design's file this Mate's own agent changed (the designs'
 * service tells it apart from a person's write and a save taken in from git) belongs to every run
 * at work when the file was last written, with what became of it over the whole run. Two runs at
 * work then both drew it, since nothing tells them apart; a run not started yet or already ended
 * drew nothing then.
 *
 * @module engine/domain/decide.drew
 */
import { drewThen } from "@t3tools/contracts";

import type { Command } from "./command.ts";
import type { StepBuilder } from "./decide.step.ts";

export const agentDrew = (
  b: StepBuilder,
  command: Extract<Command, { readonly _tag: "AgentDrew" }>,
): void => {
  for (const run of Object.values(b.state.runs)) {
    if (run.startedAt === null || command.at < run.startedAt) continue;
    if (run.endedAt !== null && command.at > run.endedAt) continue;
    const { design, file } = command;
    const drawn = run.drew?.find((each) => each.design === design && each.file === file);
    const how = drawn?.how === undefined ? command.how : drewThen(drawn.how, command.how);
    if (drawn !== undefined && drawn.how === how) continue;
    b.emit({ _tag: "RunDrew", runId: run.id, design, file, how });
  }
};
