import { createEnvironmentProjectAtoms } from "@t3tools/client-runtime/state/projects";
import { AsyncResult } from "effect/reactivity";
import { workspaceHostAtom, workspaceQuery } from "./workspace";
import {
  createAtomCommandScheduler,
  mateCommand,
  type AtomCommand,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  ProjectWriteFileInput,
  ProjectWriteFileResult,
} from "@t3tools/contracts";
import type { StreamFault } from "@t3tools/client-runtime/data";

import { environmentCatalog } from "../connection/catalog";
import { environmentSnapshotAtom } from "./shell";

const fileCommands = createAtomCommandScheduler();
const writeFile: AtomCommand<
  { readonly environmentId: EnvironmentId; readonly input: ProjectWriteFileInput },
  ProjectWriteFileResult,
  StreamFault
> = {
  label: "data:mate-write-file",
  run: (registry, target) =>
    fileCommands.schedule(
      registry,
      {
        mode: "serial",
        key: ({ environmentId, input }) =>
          JSON.stringify([environmentId, input.cwd, input.relativePath]),
      },
      target,
      () =>
        registry.get(workspaceHostAtom)?.writeFile(target) ??
        Promise.resolve(
          AsyncResult.fail<StreamFault, ProjectWriteFileResult>({
            outcome: "definitive-refusal",
            message: "Sign in before saving a file.",
          }),
        ),
    ),
};
export const projectEnvironment = {
  readFile: workspaceQuery("file"),
  listEntries: workspaceQuery("entries"),
  searchEntries: workspaceQuery("paths"),
  writeFile: mateCommand(writeFile),
};
/** Project content search, behind the ⇧⌘F dialog. */
export const projectContentSearch = workspaceQuery("contents");
export const environmentProjects = createEnvironmentProjectAtoms({
  catalogValueAtom: environmentCatalog.catalogValueAtom,
  snapshotAtom: environmentSnapshotAtom,
});
