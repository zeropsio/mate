/**
 * A Mate's Voice page (Mate settings › Voice): the OpenAI key its voice runs on. The key goes to
 * the Mate's own server once, which tries it at OpenAI and keeps it where only the computer's root
 * reads it; the page learns only whose it is and its last four characters. Who can reach the key
 * and its spend limit are said on the page, never only in a hover.
 */
import type { EnvironmentId, VoiceState } from "@t3tools/contracts";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { failureWords } from "@t3tools/shared/failureWords";
import { useId, useState } from "react";

import { useVoiceState } from "~/components/chat/ComposerVoice";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";
import { voiceRefusalWords } from "~/zerops/voice/voice.logic";

/** Where an OpenAI organization sets its monthly budget. */
export const OPENAI_LIMITS_URL = "https://platform.openai.com/settings/organization/limits";

/** The Voice row's line on the Mate's page. */
export function voiceRowLine(state: VoiceState | null): string | undefined {
  if (state === null) return undefined;
  if (state.key === null) return "Off";
  if (state.key.refused !== undefined) return "Key refused";
  return state.key.mine ? "On · your key" : "On · another person's key";
}

export interface MateVoicePageViewProps {
  readonly mateName: string;
  /** `null` while the Mate's server has not answered. */
  readonly state: VoiceState | null;
  /** The person runs the Mate: they may add, replace or remove the key. */
  readonly writable: boolean;
  /** Resolves with the failure's words, or null once the key was taken. */
  readonly onSave: (key: string) => Promise<string | null>;
  readonly onRemove: () => Promise<string | null>;
  /** Opens the form at once (the design flow's state). */
  readonly initialEditing?: boolean;
}

export function MateVoicePageView({
  mateName,
  state,
  writable,
  onSave,
  onRemove,
  initialEditing = false,
}: MateVoicePageViewProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [typed, setTyped] = useState("");
  const [working, setWorking] = useState<"saving" | "removing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keyId = useId();
  const key = state?.key ?? null;
  const run = (kind: "saving" | "removing", request: () => Promise<string | null>) => {
    setError(null);
    setWorking(kind);
    void request().then((failure) => {
      setWorking(null);
      setError(failure);
    });
  };

  return (
    <div className="grid gap-4" data-mate-voice-page="">
      <Text render={<p />} variant="description">
        Talk with {mateName}: dictate a message, or press {mateName}'s face by the message box to
        talk and hear its answers. Voice runs on your own OpenAI API key.
      </Text>
      <Card size="md">
        {state === null ? (
          <Loading label="Reading voice" shape="line" />
        ) : editing && writable ? (
          <form
            className="grid gap-2"
            data-mate-voice-key-form=""
            onSubmit={(event) => {
              event.preventDefault();
              const value = typed.trim();
              if (value.length === 0) return;
              setEditing(false);
              setTyped("");
              run("saving", () => onSave(value));
            }}
          >
            <Label htmlFor={keyId}>OpenAI API key</Label>
            <Input
              autoComplete="off"
              autoFocus
              id={keyId}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="sk-…"
              spellCheck={false}
              type="password"
              value={typed}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                onClick={() => {
                  setEditing(false);
                  setTyped("");
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button
                disabled={typed.trim().length === 0}
                size="sm"
                type="submit"
                variant="primary"
              >
                Save key
              </Button>
            </div>
          </form>
        ) : (
          <div
            className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5"
            data-mate-voice-key={key === null ? "none" : key.mine ? "mine" : "other"}
          >
            <p className="min-w-0 text-caption leading-4">
              <span className="font-medium text-foreground">OpenAI key</span>
              <span className="text-muted-foreground">
                {" · "}
                {working === "saving"
                  ? "checking it with OpenAI…"
                  : working === "removing"
                    ? "removing…"
                    : key === null
                      ? "none yet"
                      : `added by ${key.mine ? "you" : "another person"} · ends ${key.hint}`}
              </span>
            </p>
            {!writable ? null : (
              <div className="flex shrink-0 gap-1.5">
                {key === null ? (
                  <Button
                    disabled={working !== null}
                    onClick={() => setEditing(true)}
                    size="sm"
                    variant="secondary"
                  >
                    Add key
                  </Button>
                ) : (
                  <>
                    <Button
                      disabled={working !== null}
                      onClick={() => setEditing(true)}
                      size="sm"
                      variant="ghost"
                    >
                      {key.mine ? "Replace" : "Use your key"}
                    </Button>
                    <Button
                      disabled={working !== null}
                      onClick={() => {
                        void askConfirm({
                          title: `Remove the OpenAI key from ${mateName}?`,
                          description: "Voice stops here until someone adds a key again.",
                          confirm: "Remove key",
                          tone: "destructive",
                        }).then((confirmed) => {
                          if (confirmed) run("removing", onRemove);
                        });
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      Remove key
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {key?.refused === undefined ? null : (
          <Failure cause={voiceRefusalWords(key.refused, mateName)} role="alert" size="line" />
        )}
        {error === null ? null : <Failure cause={error} role="alert" size="line" />}
        {key !== null && !key.mine ? (
          <Text render={<p />} variant="note">
            Only the person who added it can talk with {mateName} on it.
          </Text>
        ) : null}
      </Card>
      <div className="grid gap-2" data-mate-voice-notes="">
        <Text render={<p />} variant="note">
          Anyone who can open {mateName}'s computer can read the key. Use one with its own spend
          limit:{" "}
          <InlineButton render={<a href={OPENAI_LIMITS_URL} rel="noreferrer" target="_blank" />}>
            OpenAI limits ↗
          </InlineButton>
        </Text>
        <Text render={<p />} variant="note">
          Your voice and what {mateName} says aloud go to OpenAI, billed to the key. Mate keeps no
          audio; what is said is written into the conversation.
        </Text>
        <Text render={<p />} variant="note">
          The key is removed when {mateName} goes to someone else or you no longer have its project.
        </Text>
      </div>
    </div>
  );
}

/** The page wired to the Mate's own server. */
export function MateVoicePage({
  environmentId,
  mateName,
  writable,
}: {
  readonly environmentId: EnvironmentId;
  readonly mateName: string;
  readonly writable: boolean;
}) {
  const state = useVoiceState(environmentId);
  const setKey = useAtomCommand(voiceEnvironment.setKey, {
    reportFailure: false,
    reportDefect: false,
  });
  const removeKey = useAtomCommand(voiceEnvironment.removeKey, {
    reportFailure: false,
    reportDefect: false,
  });
  const failure = (result: Awaited<ReturnType<typeof setKey>>, fallback: string) => {
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return null;
    const cause = squashAtomCommandFailure(result);
    const refusal =
      typeof cause === "object" && cause !== null && "refusal" in cause
        ? (cause as { readonly refusal: Parameters<typeof voiceRefusalWords>[0] }).refusal
        : undefined;
    if (refusal === undefined) return failureWords(cause, fallback);
    // Said while adding it: the key was never in use here, so "no longer" would be untrue.
    if (refusal === "key-refused")
      return "OpenAI did not accept this key. Check it was copied whole.";
    return voiceRefusalWords(refusal, mateName);
  };
  return (
    <MateVoicePageView
      mateName={mateName}
      onRemove={async () =>
        failure(await removeKey({ environmentId, input: {} }), "The key could not be removed.")
      }
      onSave={async (key) =>
        failure(await setKey({ environmentId, input: { key } }), "The key could not be saved.")
      }
      state={state}
      writable={writable}
    />
  );
}
