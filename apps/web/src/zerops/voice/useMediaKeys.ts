/**
 * Settings › Voice and pictures, the keys' half, as HQ says them (`keys`): each provider's key of
 * the person or of the organization, who gave it, what it pays for and may spend, and the presses
 * that set them. Every failure comes back as the words to say.
 */
import { orgMediaKeys } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import type { MediaProvider } from "@t3tools/contracts";
import { dayWords } from "@t3tools/shared/dateWords";
import type { HqMediaKey, HqMediaKeys, MediaUse } from "@t3tools/shared/hqMediaKeys";
import { madeRefusalWords } from "@t3tools/shared/hqMade";
import { hqVoiceRefusal } from "@t3tools/shared/hqVoice";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import type { KeyUse, MediaKey, MediaKeysRead } from "./mediaKeys.logic";
import { askConfirm } from "~/confirmDialog";
import { noticeDoor } from "~/lib/notices";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOfficialHq } from "~/zerops/accountHq";
import { keyProviderWords, picturesKeyWords } from "~/zerops/made/madeStanding";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import {
  keyRefusedWords,
  keyTroubleWords,
  type VoiceTrouble,
  type VoiceWords,
} from "./voice.logic";

const UNREAD = Atom.make<HqMediaKeys | null>(null);

/** The person's keys and asks in the organization shown; `null` while HQ has not said. */
export function useHqMediaKeys(): HqMediaKeys | null {
  return useProjection(orgMediaKeys, useAccountOrgId(), UNREAD);
}

/** What a key a person gives first pays for: what its provider alone can. */
const FIRST_PAYS: Readonly<Record<MediaProvider, ReadonlyArray<KeyUse>>> = {
  openai: ["calls"],
  openrouter: ["pictures", "videos"],
};

const usesOf = (pays: HqMediaKey["pays"]): ReadonlyArray<KeyUse> =>
  pays.flatMap((use) => (typeof use === "string" ? [use] : []));

/** What is wrong with a kept key, by the provider that refuses it. */
function troubleWords(
  provider: MediaProvider,
  whose: "own" | "organization",
  trouble: VoiceTrouble,
): string {
  const key = whose === "own" ? "your key" : "the key";
  if (provider === "openai") return keyTroubleWords(key, trouble);
  return picturesKeyWords(key, trouble.reason === "no-credit" ? "no-credit" : "key-refused");
}

/** Why a key was not kept or changed, in words. */
const refusedWords = (cause: unknown): VoiceWords => {
  if (cause instanceof HqError) {
    const voice = hqVoiceRefusal(cause);
    if (voice !== undefined) return keyRefusedWords(voice);
    return {
      text: madeRefusalWords({ code: cause.code, reason: cause.reason ?? cause.code }, "picture"),
    };
  }
  return { text: zeropsErrorMessage(cause) };
};

/** One provider's keys of the person or of the organization, and the presses that set them. */
export function useMediaKeys(whose: "own" | "organization"): MediaKeysRead | null {
  const keys = useHqMediaKeys();
  const api = useOfficialHq()?.api ?? null;
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const viewer = useZeropsSessionOptional()?.user?.id ?? null;
  const nameOf = usePersonNames(organization?.id);
  return useMemo(() => {
    if (keys === null || organization === null) return null;
    const list = whose === "own" ? keys.own : keys.shared;
    const shown = (provider: MediaProvider) =>
      list.find((key) => key.provider === provider) ?? null;
    const byProvider: Partial<Record<MediaProvider, MediaKey>> = {};
    for (const key of list)
      byProvider[key.provider] = {
        giver: { name: nameOf(key.setBy) ?? "Somebody", me: key.setBy === viewer },
        on: dayWords(key.setAt, "day"),
        pays: usesOf(key.pays),
        ...(key.trouble === undefined
          ? {}
          : { trouble: troubleWords(key.provider, whose, key.trouble) }),
        month: {
          spentUsd: (whose === "own" ? key.spentUsd : (key.wholeUsd ?? key.spentUsd)) ?? 0,
          limitUsd: key.monthUsd ?? (whose === "own" ? 25 : 50),
        },
        ...(key.personUsd === undefined ? {} : { personUsd: key.personUsd }),
      };
    const failed = (title: string) => (cause: unknown) =>
      noticeDoor.add({ type: "error", title, description: refusedWords(cause).text });
    return {
      whose,
      organization: organization.name,
      keys: byProvider,
      onSave: async (provider, key) => {
        try {
          if (api === null) throw new Error("You aren’t signed in.");
          const was = shown(provider);
          await api.keepMediaKey(whose, provider, {
            key,
            pays:
              was === null ? FIRST_PAYS[provider] : (usesOf(was.pays) as ReadonlyArray<MediaUse>),
            seen: was?.setAt ?? null,
          });
          return null;
        } catch (cause) {
          return cause instanceof HqError && cause.reason === "key_provider"
            ? { text: keyProviderWords(key) }
            : refusedWords(cause);
        }
      },
      onPays: (provider, pays) => {
        const was = shown(provider);
        if (was === null || pays.length === 0) return;
        void api
          ?.changeMediaKey(whose, provider, { pays, setAt: was.setAt })
          .catch(failed("What the key pays for wasn’t changed"));
      },
      onLimit: (provider, limit, usd) => {
        const was = shown(provider);
        if (was === null) return;
        void api
          ?.changeMediaKey(whose, provider, {
            ...(limit === "month" ? { monthUsd: usd } : { personUsd: usd }),
            setAt: was.setAt,
          })
          .catch(failed("The limit wasn’t changed"));
      },
      onRemove: (provider) => {
        const was = shown(provider);
        if (was === null) return;
        void askConfirm({
          title: whose === "own" ? "Remove your key?" : `Remove ${organization.name}’s key?`,
          description: "Nothing is called or made on it any more.",
          confirm: "Remove",
          tone: "destructive",
        }).then((yes) => {
          if (yes)
            void api
              ?.removeMediaKey(whose, provider, was.setAt)
              .catch(failed("The key wasn’t removed"));
        });
      },
    } satisfies MediaKeysRead;
  }, [api, keys, nameOf, organization, viewer, whose]);
}
