/**
 * A Mate's Voice page (Mate settings › Voice): the OpenAI key its voice runs on and the language
 * its person speaks. The key goes to the Mate's own server once, which tries it at OpenAI and keeps
 * it where only the computer's root reads it; the page learns only whose it is and its last four
 * characters. What it costs, what leaves for OpenAI and who can read the key stand on the page.
 */
import { useId, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { List } from "~/components/ui/list";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { askConfirm } from "~/confirmDialog";
import { type MateVoiceState, useVoiceKey } from "~/zerops/voice/useMateVoice";
import {
  keptKeyRefusedWords,
  OPENAI_KEYS_URL,
  type SpokenLanguage,
  SPOKEN_LANGUAGES,
  spokenLanguageGuess,
  type VoiceWords,
} from "~/zerops/voice/voice.logic";
import { VoiceSentence } from "~/components/zerops/VoiceSentence";

export interface MateVoicePageViewProps {
  readonly mateName: string;
  /** `null` while the Mate's server has not answered. */
  readonly state: MateVoiceState | null;
  /** The person runs the Mate: they may add, replace or remove the key. */
  readonly writable: boolean;
  /** Who added another person's key, where they are known. */
  readonly keyOwner?: string | undefined;
  /** Resolves with the failure's words, or null once the key was taken. */
  readonly onSave: (key: string, language: SpokenLanguage) => Promise<VoiceWords | null>;
  readonly onRemove: () => Promise<VoiceWords | null>;
  readonly onLanguage: (language: SpokenLanguage) => Promise<VoiceWords | null>;
  /** The form as a design state shows it: typed, being checked or refused. */
  readonly initialForm?: {
    readonly typed: string;
    readonly checking?: boolean;
    readonly refused?: VoiceWords;
  };
}

function LanguagePick({
  id,
  value,
  onPick,
  disabled = false,
  compact = false,
}: {
  readonly id?: string;
  readonly value: SpokenLanguage | null;
  readonly onPick: (language: SpokenLanguage) => void;
  readonly disabled?: boolean;
  /** A row's control beside its words, not a form's field. */
  readonly compact?: boolean;
}) {
  return (
    <Select
      disabled={disabled}
      items={SPOKEN_LANGUAGES}
      onValueChange={(next) => {
        if (next !== null) onPick(next);
      }}
      value={value}
    >
      <SelectTrigger
        aria-label={compact ? "Language you speak" : undefined}
        className={compact ? "w-auto" : undefined}
        id={id}
        size={compact ? "sm" : "default"}
      >
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectPopup align="end" alignItemWithTrigger={false}>
        {SPOKEN_LANGUAGES.map(({ value: language, label }) => (
          <SelectItem key={language} value={language}>
            {label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/** The key and the language beside it; both are said before the key is tried. */
function KeyForm({
  language: chosen,
  initial,
  onSave,
  onClose,
}: {
  readonly language: SpokenLanguage | undefined;
  readonly initial: MateVoicePageViewProps["initialForm"];
  readonly onSave: MateVoicePageViewProps["onSave"];
  /** Replacing a key: back to the one kept. */
  readonly onClose?: () => void;
}) {
  const [typed, setTyped] = useState(initial?.typed ?? "");
  const [language, setLanguage] = useState(
    () => chosen ?? spokenLanguageGuess(navigator.languages),
  );
  const [checking, setChecking] = useState(initial?.checking ?? false);
  const [refused, setRefused] = useState<VoiceWords | null>(initial?.refused ?? null);
  const keyId = useId();
  const underId = useId();
  const languageId = useId();
  return (
    <form
      className="grid gap-3"
      data-mate-voice-key-form=""
      onSubmit={(event) => {
        event.preventDefault();
        const value = typed.trim();
        if (value.length === 0 || checking) return;
        setRefused(null);
        setChecking(true);
        void onSave(value, language).then((failure) => {
          setChecking(false);
          setRefused(failure);
          if (failure === null) onClose?.();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
        <div className="grid content-start gap-2">
          <Label htmlFor={keyId}>OpenAI key</Label>
          <Input
            aria-describedby={underId}
            aria-invalid={refused === null ? undefined : true}
            disabled={checking}
            id={keyId}
            onChange={(event) => {
              setTyped(event.target.value);
              setRefused(null);
            }}
            placeholder="sk-…"
            type="password"
            value={typed}
          />
          <div aria-live="polite" id={underId}>
            {refused === null ? (
              <Text render={<p />} variant="note">
                Create one at{" "}
                <InlineButton
                  render={<a href={OPENAI_KEYS_URL} rel="noreferrer" target="_blank" />}
                >
                  OpenAI ↗
                </InlineButton>{" "}
                and give it a monthly limit.
              </Text>
            ) : (
              <Failure cause={<VoiceSentence words={refused} />} size="line" />
            )}
          </div>
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={languageId}>Language you speak</Label>
          <LanguagePick disabled={checking} id={languageId} onPick={setLanguage} value={language} />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {onClose === undefined ? null : (
          <Button disabled={checking} onClick={onClose} size="sm" type="button" variant="ghost">
            Cancel
          </Button>
        )}
        <Button
          disabled={checking || typed.trim().length === 0}
          size="sm"
          type="submit"
          variant="primary"
        >
          {checking ? (
            <>
              <Spinner className="size-3.5" />
              Checking…
            </>
          ) : refused === null ? (
            "Save key"
          ) : (
            "Try again"
          )}
        </Button>
      </div>
    </form>
  );
}

export function MateVoicePageView({
  mateName,
  state,
  writable,
  keyOwner,
  onSave,
  onRemove,
  onLanguage,
  initialForm,
}: MateVoicePageViewProps) {
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<VoiceWords | null>(null);
  if (state === null) return <Loading label="Reading voice" shape="lines" />;
  const { key } = state;

  if (key !== null && !key.mine) {
    const owner = keyOwner ?? "another person";
    return (
      <Text data-mate-voice-page="other" render={<p />} variant="description">
        Voice runs on {owner}’s OpenAI key. Only {keyOwner ?? "they"} can dictate to {mateName}.
      </Text>
    );
  }

  const reach = (
    <Text render={<p />} variant="note">
      Whoever can open {mateName}’s computer can read the key. It is removed when {mateName} goes to
      someone else.
    </Text>
  );
  const leaves = (
    <Text render={<p />} variant="note">
      What you dictate goes to OpenAI, outside the EU, with names from the conversation and the
      project so they are spelled right. Mate keeps none of the sound.
    </Text>
  );

  if (key === null) {
    return (
      <div className="grid gap-4" data-mate-voice-page="none">
        <Text render={<p />} variant="description">
          Dictate to {mateName} instead of typing. It runs on your own OpenAI key.
        </Text>
        {writable ? (
          <>
            <Card size="md">
              <KeyForm initial={initialForm} language={undefined} onSave={onSave} />
            </Card>
            <div className="grid gap-2">
              <Text render={<p />} variant="note">
                OpenAI bills your key about 27 cents for an hour of dictation.
              </Text>
              {leaves}
              {reach}
            </div>
          </>
        ) : (
          <Text render={<p />} variant="note">
            Only the person who runs {mateName} can add one.
          </Text>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4" data-mate-voice-page="mine">
      <Card size="rows">
        <List>
          <Row
            control={
              <LanguagePick
                compact
                disabled={!writable}
                onPick={(language) => {
                  setError(null);
                  void onLanguage(language).then(setError);
                }}
                value={key.language ?? null}
              />
            }
            line={
              key.language === undefined
                ? "Choose it, then you can dictate."
                : "What you dictate is written down in it."
            }
            size="sm"
            title="Language you speak"
          />
          {replacing ? null : (
            <Row
              control={
                writable ? (
                  <span className="flex gap-1">
                    <Button
                      disabled={removing}
                      onClick={() => {
                        setError(null);
                        setReplacing(true);
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      Replace
                    </Button>
                    <Button
                      disabled={removing}
                      onClick={() => {
                        void askConfirm({
                          title: `Remove the OpenAI key from ${mateName}?`,
                          description: "Dictation stops here until a key is added again.",
                          confirm: "Remove key",
                          tone: "destructive",
                        }).then((confirmed) => {
                          if (!confirmed) return;
                          setError(null);
                          setRemoving(true);
                          void onRemove().then((failure) => {
                            setRemoving(false);
                            setError(failure);
                          });
                        });
                      }}
                      size="sm"
                      variant="ghost"
                    >
                      {removing ? "Removing…" : "Remove"}
                    </Button>
                  </span>
                ) : undefined
              }
              data-mate-voice-key=""
              line={`Added by you · ends ${key.hint} · about 27 cents an hour`}
              lineWraps
              size="sm"
              title="OpenAI key"
            />
          )}
        </List>
      </Card>
      {replacing ? (
        <Card size="md">
          <KeyForm
            initial={undefined}
            language={key.language}
            onClose={() => setReplacing(false)}
            onSave={onSave}
          />
        </Card>
      ) : key.refused === undefined ? null : (
        <Failure
          cause={<VoiceSentence words={keptKeyRefusedWords(key.refused, mateName)} />}
          size="line"
        />
      )}
      <div aria-live="polite" className="empty:hidden">
        {error === null ? null : <Failure cause={<VoiceSentence words={error} />} size="line" />}
      </div>
      <div className="grid gap-2">
        {leaves}
        {reach}
      </div>
    </div>
  );
}

/** The page wired to the Mate's own server. */
export function MateVoicePage({
  environmentId,
  mateName,
  orgId,
  writable,
}: {
  readonly environmentId: Parameters<typeof useVoiceKey>[0];
  readonly mateName: string;
  readonly orgId: string | null;
  readonly writable: boolean;
}) {
  const voice = useVoiceKey(environmentId, mateName, orgId);
  return (
    <MateVoicePageView
      keyOwner={voice.keyOwner}
      mateName={mateName}
      onLanguage={voice.speak}
      onRemove={voice.remove}
      onSave={voice.save}
      state={voice.state}
      writable={writable}
    />
  );
}
