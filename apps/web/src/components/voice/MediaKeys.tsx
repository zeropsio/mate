/**
 * Settings › Voice and pictures, the keys' half: each provider's key, what it pays for and what it
 * may spend a month (on the organisation's key also each person's share). One key per provider:
 * calls go to OpenAI only, videos to OpenRouter only. Only who gave a key widens what it pays for;
 * anybody who may remove it may narrow it. Its press asks HQ, which tries a key before it keeps it.
 */
import { type ReactNode, useState } from "react";

import { SettingsGroup, SettingsRow } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { DraftInput } from "~/components/ui/draft-input";
import { Failure } from "~/components/ui/failure";
import { Meter } from "~/components/ui/meter";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import {
  type KeyGiver,
  keyMakerOf,
  type MediaProvider,
  PROVIDER_NAMES,
  usdWords,
} from "~/zerops/made/madeStanding";
import type { VoiceWords } from "~/zerops/voice/voice.logic";

import { useVoiceKeyDraft, type VoiceKeyDraft, VoiceKeyField } from "./voiceFields";

/** What a key may pay for. */
export type KeyUse = "calls" | "pictures" | "videos";

const USES_BY_PROVIDER: Readonly<Record<MediaProvider, ReadonlyArray<KeyUse>>> = {
  openai: ["calls", "pictures"],
  openrouter: ["pictures", "videos"],
};

const USE_WORDS: Readonly<Record<KeyUse, string>> = {
  calls: "Calls",
  pictures: "Pictures",
  videos: "Videos",
};

export interface MediaKey {
  readonly giver: KeyGiver;
  /** When it was given, in words: `28 Dec`. */
  readonly on: string;
  readonly pays: ReadonlyArray<KeyUse>;
  /** What is wrong with it, in HQ's words; it stays the one used. */
  readonly trouble?: string;
  readonly month: { readonly spentUsd: number; readonly limitUsd: number };
  /** The organisation's key: what each person's Mates may spend of the month. */
  readonly personUsd?: number;
}

export interface MediaKeysProps {
  readonly whose: "organization" | "own";
  readonly organization: string;
  readonly keys: Partial<Record<MediaProvider, MediaKey>>;
  readonly onPays: (provider: MediaProvider, pays: ReadonlyArray<KeyUse>) => void;
  readonly onLimit: (provider: MediaProvider, limit: "month" | "person", usd: number) => void;
  readonly onSave: (provider: MediaProvider, key: string) => Promise<VoiceWords | null>;
  readonly onRemove: (provider: MediaProvider) => void;
  /** A design state's open form, and what is typed in it. */
  readonly formOpen?: { readonly provider: MediaProvider; readonly draft?: VoiceKeyDraft };
}

export function MediaKeys(props: MediaKeysProps) {
  return (
    <>
      {(["openrouter", "openai"] as const).map((provider) => (
        <ProviderKey
          key={provider}
          provider={provider}
          {...props}
          initialOpen={props.formOpen?.provider === provider ? props.formOpen : undefined}
        />
      ))}
    </>
  );
}

function ProviderKey({
  provider,
  whose,
  organization,
  keys,
  onPays,
  onLimit,
  onSave,
  onRemove,
  initialOpen,
}: MediaKeysProps & {
  readonly provider: MediaProvider;
  readonly initialOpen: MediaKeysProps["formOpen"];
}) {
  const key = keys[provider];
  const [open, setOpen] = useState(initialOpen !== undefined);
  const name = PROVIDER_NAMES[provider];
  const uses = USES_BY_PROVIDER[provider];
  const own = whose === "own";
  return (
    <SettingsGroup title={name}>
      <SettingsRow
        control={
          open ? undefined : key === undefined ? (
            <Button onClick={() => setOpen(true)} size="sm" variant="secondary">
              Add a key
            </Button>
          ) : (
            <span className="flex flex-wrap justify-end gap-1">
              <Button onClick={() => setOpen(true)} size="sm" variant="ghost">
                Replace
              </Button>
              <Button onClick={() => onRemove(provider)} size="sm" variant="ghost">
                Remove
              </Button>
            </span>
          )
        }
        description={
          key === undefined ? (
            "None"
          ) : key.trouble !== undefined ? (
            <Failure cause={key.trouble} size="line" />
          ) : key.giver.me ? (
            `You gave it on ${key.on}`
          ) : (
            `${key.giver.name} gave it on ${key.on}`
          )
        }
        title="Key"
      >
        {open ? (
          <KeyForm
            initial={initialOpen?.draft}
            onClose={() => setOpen(false)}
            onSave={(typed) => onSave(provider, typed)}
            provider={provider}
          />
        ) : null}
      </SettingsRow>
      {key === undefined ? null : (
        <>
          <SettingsRow
            control={
              <ToggleGroup
                aria-label={`What the ${name} key pays for`}
                multiple
                onValueChange={(value) =>
                  onPays(
                    provider,
                    uses.filter((use) => value.includes(use)),
                  )
                }
                value={[...key.pays]}
              >
                {uses.map((use) => (
                  <Toggle disabled={!key.giver.me && !key.pays.includes(use)} key={use} value={use}>
                    {USE_WORDS[use]}
                  </Toggle>
                ))}
              </ToggleGroup>
            }
            description={
              key.giver.me || uses.every((use) => key.pays.includes(use))
                ? undefined
                : `Only ${key.giver.name}, who gave it, can let it pay for more.`
            }
            title="Pays for"
          />
          <SettingsRow
            control={
              <LimitField
                before={
                  <>
                    <span className="flex w-32 max-sm:hidden">
                      <Meter
                        size="md"
                        tone={key.month.spentUsd >= key.month.limitUsd ? "danger" : "primary"}
                        value={key.month.spentUsd / key.month.limitUsd}
                      />
                    </span>
                    <Text className="ps-1 whitespace-nowrap" variant="meta">
                      {`${usdWords(key.month.spentUsd)} spent of $`}
                    </Text>
                  </>
                }
                label="Dollars a month"
                onCommit={(usd) => onLimit(provider, "month", usd)}
                usd={key.month.limitUsd}
              />
            }
            title="Each month"
          />
          {own || key.personUsd === undefined ? null : (
            <SettingsRow
              control={
                <LimitField
                  before={
                    <Text className="whitespace-nowrap" variant="meta">
                      $
                    </Text>
                  }
                  label="Dollars a person"
                  onCommit={(usd) => onLimit(provider, "person", usd)}
                  usd={key.personUsd}
                />
              }
              description={`Of the month’s, for each person’s Mates in ${organization}`}
              title="Each person"
            />
          )}
        </>
      )}
    </SettingsGroup>
  );
}

function LimitField({
  usd,
  label,
  before,
  onCommit,
}: {
  readonly usd: number;
  readonly label: string;
  readonly before: ReactNode;
  readonly onCommit: (usd: number) => void;
}) {
  return (
    <span className="flex items-center gap-2 max-sm:w-full">
      {before}
      <span className="w-20 max-sm:w-auto max-sm:min-w-16 max-sm:flex-1">
        <DraftInput
          aria-label={label}
          inputMode="decimal"
          onCommit={(next) => {
            const value = Number(next);
            if (Number.isFinite(value) && value >= 0) onCommit(value);
          }}
          size="sm"
          value={String(usd)}
        />
      </span>
    </span>
  );
}

function KeyForm({
  provider,
  initial,
  onSave,
  onClose,
}: {
  readonly provider: MediaProvider;
  readonly initial?: VoiceKeyDraft | undefined;
  readonly onSave: (key: string) => Promise<VoiceWords | null>;
  readonly onClose: () => void;
}) {
  const draft = useVoiceKeyDraft(initial);
  return (
    <form
      className="grid max-w-md gap-3 px-2.5 pt-1 pb-2"
      onSubmit={(event) => {
        event.preventDefault();
        void draft.save(onSave).then((taken) => {
          if (taken) onClose();
        });
      }}
    >
      <VoiceKeyField draft={draft} label="New key" maker={keyMakerOf(provider)} />
      <div className="flex gap-2">
        <Button
          disabled={draft.checking || draft.typed.trim().length === 0}
          size="sm"
          type="submit"
          variant="primary"
        >
          {draft.checking ? <Spinner className="size-3.5" /> : null}
          {draft.checking ? "Checking…" : "Save key"}
        </Button>
        <Button disabled={draft.checking} onClick={onClose} size="sm" type="button" variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
