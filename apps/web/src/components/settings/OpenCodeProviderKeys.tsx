import { Failure } from "~/components/ui/failure";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import {
  defaultOpenCodeInstance,
  OPENCODE_KEY_PROVIDERS,
  openCodeFreeModelSelected,
  openCodeFreeModelSelection,
  openCodeInstanceEdit,
  openCodeKeyChange,
  openCodeKeyIsSet,
  type OpenCodeKeyProvider,
} from "@t3tools/shared/openCodeKeyProviders";
import { useId, useState } from "react";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useZeropsEnvironmentProject } from "~/zerops/useZeropsEnvironmentProject";

import { useEnvironmentSettings, useSettingsEdit } from "../../hooks/useSettings";
import { useEnvironment } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Row } from "../ui/row";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";

import type { AgentChange } from "./providerInstanceChange.logic";
import { keyWriteHeld, type KeyWrite } from "./openCodeKeyWrite.logic";
import { failureWords } from "@t3tools/shared/failureWords";

/**
 * How OpenCode runs, each one line: its free models, chosen or not, and the model providers it
 * signs in to with an API key — its name and whether a key is set, never the key — with a way to
 * add, replace or remove it. The key goes to the server once, as a secret variable of the default
 * OpenCode instance; the server keeps it in its secret store and restarts OpenCode with it, and
 * sends back only that one is set.
 */
export function OpenCodeProviderKeys({
  environmentId,
  readOnly,
  configuredRows = false,
  disabled = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly readOnly: boolean;
  readonly configuredRows?: boolean;
  readonly disabled?: boolean;
}) {
  const settings = useEnvironmentSettings(environmentId);
  const providers = useEnvironment(environmentId)?.serverConfig?.providers;
  const project = useZeropsEnvironmentProject(environmentId);
  const signIn = useMateSignIn(project?.projectId);
  const instance = defaultOpenCodeInstance(settings);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: false,
    reportDefect: false,
  });
  const editSettings = useSettingsEdit(environmentId);
  if (instance === undefined) return null;
  const refusal = (result: AtomCommandResult<unknown, unknown>, refused: string) =>
    result._tag !== "Failure" || isAtomCommandInterrupted(result)
      ? null
      : failureWords(squashAtomCommandFailure(result), refused);
  const choose = async (
    defaultModelSelection: typeof settings.defaultModelSelection,
    refused: string,
  ) =>
    refusal(
      await updateSettings({ environmentId, input: { patch: { defaultModelSelection } } }),
      refused,
    );
  const changeInstance = async (change: AgentChange) =>
    refusal(
      await editSettings({ providerInstance: openCodeInstanceEdit(change) }),
      "The key could not be saved.",
    );
  const chosen = openCodeFreeModelSelected(providers, settings.defaultModelSelection);
  const free = chosen ? settings.defaultModelSelection : openCodeFreeModelSelection(providers);
  // Whether the choice signs the Mate in is the Mate's own answer, which the row and the Mates tab
  // read too; an environment with no Mate has no sign-in for it to stand in for.
  const signsIn = project === undefined || (signIn.kind === "without-sign-in" && signIn.agentReady);
  return (
    <div className="grid gap-2" data-opencode-provider-keys>
      {configuredRows || free === null || free === undefined ? null : (
        <OpenCodeFreeModelsRow
          chosen={chosen}
          signsIn={signsIn}
          modelName={
            providers
              ?.find((provider) => provider.instanceId === free.instanceId)
              ?.models.find((model) => model.slug === free.model)?.name ?? free.model
          }
          onChoose={() => choose(free, "The free models could not be chosen.")}
          onStop={() => choose(null, "The free models could not be stopped.")}
          readOnly={readOnly}
        />
      )}
      {OPENCODE_KEY_PROVIDERS.filter(
        (provider) => !configuredRows || openCodeKeyIsSet(instance, provider),
      ).map((provider) => (
        <OpenCodeProviderKeyRow
          key={provider.id}
          provider={provider}
          keySet={openCodeKeyIsSet(instance, provider)}
          readOnly={readOnly}
          configuredRow={configuredRows}
          disabled={disabled}
          onSave={(key) => changeInstance(openCodeKeyChange(provider, key))}
          onRemove={() => changeInstance(openCodeKeyChange(provider, null))}
        />
      ))}
    </div>
  );
}

/**
 * OpenCode's free models: chosen, one is the Mate's default model (`openCodeFreeModelSelection`),
 * in use once the Mate says it signs it in (`signsIn`) and starts its conversations on it;
 * stopped, the Mate has no default model again.
 */
function OpenCodeFreeModelsRow({
  chosen,
  signsIn,
  modelName,
  readOnly,
  onChoose,
  onStop,
}: {
  readonly chosen: boolean;
  /** The Mate's answer: it runs without a sign-in (`mateSignInStanding`). */
  readonly signsIn: boolean;
  readonly modelName: string;
  readonly readOnly: boolean;
  /** Resolves with the failure's words, or null once the server took the write. */
  readonly onChoose: () => Promise<string | null>;
  readonly onStop: () => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  // What the person just asked for, held until the settings say it, as a key row holds it.
  const [expected, setExpected] = useState<boolean | null>(null);
  if (expected !== null && chosen === expected) setExpected(null);
  const shownChosen = expected ?? chosen;
  const run = (want: boolean, request: () => Promise<string | null>) => {
    setError(null);
    setExpected(want);
    void request().then((failure) => {
      if (failure === null) return;
      setExpected(null);
      setError(failure);
    });
  };
  return (
    <div className="grid gap-1" data-opencode-free data-free-chosen={shownChosen}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="min-w-0 text-caption leading-4">
          <span className="font-medium text-foreground">Free models</span>
          <span className="text-muted-foreground">
            {" · "}
            {shownChosen ? (signsIn ? "in use" : "waiting for OpenCode") : "no key"}
          </span>
        </p>
        {readOnly ? null : shownChosen ? (
          <Button
            disabled={expected !== null}
            onClick={() => {
              run(false, onStop);
            }}
            size="sm"
            variant="ghost"
          >
            Stop using
          </Button>
        ) : (
          <Button
            disabled={expected !== null}
            onClick={() => {
              run(true, onChoose);
            }}
            size="sm"
            variant="secondary"
          >
            Use free models
          </Button>
        )}
      </div>
      <Text render={<p />} variant="note">
        {shownChosen
          ? signsIn
            ? `New conversations start on ${modelName}. Nothing is billed.`
            : `New conversations start on ${modelName} once OpenCode answers. Nothing is billed.`
          : `Runs OpenCode on its free models, ${modelName} first. Nothing is billed.`}
      </Text>
      {error === null ? null : <Failure cause={error} role="alert" size="line" />}
    </div>
  );
}

export function OpenCodeProviderKeyRow({
  provider,
  keySet,
  readOnly,
  onSave,
  onRemove,
  configuredRow = false,
  disabled = false,
}: {
  readonly provider: OpenCodeKeyProvider;
  readonly keySet: boolean;
  readonly readOnly: boolean;
  /** Resolves with the failure's words, or null once the server took the write. */
  readonly onSave: (key: string) => Promise<string | null>;
  readonly onRemove: () => Promise<string | null>;
  readonly configuredRow?: boolean;
  readonly disabled?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  // What the person just asked for, held until the settings say it: the line never flips back
  // to the old state between the server's answer and its settings arriving.
  const [expected, setExpected] = useState<KeyWrite | null>(null);
  const keyId = useId();
  // Once the server took it and the settings say it, nothing is held (adjusted while rendering).
  if (expected !== null && keyWriteHeld(expected, keySet) === null) setExpected(null);
  const shownSet = expected?.set ?? keySet;
  const pending = expected !== null;

  const run = (want: boolean, request: () => Promise<string | null>) => {
    setError(null);
    setExpected({ set: want, answered: false });
    void request().then((failure) => {
      if (failure === null) {
        if (want) setKey("");
        setExpected((write) => (write === null ? null : { ...write, answered: true }));
        return;
      }
      setExpected(null);
      setError(failure);
      // A key the server didn't take opens again in its field, to be fixed and not pasted anew.
      if (want) setEditing(true);
    });
  };

  if (configuredRow) {
    return (
      <Row
        className="ms-11"
        size="sm"
        controlStays
        title={`${provider.name} key`}
        line={error ?? undefined}
        lineWraps
        control={
          readOnly ? undefined : (
            <Button
              disabled={disabled || pending}
              onClick={() => {
                void askConfirm({
                  title: `Remove the ${provider.name} key from OpenCode?`,
                  confirm: "Remove key",
                  tone: "destructive",
                }).then((confirmed) => {
                  if (confirmed) run(false, onRemove);
                });
              }}
              size="sm"
              variant="ghost"
            >
              Remove…
            </Button>
          )
        }
      />
    );
  }

  if (editing && !readOnly) {
    return (
      <form
        className="grid gap-2"
        data-opencode-key-form={provider.id}
        onSubmit={(event) => {
          event.preventDefault();
          if (key.trim().length === 0) return;
          const typed = key;
          setEditing(false);
          run(true, () => onSave(typed));
        }}
      >
        <Label htmlFor={keyId}>{provider.name} API key</Label>
        <Input
          autoComplete="off"
          autoFocus
          id={keyId}
          onChange={(event) => {
            setKey(event.target.value);
          }}
          spellCheck={false}
          type="password"
          value={key}
        />
        {error === null ? null : <Failure cause={error} role="alert" size="line" />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            onClick={() => {
              setEditing(false);
              setKey("");
              setError(null);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            Cancel
          </Button>
          <Button disabled={key.trim().length === 0} size="sm" type="submit" variant="primary">
            Save key
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="grid gap-1" data-opencode-key={provider.id} data-key-set={shownSet}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="min-w-0 text-caption leading-4">
          <span className="font-medium text-foreground">{provider.name}</span>
          <span className="text-muted-foreground">
            {" · "}
            {pending
              ? expected.set
                ? "saving key…"
                : "removing key…"
              : shownSet
                ? "key set"
                : "no key"}
          </span>
        </p>
        {readOnly ? null : (
          <div className="flex shrink-0 gap-1.5">
            {shownSet ? (
              <>
                <Button
                  disabled={pending}
                  onClick={() => {
                    setEditing(true);
                  }}
                  size="sm"
                  variant="ghost"
                >
                  Replace
                </Button>
                <Button
                  disabled={pending}
                  onClick={() => {
                    run(false, onRemove);
                  }}
                  size="sm"
                  variant="ghost"
                >
                  Remove key
                </Button>
              </>
            ) : (
              <Button
                disabled={pending}
                onClick={() => {
                  setEditing(true);
                }}
                size="sm"
                variant="secondary"
              >
                Add key
              </Button>
            )}
          </div>
        )}
      </div>
      {shownSet ? null : (
        <Text render={<p />} variant="note">
          Runs OpenCode on {provider.models}, billed to your key.
        </Text>
      )}
      {error === null ? null : <Failure cause={error} role="alert" size="line" />}
    </div>
  );
}
