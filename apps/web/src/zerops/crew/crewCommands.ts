/** Crew presses dispatch intents; file editors share the account's sampled crew-home read. */
import { mateActionCommand, mateFeedAtom, readMateFeed } from "@t3tools/client-runtime/data";
import type { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import { createRuntimeCommand, mateCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { connectionAtomRuntime } from "~/connection/runtime";
/** A crew's home files. */
export const crewFilesAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((crewId: string) =>
    mateFeedAtom({ family: "mateCrewFiles", environmentId, input: { crewId } }),
  ),
);

/** A crew feed's input: `""` reads the crew the Mate shows (the one at work, else its first that stands). */
const crewInputOf = (crewId: string): Record<string, string> => (crewId === "" ? {} : { crewId });
function createCrewCommandAtoms<R, E>(runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>) {
  return {
    command: mateCommand(mateActionCommand(runtime, "crewCommand")),
    filesGet: createRuntimeCommand(runtime, {
      label: "mate:crew:files:get",
      execute: (
        target: { readonly environmentId: EnvironmentId; readonly crewId: string },
        registry,
      ) =>
        readMateFeed(registry, {
          family: "mateCrewFiles",
          environmentId: target.environmentId,
          input: { crewId: target.crewId },
        }),
    }),
    filesPut: mateCommand(mateActionCommand(runtime, "crewFilesPut")),
    /** One crew's snapshot, read through its feed at a press: which Board task it holds, and how. */
    snapshot: createRuntimeCommand(runtime, {
      label: "mate:crew:snapshot",
      execute: (
        target: { readonly environmentId: EnvironmentId; readonly crewId: string },
        registry,
      ) =>
        readMateFeed(registry, {
          family: "mateCrew",
          environmentId: target.environmentId,
          input: crewInputOf(target.crewId),
        }),
    }),
    /** A crewmate's finished work past the engine crew's board, a page at a time. */
    taskPage: mateActionCommand(runtime, "crewTaskPage"),
  };
}
export const crewCommands = createCrewCommandAtoms(connectionAtomRuntime);
