/** The Your computers page's states over a made-up Mate, Juno, and its person's computers. */
import type {
  ComputerLines,
  ComputerMade,
  ComputersView,
  ComputerView,
  PersonsComputer,
} from "@t3tools/client-runtime/zerops/computers";
import type { ZeropsComputerFrame } from "@t3tools/contracts";

import type { ComputersPageProps } from "~/components/zerops/ZeropsComputerPanel";
import { Button } from "~/components/ui/button";

import type states from "./your-computer.states";
import { FACE_JPEG, POSE_JPEG, REST_JPEG, TEXTURE_JPEG } from "./your-computer-pictures.fixtures";
import { NOW } from "./time.fixtures";

const MATE = "Juno";

/** The lines as a Mate words them: its project's name after the script. */
const connect: ComputerLines = {
  mac: "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- juno-shop",
  windows: "$MateLine = 'juno-shop'; irm https://mate.zerops.io/computer.ps1 | iex",
  linux: "curl -fsSL https://mate.zerops.io/computer.sh | sh -s -- juno-shop",
};

export const macBook: PersonsComputer = {
  name: "MacBook Pro",
  system: "mac",
  version: "26.5.2",
  confined: true,
  apps: "off",
  missing: [],
  stopSharing: true,
};

export const studioPc: PersonsComputer = {
  name: "Studio PC",
  system: "windows",
  version: "11 24H2",
  confined: false,
  apps: "none",
  missing: [],
};

export const renderBox: PersonsComputer = {
  name: "render-box",
  system: "linux",
  version: "6.8",
  confined: true,
  apps: "none",
  missing: [],
};

/** A computer as it answers with nothing going on; `rest` is what a state adds. */
export const one = (
  id: string,
  computer: PersonsComputer,
  rest: Partial<Omit<ComputerView, "id" | "computer">> = {},
): ComputerView => ({
  id,
  computer,
  presence: "here",
  runs: [],
  inUse: false,
  made: [],
  ...rest,
});

const mac = (
  rest: Partial<Omit<ComputerView, "id" | "computer">> = {},
  apps = macBook.apps,
  stopped?: number,
) => one("mac", { ...macBook, apps, ...(stopped === undefined ? {} : { stopped }) }, rest);

export const view = (...computers: ReadonlyArray<ComputerView>): ComputersView => ({
  computers,
  connect,
  unreadable: false,
  stops: true,
});

export const madeThere: ReadonlyArray<ComputerMade> = [
  {
    path: "renders/pose.png",
    name: "pose.png",
    kind: "picture",
    at: NOW - 40_000,
    size: 2_400_000,
    preview: POSE_JPEG,
  },
  {
    path: "renders/face.png",
    name: "face.png",
    kind: "picture",
    at: NOW - 90_000,
    size: 1_800_000,
    preview: FACE_JPEG,
  },
  {
    path: "films/turntable.mp4",
    name: "turntable.mp4",
    kind: "video",
    at: NOW - 120_000,
    size: 18_000_000,
  },
  {
    path: "stills/rest.png",
    name: "rest.png",
    kind: "picture",
    at: NOW - 160_000,
    size: 2_100_000,
    preview: REST_JPEG,
  },
];

/** Every file the Mate lists at once: only the first four pictures come with a preview. */
const madeMany: ReadonlyArray<ComputerMade> = [
  ...madeThere,
  {
    path: "stills/texture.png",
    name: "texture.png",
    kind: "picture",
    at: NOW - 200_000,
    size: 900_000,
    preview: TEXTURE_JPEG,
  },
  {
    path: "models/figure-high-detail.glb",
    name: "figure-high-detail.glb",
    kind: "model",
    at: NOW - 260_000,
    size: 42_000_000,
  },
  {
    path: "sheets/contact-sheet.png",
    name: "contact-sheet.png",
    kind: "picture",
    at: NOW - 320_000,
    size: 3_300_000,
  },
  {
    path: "films/walk-cycle.mp4",
    name: "walk-cycle.mp4",
    kind: "video",
    at: NOW - 400_000,
    size: 9_000_000,
  },
];

/** A window of a made-up 3D app, drawn: its title bar, a tool strip and the viewport. */
const WINDOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="550" viewBox="0 0 880 550"><defs><linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d4350"/><stop offset="1" stop-color="#23262d"/></linearGradient></defs><rect width="880" height="550" fill="#2b2d33"/><rect width="880" height="36" fill="#1f2126"/><circle cx="20" cy="18" r="6" fill="#ff5f57"/><circle cx="40" cy="18" r="6" fill="#febc2e"/><circle cx="60" cy="18" r="6" fill="#28c840"/><rect x="0" y="36" width="56" height="514" fill="#26282e"/><rect x="14" y="56" width="28" height="28" rx="6" fill="#4b5263"/><rect x="14" y="96" width="28" height="28" rx="6" fill="#3a3f4b"/><rect x="14" y="136" width="28" height="28" rx="6" fill="#3a3f4b"/><rect x="56" y="36" width="824" height="514" fill="url(#v)"/><ellipse cx="468" cy="420" rx="210" ry="40" fill="#1b1d22"/><path d="M468 170 L560 330 L376 330 Z" fill="#e8a979"/><circle cx="468" cy="250" r="54" fill="#c9805f"/></svg>`;

/** A phone's window in a made-up simulator: far taller than it is wide. */
const PHONE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="880" viewBox="0 0 420 880"><rect width="420" height="880" rx="48" fill="#17181c"/><rect x="14" y="14" width="392" height="852" rx="36" fill="#f4f5f7"/><rect x="150" y="26" width="120" height="30" rx="15" fill="#17181c"/><rect x="38" y="96" width="220" height="28" rx="8" fill="#23262d"/><rect x="38" y="150" width="344" height="180" rx="18" fill="#c9805f"/><rect x="38" y="350" width="344" height="72" rx="18" fill="#e3e5ea"/><rect x="38" y="438" width="344" height="72" rx="18" fill="#e3e5ea"/><rect x="38" y="526" width="344" height="72" rx="18" fill="#e3e5ea"/><rect x="38" y="770" width="344" height="56" rx="28" fill="#23262d"/></svg>`;

const frame = (svg: string, width: number, height: number): ZeropsComputerFrame => ({
  type: "frame",
  computer: "mac",
  mimeType: "image/svg+xml",
  data: btoa(svg),
  width,
  height,
  bounds: { x: 120, y: 80, width, height },
});

const blender = { app: "/Applications/Blender.app", frame: frame(WINDOW_SVG, 880, 550) };

const took = () => Promise.resolve({ took: true });
/** Another Mate has the Mac's screen: the words are the Mac's own (`host/apps.ts`). */
const keptBack = () =>
  Promise.resolve({
    took: true,
    refused:
      "Another Zerops Mate is using apps on this Mac right now, and only one can at a time. Wait a minute, then try again.",
  });

/** The large picture is the preview again here: nothing is read from a computer. */
const readPicture: ComputersPageProps["readPicture"] = (_computer, path) =>
  Promise.resolve({
    kind: "read",
    picture: { data: madeMany.find((item) => item.path === path)?.preview },
  });

/** Other people who can work in the Mate's project, by name. */
export const shared = (names: ReadonlyArray<string>): ComputersPageProps["others"] => ({
  names,
  access: (
    <Button size="sm" variant="secondary">
      Manage access
    </Button>
  ),
});

export const computersPage = (
  shown: ComputersPageProps["view"],
  rest: Partial<Pick<ComputersPageProps, "firstSystem" | "onAct" | "opened" | "others">> = {},
): ComputersPageProps => ({
  view: shown,
  mateName: MATE,
  firstSystem: "mac",
  onAct: took,
  onLetIn: took,
  door: fixtureDoor,
  entries: fixtureEntries,
  readPicture,
  others: { names: [], access: null },
  lineFrom: {
    origin: "https://mate.zerops.io",
    projectId: "juno-shop",
    projectName: "juno-shop",
    mateAddress: "https://juno.example.com/mate",
  },
  settingsLink: (
    <Button size="sm" variant="secondary">
      Open Mate settings
    </Button>
  ),
  ...rest,
});

const render = { id: "run-1", label: "Render the turntable", startedAt: NOW - 130_000 };

const HERE_KEY = "this-browser";
type Door = NonNullable<PersonsComputer["door"]>;
type Reason = Door["reasons"][number];

const entered: Reason = {
  number: 41,
  kind: "mate_entered",
  at: new Date(NOW - 40_500_000).toISOString(),
  way: "ssh",
  visits: [
    {
      id: "c:7",
      address: null,
      began: new Date(NOW - 40_500_000).toISOString(),
      seen: new Date(NOW - 40_260_000).toISOString(),
    },
  ],
};
const newBrowser: Reason = {
  number: 44,
  kind: "browser",
  at: new Date(NOW - 1_200_000).toISOString(),
  browser: { standing: "new", name: "Safari on iPhone" },
};

/** The Mac's door in force: closed for `reasons`, and open to this browser's yes. */
export const shutFor = (reasons: ReadonlyArray<Reason>, rest: Partial<Door> = {}): Door => ({
  state: "closed",
  inForce: true,
  reasons,
  asked: {
    random: "r",
    numbers: reasons.map(({ number }) => number),
    reasons,
    stopped: null,
    rights: { level: "programs", apps: true, keepOpen: false },
    end: { kind: "work", until: NOW + 72_000_000 },
  },
  knows: [HERE_KEY],
  ...rest,
});
const shutMac = (
  door: Door,
  rest: Parameters<typeof mac>[0] = {},
  more: Partial<PersonsComputer> = {},
) => one("mac", { ...macBook, apps: "on", ...more, door }, rest);
const noYes = (door: Door): Door => {
  const { asked: _, ...rest } = door;
  return rest;
};

/** All that came is one computer they may call theirs. */
export const shutByDevice: Door = {
  ...shutFor([entered]),
  asked: { ...shutFor([entered]).asked!, device: "Zk3v" },
};

export const fixtureDoor: NonNullable<ComputersPageProps["door"]> = {
  key: HERE_KEY,
  sign: (_computer, { random }) =>
    Promise.resolve({ kind: "open-door", random, key: HERE_KEY, signature: "s" }),
};
export const fixtureCloses: ComputersPageProps["lineFrom"]["closes"] = {
  came: [
    { at: NOW - 40_500_000, way: "ssh", team: false },
    { at: NOW - 260_000_000, way: "zerops", team: false },
  ],
  more: false,
  browsers: ["Safari on iPhone"],
};
export const fixtureEntries = (
  <Button size="sm" variant="ghost">
    See who came in
  </Button>
);
export { entered, newBrowser, shutMac };

export const yourComputerFixtures: Record<
  (typeof states.states)[number]["id"],
  ComputersPageProps
> = {
  none: computersPage(view()),
  reading: computersPage(undefined),
  unavailable: computersPage("unavailable"),
  away: computersPage(view(mac({ presence: "away", made: madeThere }))),
  asking: computersPage(view(mac({ presence: "asking" }))),
  unreadable: computersPage({ ...view(mac()), unreadable: true }),
  "unreadable-none": computersPage({ ...view(), unreadable: true }),
  "apps-off": computersPage(view(mac())),
  "apps-asking": computersPage(view(mac({}, "asking"))),
  "apps-setting-up": computersPage(
    view(one("mac", { ...macBook, apps: "asking", settingUp: true })),
  ),
  "apps-blocked": computersPage(
    view(
      one("mac", {
        ...macBook,
        version: "27.2",
        apps: "blocked",
        missing: ["Device Control and Data Access", "Screen & System Audio Recording"],
        listedAs: "Zerops Mate Connector",
      }),
    ),
  ),
  "apps-blocked-added": computersPage(
    view(
      one("mac", {
        ...macBook,
        version: "27.3.1",
        apps: "blocked",
        missing: ["System & App Protection Override", "Screen & System Audio Recording"],
        listedAs: "Zerops Mate Connector",
      }),
    ),
  ),
  "apps-asks-again": computersPage(
    view(
      one("mac", {
        ...macBook,
        version: "27.2",
        apps: "blocked",
        missing: ["Device Control and Data Access", "Screen & System Audio Recording"],
        listedAs: "Zerops Mate Connector",
        asksAgain: true,
      }),
    ),
  ),
  "apps-off-unkept": computersPage(view(one("mac", { ...macBook, appsOffUnkept: true }))),
  "apps-on": computersPage(view(mac({}, "on"))),
  windows: computersPage(view(one("pc", studioPc))),
  "door-closed": computersPage(view(shutMac(shutFor([entered]), { made: madeThere }))),
  "door-several": computersPage(
    view(
      shutMac(
        shutFor([
          entered,
          { ...entered, number: 42, at: new Date(NOW - 3_600_000).toISOString(), visits: [] },
          {
            number: 43,
            kind: "mate_deployed",
            at: new Date(NOW - 1_800_000).toISOString(),
            by: { kind: "person", userId: "colleague" },
          },
          newBrowser,
          {
            number: 45,
            kind: "mate_changing",
            at: new Date(NOW - 600_000).toISOString(),
            by: { kind: "person", userId: "colleague" },
          },
        ]),
        { runs: [render] },
      ),
    ),
  ),
  "door-browser": computersPage(view(shutMac(shutFor([newBrowser])))),
  "door-device": computersPage(view(shutMac(shutByDevice))),
  "door-stranger": computersPage(view(shutMac(shutFor([entered], { knows: ["another"] })))),
  "door-stopped": computersPage(
    view(
      shutMac(
        {
          ...shutFor([entered]),
          asked: { ...shutFor([entered]).asked!, stopped: NOW - 7_200_000 },
        },
        {},
        { stopped: NOW - 7_200_000 },
      ),
    ),
  ),
  "door-stop-only": computersPage(
    view(shutMac(noYes(shutFor([])), {}, { stopped: NOW - 7_200_000, stoppedHere: true })),
  ),
  "door-checking": computersPage(view(shutMac(noYes(shutFor([], { state: "judging" }))))),
  "door-cannot": computersPage(
    view(
      shutMac(
        noYes(shutFor([], { state: "cannot", words: "We can't ask who came in. Trying again." })),
      ),
    ),
  ),
  "door-meanwhile": computersPage(view(shutMac(shutFor([entered]))), {
    onAct: () => Promise.resolve({ took: true, refused: "Somebody else came in meanwhile." }),
  }),
  "door-two": computersPage(
    view(mac({ runs: [render] }, "on"), one("pc", { ...studioPc, door: shutFor([entered]) })),
    { opened: { computer: "mac" } },
  ),
  "running-made": computersPage(view(mac({ runs: [render], made: madeThere }, "on"))),
  "update-waits": computersPage(
    view(
      mac(
        {
          runs: [{ id: "run-3", label: "npm run dev", startedAt: NOW - 187_200_000 }],
          updateWaits: true,
        },
        "on",
      ),
    ),
  ),
  "update-needed": computersPage(
    view(
      mac(
        {
          runs: [{ id: "run-3", label: "npm run dev", startedAt: NOW - 187_200_000 }],
          updateWaits: true,
          updateNeeded: true,
        },
        "on",
      ),
    ),
  ),
  "update-needed-quiet": computersPage(view(mac({ updateNeeded: true }, "on"))),
  "door-stop-web": computersPage(
    view(
      shutMac(
        {
          ...shutFor([], { state: "open" }),
          asked: { ...shutFor([]).asked!, stopped: NOW - 7_200_000 },
        },
        {},
        { stopped: NOW - 7_200_000 },
      ),
    ),
  ),
  "update-asks-again": computersPage(
    view(
      one(
        "mac",
        { ...macBook, apps: "on", asksAgain: true },
        {
          runs: [{ id: "run-3", label: "npm run dev", startedAt: NOW - 187_200_000 }],
          updateWaits: true,
        },
      ),
    ),
  ),
  "two-runs": computersPage(
    view(
      one("box", renderBox, {
        runs: [render, { id: "run-2", label: "cargo build", startedAt: NOW - 14_000 }],
      }),
    ),
  ),
  stopped: computersPage(view(mac({ made: madeThere }, "on", NOW))),
  "stop-unsure": computersPage(view(mac({ runs: [render] }, "on")), {
    onAct: () =>
      Promise.resolve({
        took: true,
        refused: "The computer did not answer, so your Mate may still work there. Try again.",
      }),
  }),
  "stop-lost": computersPage(view(mac({ runs: [render] }, "on")), {
    onAct: () => Promise.resolve({ took: false }),
  }),
  "stopped-windows": computersPage(view(one("pc", { ...studioPc, stopped: NOW }))),
  "app-waiting": computersPage(view(mac({ app: blender.app }, "on"))),
  "app-live": computersPage(view(mac({ ...blender, made: madeThere }, "on"))),
  "app-in-use": computersPage(view(mac({ ...blender, inUse: true, takesGoAhead: true }, "on"))),
  "app-goes-on": computersPage(
    view(
      mac(
        {
          ...blender,
          inUse: true,
          takesGoAhead: true,
          goAhead: { said: "Yes, click on my Mac now, even while I'm at it." },
        },
        "on",
      ),
    ),
  ),
  "app-goes-on-pressed": computersPage(
    view(mac({ ...blender, inUse: true, takesGoAhead: true, goAhead: {} }, "on")),
  ),
  "clicks-wait": computersPage(view(mac({ inUse: true, takesGoAhead: true }, "on"))),
  "app-kept-back": computersPage(view(mac(blender, "on")), { onAct: keptBack }),
  "app-tall": computersPage(
    view(
      mac(
        { app: "com.example.PhoneSimulator", frame: frame(PHONE_SVG, 420, 880), runs: [render] },
        "on",
      ),
    ),
  ),
  "made-many": computersPage(view(mac({ made: madeMany }, "on"))),
  "two-busy-away": computersPage(
    view(mac({ runs: [render], made: madeThere }, "on"), one("pc", studioPc, { presence: "away" })),
  ),
  "two-on-away": computersPage(
    view(mac({ runs: [render], made: madeThere }, "on"), one("pc", studioPc, { presence: "away" })),
    { opened: { computer: "pc" } },
  ),
  "two-setting-up": computersPage(
    view(one("pc", studioPc), one("mac", { ...macBook, apps: "asking", settingUp: true })),
    { opened: { computer: "pc" } },
  ),
  adding: computersPage(view(mac({}, "on")), {
    firstSystem: "windows",
    opened: { connecting: true },
  }),
  three: computersPage(
    view(
      one("box", renderBox, { runs: [render] }),
      mac({}, "asking"),
      one("pc", studioPc, { presence: "asking" }),
    ),
    { opened: { computer: "mac" } },
  ),
  "two-same-name": computersPage(
    view(
      one("a81f20c4", { ...macBook, stopped: NOW }),
      one("5d03e7b9", macBook, { runs: [render] }),
    ),
    { opened: { computer: "5d03e7b9" } },
  ),
  "long-names": computersPage(
    view(
      one(
        "mac",
        { ...macBook, name: "Juniper's MacBook Pro 16-inch (studio)", apps: "on" },
        {
          runs: [
            {
              id: "run-1",
              label: "Render every frame of the turntable at full size",
              startedAt: NOW - 3_725_000,
            },
          ],
        },
      ),
      one("pc", { ...studioPc, name: "WORKSTATION-RENDER-FARM-NODE-07" }),
    ),
  ),
};
