/**
 * A Mate's Voice page (Mate settings › Advanced › Voice): the OpenAI key its calls run on, the language
 * its person speaks and the voice the Mate has. The key goes to the Mate's own server once, which tries it at OpenAI and keeps
 * it where only the computer's root reads it; the page learns only whose it is and its last four
 * characters. What it costs, what leaves for OpenAI and who can read the key stand on the page.
 */
import { type ReactNode, useId, useState } from "react";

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
import { useMateOwnerless } from "~/zerops/useMateClaim";
import { type MateVoiceState, useVoiceKey, useVoiceUnread } from "~/zerops/voice/useMateVoice";
import {
  keptKeyRefusedWords,
  OPENAI_KEYS_URL,
  type SpokenLanguage,
  SPOKEN_LANGUAGES,
  spokenLanguageGuess,
  VOICE_SOUNDS,
  type VoiceWords,
} from "~/zerops/voice/voice.logic";
import { VoiceSentence } from "~/components/zerops/VoiceSentence";

import { MatePageNotRead } from "./MatePageView";

export interface MateVoicePageViewProps {
  readonly mateName: string;
  /** `null` while the Mate's server has not answered. */
  readonly state: MateVoiceState | null;
  /** The person runs the Mate: they may add, replace or remove the key. */
  readonly writable: boolean;
  /** HQ names nobody the Mate's owner: nobody can add a key before someone owns it. */
  readonly ownerless?: boolean;
  /** Who added another person's key, where they are known. */
  readonly keyOwner?: string | undefined;
  /** Resolves with the failure's words, or null once the key was taken. */
  readonly onSave: (key: string, language: SpokenLanguage) => Promise<VoiceWords | null>;
  readonly onRemove: () => Promise<VoiceWords | null>;
  readonly onSpeech: ReturnType<typeof useVoiceKey>["speak"];
  /** The form as a design state shows it: typed, being checked or refused. */
  readonly initialForm?: {
    readonly typed: string;
    readonly checking?: boolean;
    readonly refused?: VoiceWords;
  };
}

function Pick<Value extends string>({
  id,
  name,
  choices,
  value,
  onPick,
  disabled = false,
}: {
  readonly id?: string;
  /** A row's control beside its words; a form's field has its own label. */
  readonly name?: string;
  readonly choices: ReadonlyArray<{ readonly value: Value; readonly label: ReactNode }>;
  readonly value: Value | null;
  readonly onPick: (value: Value) => void;
  readonly disabled?: boolean;
}) {
  const compact = name !== undefined;
  return (
    <Select
      disabled={disabled}
      items={choices}
      onValueChange={(next) => {
        if (next !== null) onPick(next);
      }}
      value={value}
    >
      <SelectTrigger
        aria-label={name}
        className={compact ? "w-auto" : undefined}
        id={id}
        size={compact ? "sm" : "default"}
      >
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectPopup align="end" alignItemWithTrigger={false}>
        {choices.map(({ value: choice, label }) => (
          <SelectItem key={choice} value={choice}>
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
          <Pick
            choices={SPOKEN_LANGUAGES}
            disabled={checking}
            id={languageId}
            onPick={setLanguage}
            value={language}
          />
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
  ownerless = false,
  keyOwner,
  onSave,
  onRemove,
  onSpeech,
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
        Voice runs on {owner}’s OpenAI key. Only {keyOwner ?? "they"} can call {mateName}.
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
      During a call your voice goes to OpenAI, outside the EU, and so do the conversation’s
      messages, results and questions, names from the project and how {mateName} is set to be.
      Passwords Mate recognises are hidden; one written another way can get through. Mate keeps none
      of the sound.
    </Text>
  );

  if (key === null) {
    return (
      <div className="grid gap-4" data-mate-voice-page="none">
        <Text render={<p />} variant="description">
          Talk with {mateName} instead of typing. It sends what you agree on and tells you how it
          goes. It runs on your own OpenAI key.
        </Text>
        {ownerless ? (
          <Text render={<p />} variant="note">
            {mateName} has no owner yet. Whoever signs in its coding agent owns it and can add a
            key.
          </Text>
        ) : writable ? (
          <>
            {leaves}
            <Card size="md">
              <KeyForm initial={initialForm} language={undefined} onSave={onSave} />
            </Card>
            <div className="grid gap-2">
              <Text render={<p />} variant="note">
                OpenAI bills your key $3 for an hour of a call, plus the model’s requests.
              </Text>
              {reach}
            </div>
          </>
        ) : (
          <Text render={<p />} variant="note">
            Only {mateName}’s owner can add one.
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
              <Pick
                choices={SPOKEN_LANGUAGES}
                disabled={!writable}
                name="Language you speak"
                onPick={(language) => {
                  setError(null);
                  void onSpeech({ language }).then(setError);
                }}
                value={key.language ?? null}
              />
            }
            line={
              key.language === undefined
                ? "Choose it, then you can call."
                : `${mateName} speaks it too.`
            }
            size="sm"
            title="Language you speak"
          />
          <Row
            control={
              <Pick
                choices={VOICE_SOUNDS}
                disabled={!writable}
                name={`${mateName}’s voice`}
                onPick={(sound) => {
                  setError(null);
                  void onSpeech({ sound }).then(setError);
                }}
                value={key.sound}
              />
            }
            line="Another one is heard from the next call."
            size="sm"
            title={`${mateName}’s voice`}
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
                          description: "You can’t call it until a key is added again.",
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
              line={`Added by you${key.hint === undefined ? "" : ` · ends ${key.hint}`} · $3 an hour plus the model’s requests`}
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
          cause={
            <VoiceSentence
              words={keptKeyRefusedWords({ refusal: key.refused, limit: key.limit }, mateName)}
            />
          }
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
  projectId,
  writable,
}: {
  readonly environmentId: Parameters<typeof useVoiceKey>[0];
  readonly mateName: string;
  readonly orgId: string | null;
  readonly projectId: string;
  readonly writable: boolean;
}) {
  const voice = useVoiceKey(environmentId, mateName, orgId);
  const unread = useVoiceUnread(environmentId);
  const ownerless = useMateOwnerless(orgId === null ? null : { orgId, projectId });
  if (unread) return <MatePageNotRead />;
  return (
    <MateVoicePageView
      keyOwner={voice.keyOwner}
      mateName={mateName}
      ownerless={ownerless}
      onSpeech={voice.speak}
      onRemove={voice.remove}
      onSave={voice.save}
      state={voice.state}
      writable={writable}
    />
  );
}
