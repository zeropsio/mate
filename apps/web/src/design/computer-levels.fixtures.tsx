/** What a person allows on their computers, over the Your computers page's own made-up Mate and computers. */
import type {
  ComputerAsk,
  ComputersView,
  ComputerView,
  PersonsComputer,
} from "@t3tools/client-runtime/zerops/computers";

import type { ComputersTried } from "~/components/zerops/ZeropsComputersTry";

import type states from "./computer-levels.states";
import {
  madeThere,
  macBook,
  one,
  computersPage as fixed,
  fixtureCloses,
  renderBox,
  shared,
  studioPc,
  view,
} from "./your-computer.fixtures";
import { NOW } from "./time.fixtures";

/** A state without an answer of its own is pressed for real, on made-up computers. */
const page = (
  shown: ComputersTried["view"],
  rest: Parameters<typeof fixed>[1] = {},
): ComputersTried => ({ ...fixed(shown, rest), onAct: rest.onAct, now: NOW });

const allowed = { by: "sam", at: Date.UTC(2026, 10, 28, 9, 12) };
const programs = { level: "programs", allowed, ran: true } as const;
const files = { level: "files", apps: "none" } as const;
const WORD = "Zk3vQ8mT1xYb6Rc9LpW2dA";
const levels = (...computers: ReadonlyArray<ComputerView>): ComputersView => ({
  ...view(...computers),
  levels: true,
  entry: { word: WORD, asks: [] },
});
const MINE = {
  key: "O8yF1m2vJ0uN6xQwTz4bKc7RpLs9DgHaVe3iYfXkUhM=",
  name: "MacBook Pro",
  system: "mac",
} as const;
const ANOTHER = { ...MINE, key: "Tq5sW9nB3kZrE7yUcG1hXv8JfPo2LmDa6iVt4RxQeYg=" };
const asked = (shown: ComputersView, ...asks: ReadonlyArray<ComputerAsk>): ComputersView => ({
  ...shown,
  entry: { word: WORD, asks },
});
const mac = (has: Partial<PersonsComputer>, rest: Parameters<typeof one>[2] = {}) =>
  one("mac", { ...macBook, confined: false, ...has }, rest);

const PERMISSIONS = {
  version: "27.2",
  apps: "blocked",
  missing: ["Device Control and Data Access", "Screen & System Audio Recording"],
  listedAs: "Zerops Mate Connector",
} as const;

const run = (label: string, minutes: number) => ({
  id: "run-1",
  label,
  startedAt: NOW - minutes * 60_000,
});

const TESTS = run("Testing the shop app · iPhone simulator", 3);
const PLANS = run("Exporting the floor plans · AutoCAD", 2);
const TRAINING = run("Training the model · graphics card", 47);
const LAMP = run("Rendering the lamp · Blender", 3);

const HOUR = 3_600_000;
/** Lent two hours ago for one piece of work, and always. */
const forWork = { kind: "work", by: "sam", at: NOW - 2 * HOUR, until: NOW + 22 * HOUR } as const;
const always = { kind: "always", by: "sam", at: allowed.at } as const;
const over = { ...forWork, at: NOW - 9 * HOUR, until: NOW + 15 * HOUR, over: NOW - 2 * HOUR };

const beside = { opened: { level: "programs", howLong: "work" } } as const;
/** Where a computer closes when somebody comes into the Mate's server. */
const closing = (shown: ComputersTried): ComputersTried => ({
  ...shown,
  lineFrom: { ...shown.lineFrom, closes: fixtureCloses },
});
const guarded = { state: "open", inForce: true, reasons: [], knows: [] } as const;
const changing = { opened: { may: { changing: true } } } as const;

export const computerLevelsFixtures: Record<(typeof states.states)[number]["id"], ComputersTried> =
  {
    new: page(levels()),
    "new-programs": page(levels(), { opened: { level: "programs" } }),
    "new-files": page(levels(), { opened: { howLong: "always" } }),
    "new-mac": page(levels(), beside),
    "new-mac-apps": page(levels(), { opened: { level: "apps", howLong: "work" } }),
    "new-always": page(levels(), { opened: { level: "programs", howLong: "always" } }),
    "new-closes": closing(page(levels(), { opened: { level: "programs", howLong: "always" } })),
    "new-keeps-open": closing(
      page(levels(), { opened: { level: "programs", howLong: "always", keepOpen: true } }),
    ),
    "lent-closes": closing(
      page(levels(mac({ ...programs, loan: always, door: guarded })), {
        opened: { may: { lending: "changing" } },
      }),
    ),
    "lent-knows": closing(
      page(levels(mac({ ...programs, loan: always, door: { ...guarded, devices: 1 } })), {
        opened: { may: { lending: "changing" } },
      }),
    ),
    "lent-kept-open": closing(
      page(levels(mac({ ...programs, loan: always, door: { ...guarded, keptOpen: true } })), {
        opened: { may: { lending: "changing" } },
      }),
    ),
    "new-windows": page(levels(), { ...beside, firstSystem: "windows" }),
    "new-linux": page(levels(), { ...beside, firstSystem: "linux" }),
    "new-shared": page(levels(), { ...beside, others: shared(["Petra N."]) }),
    "new-asks": page(asked(levels(), MINE), beside),
    "new-asks-two": page(asked(levels(), MINE, ANOTHER), beside),
    "new-asks-fails": {
      ...page(asked(levels(), MINE), beside),
      onLetIn: () =>
        Promise.resolve({ took: true, refused: "Zerops didn't confirm it. Try again." }),
    },
    "asks-beside": page(asked(levels(mac(programs)), { ...MINE, name: "Mac mini" })),
    "coming-beside": page(asked(levels(mac(programs)), { ...MINE, name: "Mac mini", in: true })),
    "old-mate-away": page({
      ...levels(mac(programs, { presence: "away" })),
      entry: undefined,
    }),
    moves: page(levels(mac(programs, { moves: MINE.key }))),
    "old-mate": page(
      { ...levels(mac(programs)), entry: undefined },
      { opened: { connecting: true } },
    ),
    "new-no-line": {
      ...page(levels(), beside),
      lineFrom: { origin: "https://mate.zerops.io", projectId: undefined },
    },
    mac: page(levels(mac(programs, { runs: [TESTS] }))),
    "mac-change": page(levels(mac(programs)), changing),
    "mac-raising": page(levels(mac(programs)), { opened: { may: { raising: "apps" } } }),
    "mac-asking": page(levels(mac({ ...programs, apps: "asking" }))),
    "mac-blocked": page(levels(mac({ ...programs, ...PERMISSIONS }))),
    "mac-apps": page(levels(mac({ ...programs, apps: "on" }, { runs: [LAMP], made: madeThere }))),
    windows: page(levels(one("pc", { ...studioPc, ...programs }, { runs: [PLANS] }))),
    linux: page(
      levels(one("box", { ...renderBox, confined: false, ...programs }, { runs: [TRAINING] })),
    ),
    shared: page(levels(mac(programs)), { others: shared(["Petra N."]) }),
    kept: page(levels(mac(programs)), { others: shared([]) }),
    "mac-files": page(levels(mac(files)), changing),
    "files-raising": page(levels(mac(files)), { opened: { may: { raising: "apps" } } }),
    "files-ran": page(levels(mac({ ...files, ran: true })), changing),
    "files-ending": page(levels(mac({ ...files, ran: true, levelEnding: true })), changing),
    "files-unkept": page(levels(mac({ ...files, ran: true, levelUnkept: true })), changing),
    "files-lost": page(
      levels(
        mac({ ...files, ran: true, lostChange: true, loan: { ...over, over: 0 }, stopped: NOW }),
      ),
    ),
    "files-shared": page(levels(mac(files)), { others: shared(["Petra N."]) }),
    stopped: page(levels(mac({ ...programs, stopped: NOW }, { made: madeThere }))),
    "stop-unsure": page(levels(mac(programs, { runs: [LAMP] })), {
      onAct: () =>
        Promise.resolve({
          took: true,
          refused: "The computer did not answer, so your Mate may still work there. Try again.",
        }),
    }),
    "less-unheard": page(levels(mac({ ...programs, apps: "on" })), {
      ...changing,
      onAct: () => Promise.resolve({ took: false }),
    }),
    away: page(levels(mac({ ...programs, name: "Mac mini" }, { presence: "away" })), changing),
    two: page(
      levels(
        mac({ ...programs, apps: "on" }, { runs: [LAMP] }),
        one("pc", { ...studioPc, ...files }),
      ),
      { opened: { computer: "pc" } },
    ),
    "programs-unkept": page(levels(mac({ ...programs, apps: "off", appsOffUnkept: true }))),
    "lent-work": page(levels(mac({ ...programs, loan: forWork }, { runs: [TESTS] }))),
    "lent-change": page(levels(mac({ ...programs, loan: always })), {
      opened: { may: { lending: "changing" } },
    }),
    "lent-longer": page(levels(mac({ ...programs, loan: forWork })), {
      opened: { may: { lending: "always" } },
    }),
    "lent-before": page(levels(mac({ ...programs, loan: { kind: "always", before: true } }))),
    "lent-over": page(levels(mac({ ...programs, loan: over }, { made: madeThere }))),
    "lent-over-runs": page(levels(mac({ ...programs, loan: over }, { runs: [LAMP] }))),
    "lent-over-windows": page(levels(one("pc", { ...studioPc, ...programs, loan: over }))),
    "lent-over-linux": page(levels(one("box", { ...renderBox, ...programs, loan: over }))),
    "lent-over-unread": page(levels(mac({ ...programs, loan: { kind: "work", over: 0 } }))),
    "lent-over-stopped": page(
      levels(mac({ ...programs, loan: over, stopped: NOW - HOUR, stoppedHere: true })),
    ),
    "lent-over-two": page(
      levels(
        mac({ ...programs, loan: always }, { runs: [LAMP] }),
        one("pc", { ...studioPc, ...programs, loan: over }),
      ),
      { opened: { computer: "mac" } },
    ),
    "lent-away": page(
      levels(
        mac(
          { ...programs, loan: { ...forWork, at: NOW - 30 * HOUR, until: NOW - 6 * HOUR } },
          { presence: "away" },
        ),
      ),
    ),
    "lent-unheard": page(levels(mac({ ...programs, loan: always })), {
      opened: { may: { lending: "changing" } },
      onAct: () => Promise.resolve({ took: false }),
    }),
    "before-mac": page(levels(mac({ level: "before", confined: true, apps: "on" }))),
    "before-mac-allow": page(levels(mac({ level: "before", confined: true })), {
      opened: { may: { raising: "programs" } },
    }),
    "before-windows": page(levels(one("pc", { ...studioPc, level: "before" }))),
    unknown: page(levels(mac({ level: "folders" }))),
  };
