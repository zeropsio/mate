/**
 * A Mate's Voice page (Mate settings › Voice): the OpenAI key its voice runs on. The key goes to
 * the Mate's own server once, which tries it at OpenAI and keeps it where only the computer's root
 * reads it; the page learns only whose it is and its last four characters. Who can reach the key
 * and its spend limit are said on the page, never only in a hover.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useId, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Loading } from "~/components/ui/loading";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import { type MateVoice, useVoiceKey } from "~/zerops/voice/useMateVoice";
import {
  SPOKEN_LANGUAGES,
  spokenLanguageChoice,
  voiceRefusalWords,
} from "~/zerops/voice/voice.logic";

/** Where an OpenAI organization sets its monthly budget. */
export const OPENAI_LIMITS_URL = "https://platform.openai.com/settings/organization/limits";

export interface MateVoicePageViewProps {
  readonly mateName: string;
  /** `null` while the Mate's server has not answered. */
  readonly state: MateVoice;
  /** The person runs the Mate: they may add, replace or remove the key. */
  readonly writable: boolean;
  /** Resolves with the failure's words, or null once the key was taken. */
  readonly onSave: (key: string) => Promise<string | null>;
  readonly onRemove: () => Promise<string | null>;
  /** Keeps what the person speaks, one of `SPOKEN_LANGUAGES`. */
  readonly onLanguage: (language: string) => Promise<string | null>;
  /** Opens the form at once (the design flow's state). */
  readonly initialEditing?: boolean;
}

export function MateVoicePageView({
  mateName,
  state,
  writable,
  onSave,
  onRemove,
  onLanguage,
  initialEditing = false,
}: MateVoicePageViewProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [typed, setTyped] = useState("");
  const [working, setWorking] = useState<"saving" | "removing" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keyId = useId();
  const languageId = useId();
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
        {key?.mine && writable && !editing ? (
          <div className="flex min-w-0 items-center justify-between gap-3">
            <Label htmlFor={languageId}>You speak</Label>
            <Select
              onValueChange={(value) => {
                setError(null);
                if (value !== null) void onLanguage(value).then(setError);
              }}
              items={SPOKEN_LANGUAGES}
              value={spokenLanguageChoice(key.language)}
            >
              <SelectTrigger className="w-auto" id={languageId} size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {SPOKEN_LANGUAGES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        ) : null}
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
  const voice = useVoiceKey(environmentId, mateName);
  return (
    <MateVoicePageView
      mateName={mateName}
      onLanguage={voice.speak}
      onRemove={voice.remove}
      onSave={voice.save}
      state={voice.state}
      writable={writable}
    />
  );
}
