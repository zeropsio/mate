import { RegistryContext } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, MatePersona, ServerSettings } from "@t3tools/contracts";
import { useContext } from "react";

import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { mateLeads, personaSettingsWrite, samePersona, type MateName } from "./PersonaPanel.logic";

export type PersonaWrite = (persona: MatePersona | null) => Promise<string | null>;

/** The command and settings stream have no shared position. Wait for the stream to show the write. */
const ECHO_WAIT_MS = 10_000;

export function useWriteMatePersona(environmentId: EnvironmentId, mate: MateName): PersonaWrite {
  const registry = useContext(RegistryContext);
  const settings = serverEnvironment.settingsValueAtom(environmentId);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  return async (persona) => {
    const result = await updateSettings({
      environmentId,
      input: personaSettingsWrite(persona, registry.get(settings)),
    });
    if (isAtomCommandInterrupted(result)) return null;
    if (result._tag === "Failure") {
      const failure = squashAtomCommandFailure(result);
      return failure instanceof Error ? failure.message : `${mateLeads(mate)} did not answer.`;
    }
    const reflects = (current: ServerSettings | null) =>
      current !== null && samePersona(persona, current.persona);
    if (reflects(registry.get(settings))) return null;
    return new Promise((resolve) => {
      const unsubscribe = registry.subscribe(settings, (current) => {
        if (reflects(current)) settle(null);
      });
      const deadline = setTimeout(
        () => settle(`${mateLeads(mate)} took it but hasn't shown it yet.`),
        ECHO_WAIT_MS,
      );
      function settle(failure: string | null) {
        unsubscribe();
        clearTimeout(deadline);
        resolve(failure);
      }
    });
  };
}
