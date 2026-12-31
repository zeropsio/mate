/**
 * Settings › Voice and pictures, the keys' half: one row per provider's key, with what it pays for
 * and what this month has cost, and one press that opens the rest inside the row. One key per
 * provider, and each use on one key at most: calls go to OpenAI only, videos to OpenRouter only,
 * and pictures given to one key leave the other. The limits hold pictures and videos, never calls,
 * so a key that pays for calls alone shows none. Only who gave a key widens what it pays for;
 * anybody who may remove it may narrow it. HQ tries a key before it keeps it.
 */
import { listWords } from "@t3tools/shared/listWords";
import { usdWords } from "@t3tools/shared/usageFormat";
import { type ReactNode, useState } from "react";

import { OpenAI, OpenRouterIcon } from "~/components/Icons";
import { IntegrationAction, Reveal } from "~/components/settings/IntegrationRow";
import { SettingsGroup, SettingsRow } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { DraftInput } from "~/components/ui/draft-input";
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import { LogoTile } from "~/components/ui/logo-tile";
import { Meter } from "~/components/ui/meter";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { keyMakerOf, PROVIDER_NAMES, type KeyProvider } from "~/zerops/made/madeStanding";
import type { KeyUse, MediaKey, MediaKeysRead } from "~/zerops/voice/mediaKeys.logic";
import type { VoiceWords } from "~/zerops/voice/voice.logic";

import { useVoiceKeyDraft, type VoiceKeyDraft, VoiceKeyField } from "./voiceFields";

export type { KeyUse, MediaKey };

export interface MediaKeysProps extends MediaKeysRead {
  /** What stands after what the keys are for: who asks for one, or whose key is used first. */
  readonly line?: string | undefined;
  /** A design state's open form, and what is typed in it. */
  readonly formOpen?: { readonly provider: KeyProvider; readonly draft?: VoiceKeyDraft };
  /** A design state's opened key. */
  readonly managing?: KeyProvider;
}

const PROVIDERS = ["openai", "openrouter"] as const;

const PROVIDER_MARKS: Readonly<Record<KeyProvider, ReactNode>> = {
  openai: <OpenAI />,
  openrouter: <OpenRouterIcon />,
};

const USES_BY_PROVIDER: Readonly<Record<KeyProvider, ReadonlyArray<KeyUse>>> = {
  openai: ["calls", "pictures"],
  openrouter: ["pictures", "videos"],
};

const USE_WORDS: Readonly<Record<KeyUse, string>> = {
  calls: "Calls",
  pictures: "Pictures",
  videos: "Videos",
};

/** `Pictures and videos`; a key whose last use moved to the other key pays for nothing. */
const usesWords = (uses: ReadonlyArray<KeyUse>): string => {
  if (uses.length === 0) return "Pays for nothing now";
  const words = listWords(uses.map((use) => USE_WORDS[use].toLowerCase()));
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Whether the limits hold anything the key pays for: OpenAI itself limits calls. */
const limited = (key: MediaKey): boolean => key.pays.some((use) => use !== "calls");

/** What a key gives, in the acts that spend it: the rows name the uses alone. */
const FOR_WORDS: Readonly<Record<MediaKeysRead["whose"], string>> = {
  own: "A key pays for your calls, and for the pictures and videos in your designs.",
  organization:
    "A key lets everyone talk with their Mates out loud, and make pictures and videos for designs.",
};

/** Whose key is used, where the organization has keys too. */
export const ownKeyFirstWords = (organization: string): string =>
  `It is used instead of ${organization}’s.`;

export function MediaKeys(props: MediaKeysProps) {
  const { whose, organization, line, formOpen, managing } = props;
  return (
    <SettingsGroup
      line={
        <>
          {FOR_WORDS[whose]}
          {line === undefined ? null : <span className="block">{line}</span>}
        </>
      }
      title={whose === "own" ? "Your own keys" : `Keys for everyone in ${organization}`}
    >
      {PROVIDERS.map((provider) => (
        <ProviderKey
          key={provider}
          provider={provider}
          {...props}
          draft={formOpen?.provider === provider ? formOpen.draft : undefined}
          initial={
            formOpen?.provider === provider ? "key" : managing === provider ? "manage" : "closed"
          }
        />
      ))}
    </SettingsGroup>
  );
}

type Opened = "closed" | "manage" | "key";

function ProviderKey({
  provider,
  keys,
  onPays,
  onLimit,
  onSave,
  onRemove,
  initial,
  draft,
}: MediaKeysProps & {
  readonly provider: KeyProvider;
  readonly initial: Opened;
  readonly draft: VoiceKeyDraft | undefined;
}) {
  const key = keys[provider];
  const [asked, setOpened] = useState<Opened>(initial);
  // Removed while it stood open, here or by somebody else: nothing is left to manage.
  const opened = asked === "manage" && key === undefined ? "closed" : asked;
  const uses = USES_BY_PROVIDER[provider];
  const elsewhere = PROVIDERS.find((other) => other !== provider && keys[other] !== undefined);
  return (
    <SettingsRow
      control={
        <span className="flex items-center gap-4">
          {key === undefined || !limited(key) ? null : <Spent month={key.month} />}
          {/* Close holds Manage's room, so what stands before it keeps its place. */}
          <span className="flex min-w-18 justify-end">
            <IntegrationAction
              closeWords={opened === "key" ? null : "Close"}
              onToggle={() =>
                setOpened(opened !== "closed" ? "closed" : key === undefined ? "key" : "manage")
              }
              open={opened !== "closed"}
            >
              {key === undefined ? "Add a key" : "Manage"}
            </IntegrationAction>
          </span>
        </span>
      }
      description={
        key === undefined ? (
          `For ${listWords(uses.map((use) => USE_WORDS[use].toLowerCase()))}`
        ) : key.trouble === undefined ? (
          usesWords(uses.filter((use) => key.pays.includes(use)))
        ) : (
          <Failure cause={key.trouble} size="line" />
        )
      }
      lead={<LogoTile>{PROVIDER_MARKS[provider]}</LogoTile>}
      title={PROVIDER_NAMES[provider]}
    >
      <Reveal open={opened !== "closed"}>
        {/* At the words' edge, past the tile; on a phone the row's whole width. */}
        <div className="ps-13.5 pe-2.5 pt-1 pb-3 max-sm:ps-2.5">
          {opened === "key" || key === undefined ? (
            <KeyForm
              initial={draft}
              onClose={() => setOpened(key === undefined ? "closed" : "manage")}
              onSave={(typed) => onSave(provider, typed)}
              onSaved={() => setOpened("closed")}
              provider={provider}
            />
          ) : (
            <KeyDetails
              mediaKey={key}
              onLimit={(limit, usd) => onLimit(provider, limit, usd)}
              onPays={(pays) => onPays(provider, pays)}
              onRemove={() => onRemove(provider)}
              onReplace={() => setOpened("key")}
              otherKey={
                elsewhere === undefined
                  ? undefined
                  : { name: PROVIDER_NAMES[elsewhere], pays: keys[elsewhere]?.pays ?? [] }
              }
              uses={uses}
            />
          )}
        </div>
      </Reveal>
    </SettingsRow>
  );
}

/** What the month has cost of its limit; on a phone the figures alone. */
function Spent({ month }: { readonly month: MediaKey["month"] }) {
  return (
    <span className="flex items-center gap-3 tabular-nums">
      <span className="flex w-24 max-sm:hidden">
        <Meter
          size="md"
          tone={month.spentUsd >= month.limitUsd ? "danger" : "primary"}
          value={month.spentUsd / month.limitUsd}
        />
      </span>
      <Text className="whitespace-nowrap" variant="meta">
        {`${usdWords(month.spentUsd)} of ${usdWords(month.limitUsd)}`}
        <span className="max-sm:hidden"> this month</span>
      </Text>
    </span>
  );
}

/** What Manage opens: what the key pays for, its limits, and who gave it. */
function KeyDetails({
  mediaKey,
  uses,
  otherKey,
  onPays,
  onLimit,
  onReplace,
  onRemove,
}: {
  readonly mediaKey: MediaKey;
  readonly uses: ReadonlyArray<KeyUse>;
  /** The other provider's key: a use ticked here leaves it. */
  readonly otherKey: { readonly name: string; readonly pays: ReadonlyArray<KeyUse> } | undefined;
  readonly onPays: (pays: ReadonlyArray<KeyUse>) => void;
  readonly onLimit: (limit: "month" | "person", usd: number) => void;
  readonly onReplace: () => void;
  readonly onRemove: () => void;
}) {
  const { giver, on, pays, month, personUsd } = mediaKey;
  const widens = giver.me || uses.every((use) => pays.includes(use));
  return (
    <div className="grid gap-3">
      <Detail
        name="Pays for"
        note={widens ? undefined : `Only ${giver.name}, who gave it, can let it pay for more.`}
      >
        <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {uses.map((use) => {
            const paid = pays.includes(use);
            return (
              <span className="flex items-center gap-2" key={use}>
                <Label>
                  <Checkbox
                    checked={paid}
                    // The last one stays: a key that pays for nothing is a key to remove.
                    disabled={paid ? pays.length === 1 : !giver.me}
                    onCheckedChange={(next) =>
                      onPays(uses.filter((each) => (each === use ? next : pays.includes(each))))
                    }
                  />
                  {USE_WORDS[use]}
                </Label>
                {!paid && otherKey?.pays.includes(use) === true ? (
                  <Text variant="meta">now on {otherKey.name}</Text>
                ) : null}
              </span>
            );
          })}
        </span>
      </Detail>
      {limited(mediaKey) ? (
        <>
          <Detail name="Monthly limit">
            <LimitField
              label="Monthly limit in dollars"
              onCommit={(usd) => onLimit("month", usd)}
              usd={month.limitUsd}
            />
          </Detail>
          {personUsd === undefined ? null : (
            <Detail name="Per person">
              <LimitField
                label="Each person’s monthly limit in dollars"
                onCommit={(usd) => onLimit("person", usd)}
                usd={personUsd}
              />
            </Detail>
          )}
        </>
      ) : null}
      <Detail name="Key">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Text variant="description">
            {giver.me ? `You gave it on ${on}` : `${giver.name} gave it on ${on}`}
          </Text>
          <span className="flex gap-1">
            <Button onClick={onReplace} size="sm" variant="ghost">
              Replace
            </Button>
            <Button onClick={onRemove} size="sm" variant="ghost">
              Remove
            </Button>
          </span>
        </span>
      </Detail>
    </div>
  );
}

/** One thing a key holds: its name in a column of its own, on a phone over it. */
function Detail({
  name,
  note,
  children,
}: {
  readonly name: string;
  readonly note?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 max-sm:grid-cols-1 max-sm:gap-y-1.5">
      <span className="flex h-7 items-center">
        <Text variant="description">{name}</Text>
      </span>
      <div>
        <div className="flex min-h-7 items-center">{children}</div>
        {note === undefined ? null : (
          <Text render={<p />} variant="note">
            {note}
          </Text>
        )}
      </div>
    </div>
  );
}

function LimitField({
  usd,
  label,
  onCommit,
}: {
  readonly usd: number;
  readonly label: string;
  readonly onCommit: (usd: number) => void;
}) {
  return (
    <span className="flex w-24">
      <InputGroup>
        <InputGroupAddon>$</InputGroupAddon>
        <DraftInput
          aria-label={label}
          inputMode="decimal"
          onCommit={(next) => {
            const value = Number(next);
            if (Number.isFinite(value) && value >= 0) onCommit(value);
          }}
          size="sm"
          unstyled
          value={String(usd)}
        />
      </InputGroup>
    </span>
  );
}

function KeyForm({
  provider,
  initial,
  onSave,
  onSaved,
  onClose,
}: {
  readonly provider: KeyProvider;
  readonly initial?: VoiceKeyDraft | undefined;
  readonly onSave: (key: string) => Promise<VoiceWords | null>;
  readonly onSaved: () => void;
  readonly onClose: () => void;
}) {
  const draft = useVoiceKeyDraft(initial);
  return (
    <form
      className="grid max-w-md gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void draft.save(onSave).then((taken) => {
          if (taken) onSaved();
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
