/**
 * Settings › Notifications: whether this device rings for the person while Mate is closed, their
 * other devices that do, which Mates ring them, in every organization they are in, and what an open
 * Mate does about a chat they are not looking at. HQ holds the first three (mate-hq
 * `spec/bell.md`); a switch keeps its place until HQ has the change.
 */
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useState } from "react";

import { getRelativeTimeState } from "../../timestampFormat";
import {
  useBellDevices,
  useOtherChatsNotice,
  useRingingMates,
  type RingingOrganization,
} from "../../zerops/bellSettings";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives/MateFace";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

export { BLOCKED_ON_IPHONE, NOT_TURNED_ON } from "../../zerops/bellSettings";

export function NotificationSettings() {
  const { handheld, here, others } = useBellDevices();
  return (
    <SettingsPageContainer>
      <SettingsSection title={handheld === null ? "This browser" : `This ${handheld}`}>
        <ThisDeviceView {...here} />
      </SettingsSection>
      {others.length === 0 ? null : (
        <SettingsSection title="Your other devices">
          {others.map((device) => (
            <OtherDevice key={device.id} {...device} />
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

const MATE_RINGS = "A Mate asks a question, needs approval, has a plan ready or stops on an error";
/** HQ rings for a person's release request; an open desktop window rings for its Mates alone. */
const WHAT_RINGS = {
  window: `${MATE_RINGS}.`,
  device: `${MATE_RINGS}, or a person asks you to release, even with Mate closed.`,
};

/** Only an app on the home screen rings on an iPhone, so there the way to it stands for the switch. */
const HOME_SCREEN_STEPS = [
  "Tap Share, then Add to Home Screen.",
  "Turn on Open as Web App and tap Add.",
  "Open Mate from your Home Screen and turn on notifications here.",
];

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
      description={blocked ?? (byWindow ? WHAT_RINGS.window : WHAT_RINGS.device)}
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
  label,
  seenAt,
  turnOff,
}: {
  readonly label: string;
  readonly seenAt: string;
  readonly turnOff: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const seen = getRelativeTimeState(seenAt);
  const press = async () => {
    setSaving(true);
    setRefused(null);
    try {
      await turnOff();
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsRow
      title={label}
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
          aria-label={`Turn off notifications on ${label}`}
          disabled={saving}
          onClick={() => void press()}
          size="sm"
          variant="secondary"
        >
          {saving ? "Turning off…" : "Turn off"}
        </Button>
      }
    />
  );
}

function RingingMates() {
  const shown = useRingingMates();
  return (
    <SettingsSection id={searchableSetting("mates-that-notify").id} title="Mates that notify you">
      {shown.length === 0 ? (
        <SettingsRow title="Your Mates will appear here." />
      ) : (
        // Several organizations are told apart by their names.
        shown.map((organization) => (
          <OrganizationMates
            key={organization.orgId}
            named={shown.length > 1}
            organization={organization}
          />
        ))
      )}
    </SettingsSection>
  );
}

function OrganizationMates({
  named,
  organization: { failure, mates, name, readAgain, reading },
}: {
  readonly named: boolean;
  readonly organization: RingingOrganization;
}) {
  return (
    <div className="space-y-1">
      {named ? (
        <Text className="px-3 pt-2" render={<h3 />} variant="note">
          {name}
        </Text>
      ) : null}
      {reading ? (
        <SettingsRow title="Reading your Mates…" />
      ) : failure !== null ? (
        <SettingsRow
          control={
            <Button onClick={readAgain} size="sm" variant="secondary">
              Try again
            </Button>
          }
          title={failure}
        />
      ) : null}
      {mates.map((mate) => (
        <RingingMate key={mate.projectId} {...mate} />
      ))}
    </div>
  );
}

function RingingMate({ chief, face, name, rings, setRings }: RingingOrganization["mates"][number]) {
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const set = async (wanted: boolean) => {
    setSaving(true);
    setRefused(null);
    try {
      await setRings(wanted);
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
          <MateFace mark={chief} size={24} state="idle" {...recordedMateFace(face)} />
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
          checked={rings}
          disabled={saving}
          onCheckedChange={(wanted) => void set(wanted)}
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
  const { choose, value } = useOtherChatsNotice();
  const setting = searchableSetting("other-chats");
  return (
    <SettingsRow
      {...setting}
      control={
        <Select
          value={value}
          onValueChange={(next) => {
            if (next !== null) choose(next);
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
