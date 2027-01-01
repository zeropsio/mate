/**
 * What Settings › Notifications shows and presses: this device's switch, the person's other devices,
 * the Mates that ring them in every organization they are in, and what an open Mate does about a chat
 * they are not looking at. HQ holds the first three (mate-hq `spec/bell.md`); a press resolves once
 * HQ has the change.
 */
import type { MateRowFacts } from "@t3tools/client-runtime/data/projections/mate";
import { CHIEF_NAME } from "@t3tools/client-runtime/zerops/chief";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import { useAtomValue } from "@effect/atom-react";
import { bellRead, type BellRead } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useClientSettings, useUpdateClientSettings } from "../hooks/useSettings";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  notificationMode,
  otherChatsNotice,
  unlockNotificationAudio,
} from "../threadNotifications";
import { accountHqApi, configuredHq, useOfficialHq } from "./accountHq";
import { inShell } from "../shell";
import { ringHere, ringHereAsAllowed, ringsNow, stopRingingHere, useRingsHere } from "./bellDevice";
import { deviceBell, ringHeard } from "./bellDevice.logic";
import { readBellMates, setBellMate, useBellMates } from "./bellMates";
import { bellAbility, handheld, ringer, type BellAbility } from "./bellRingers";
import { useTabShown } from "./browserSignals";
import { useNotificationPermission } from "./notificationPermission";
import { useMateRows } from "./useMateRows";
import { useOwnChief } from "./ownChief";
import { useZeropsSession } from "./ZeropsSessionProvider";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

export const NOT_TURNED_ON =
  "Notifications didn’t turn on. Check your connection and try again. If that doesn’t help, close Mate and open it again.";

/** `app` as the phone's Settings list it: the iPhone app's own name, or the web app's on the Home Screen. */
const blockedOnIPhone = (app: string) =>
  `In Settings, open Notifications, choose ${app} and turn on Allow Notifications.`;

export const BLOCKED_ON_IPHONE = blockedOnIPhone("Zerops Mate");

const READING = Atom.make<BellRead>({ state: "reading" });

/** Reads the person's devices that ring while the caller is drawn and `wanted`. */
export function useBellDemand(wanted: boolean) {
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("bell");
  const at = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  useEffect(() => {
    if (wanted && host !== null && at !== null) return host.demand(at);
  }, [host, at, wanted]);
  return { host, at };
}

function useBellDeviceRead(wanted: boolean) {
  const store = useAccountStoreForAdapters();
  const { host, at } = useBellDemand(wanted);
  const bell = useAtomValue(
    !wanted || store === null || at === null ? READING : store.data.project(bellRead, at),
  );
  const ringsHere = useRingsHere();
  const key = bell.state === "known" ? ringer().keyIn(bell.view) : null;
  const offered =
    !inShell() ||
    key !== null ||
    ringsHere !== null ||
    (bell.state === "failed" && bellAbility() !== "none");
  const permission = useNotificationPermission();
  const heard = ringHeard(
    ringsHere,
    inShell() ? null : permission,
    bell.state === "known" ? bell.view : undefined,
  );
  return { host, at, bell, ringsHere, key, offered, heard };
}

/**
 * Whether HQ's ring is heard here (`ringHeard`). HQ's list is read while this device is kept, and
 * again each time the page is shown: the person may have removed it in another place meanwhile.
 */
export function useRingHeardHere(): boolean {
  const kept = useRingsHere();
  const { host, at, heard } = useBellDeviceRead(kept !== null);
  const shown = useTabShown();
  const readFor = useRef(kept);
  useEffect(() => {
    if (!shown) readFor.current = null;
    if (!shown || kept === null || host === null || at === null || readFor.current === kept) return;
    readFor.current = kept;
    void host.readNow(at).catch(() => host.again(at));
  }, [at, host, kept, shown]);
  return heard;
}

export function useBellDeviceOffered(wanted: boolean) {
  return useBellDeviceRead(inShell() && wanted).offered;
}

/** This device's notifications as they stand now, and what they stand on. */
function useDeviceBell() {
  const read = useBellDeviceRead(true);
  const [ability, setAbility] = useState<BellAbility>(bellAbility);
  // Again each time the page is shown: only the device's settings take a refusal back.
  const shown = useTabShown();
  useEffect(() => {
    if (shown) void ringer().ability().then(setAbility);
  }, [shown]);
  const alerts = useClientSettings((settings) =>
    hasDesktopNotifications(settings.notificationMode),
  );
  const permission = useNotificationPermission();
  const heard = useRingHeardHere();
  const stands = deviceBell({
    ability,
    permission: typeof Notification === "undefined" ? null : permission,
    alerts,
    heard,
  });
  return { ...read, ...stands, ability, setAbility, alerts };
}

/** Whether this device's notifications are on, as its switch in Settings says. */
export const useBellOn = (): boolean => useDeviceBell().on;

/** This device's row, as `ThisDeviceView` draws it, and the person's other devices that ring. */
export function useBellDevices() {
  const api = useOfficialHq()?.api ?? null;
  const stands = useDeviceBell();
  const { host, at, bell, ringsHere, key, offered, ability, setAbility } = stands;
  const { alerts, byWindow, on, stopped } = stands;
  const read = useCallback(async () => {
    if (host !== null && at !== null) await host.readNow(at).catch(() => host.again(at));
  }, [host, at]);
  // Read again as this device is kept under another id: a load may have just told HQ of it.
  const ringsHereSeen = useRef(ringsHere);
  useEffect(() => {
    if (ringsHereSeen.current === ringsHere) return;
    ringsHereSeen.current = ringsHere;
    void read();
  }, [read, ringsHere]);
  const others =
    api === null || bell.state !== "known"
      ? []
      : bell.view.devices
          .filter(({ id }) => id !== ringsHere)
          .map(({ id, label, seenAt }) => ({
            id,
            label,
            seenAt,
            turnOff: async () => {
              await api.forgetBellDevice(id);
              await read();
            },
          }));

  const mode = useClientSettings((settings) => settings.notificationMode);
  const updateSettings = useUpdateClientSettings();
  const [turning, setTurning] = useState<"on" | "off" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const device = handheld();
  const own = inShell();
  const blocked =
    stopped === "blocked"
      ? device === null
        ? "Allow notifications for Mate in your browser’s site settings, then come back here."
        : blockedOnIPhone(own ? "Mate" : "Zerops Mate")
      : stopped === "unable"
        ? "This browser can’t receive notifications. Open Mate in another browser to turn them on."
        : null;

  const set = async (wanted: boolean) => {
    setTurning(wanted ? "on" : "off");
    setRefused(null);
    try {
      if (!wanted) {
        // First, so nothing turns this browser's alerts into HQ's ringing meanwhile (`useBellHere`).
        if (alerts)
          updateSettings({ notificationMode: notificationMode(false, hasNotificationSound(mode)) });
        if (api !== null) await stopRingingHere(api);
      } else if (byWindow) {
        if ((await Notification.requestPermission()) === "granted")
          updateSettings({ notificationMode: notificationMode(true, hasNotificationSound(mode)) });
      } else if (api !== null && key !== null) {
        if ((await ringHere(api, key)) === "failed") setRefused(NOT_TURNED_ON);
      }
      setAbility(await ringer().ability());
      await read();
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setTurning(null);
    }
  };

  return {
    handheld: device,
    here: offered
      ? {
          install: ability === "install",
          blocked,
          byWindow,
          disabled: !on && !byWindow && key === null,
          failure:
            refused ?? (bell.state === "failed" ? couldntRead("your devices", bell.words) : null),
          lone: bell.state === "known" && others.length === 0,
          on,
          onSet: (wanted: boolean) => void set(wanted),
          turning,
        }
      : null,
    others,
  };
}

/**
 * A Mate as its menu row names it, its application then itself ("Tea", "Mira"), and the person's
 * own Chief, which is every project's. HQ's list spells a Mate of an organization that is not open
 * as its project, then itself ("Tea - Mira").
 */
export function ringingMateName(
  row: Pick<MateRowFacts, "name" | "application"> | undefined,
  chief: boolean,
  listed: string,
): { readonly project: string; readonly mate: string | undefined } {
  if (chief) return { project: CHIEF_NAME, mate: "Every project" };
  if (row?.application?.name !== undefined)
    return { project: row.application.name, mate: row.name };
  const cut = listed.lastIndexOf(" - ");
  if (cut > 0) return { project: listed.slice(0, cut), mate: listed.slice(cut + 3) };
  return { project: listed === "" ? "Unnamed Mate" : listed, mate: undefined };
}

/** Every organization of the person that has something to say, read through its own HQ session. */
export function useRingingMates() {
  const { client, organizations } = useZeropsSession();
  const hq = configuredHq();
  const homes = useMemo(
    () =>
      organizations.flatMap(({ id, name }) => {
        const api = accountHqApi(client, id, hq);
        return api === null ? [] : [{ orgId: id, name, api }];
      }),
    [client, hq, organizations],
  );
  // Each time the tab is shown, for the person's word on another device.
  const shown = useTabShown();
  useEffect(() => {
    if (!shown) return;
    for (const { orgId, api } of homes) void readBellMates(orgId, api);
  }, [homes, shown]);
  const reads = useBellMates();
  const rows = useMateRows();
  const chief = useOwnChief();
  return homes.flatMap(({ orgId, name, api }) => {
    const known = reads[orgId];
    if (known !== undefined && known.failed === null && known.mates?.length === 0) return [];
    return [
      {
        orgId,
        name,
        reading: known === undefined,
        failure: known?.failed == null ? null : couldntRead("your Mates", known.failed),
        readAgain: () => void readBellMates(orgId, api),
        mates: (known?.mates ?? []).map(({ projectId, name: mateName, face, rings }) => ({
          projectId,
          ...ringingMateName(rows[projectId], projectId === chief, mateName),
          chief: projectId === chief,
          face,
          rings,
          setRings: (wanted: boolean) => setBellMate(orgId, api, projectId, wanted),
        })),
      },
    ];
  });
}

export type RingingOrganization = ReturnType<typeof useRingingMates>[number];

/** Whether HQ's ring is heard on this device. */
export function useBellHere(): boolean {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const updateSettings = useUpdateClientSettings();
  const hq = useOfficialHq();
  // Alerts of an open tab were this browser's own; allowed once, HQ rings here instead, closed too.
  useEffect(() => {
    if (hq === null || !hasDesktopNotifications(mode)) return;
    void ringHereAsAllowed(hq.api).then(
      (rings) => {
        if (rings)
          updateSettings({ notificationMode: notificationMode(false, hasNotificationSound(mode)) });
      },
      () => undefined,
    );
  }, [hq, mode, updateSettings]);
  return useRingHeardHere();
}

/** Asks whether HQ's ring comes to this device now. */
export function useRingsNow(): () => Promise<boolean> {
  const api = useOfficialHq()?.api ?? null;
  return useCallback(() => ringsNow(api), [api]);
}

/** What an open Mate does about a chat the person is not looking at. */
export function useOtherChatsNotice() {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const value = useClientSettings(otherChatsNotice);
  const updateSettings = useUpdateClientSettings();
  return {
    value,
    choose: (next: typeof value) => {
      const plays = next === "sound" || next === "both";
      if (plays) unlockNotificationAudio();
      updateSettings({
        inAppNotificationsEnabled: next === "note" || next === "both",
        notificationMode: notificationMode(hasDesktopNotifications(mode), plays),
      });
    },
  };
}
