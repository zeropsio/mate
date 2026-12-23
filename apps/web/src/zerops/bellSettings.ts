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
import type { HqBellView } from "@t3tools/shared/hqIntake";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useClientSettings, useUpdateClientSettings } from "../hooks/useSettings";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  notificationMode,
  unlockNotificationAudio,
} from "../threadNotifications";
import { accountHqApi, configuredHq, useOfficialHq } from "./accountHq";
import {
  bellAbility,
  handheld,
  ringHere,
  ringHereAsAllowed,
  stopRingingHere,
  useRingsHere,
  type BellAbility,
} from "./bellDevice";
import { readBellMates, setBellMate, useBellMates } from "./bellMates";
import { useTabShown } from "./browserSignals";
import { useMateRows } from "./useMateRows";
import { useOwnChief } from "./ownChief";
import { useZeropsSession } from "./ZeropsSessionProvider";

export const NOT_TURNED_ON =
  "Notifications didn’t turn on. Check your connection and try again. If that doesn’t help, close Mate and open it again.";

export const BLOCKED_ON_IPHONE =
  "In Settings, open Notifications, choose Zerops Mate and turn on Allow Notifications.";

type Bell =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly view: HqBellView }
  | { readonly state: "failed"; readonly words: string };

/** This device's row, as `ThisDeviceView` draws it, and the person's other devices that ring. */
export function useBellDevices() {
  const api = useOfficialHq()?.api ?? null;
  const [bell, setBell] = useState<Bell>({ state: "reading" });
  const read = useCallback(async () => {
    if (api === null) return;
    try {
      setBell({ state: "known", view: await api.bell() });
    } catch (cause) {
      setBell({ state: "failed", words: zeropsErrorMessage(cause) });
    }
  }, [api]);
  const ringsHere = useRingsHere();
  // Read again as this device is kept under another id: a load may have just told HQ of it.
  useEffect(() => void read(), [read, ringsHere]);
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
  const [ability, setAbility] = useState<BellAbility>(bellAbility);
  const [turning, setTurning] = useState<"on" | "off" | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const device = handheld();
  // A window with no worker (the desktop app) rings by itself, for as long as it is open.
  const byWindow = ability === "none" && typeof Notification !== "undefined";
  const alerts = hasDesktopNotifications(mode);
  const listed =
    ringsHere !== null &&
    (bell.state !== "known" || bell.view.devices.some(({ id }) => id === ringsHere));
  const key = bell.state === "known" ? bell.view.key : null;
  const blocked =
    ability === "blocked" || (byWindow && Notification.permission === "denied")
      ? device === null
        ? "Allow notifications for Mate in your browser’s site settings, then come back here."
        : BLOCKED_ON_IPHONE
      : ability === "none" && !byWindow
        ? "This browser can’t receive notifications. Open Mate in another browser to turn them on."
        : null;
  // The browser shows nothing it was refused, whatever HQ still lists.
  const on = blocked === null && (listed || alerts);

  const set = async (wanted: boolean) => {
    setTurning(wanted ? "on" : "off");
    setRefused(null);
    try {
      if (!wanted) {
        if (api !== null) await stopRingingHere(api);
        if (alerts)
          updateSettings({ notificationMode: notificationMode(false, hasNotificationSound(mode)) });
      } else if (byWindow) {
        if ((await Notification.requestPermission()) === "granted")
          updateSettings({ notificationMode: notificationMode(true, hasNotificationSound(mode)) });
      } else if (api !== null && key !== null) {
        if ((await ringHere(api, key)) === "failed") setRefused(NOT_TURNED_ON);
      }
      setAbility(bellAbility());
      await read();
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setTurning(null);
    }
  };

  return {
    handheld: device,
    here: {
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
    },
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
  useEffect(() => {
    for (const { orgId, api } of homes) void readBellMates(orgId, api);
  }, [homes]);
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

/**
 * Whether HQ rings this browser. While Mate is open the list of the Mates that ring the person is
 * read again as `listed`, the Mates known and whose they are, changes and each time the tab is
 * shown, for the person's word on another device.
 */
export function useBellHere(listed: string): boolean {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const updateSettings = useUpdateClientSettings();
  const hq = useOfficialHq();
  const shown = useTabShown();
  useEffect(() => {
    if (hq !== null && shown) void readBellMates(hq.orgId, hq.api);
  }, [hq, listed, shown]);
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
  return useRingsHere() !== null;
}

/** What an open Mate does about a chat the person is not looking at. */
export function useOtherChatsNotice() {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const note = useClientSettings((settings) => settings.inAppNotificationsEnabled);
  const updateSettings = useUpdateClientSettings();
  const sound = hasNotificationSound(mode);
  const value: "off" | "note" | "sound" | "both" = note
    ? sound
      ? "both"
      : "note"
    : sound
      ? "sound"
      : "off";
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
