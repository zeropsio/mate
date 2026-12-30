/** The fields voice is set with: a choice in a list, and an OpenAI key tried before it is kept. */
import { type ReactNode, type Ref, useId, useState } from "react";

import { InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Text } from "~/components/ui/text";
import { VoiceSentence } from "~/components/zerops/VoiceSentence";
import { OPENAI_KEYS_URL, type VoiceWords } from "~/zerops/voice/voice.logic";

export function VoicePick<Value extends string>({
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

/** The form as a design state shows it: typed, being checked or refused. */
export interface VoiceKeyDraft {
  readonly typed: string;
  readonly checking?: boolean;
  readonly refused?: VoiceWords;
}

/** A key typed, tried and refused or taken. `save` answers whether it was taken. */
export function useVoiceKeyDraft(initial?: VoiceKeyDraft) {
  const [typed, setTyped] = useState(initial?.typed ?? "");
  const [checking, setChecking] = useState(initial?.checking ?? false);
  const [refused, setRefused] = useState<VoiceWords | null>(initial?.refused ?? null);
  return {
    typed,
    checking,
    refused,
    type: (value: string) => {
      setTyped(value);
      setRefused(null);
    },
    save: async (send: (key: string) => Promise<VoiceWords | null>) => {
      const key = typed.trim();
      if (key.length === 0 || checking) return false;
      setRefused(null);
      setChecking(true);
      const failure = await send(key);
      setChecking(false);
      setRefused(failure);
      return failure === null;
    },
  };
}

/** Where a key is made: its provider's name, its keys page and how its keys begin. */
export interface KeyMaker {
  readonly name: string;
  readonly keys: string;
  readonly begins: string;
}

const OPENAI: KeyMaker = { name: "OpenAI", keys: OPENAI_KEYS_URL, begins: "sk-" };

/** A key's field, of OpenAI for calls or of the provider a picture key is on. */
export function VoiceKeyField({
  draft,
  inputRef,
  maker = OPENAI,
  label = `${maker.name} key`,
}: {
  readonly draft: Pick<
    ReturnType<typeof useVoiceKeyDraft>,
    "typed" | "checking" | "refused" | "type"
  >;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly maker?: KeyMaker;
  readonly label?: string;
}) {
  const keyId = useId();
  const underId = useId();
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={keyId}>{label}</Label>
      <Input
        aria-describedby={underId}
        aria-invalid={draft.refused === null ? undefined : true}
        autoComplete="off"
        disabled={draft.checking}
        id={keyId}
        onChange={(event) => draft.type(event.target.value)}
        placeholder={`${maker.begins}…`}
        ref={inputRef}
        type="password"
        value={draft.typed}
      />
      <div aria-live="polite" id={underId}>
        {draft.refused === null ? (
          <Text render={<p />} variant="note">
            Create one at{" "}
            <InlineButton render={<a href={maker.keys} rel="noreferrer" target="_blank" />}>
              {maker.name} ↗
            </InlineButton>{" "}
            and give it a monthly limit.
          </Text>
        ) : (
          <Failure cause={<VoiceSentence words={draft.refused} />} size="line" />
        )}
      </div>
    </div>
  );
}
