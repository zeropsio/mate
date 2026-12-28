/**
 * What a step printed, from its one owner: the line its row holds, what its server keeps of the
 * whole (`threads.callOutput`), and what it prints while it runs. The rows draw what this answers.
 */
import type { CallPrinted } from "@t3tools/contracts";
import { useMemo } from "react";

import { accountMemory } from "~/zerops/accountMemory";
import type { WorkStep } from "~/zerops/runSteps/steps";
import { threadFileWritesCommands } from "../../state/threadFileWritesCommands";
import { useAtomCommand } from "../../state/use-atom-command";
import { type FoldedPrint, foldedPrint, printedWhole, readablePrint } from "./callOutput.logic";
import { usePanelDraws } from "./conversationWatch";
import { runningOutput, stepOutput, type StepOutput } from "./opens.logic";
import { type AskedRecords, type CallRecordMemory, useCallRecords } from "./useCallRecords";
import { useEngineLiveOutput, useEnginePrints } from "./useEngineLiveMessage";

/** What each call printed, by thread and call. */
const PRINTED_KEPT = 200;
const printed: CallRecordMemory<CallPrinted> = accountMemory(PRINTED_KEPT);

export interface StepPrints {
  /** What the step opens onto, in order. */
  readonly outputs: ReadonlyArray<StepOutput>;
  readonly running: boolean;
  /** It still runs, and has printed something. */
  readonly prints: boolean;
  readonly asked: AskedRecords<CallPrinted>;
}

/** What a step opens onto, its calls' prints asked once the row is `wanted`. */
export function useStepPrints(step: WorkStep, wanted: boolean): StepPrints {
  const running = step.state === "running";
  const call = running && step.kind === "command" ? step.entries[0]?.toolCallId : undefined;
  const prints = useEnginePrints(call);
  const outputs = prints && call !== undefined ? [runningOutput(call)] : stepOutput(step);
  // A print may say what a file of the workspace says: asked by whoever may open those files.
  const readable = usePanelDraws({ kind: "file" });
  const ask = useAtomCommand(threadFileWritesCommands.callOutput, {
    label: "thread call output",
    reportFailure: false,
  });
  const callIds = outputs.flatMap(({ callId, lines }) =>
    callId === undefined || lines === undefined ? [] : [callId],
  );
  const asked = useCallRecords({
    memory: printed,
    callIds,
    wanted: wanted && readable && callIds.length > 0,
    ask: async (ref, toolCallIds) => {
      const result = await ask({
        environmentId: ref.environmentId,
        input: { threadId: ref.threadId, toolCallIds: [...toolCallIds] },
      });
      return result._tag === "Success"
        ? new Map(result.value.calls.map((each) => [each.toolCallId, each.printed]))
        : null;
    },
  });
  return { outputs, running, prints, asked: readable ? asked : WITHHELD };
}

const WITHHELD: AskedRecords<CallPrinted> = { state: "read", byCall: new Map() };

interface CallPrint {
  readonly text: string;
  /** Its end, after the lines its server didn't keep. */
  readonly end: CallPrinted["end"];
  /** Too long to stand whole in the log: its start and its end, and the press between them. */
  readonly folded: FoldedPrint | null;
  /** All that is held of it, as Copy copies it. */
  readonly copied: string;
  /** The lines past the one shown, while they are not here. */
  readonly missing: {
    readonly lines: number;
    /** They are being read; the ask failed, and `again` asks once more; or this person may not read them. */
    readonly state: "reading" | "failed" | "withheld";
    readonly again: (() => void) | null;
  } | null;
}

/** One output of a step as it stands now: the whole once its server answered, its live end until then. */
export function useCallPrint(
  { callId, lines, text }: StepOutput,
  { asked, running }: StepPrints,
  /** The characters a row of its well holds. */
  rowChars: number,
): CallPrint {
  const answer =
    callId !== undefined && asked.state === "read" ? asked.byCall.get(callId) : undefined;
  // What it printed as it ran stands until its server answers with the whole.
  const live = useEngineLiveOutput(answer === undefined ? callId : undefined);
  const print = useMemo(() => {
    const shown = readablePrint(answer ?? { text: live ?? text });
    return {
      text: shown.printed.text,
      end: shown.printed.end,
      // While its command runs its newest lines are what is read. Over, it folds where it stands:
      // what lands in the log is what was there.
      folded: running ? null : foldedPrint(shown, rowChars),
      copied: printedWhole(shown.printed),
    };
  }, [answer, live, rowChars, running, text]);
  const here = lines === undefined || live !== null || answer !== undefined;
  return {
    ...print,
    missing: here
      ? null
      : {
          lines: Math.max(0, lines - 1),
          state: asked.state === "read" ? "withheld" : asked.state,
          again: asked.state === "failed" ? asked.again : null,
        },
  };
}
