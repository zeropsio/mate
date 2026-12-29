import type { ComponentProps } from "react";

import type { NotificationSettingsView } from "~/components/settings/NotificationSettings";

type Props = ComponentProps<typeof NotificationSettingsView>;
type Organization = Props["organizations"][number];
type Mate = Organization["mates"][number];

const done = () => Promise.resolve();

const TINTS = ["sky", "amber", "olive", "coral", "violet", "slate", "rose", "sand"] as const;

const PROJECTS = [
  ["Plant shop", "Lark"],
  ["Ferry times", "Odin"],
  ["Museum guide", "Pip"],
  ["Recipe box", "Moss"],
  ["Tea room", "Wren"],
  ["Atlas", "Fen"],
  ["Choir site", "Ada"],
  ["Bike rental", "Bo"],
  ["Book club", "Ivy"],
  ["Garden map", "Rue"],
  ["Weather desk", "Kit"],
  ["Harbor tours", "Juno"],
  ["Bakery orders", "Sol"],
  ["Ski school", "Tam"],
  ["Library hours", "Nell"],
  ["Dog walks", "Rex"],
  ["Art fair", "Mo"],
  ["Run club", "Dot"],
  ["Market stalls", "Ash"],
  ["Night bus", "Lux"],
  ["Pottery class", "Clay"],
  ["Wine list", "Vin"],
] as const;

const mate = (at: number, rings = true): Mate => {
  const [project, name] = PROJECTS[at % PROJECTS.length]!;
  const round = Math.floor(at / PROJECTS.length);
  return {
    projectId: `project-${String(at)}`,
    project: round === 0 ? project : `${project} ${String(round + 1)}`,
    mate: name,
    chief: false,
    face: TINTS[at % TINTS.length]!,
    rings,
    setRings: done,
  };
};

const CHIEF: Mate = {
  projectId: "chief",
  project: "Chief",
  mate: "Every project",
  chief: true,
  face: "slate",
  rings: true,
  setRings: done,
};

const organization = (mates: ReadonlyArray<Mate>, name = "Northwind"): Organization => ({
  orgId: name.toLowerCase(),
  name,
  reading: false,
  failure: null,
  readAgain: () => {},
  mates: [...mates],
});

/** The Chief and 22 Mates, two of them quiet. */
export const TWENTY_THREE = [
  organization([CHIEF, ...Array.from({ length: 22 }, (_, at) => mate(at, at !== 5 && at !== 6))]),
];

export const ONE = [organization([mate(0)])];

export const SIXTY = [
  organization([CHIEF, ...Array.from({ length: 59 }, (_, at) => mate(at, at % 7 !== 3))]),
];

export const ALL_QUIET = [
  organization([
    { ...CHIEF, rings: false },
    ...Array.from({ length: 6 }, (_, at) => mate(at, false)),
  ]),
];

export const LONG_NAMES = [
  organization([
    CHIEF,
    {
      ...mate(0),
      project: "The Northwind community allotment garden and seed exchange",
      mate: "Bartholomew",
    },
    { ...mate(1), project: "Ferry times", mate: undefined },
    mate(2),
  ]),
];

export const SEVERAL = [
  organization([CHIEF, mate(0), mate(1), mate(2, false)]),
  organization([mate(7), mate(8)], "Plant shop collective"),
  { ...organization([], "Ferry times"), reading: true },
];

export const READING = [{ ...organization([]), reading: true }];

export const FAILED = [
  {
    ...organization([]),
    failure: "Couldn’t read your Mates: no answer. Try again in a moment.",
  },
];

export const NONE: Props["organizations"] = [];

export const OTHERS: Props["others"] = [
  { id: "iphone", label: "Mate on iPhone", seenAt: "2026-12-11T07:42:00Z", turnOff: done },
  { id: "mac", label: "Safari on macOS", seenAt: "2026-12-05T09:42:00Z", turnOff: done },
];

export const HERE: NonNullable<Props["here"]> = {
  install: false,
  blocked: null,
  byWindow: false,
  disabled: false,
  failure: null,
  lone: true,
  on: false,
  onSet: () => {},
  turning: null,
};

export const OTHER_CHATS: Props["otherChats"] = { value: "note", choose: () => {} };

/** What `useBellDevices` says where the browser refused, and where it cannot ring at all. */
export const BLOCKED_HERE =
  "Allow notifications for Mate in your browser’s site settings, then come back here.";
export const CANNOT_RING =
  "This browser can’t receive notifications. Open Mate in another browser to turn them on.";
