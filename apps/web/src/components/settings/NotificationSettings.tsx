/**
 * Settings › Notifications: whether this browser rings for the person while Mate is closed and what
 * an open Mate does about a chat they are not looking at, which Mates ring them, in every
 * organization they are in, each its face wearing a bell, and their other browsers that ring. HQ
 * holds the ringing (mate-hq `spec/bell.md`); a press keeps its place until HQ has the change.
 */
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { BellIcon, BellOffIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { getRelativeTimeState } from "../../timestampFormat";
import {
  useBellDevices,
  useOtherChatsNotice,
  useRingingMates,
  type RingingOrganization,
} from "../../zerops/bellSettings";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { List } from "../ui/list";
import { Skeleton } from "../ui/skeleton";
import { SpinnerOver } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives/MateFace";
import {
  SettingsGroup,
  SettingsPageContainer,
  SettingsRow,
  useSettingsSearchTarget,
} from "./settingsLayout";
import { SettingsChoice } from "./settingsParts";
import { searchableSetting } from "./settingsSearch";

export { BLOCKED_ON_IPHONE, NOT_TURNED_ON } from "../../zerops/bellSettings";

type BellDevices = ReturnType<typeof useBellDevices>;
type ThisDevice = BellDevices["here"];
type OtherBrowser = BellDevices["others"][number];
type RingingMate = RingingOrganization["mates"][number];

export function NotificationSettings() {
  const { handheld, here, others } = useBellDevices();
  return (
    <SettingsPageContainer>
      <NotificationSettingsView
        handheld={handheld}
        here={here}
        organizations={useRingingMates()}
        otherChats={useOtherChatsNotice()}
        others={others}
      />
    </SettingsPageContainer>
  );
}

/** The page itself, as its flow draws it. */
export function NotificationSettingsView({
  handheld,
  here,
  otherChats,
  organizations,
  others,
}: {
  readonly handheld: BellDevices["handheld"];
  readonly here: ThisDevice;
  readonly otherChats: ReturnType<typeof useOtherChatsNotice>;
  readonly organizations: ReadonlyArray<RingingOrganization>;
  readonly others: ReadonlyArray<OtherBrowser>;
}) {
  return (
    <>
      <SettingsGroup title={handheld === null ? "This browser" : `This ${handheld}`}>
        <ThisDeviceRow {...here} />
        <OtherChats {...otherChats} />
      </SettingsGroup>
      <RingingMates organizations={organizations} />
      {others.length === 0 ? null : (
        <SettingsGroup title="Your other browsers">
          {others.map((device) => (
            <OtherBrowserRow key={device.id} {...device} />
          ))}
        </SettingsGroup>
      )}
    </>
  );
}

/** HQ rings for a person's release request; an open desktop window rings for its Mates alone. */
const WHAT_RINGS = {
  window: "A question, a plan to approve, or a stop on an error, while Mate is open",
  device:
    "A question, a plan or a release to approve, or a stop on an error, also with Mate closed",
};

/** Only an app on the home screen rings on an iPhone, so there the way to it stands for the switch. */
const HOME_SCREEN_STEPS = [
  "Tap Share, then Add to Home Screen.",
  "Turn on Open as Web App and tap Add.",
  "Open Mate from your Home Screen and turn on notifications here.",
];

/** This device's row: its switch, or on an iPhone's browser the way to Mate's place on the Home Screen. */
function ThisDeviceRow({
  install,
  blocked,
  byWindow,
  disabled,
  failure,
  lone,
  on,
  onSet,
  turning,
}: ThisDevice) {
  const setting = searchableSetting("notify-me-here");
  if (install) {
    return (
      <SettingsRow id={setting.id} title="Notifications need Mate on your Home Screen">
        <ol className="list-decimal space-y-1 ps-8 pe-3 pb-2 text-line text-muted-foreground">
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
        failure !== null ? (
          <Text role="alert" variant="error">
            {failure}
          </Text>
        ) : lone && !on && blocked === null && turning === null ? (
          "No device notifies you while Mate is closed."
        ) : undefined
      }
      control={
        <SpinnerOver
          waitsFor={turning === null ? undefined : turning === "on" ? "Turning on" : "Turning off"}
        >
          <Switch
            aria-label={setting.title}
            checked={on}
            disabled={turning !== null || disabled || (!on && blocked !== null)}
            onCheckedChange={onSet}
          />
        </SpinnerOver>
      }
    />
  );
}

const OPEN_MATE_OPTIONS = [
  { value: "off", label: "Nothing" },
  { value: "note", label: "A note" },
  { value: "sound", label: "A sound" },
  { value: "both", label: "Both" },
] as const;

function OtherChats({ value, choose }: ReturnType<typeof useOtherChatsNotice>) {
  const setting = searchableSetting("other-chats");
  return (
    <SettingsRow
      {...setting}
      control={
        <SettingsChoice
          label={setting.title}
          onChange={choose}
          options={OPEN_MATE_OPTIONS}
          value={value}
        />
      }
    />
  );
}

/**
 * Every Mate that may ring the person, each its face wearing a bell: a press quiets it or lets it
 * ring again. Several organizations are told apart by their names.
 */
function RingingMates({
  organizations,
}: {
  readonly organizations: ReadonlyArray<RingingOrganization>;
}) {
  const mates = organizations.flatMap((organization) => organization.mates);
  const ringing = mates.filter((mate) => mate.rings).length;
  const allOn = ringing === mates.length;
  const [settingAll, setSettingAll] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const ring = async (mates: ReadonlyArray<RingingMate>, wanted: boolean) => {
    setRefused(null);
    try {
      await Promise.all(mates.map((mate) => mate.setRings(wanted)));
    } catch (cause) {
      setRefused(zeropsErrorMessage(cause));
    }
  };
  const setAll = async () => {
    setSettingAll(true);
    await ring(
      mates.filter((mate) => mate.rings === allOn),
      !allOn,
    );
    setSettingAll(false);
  };
  if (organizations.length === 0) return <NoRingingMates />;
  return (
    <SettingsGroup
      action={
        mates.length < 2 ? undefined : (
          <Button disabled={settingAll} onClick={() => void setAll()} size="xs" variant="secondary">
            <SpinnerOver waitsFor={settingAll ? "Saving" : undefined}>
              {allOn ? "Quiet all" : "All on"}
            </SpinnerOver>
          </Button>
        )
      }
      bare
      count={mates.length === 0 ? undefined : `${String(ringing)} of ${String(mates.length)}`}
      id={searchableSetting("mates-that-notify").id}
      title={searchableSetting("mates-that-notify").title}
    >
      <Card>
        <List>
          {organizations.map((organization) => (
            <OrganizationMates
              key={organization.orgId}
              named={organizations.length > 1}
              organization={organization}
              ring={(mate, wanted) => ring([mate], wanted)}
            />
          ))}
        </List>
        {refused === null ? null : (
          <div className="px-5 pb-4">
            <Failure cause={refused} role="alert" size="line" />
          </div>
        )}
      </Card>
    </SettingsGroup>
  );
}

/** No Mate yet: the card says so, with no heading over nothing. */
function NoRingingMates() {
  const { id } = searchableSetting("mates-that-notify");
  const anchor = useSettingsSearchTarget<HTMLDivElement>(id);
  return (
    <div id={id} ref={anchor} tabIndex={-1}>
      <Card size="rows">
        <EmptyState size="row">Your Mates will appear here.</EmptyState>
      </Card>
    </div>
  );
}

/** Up to seven faces a row on the page's column, three on a phone. */
const FACES = "grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1 p-2";

function OrganizationMates({
  named,
  organization: { failure, mates, name, readAgain, reading },
  ring,
}: {
  readonly named: boolean;
  readonly organization: RingingOrganization;
  readonly ring: (mate: RingingMate, wanted: boolean) => Promise<void>;
}) {
  const order = mates.toSorted(
    (left, right) =>
      Number(right.chief) - Number(left.chief) || left.project.localeCompare(right.project),
  );
  return (
    <div>
      {named ? (
        <Text className="block px-5 pt-4" render={<h3 />} variant="label">
          {name}
        </Text>
      ) : null}
      {reading ? (
        <div aria-label="Reading your Mates" className={FACES} role="status">
          {Array.from({ length: 4 }, (_, index) => (
            <span
              aria-hidden="true"
              className="grid justify-items-center gap-1.5 px-2 pt-4 pb-3"
              key={index}
            >
              <Skeleton className="mb-1.5 size-11" surface="card" />
              <Skeleton className="h-4 w-16" surface="card" />
              <Skeleton className="h-3 w-10" surface="card" />
            </span>
          ))}
        </div>
      ) : failure !== null ? (
        <div className="px-5 py-4">
          <Failure
            action={
              <Button onClick={readAgain} size="sm" variant="secondary">
                Try again
              </Button>
            }
            cause={failure}
            size="line"
          />
        </div>
      ) : (
        <ul className={FACES}>
          {order.map((mate) => (
            <li className="grid" key={mate.projectId}>
              <MateBell mate={mate} ring={ring} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One Mate's face wearing its bell: ringing, or quiet and faded. */
function MateBell({
  mate,
  ring,
}: {
  readonly mate: RingingMate;
  readonly ring: (mate: RingingMate, wanted: boolean) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const quiet = !mate.rings;
  const press = async () => {
    setSaving(true);
    await ring(mate, quiet);
    setSaving(false);
  };
  return (
    <Button
      aria-label={`Notifications from ${mate.mate === undefined ? mate.project : `${mate.project} · ${mate.mate}`}`}
      aria-pressed={mate.rings}
      className="group/bell grid"
      disabled={saving}
      onClick={() => void press()}
      variant="bare"
    >
      <span className="grid min-w-0 justify-items-center gap-0.5 rounded-control px-2 pt-4 pb-3 transition-colors duration-150 ease-out-strong group-hover/bell:bg-item-hover motion-reduce:transition-none">
        <span className="relative mb-2 flex">
          <span
            className={cn(
              "flex transition-opacity duration-200 ease-out-strong motion-reduce:transition-none",
              quiet && "opacity-35",
            )}
          >
            <MateFace mark={mate.chief} size={44} state="idle" {...recordedMateFace(mate.face)} />
          </span>
          <span
            className={cn(
              "absolute -end-1.5 -bottom-1 grid size-5 place-items-center rounded-full bg-popover ring-2 ring-card",
              quiet ? "text-muted-foreground" : "text-foreground",
            )}
          >
            <SpinnerOver waitsFor={saving ? "Saving" : undefined}>
              {quiet ? <BellOffIcon className="size-3" /> : <BellIcon className="size-3" />}
            </SpinnerOver>
          </span>
        </span>
        <span
          className={cn(
            "max-w-full truncate text-body font-medium",
            quiet ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {mate.project}
        </span>
        <Text className="max-w-full" truncate variant="note">
          {mate.mate ?? "\u00a0"}
        </Text>
      </span>
    </Button>
  );
}

function OtherBrowserRow({ label, seenAt, turnOff }: OtherBrowser) {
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
          <SpinnerOver waitsFor={saving ? "Turning off" : undefined}>Turn off</SpinnerOver>
        </Button>
      }
    />
  );
}
