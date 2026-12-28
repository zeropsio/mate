/**
 * The variables editors of this page, by Mate and coding agent. One outlives its section while
 * something in it is not saved, so leaving the coding agent or the settings loses nothing: a save
 * under way ends, what was typed meanwhile follows it, and what was refused is there on return.
 *
 * @module components/settings/providerEnvironmentEditors
 */
import {
  defaultProviderInstanceConfig,
  type EnvironmentId,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ServerSettings,
} from "@t3tools/contracts";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useHeldSettings } from "~/hooks/useSettings";

import { onAccountLifetimeClose } from "~/zerops/accountLifetime";

import { environmentBesideKeys } from "./openCodeKeys.logic";
import {
  type EnvironmentDoor,
  type EnvironmentEditor,
  makeEnvironmentEditor,
  type StoredEnvironment,
} from "./providerEnvironmentEditor.logic";

const editors = new Map<string, EnvironmentEditor>();
const onScreen = new Set<EnvironmentEditor>();

const askBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

/** Lets go of the editors with nothing to lose, and asks before leaving while one has. */
function sweep(): void {
  for (const [key, editor] of editors) {
    if (!onScreen.has(editor) && !editor.unsaved()) editors.delete(key);
  }
  if ([...editors.values()].some((editor) => editor.unsaved())) {
    window.addEventListener("beforeunload", askBeforeLeaving);
  } else {
    window.removeEventListener("beforeunload", askBeforeLeaving);
  }
}

onAccountLifetimeClose(() => {
  for (const editor of editors.values()) editor.drop();
  editors.clear();
  sweep();
});

/** The coding agent was reset or removed, so nothing typed for it is saved any more. */
export function dropEnvironmentEditor(key: string): void {
  editors.get(key)?.drop();
}

/** The editor of `key`, told what the settings say. */
export function useEnvironmentEditor(key: string, stored: StoredEnvironment) {
  const [editor] = useState(() => editors.get(key) ?? makeEnvironmentEditor(stored, () => sweep()));
  const state = useSyncExternalStore(editor.subscribe, editor.state);
  useEffect(() => {
    editors.set(key, editor);
    onScreen.add(editor);
    return () => {
      onScreen.delete(editor);
      sweep();
    };
  }, [editor, key]);
  useEffect(() => editor.arrived(stored), [editor, stored]);
  return { ...state, add: editor.add, edit: editor.edit, remove: editor.remove };
}

/** One coding agent's variables: the editor they are edited in, and its way to the Mate. */
export interface AgentVariables {
  readonly key: string;
  readonly door: EnvironmentDoor;
}

/** The variables of a Mate's coding agents. `refusedUnseen` says a refusal no editor shows. */
export function useAgentVariables(
  environmentId: EnvironmentId,
  refusedUnseen: (reason: string) => void,
) {
  const settings = useHeldSettings(environmentId);
  return ({
    instanceId,
    driver,
  }: {
    readonly instanceId: ProviderInstanceId;
    readonly driver: ProviderDriverKind;
  }): AgentVariables => {
    const storedIn = ({ providerInstances }: ServerSettings) =>
      environmentBesideKeys(
        instanceId,
        providerInstances[instanceId] ?? defaultProviderInstanceConfig(driver),
      );
    return {
      key: JSON.stringify([environmentId, instanceId]),
      door: {
        save: async (change) => {
          const answer = await settings.edit({
            providerInstance: { kind: "change", instanceId, driver, change },
          });
          return answer.kind === "saved"
            ? { kind: "saved", stored: storedIn(answer.settings) }
            : answer;
        },
        read: async () => {
          const read = await settings.read();
          return read === null ? null : storedIn(read);
        },
        pause: (attempt) =>
          new Promise((resolve) => setTimeout(resolve, Math.min(60_000, 1_000 * 2 ** attempt))),
        refusedUnseen,
      },
    };
  };
}
