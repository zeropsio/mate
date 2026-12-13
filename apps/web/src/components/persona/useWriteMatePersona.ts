import { RegistryContext } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, MatePersona, ServerSettings } from "@t3tools/contracts";
import { useContext } from "react";

import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  mateLeads,
  personaSettingsWrite,
  samePersona,
  writtenPersonaWrite,
  type MateName,
} from "./PersonaPanel.logic";
import { failureWords } from "@t3tools/shared/failureWords";

export type PersonaWrite = (persona: MatePersona | null) => Promise<string | null>;
type PersonaText = { readonly name: string; readonly instructions: string };
export type WrittenPersonaWrite = (written: PersonaText | null) => Promise<string | null>;

/** The command and settings stream have no shared position. Wait for the stream to show the write. */
const ECHO_WAIT_MS = 10_000;

/** Sends one settings write and resolves once the Mate's settings show it, or with why not. */
function useSettingsWrite(environmentId: EnvironmentId, mate: MateName) {
  const registry = useContext(RegistryContext);
  const settings = serverEnvironment.settingsValueAtom(environmentId);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  return async (
    plan: (current: ServerSettings | null) => {
      readonly input: Parameters<typeof updateSettings>[0]["input"];
      readonly reflects: (shown: ServerSettings) => boolean;
    },
  ): Promise<string | null> => {
    const { input, reflects } = plan(registry.get(settings));
    const result = await updateSettings({ environmentId, input });
    if (isAtomCommandInterrupted(result)) return null;
    if (result._tag === "Failure") {
      const failure = squashAtomCommandFailure(result);
      return failureWords(failure, `${mateLeads(mate)} did not answer.`);
    }
    const shown = (current: ServerSettings | null) => current !== null && reflects(current);
    if (shown(registry.get(settings))) return null;
    return new Promise((resolve) => {
      const unsubscribe = registry.subscribe(settings, (current) => {
        if (shown(current)) settle(null);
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

export function useWriteMatePersona(environmentId: EnvironmentId, mate: MateName): PersonaWrite {
  const send = useSettingsWrite(environmentId, mate);
  return (persona) =>
    send((current) => ({
      input: personaSettingsWrite(persona, current),
      reflects: (shown) => samePersona(persona, shown.persona),
    }));
}

/** Keeps or deletes the Mate's written persona; the persona in use follows only while it is that text. */
export function useWriteWrittenPersona(
  environmentId: EnvironmentId,
  mate: MateName,
): WrittenPersonaWrite {
  const send = useSettingsWrite(environmentId, mate);
  const text = (value: PersonaText | null | undefined) =>
    value == null ? null : { name: value.name, instructions: value.instructions };
  return (written) =>
    send((current) => {
      const input = writtenPersonaWrite(written, current);
      const kept = "personaPatch" in input ? input.personaPatch.writtenPersona : undefined;
      const persona = "patch" in input ? input.patch.persona : input.personaPatch.persona;
      return {
        input,
        reflects: (shown) =>
          (kept === undefined || samePersona(text(kept), text(shown.writtenPersona))) &&
          (persona === undefined || samePersona(persona, shown.persona)),
      };
    });
}
