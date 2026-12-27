import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  isAtomCommandInterrupted,
  mapAtomCommandResult,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  KeybindingCommand,
  ProjectScript,
  ProjectScriptEdit,
} from "@t3tools/contracts";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import { resolveProjectScripts } from "@t3tools/shared/projectScripts";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import { useCallback } from "react";
import { isElectron } from "../env";
import { useSettingsEdit } from "../hooks/useSettingsEdit";
import type { EnvironmentPresentation } from "../state/environments";
import { decodeProjectScriptKeybindingRule } from "~/lib/projectScriptKeybindings";
import {
  buildProjectScript,
  commandForProjectScript,
  nextProjectScriptId,
  projectScriptIdFromCommand,
} from "~/projectScripts";
import { projectScriptKeybindingWrites } from "./ChatView.logic";
import type { NewProjectScriptInput } from "./ProjectScriptsControl";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";

/** Adding, changing and deleting the active project's actions, with their keybindings (`ConversationView`'s action editor). */
export function useProjectScriptEditing({
  environmentId,
  environmentById,
  allProjects,
  settings,
  activeProject,
  activeProjectScripts,
}: {
  environmentId: EnvironmentId;
  environmentById: Map<EnvironmentId, EnvironmentPresentation>;
  allProjects: ReadonlyArray<EnvironmentProject>;
  settings: UnifiedSettings;
  activeProject: EnvironmentProject | null;
  activeProjectScripts: ReadonlyArray<ProjectScript>;
}) {
  const editSettings = useSettingsEdit(environmentId);
  const persistProjectScripts = useCallback(
    async (input: {
      project: EnvironmentProject;
      edit: ProjectScriptEdit["edit"];
      keybinding?: string | null;
      keybindingCommand: KeybindingCommand | null;
    }): Promise<AtomCommandResult<void, unknown>> => {
      const keybindingRule = decodeProjectScriptKeybindingRule({
        keybinding: input.keybinding,
        command: input.keybindingCommand,
      });
      const scriptId =
        input.keybindingCommand === null
          ? null
          : projectScriptIdFromCommand(input.keybindingCommand);
      // Shortcuts are the desktop app's: the browser writes the action alone.
      const writes = !isElectron
        ? null
        : projectScriptKeybindingWrites({
            rule: keybindingRule,
            command: input.keybindingCommand,
            bound: environmentById.get(environmentId)?.serverConfig?.keybindings ?? [],
            retainedElsewhere:
              scriptId !== null &&
              allProjects.some(
                (other) =>
                  other.environmentId === environmentId &&
                  other.id !== input.project.id &&
                  resolveProjectScripts(settings, other).some((script) => script.id === scriptId),
              ),
          });
      return mapAtomCommandResult(
        await editSettings({
          projectScript: {
            projectId: input.project.id,
            projectScripts: input.project.scripts,
            edit: input.edit,
          },
          ...(writes !== null
            ? {
                keybindings: {
                  remove: writes.remove,
                  ...(writes.upsert === null ? {} : { upsert: writes.upsert }),
                },
              }
            : {}),
        }),
        () => undefined,
      );
    },
    [allProjects, editSettings, environmentById, environmentId, settings],
  );
  const saveProjectScript = useCallback(
    async (input: NewProjectScriptInput): Promise<AtomCommandResult<void, unknown>> => {
      if (!activeProject) {
        return AsyncResult.success(undefined);
      }
      const nextId = nextProjectScriptId(
        input.name,
        activeProjectScripts.map((script) => script.id),
      );
      return persistProjectScripts({
        project: activeProject,
        edit: { kind: "add", script: buildProjectScript(nextId, input) },
        keybinding: input.keybinding,
        keybindingCommand: commandForProjectScript(nextId),
      });
    },
    [activeProject, activeProjectScripts, persistProjectScripts],
  );
  const updateProjectScript = useCallback(
    async (
      scriptId: string,
      input: NewProjectScriptInput,
    ): Promise<AtomCommandResult<void, unknown>> => {
      if (!activeProject) {
        return AsyncResult.success(undefined);
      }
      const existingScript = activeProjectScripts.find((script) => script.id === scriptId);
      if (!existingScript) {
        return AsyncResult.failure(Cause.fail(new Error("Script not found.")));
      }

      return persistProjectScripts({
        project: activeProject,
        edit: { kind: "change", script: buildProjectScript(existingScript.id, input) },
        keybinding: input.keybinding,
        keybindingCommand: commandForProjectScript(scriptId),
      });
    },
    [activeProject, activeProjectScripts, persistProjectScripts],
  );
  const deleteProjectScript = useCallback(
    async (scriptId: string): Promise<AtomCommandResult<void, unknown>> => {
      if (!activeProject) {
        return AsyncResult.success(undefined);
      }
      const deletedName = activeProjectScripts.find((s) => s.id === scriptId)?.name;

      const result = await persistProjectScripts({
        project: activeProject,
        edit: { kind: "remove", scriptId },
        keybinding: null,
        keybindingCommand: commandForProjectScript(scriptId),
      });
      if (result._tag === "Success") {
        noticeDoor.add({
          type: "success",
          title: `Deleted action "${deletedName ?? "Unknown"}"`,
        });
      } else if (!isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Could not delete action",
            description: failureWords(error, "An unexpected error occurred."),
          }),
        );
      }
      return result;
    },
    [activeProject, activeProjectScripts, persistProjectScripts],
  );
  return { saveProjectScript, updateProjectScript, deleteProjectScript };
}
