/** High-frequency terminal input retains its existing serial/latest session dispatch. */
import { WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import type { EnvironmentRegistry } from "../../../connection/registry.ts";
import type { EnvironmentRpcInput } from "../../../rpc/client.ts";
import {
  createAtomCommandScheduler,
  createEnvironmentCommand,
  createEnvironmentRpcCommand,
} from "../../../state/runtime.ts";
import { writeTerminal } from "../../../state/terminal.ts";
export function makeTerminalInputCommands<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const resizeScheduler = createAtomCommandScheduler();
  return {
    write: createEnvironmentCommand(runtime, {
      label: "mate:terminal:write",
      execute: (
        input: EnvironmentRpcInput<typeof WS_METHODS.terminalWrite>,
        _registry,
        environmentId,
      ) => writeTerminal(environmentId, input),
    }),
    resize: createEnvironmentRpcCommand(runtime, {
      label: "mate:terminal:resize",
      tag: WS_METHODS.terminalResize,
      scheduler: resizeScheduler,
      concurrency: {
        mode: "latest",
        key: (target) =>
          JSON.stringify([
            target.environmentId,
            target.input.threadId,
            target.input.terminalId ?? null,
          ]),
      },
    }),
  };
}
