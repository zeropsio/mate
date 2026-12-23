/**
 * *Runs on* on a crewmate's page: the composer's own model control and its popup, bound to the
 * crewmate's login, model and effort instead of a message's. Its agents are the logins the crewmate
 * may run on (a lead only those that host the crew tools), and the column beside the models holds
 * the model's effort alone: the access a message picks is the crew's for a crewmate.
 */
import { ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { useMemo } from "react";

import { deriveProviderInstanceEntries } from "../../../providerInstances";
import { ComposerEffortChoices } from "../../chat/ComposerModelControl";
import type { useAgentPickerPanel } from "../../chat/ModelListPanel";
import { ProviderModelPicker } from "../../chat/ProviderModelPicker";
import type { ModelEsque } from "../../chat/providerIconUtils";
import { crewEffortOptions } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";

import { crewLoginOptions, crewRunsOnChoice } from "./CrewEditors.logic";

export interface CrewmateRunsOnValue {
  readonly login: string;
  /** `null`: the login's default model. */
  readonly model: string | null;
  /** `null`: the model's default effort. */
  readonly effort: string | null;
}

export function CrewmateRunsOn({
  catalog,
  lead,
  value,
  onChange,
  agentPanel,
}: {
  /** The Mate's coding agents. */
  readonly catalog: ReadonlyArray<ServerProvider>;
  /** It leads: only logins whose agent hosts the crew tools. */
  readonly lead: boolean;
  readonly value: CrewmateRunsOnValue;
  readonly onChange: (next: CrewmateRunsOnValue) => void;
  /** An agent's panel where its models cannot be shown, as the composer's picker draws it. */
  readonly agentPanel?: ReturnType<typeof useAgentPickerPanel>;
}) {
  const entries = useMemo(() => {
    const offered = new Set(crewLoginOptions(catalog, lead).map((login) => login.id));
    return deriveProviderInstanceEntries(catalog).filter((entry) => offered.has(entry.instanceId));
  }, [catalog, lead]);
  const models = useMemo(
    () =>
      new Map<ProviderInstanceId, ReadonlyArray<ModelEsque>>(
        entries.map((entry) => [entry.instanceId, entry.models]),
      ),
    [entries],
  );
  const shown = crewRunsOnChoice(catalog, value);
  const efforts = crewEffortOptions(catalog, value.login, shown.model === "" ? null : shown.model);

  return (
    <ProviderModelPicker
      activeInstanceId={ProviderInstanceId.make(value.login)}
      composer={{
        traits: { descriptors: shown.descriptors, ultrathinkPromptControlled: false },
        choices: (
          <ComposerEffortChoices
            label={shown.descriptors[0]?.label ?? ""}
            onValueChange={(effort) =>
              // An effort is its model's: one picked on the login's default model names it too.
              onChange({ ...value, model: shown.model, effort })
            }
            options={efforts}
            value={shown.effort}
          />
        ),
        shortcuts: "",
      }}
      instanceEntries={entries}
      model={shown.model}
      modelOptionsByInstance={models}
      {...(agentPanel ? { agentPanels: agentPanel } : {})}
      onInstanceModelChange={(login, model) => {
        if (login === value.login && model === shown.model) return;
        onChange({ login, model, effort: null });
      }}
    />
  );
}
