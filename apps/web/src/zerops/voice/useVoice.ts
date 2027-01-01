/**
 * Voice as its surfaces read it from HQ: whose key the person's calls run on and what is wrong with
 * it, their ask for the organization's, the language they speak, and what they may do about each.
 * Every failure comes back as the words to say.
 */
import { orgVoice, type OrgVoice, peopleOfMembers } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { HqError } from "@t3tools/client-runtime/zerops/hq";
import type { EnvironmentId } from "@t3tools/contracts";
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import type { HqMediaKey } from "@t3tools/shared/hqMediaKeys";
import { hqVoiceRefusal } from "@t3tools/shared/hqVoice";
import { roleAtLeast, ZEROPS_ACTIVE_MEMBER_STATUS } from "@t3tools/shared/zeropsRoles";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useHourClock } from "~/hooks/useHourClock";
import { noticeDoor } from "~/lib/notices";
import { useEnvironment } from "~/state/environments";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useOfficialHq } from "~/zerops/accountHq";
import { useOwnChief } from "~/zerops/ownChief";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useOrgRight } from "~/zerops/useHqOffers";
import { useMergingMembers } from "~/zerops/useAppMergers";
import {
  useHqProjectPerson,
  usePersonNames,
  zeropsMateOwnerOf,
} from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";

import {
  keyRefusedWords,
  type SpokenLanguage,
  spokenLanguageGuess,
  type VoiceTrouble,
  type VoiceWords,
} from "./voice.logic";
import type { VoiceAsk, VoiceStanding } from "./voiceStanding";

const UNREAD = Atom.make<OrgVoice | null>(null);

/** Voice as HQ says the person has it in the organization shown; `null` while HQ has not said. */
export function useHqVoice(): OrgVoice | null {
  return useProjection(orgVoice, useAccountOrgId(), UNREAD);
}

/** Whether the Mate builds a call's session for HQ; one from before has to update first. */
export function useMateBuildsCalls(environmentId: EnvironmentId): boolean {
  const mate = useEnvironment(environmentId)?.serverConfig?.environment;
  return mate === undefined || mate.capabilities.voiceSession === true;
}

/** Whether the person may call this Mate, once a key stands: it is their own, and HQ has voice. */
export function useMayCall(environmentId: EnvironmentId): boolean {
  const projectId = useKnownMate(environmentId)?.projectId;
  const owner = useHqProjectPerson(projectId ?? "")?.owner;
  const viewerId = useZeropsSessionOptional()?.user?.id;
  const chief = useOwnChief();
  const has = useHqVoice() !== null;
  if (!has || projectId === undefined) return false;
  return projectId === chief || zeropsMateOwnerOf(owner, viewerId)?.isViewer === true;
}

/** Whether the Mate sounds at all: only in its own person's calls, and those need a key. */
export function useMateHeard(environmentId: EnvironmentId): boolean {
  const mayCall = useMayCall(environmentId);
  const voice = useHqVoice();
  return mayCall && voice !== null && (voice.own ?? voice.shared) !== null;
}

/** Who can set the organization's key, where the member list does not say. */
const ADMINS = "Admins";

const troubleOf = (key: HqMediaKey): { readonly trouble?: VoiceTrouble } =>
  key.trouble === undefined ? {} : { trouble: key.trouble };

/** When they asked, as it reads after "You asked Ada". */
const askedWords = (at: string, clock: HourClock, now: number): string =>
  sameDay(at, now)
    ? `today at ${clockWords(at, "time", clock)}`
    : `on ${dayWords(at, "day")} at ${clockWords(at, "time", clock)}`;

/** What the browser says they speak, until they chose it. */
export const guessedLanguage = (): SpokenLanguage => spokenLanguageGuess(navigator.languages);

/**
 * Where the person stands with voice; `null` while HQ has not said. `namesTeam`: the surface names
 * who can set the organization's key, so the member list is read.
 */
export function useVoiceStanding(namesTeam = true): {
  readonly voice: OrgVoice;
  readonly standing: VoiceStanding;
  readonly ask: VoiceAsk | null;
  readonly language: SpokenLanguage;
} | null {
  const voice = useHqVoice();
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const admin = useOrgRight("structure");
  const nameOf = usePersonNames(organization?.id);
  const members = useMergingMembers(namesTeam);
  const clock = useHourClock();
  return useMemo(() => {
    if (voice === null || organization === null) return null;
    const active = members.members.filter(
      ({ status }) => status === undefined || status === ZEROPS_ACTIVE_MEMBER_STATUS,
    );
    const people = peopleOfMembers(members.members);
    const admins = active.flatMap(({ userId, roleCode }) => {
      const called = userId === undefined ? undefined : people.get(userId)?.called;
      return called !== undefined && roleAtLeast(roleCode, "ADMIN") ? [called] : [];
    });
    const { own, shared, ask } = voice;
    return {
      voice,
      standing: {
        organization: organization.name,
        admins: admins.length === 0 ? [ADMINS] : admins,
        admin,
        alone: active.length === 1,
        own:
          own === null
            ? null
            : {
                ...troubleOf(own),
                ...(own.movedFrom === undefined ? {} : { movedFrom: own.movedFrom }),
              },
        shared:
          shared === null
            ? null
            : {
                by: nameOf(shared.setBy) ?? "an admin",
                on: dayWords(shared.setAt, "day"),
                ...troubleOf(shared),
              },
      },
      ask:
        ask === null
          ? null
          : ask.notNow === undefined
            ? { state: "asked", at: askedWords(ask.at, clock, Date.now()) }
            : {
                state: "not-now",
                by: nameOf(ask.notNow.by) ?? "An admin",
                on: dayWords(ask.notNow.at, "day"),
              },
      language: voice.language ?? guessedLanguage(),
    };
  }, [admin, clock, members.members, nameOf, organization, voice]);
}

/** Why a key was not kept or a call not opened, in words. */
const refusedWords = (cause: unknown): VoiceWords => {
  const refusal = cause instanceof HqError ? hqVoiceRefusal(cause) : undefined;
  return refusal === undefined ? { text: zeropsErrorMessage(cause) } : keyRefusedWords(refusal);
};

/** What the person may do about voice in the organization shown. */
export function useVoicePresses() {
  const api = useOfficialHq()?.api ?? null;
  return useMemo(() => {
    /** A press with no field of its own to say that it failed. */
    const press = (title: string, does: () => Promise<void> | undefined) => () => {
      does()?.catch((cause: unknown) => {
        noticeDoor.add({ type: "error", title, description: zeropsErrorMessage(cause) });
      });
    };
    const saves = async (does: () => Promise<void> | undefined): Promise<VoiceWords | null> => {
      try {
        await (does() ?? Promise.reject(new Error("You aren’t signed in.")));
        return null;
      } catch (cause) {
        return refusedWords(cause);
      }
    };
    return {
      /** Keeps a key in place of the one `shown`: one given meanwhile stays; then what they speak. */
      saveOwn: (key: string, language: SpokenLanguage, shown: HqMediaKey | null) =>
        saves(async () => {
          if (api === null) throw new Error("You aren’t signed in.");
          await api.keepMediaKey("own", "openai", {
            key,
            pays: shown?.pays ?? ["calls"],
            seen: shown?.setAt ?? null,
          });
          await api.setVoiceLanguage(language);
        }),
      saveShared: (key: string, shown: HqMediaKey | null, language?: SpokenLanguage) =>
        saves(async () => {
          if (api === null) throw new Error("You aren’t signed in.");
          await api.keepMediaKey("organization", "openai", {
            key,
            pays: shown?.pays ?? ["calls"],
            seen: shown?.setAt ?? null,
          });
          if (language !== undefined) await api.setVoiceLanguage(language);
        }),
      /** Removes the key the person saw as they pressed: one given meanwhile stays. */
      removeOwn: (key: HqMediaKey | null) =>
        press("Your key wasn’t removed", () =>
          key === null ? undefined : api?.removeMediaKey("own", key.provider, key.setAt),
        )(),
      removeShared: (key: HqMediaKey | null) =>
        press("The key wasn’t removed", () =>
          key === null ? undefined : api?.removeMediaKey("organization", key.provider, key.setAt),
        )(),
      speak: (language: SpokenLanguage) =>
        press("The language wasn’t saved", () => api?.setVoiceLanguage(language))(),
      ask: press("Your ask wasn’t sent", () => api?.askForMedia("calls", true)),
      takeBack: press("Your ask wasn’t taken back", () => api?.askForMedia("calls", false)),
      notNow: press("Your answer wasn’t sent", () => api?.mediaNotNow()),
      /** Asks OpenAI again about the key: a limit may have been raised since. */
      checkAgain: () => void api?.checkMediaKey("own", "calls", "openai").catch(() => undefined),
      /** The same of the organization's key, whichever the admin calls on. */
      checkSharedAgain: () =>
        void api?.checkMediaKey("organization", "calls", "openai").catch(() => undefined),
    };
  }, [api]);
}
