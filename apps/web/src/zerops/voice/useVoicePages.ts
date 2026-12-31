/**
 * What the Voice pages of You and Organization, the Mate's voice row and Usage › Voice show: whose
 * keys stand, who asks, how a Mate sounds, and what the month's calls came to as HQ counted them
 * (mate-hq `spec/voice.md`). The month and its days are UTC, as OpenAI bills them.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  madeUsageRead,
  type MadeUsageRead,
  voiceUsageRead,
  type VoiceUsageRead,
} from "@t3tools/client-runtime/data";
import { DEFAULT_VOICE_SOUND, type EnvironmentId } from "@t3tools/contracts";
import { dayWords } from "@t3tools/shared/dateWords";
import { enumerateDays } from "@t3tools/shared/usageFormat";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo } from "react";

import { useUpdateEnvironmentSettings } from "~/hooks/useSettings";
import { serverEnvironment } from "~/state/server";
import { useAccountOrgId } from "~/zerops/accountData";
import { useMateScreenLease } from "~/zerops/accountEnvironments";
import { useSettingsReadHost } from "~/zerops/accountSettingsReads";
import { rowFace } from "~/zerops/mateRowFallback";
import { useOwnChief } from "~/zerops/ownChief";
import { useZeropsSession, useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useMateRows } from "~/zerops/useMateRows";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { mateEnvironmentOf } from "~/zerops/useZeropsMates";
import { useAccountStoreForAdapters } from "~/zerops/ZeropsAccountData";

import type { MadeUsageRow } from "~/zerops/made/madeUsage.logic";

import { useMateBuildsCalls, useMateHeard, useVoicePresses, useVoiceStanding } from "./useVoice";
import { checkEnds } from "./voice.logic";
import { voicePayer, voiceTrouble } from "./voiceStanding";
import { type VoiceMonth, voiceMonth } from "./voiceUsage.logic";

/** You › Voice; `at` is `null` while HQ has not said. `chief`: the own Chief, once it may be called. */
export function useYourVoice() {
  const at = useVoiceStanding();
  const presses = useVoicePresses();
  const several = useZeropsSession().organizations.length > 1;
  const project = useOwnChief() ?? null;
  const chief = useAtomValue(mateEnvironmentOf(project ?? ""));
  const heard = at !== null && voicePayer(at.standing) !== null;
  const troubled = at !== null && checkEnds(voiceTrouble(at.standing));
  const { checkAgain } = presses;
  useEffect(() => {
    if (troubled) checkAgain();
  }, [checkAgain, troubled]);
  // Its sound stands on the Chief itself, which this page is the one to reach.
  useMateScreenLease(heard ? project : null);
  return { at, presses, several, chief: heard ? chief : undefined };
}

/** Whether Organization › Voice is the viewer's to set, and in which organization. */
export function useVoiceOrganization() {
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  return organization === null
    ? null
    : { name: organization.name, admin: roleAtLeast(organization.roleCode, "ADMIN") };
}

/** Organization › Voice and pictures, for its Owners and Admins: who asks for a key. */
export function useOrganizationVoice() {
  const { items } = useNeedsYou();
  const asking = (kind: "voice-ask" | "pictures-ask") =>
    items.flatMap((item) => (item.kind === kind ? [item.person?.called ?? "Somebody"] : []));
  return { voice: asking("voice-ask"), pictures: asking("pictures-ask") };
}

/** How a Mate sounds in its person's calls; `null` while it cannot be called, is from before them or did not say. */
export function useMateSound(environmentId: EnvironmentId) {
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const update = useUpdateEnvironmentSettings(environmentId);
  const heard = useMateHeard(environmentId);
  const builds = useMateBuildsCalls(environmentId);
  return settings === null || !heard || !builds
    ? null
    : {
        sound: settings.voiceSound ?? DEFAULT_VOICE_SOUND,
        pick: (voiceSound: NonNullable<typeof settings.voiceSound>) => update({ voiceSound }),
      };
}

const READING = Atom.make<VoiceUsageRead>({ state: "reading" });

function useMonthRead(wanted: boolean) {
  const today = new Date(useNowMs(wanted)).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("voiceUsage");
  const store = useAccountStoreForAdapters();
  const at = useMemo(() => (orgId === null ? null : { orgId, month }), [month, orgId]);
  useEffect(() => {
    if (wanted && host !== null && at !== null) return host.demand(at);
  }, [at, host, wanted]);
  const read = useAtomValue(
    !wanted || store === null || at === null ? READING : store.data.project(voiceUsageRead, at),
  );
  const refresh = useCallback(() => {
    if (host !== null && at !== null) host.again(at);
  }, [at, host]);
  return { read, refresh, today };
}

export type VoiceUsageShown =
  | { readonly state: "reading" }
  | { readonly state: "failed"; readonly words: string }
  | { readonly state: "known"; readonly month: VoiceMonth };

/** Usage › Voice this month, and who its rows are about. */
export function useVoiceUsage(wanted: boolean) {
  const { read, refresh, today } = useMonthRead(wanted);
  const organization = useZeropsSessionOptional()?.activeOrganization;
  const called = usePersonNames(organization?.id);
  const people = useHqPersonNames(organization?.id);
  const mates = useMateRows();
  const shown: VoiceUsageShown =
    read.state === "known"
      ? {
          state: "known",
          month: voiceMonth(read.usage, {
            organization: organization?.name ?? "Your organization",
            person: (userId) => called(userId) ?? "Somebody",
          }),
        }
      : read;
  return {
    shown,
    refresh,
    /** The month's name: "December". */
    name: dayWords(today, "month", "UTC"),
    days: useMemo(() => enumerateDays(`${today.slice(0, 7)}-01`, today), [today]),
    picture: (userId: string) => people.picture(userId) ?? null,
    /** A Mate's face by its row's key; a Chief, and one no longer in the list, is its mark. */
    face: (key: string) => {
      const { tint, shape } = rowFace(mates, key);
      const row = mates[key];
      return { tint, shape, mark: row === undefined || row.application === null };
    },
  };
}

const MADE_READING = Atom.make<MadeUsageRead>({ state: "reading" });

/** Usage › Pictures and videos this month, its rows named as the page says them. */
export function useMadeUsage(wanted: boolean) {
  const today = new Date(useNowMs(wanted)).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("madeUsage");
  const store = useAccountStoreForAdapters();
  const organization = useZeropsSessionOptional()?.activeOrganization;
  const called = usePersonNames(organization?.id);
  const at = useMemo(() => (orgId === null ? null : { orgId, month }), [month, orgId]);
  useEffect(() => {
    if (wanted && host !== null && at !== null) return host.demand(at);
  }, [at, host, wanted]);
  const read = useAtomValue(
    !wanted || store === null || at === null ? MADE_READING : store.data.project(madeUsageRead, at),
  );
  const refresh = useCallback(() => {
    if (host !== null && at !== null) host.again(at);
  }, [at, host]);
  const shown = useMemo(
    () =>
      read.state !== "known"
        ? read
        : {
            state: "known" as const,
            whole: read.usage.whole,
            rows: read.usage.rows.map((row): MadeUsageRow => ({
              day: row.day,
              payer: row.payer === "own" ? "own" : "organization",
              project: row.appName ?? "No project",
              mate: row.mate ?? "Chief",
              person: row.userId === null ? null : (called(row.userId) ?? "Somebody"),
              kind: row.kind,
              model: row.model,
              made: row.made,
              failed: row.failed,
              seconds: row.seconds,
              usd: row.usd,
            })),
          },
    [called, read],
  );
  return {
    shown,
    refresh,
    organization: organization?.name ?? "Your organization",
    name: dayWords(today, "month", "UTC"),
    days: useMemo(() => enumerateDays(`${today.slice(0, 7)}-01`, today), [today]),
  };
}
