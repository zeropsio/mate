/**
 * Settings › Notifications: whether this device rings for the person while Mate is closed, their
 * other devices that do, which Mates ring them, in every organization they are in, and what an open
 * Mate does about a chat they are not looking at. HQ holds the first three (mate-hq
 * `spec/bell.md`); a switch keeps its place until HQ has the change.
 */
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { couldntRead, type HqApi } from "@t3tools/client-runtime/zerops/hq";
import type { HqBellDevice, HqBellMate, HqBellView } from "@t3tools/shared/hqIntake";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useClientSettings, useUpdateClientSettings } from "../../hooks/useSettings";
import {
  hasDesktopNotifications,
  hasNotificationSound,
  notificationMode,
  unlockNotificationAudio,
} from "../../threadNotifications";
import { getRelativeTimeState } from "../../timestampFormat";
import { accountHqApi, configuredHq, useOfficialHq } from "../../zerops/accountHq";
import {
  bellAbility,
  handheld,
  ringHere,
  stopRingingHere,
  useRingsHere,
  type BellAbility,
} from "../../zerops/bellDevice";
import {
  readBellMates,
  setBellMate,
  useBellMates,
  type BellMatesRead,
} from "../../zerops/bellMates";
import { useZeropsSession } from "../../zerops/ZeropsSessionProvider";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives/MateFace";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

type Bell =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly view: HqBellView }
  | { readonly state: "failed"; readonly words: string };

export function NotificationSettings() {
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
  const here = useRingsHere();
  // Read again as this device is kept under another id: a load may have just told HQ of it.
  useEffect(() => void read(), [read, here]);
  const others =
    bell.state === "known" ? bell.view.devices.filter((device) => device.id !== here) : [];
  return (
    <SettingsPageContainer>
      <SettingsSection title={handheld() === null ? "This browser" : `This ${handheld()}`}>
        <ThisDevice api={api} bell={bell} onChanged={read} others={others.length} />
      </SettingsSection>
      {api === null || others.length === 0 ? null : (
        <SettingsSection title="Your other devices">
          {others.map((device) => (
            <OtherDevice api={api} device={device} key={device.id} onChanged={read} />
          ))}
        </SettingsSection>
      )}
      <RingingMates />
      <SettingsSection title="While Mate is open">
        <OtherChats />
      </SettingsSection>
    </SettingsPageContainer>
  );
}

export const NOT_TURNED_ON =
  "Notifications didn’t turn on. Check your connection and try again. If that doesn’t help, close Mate and open it again.";

export const BLOCKED_ON_IPHONE =
  "In Settings, open Notifications, choose Zerops Mate and turn on Allow Notifications.";

const WHAT_RINGS = "It asks a question, needs approval, has a plan ready or stops on an error";

/** Only an app on the home screen rings on an iPhone, so there the way to it stands for the switch. */
const HOME_SCREEN_STEPS = [
  "Tap Share, then Add to Home Screen.",
  "Turn on Open as Web App and tap Add.",
  "Open Mate from your Home Screen and turn on notifications here.",
];

function ThisDevice({
  api,
  bell,
  onChanged,
  others,
}: {
  readonly api: HqApi | null;
  readonly bell: Bell;
  readonly onChanged: () => Promise<void>;
  readonly others: number;
}) {
  const ringsHere = useRingsHere();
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
      await onChanged();
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setTurning(null);
    }
  };

  return (
    <ThisDeviceView
      install={ability === "install"}
      blocked={blocked}
      byWindow={byWindow}
      disabled={!on && !byWindow && key === null}
      failure={
        refused ?? (bell.state === "failed" ? couldntRead("your devices", bell.words) : null)
      }
      lone={bell.state === "known" && others === 0}
      on={on}
      onSet={(wanted) => void set(wanted)}
      turning={turning}
    />
  );
}

/** This device's row: its switch, or on an iPhone's browser the way to Mate's place on the Home Screen. */
export function ThisDeviceView({
  install,
  blocked,
  byWindow,
  disabled,
  failure,
  lone,
  on,
  onSet,
  turning,
}: {
  /** An iPhone's browser, where only Mate on the Home Screen may ring. */
  readonly install: boolean;
  /** Why this device cannot ring and what to do; `null` while it can. */
  readonly blocked: string | null;
  /** It rings only while the app's window is open. */
  readonly byWindow: boolean;
  readonly disabled: boolean;
  readonly failure: string | null;
  /** No other device of the person rings. */
  readonly lone: boolean;
  readonly on: boolean;
  readonly onSet: (wanted: boolean) => void;
  readonly turning: "on" | "off" | null;
}) {
  const setting = searchableSetting("notify-me-here");
  if (install) {
    return (
      <SettingsRow id={setting.id} title="Notifications need Mate on your Home Screen">
        <ol className="list-decimal space-y-1 ps-8 pe-3 text-body text-muted-foreground">
          {HOME_SCREEN_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </SettingsRow>
    );
  }
  return (
    <SettingsRow
      id={setting.id}
      title={setting.title}
      description={blocked ?? `${WHAT_RINGS}${byWindow ? "" : ", even with Mate closed"}.`}
      status={
        turning !== null ? (
          turning === "on" ? (
            "Turning on…"
          ) : (
            "Turning off…"
          )
        ) : failure !== null ? (
          <Text role="alert" variant="error">
            {failure}
          </Text>
        ) : lone && !on && blocked === null ? (
          "No device notifies you while Mate is closed."
        ) : undefined
      }
      control={
        <Switch
          aria-label={setting.title}
          checked={on}
          disabled={turning !== null || disabled || (!on && blocked !== null)}
          onCheckedChange={onSet}
        />
      }
    />
  );
}

function OtherDevice({
  api,
  device,
  onChanged,
}: {
  readonly api: HqApi;
  readonly device: HqBellDevice;
  readonly onChanged: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const seen = getRelativeTimeState(device.seenAt);
  const turnOff = async () => {
    setSaving(true);
    setRefused(null);
    try {
      await api.forgetBellDevice(device.id);
      await onChanged();
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsRow
      title={device.label}
      description={
        seen.status === "relative"
          ? `Last used ${seen.value}${seen.suffix === null ? "" : ` ${seen.suffix}`}`
          : undefined
      }
      status={
        refused === null ? undefined : (
          <Text role="alert" variant="error">
            {refused}
          </Text>
        )
      }
      control={
        <Button
          aria-label={`Turn off notifications on ${device.label}`}
          disabled={saving}
          onClick={() => void turnOff()}
          size="sm"
          variant="secondary"
        >
          {saving ? "Turning off…" : "Turn off"}
        </Button>
      }
    />
  );
}

/** Every organization of the person, each read through its own HQ session. */
function RingingMates() {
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
  // An organization with nothing to say is left out; several are told apart by their names.
  const shown = homes.filter(({ orgId }) => {
    const read = reads[orgId];
    return read === undefined || read.failed !== null || read.mates?.length !== 0;
  });
  return (
    <SettingsSection id={searchableSetting("mates-that-notify").id} title="Mates that notify you">
      {shown.length === 0 ? (
        <SettingsRow title="Your Mates will appear here." />
      ) : (
        shown.map(({ orgId, name, api }) => (
          <OrganizationMates
            api={api}
            key={orgId}
            name={shown.length > 1 ? name : null}
            orgId={orgId}
            read={reads[orgId]}
          />
        ))
      )}
    </SettingsSection>
  );
}

function OrganizationMates({
  api,
  name,
  orgId,
  read,
}: {
  readonly api: HqApi;
  readonly name: string | null;
  readonly orgId: string;
  readonly read: BellMatesRead | undefined;
}) {
  return (
    <div className="space-y-1">
      {name === null ? null : (
        <Text className="px-3 pt-2" render={<h3 />} variant="note">
          {name}
        </Text>
      )}
      {read === undefined ? (
        <SettingsRow title="Reading your Mates…" />
      ) : read.failed !== null ? (
        <SettingsRow
          control={
            <Button onClick={() => void readBellMates(orgId, api)} size="sm" variant="secondary">
              Try again
            </Button>
          }
          title={couldntRead("your Mates", read.failed)}
        />
      ) : null}
      {read?.mates?.map((mate) => (
        <RingingMate api={api} key={mate.projectId} mate={mate} orgId={orgId} />
      ))}
    </div>
  );
}

function RingingMate({
  api,
  mate,
  orgId,
}: {
  readonly api: HqApi;
  readonly mate: HqBellMate;
  readonly orgId: string;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const name = mate.name === "" ? "Unnamed Mate" : mate.name;
  const set = async (rings: boolean) => {
    setSaving(true);
    setRefused(null);
    try {
      await setBellMate(orgId, api, mate.projectId, rings);
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsRow
      title={
        <span className="flex min-w-0 items-center gap-2">
          <MateFace size={24} state="idle" {...recordedMateFace(mate.face)} />
          <span className="truncate">{name}</span>
        </span>
      }
      status={
        refused !== null ? (
          <Text role="alert" variant="error">
            {refused}
          </Text>
        ) : saving ? (
          "Saving…"
        ) : undefined
      }
      control={
        <Switch
          aria-label={`Notifications from ${name}`}
          checked={mate.rings}
          disabled={saving}
          onCheckedChange={(rings) => void set(rings)}
        />
      }
    />
  );
}

const OPEN_MATE_LABELS = {
  off: "Off",
  note: "Show a note",
  sound: "Play a sound",
  both: "Show a note and play a sound",
} as const;

function OtherChats() {
  const mode = useClientSettings((settings) => settings.notificationMode);
  const note = useClientSettings((settings) => settings.inAppNotificationsEnabled);
  const updateSettings = useUpdateClientSettings();
  const sound = hasNotificationSound(mode);
  const value = note ? (sound ? "both" : "note") : sound ? "sound" : "off";
  const setting = searchableSetting("other-chats");
  return (
    <SettingsRow
      {...setting}
      control={
        <Select
          value={value}
          onValueChange={(next) => {
            if (next === null) return;
            const plays = next === "sound" || next === "both";
            if (plays) unlockNotificationAudio();
            updateSettings({
              inAppNotificationsEnabled: next === "note" || next === "both",
              notificationMode: notificationMode(hasDesktopNotifications(mode), plays),
            });
          }}
        >
          <SelectTrigger aria-label={setting.title} className="w-full sm:w-64" size="sm">
            <SelectValue>{OPEN_MATE_LABELS[value]}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end" alignItemWithTrigger={false}>
            {Object.entries(OPEN_MATE_LABELS).map(([choice, label]) => (
              <SelectItem hideIndicator key={choice} value={choice}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
