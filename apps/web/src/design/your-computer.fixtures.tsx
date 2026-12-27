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
  mac: "curl -fsSL https://mate.example/computer.sh | sh -s -- juno-shop",
  windows: "& ([scriptblock]::Create((irm https://mate.example/computer.ps1))) 'juno-shop'",
  linux: "curl -fsSL https://mate.example/computer.sh | sh -s -- juno-shop",
};

const macBook: PersonsComputer = {
  name: "MacBook Pro",
  system: "mac",
  version: "26.5.2",
  confined: true,
  apps: "off",
  missing: [],
  stopSharing: true,
};

const studioPc: PersonsComputer = {
  name: "Studio PC",
  system: "windows",
  version: "11 24H2",
  confined: false,
  apps: "none",
  missing: [],
};

const renderBox: PersonsComputer = {
  name: "render-box",
  system: "linux",
  version: "6.8",
  confined: true,
  apps: "none",
  missing: [],
};

/** A computer as it answers with nothing going on; `rest` is what a state adds. */
const one = (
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

const view = (...computers: ReadonlyArray<ComputerView>): ComputersView => ({
  computers,
  connect,
  unreadable: false,
  stops: true,
});

const made: ReadonlyArray<ComputerMade> = [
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
  ...made,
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

const page = (
  shown: ComputersPageProps["view"],
  rest: Partial<Pick<ComputersPageProps, "firstSystem" | "onAct" | "opened">> = {},
): ComputersPageProps => ({
  view: shown,
  mateName: MATE,
  firstSystem: "mac",
  onAct: took,
  readPicture,
  settingsLink: (
    <Button size="sm" variant="secondary">
      Open Mate settings
    </Button>
  ),
  ...rest,
});

const render = { id: "run-1", label: "Render the turntable", startedAt: NOW - 130_000 };

export const yourComputerFixtures: Record<
  (typeof states.states)[number]["id"],
  ComputersPageProps
> = {
  "none-mac": page(view()),
  "none-windows": page(view(), { firstSystem: "windows" }),
  "none-linux": page(view(), { firstSystem: "linux" }),
  reading: page(undefined),
  unavailable: page("unavailable"),
  away: page(view(mac({ presence: "away", made }))),
  asking: page(view(mac({ presence: "asking" }))),
  unreadable: page({ ...view(mac()), unreadable: true }),
  "unreadable-none": page({ ...view(), unreadable: true }),
  "apps-off": page(view(mac())),
  "apps-asking": page(view(mac({}, "asking"))),
  "apps-setting-up": page(view(one("mac", { ...macBook, apps: "asking", settingUp: true }))),
  "apps-blocked": page(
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
  "apps-blocked-added": page(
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
  "apps-asks-again": page(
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
  "apps-off-unkept": page(view(one("mac", { ...macBook, appsOffUnkept: true }))),
  "apps-on": page(view(mac({}, "on"))),
  windows: page(view(one("pc", studioPc))),
  "running-made": page(view(mac({ runs: [render], made }, "on"))),
  "update-waits": page(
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
  "update-asks-again": page(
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
  "two-runs": page(
    view(
      one("box", renderBox, {
        runs: [render, { id: "run-2", label: "cargo build", startedAt: NOW - 14_000 }],
      }),
    ),
  ),
  stopped: page(view(mac({ made }, "on", NOW))),
  "stop-unsure": page(view(mac({ runs: [render] }, "on")), {
    onAct: () =>
      Promise.resolve({
        took: true,
        refused: "The computer did not answer, so your Mate may still work there. Try again.",
      }),
  }),
  "stop-lost": page(view(mac({ runs: [render] }, "on")), {
    onAct: () => Promise.resolve({ took: false }),
  }),
  "stopped-windows": page(view(one("pc", { ...studioPc, stopped: NOW }))),
  "app-waiting": page(view(mac({ app: blender.app }, "on"))),
  "app-live": page(view(mac({ ...blender, made }, "on"))),
  "app-in-use": page(view(mac({ ...blender, inUse: true }, "on"))),
  "app-kept-back": page(view(mac(blender, "on")), { onAct: keptBack }),
  "app-tall": page(
    view(
      mac(
        { app: "com.example.PhoneSimulator", frame: frame(PHONE_SVG, 420, 880), runs: [render] },
        "on",
      ),
    ),
  ),
  "made-many": page(view(mac({ made: madeMany }, "on"))),
  "two-busy-away": page(
    view(mac({ runs: [render], made }, "on"), one("pc", studioPc, { presence: "away" })),
  ),
  "two-on-away": page(
    view(mac({ runs: [render], made }, "on"), one("pc", studioPc, { presence: "away" })),
    { opened: { computer: "pc" } },
  ),
  "two-setting-up": page(
    view(one("pc", studioPc), one("mac", { ...macBook, apps: "asking", settingUp: true })),
    { opened: { computer: "pc" } },
  ),
  adding: page(view(mac({}, "on")), { firstSystem: "windows", opened: { connecting: true } }),
  three: page(
    view(
      one("box", renderBox, { runs: [render] }),
      mac({}, "asking"),
      one("pc", studioPc, { presence: "asking" }),
    ),
    { opened: { computer: "mac" } },
  ),
  "two-same-name": page(
    view(
      one("a81f20c4", { ...macBook, stopped: NOW }),
      one("5d03e7b9", macBook, { runs: [render] }),
    ),
    { opened: { computer: "5d03e7b9" } },
  ),
  "long-names": page(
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
